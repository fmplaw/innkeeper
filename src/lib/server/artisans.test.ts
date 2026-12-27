import { describe, expect, it } from 'vitest';
import { createUser, horde } from '../../test/helpers';
import { fixClockWrap, formatWait, GAME_CLOCK_WRAP, shortCraftName } from '$lib/game/cooldowns';
import { artisansByProfession, craftCooldowns } from './artisans';
import { createCharacter } from './characters';
import { db, schema } from './db';
import { eq } from 'drizzle-orm';
import { getWowheadTooltips, setWowheadTooltips } from './settings';

horde();

const sheet = (userId: string, name: string, professions: { id: string; level: number | null }[], extra: Record<string, unknown> = {}) =>
	createCharacter(userId, {
		name,
		surname: 'Haal',
		race: 'troll',
		class: 'shaman',
		spec: 'restoration',
		role: 'healer',
		spec2: null,
		role2: null,
		level: 20,
		professions,
		recipes: null,
		pve: null,
		pvp: null,
		notes: null,
		isMain: true,
		...extra
	});

describe('artisans', () => {
	it('regroupe les persos par métier, du plus haut niveau au plus bas, avec leurs recettes', () => {
		createUser('a1');
		createUser('a2');
		const zul = sheet('a1', 'Zul', [{ id: 'first-aid', level: 30 }, { id: 'herbalism', level: 26 }]);
		const vol = sheet('a2', 'Vol', [{ id: 'first-aid', level: 80 }]);
		// Recettes exportées par l'addon ; la Cuisine n'est pas encore sur la fiche, le niveau du jeu prime.
		db()
			.update(schema.characters)
			.set({
				knownRecipes: [
					{ profession: 'first-aid', skill: 30, recipes: [{ id: 3275, name: 'Bandage en lin' }] },
					{ profession: 'cooking', skill: 13, recipes: [{ id: 2538, name: 'Viande de loup grillée' }] }
				]
			})
			.where(eq(schema.characters.id, zul.id))
			.run();

		const professions = artisansByProfession();
		// Ordre du jeu : Herboristerie (principal) avant Cuisine et Secourisme (secondaires).
		expect(professions.map((p) => p.id)).toEqual(['herbalism', 'cooking', 'first-aid']);
		const firstAid = professions.find((p) => p.id === 'first-aid')!;
		expect(firstAid.artisans.map((a) => [a.name, a.skill, a.recipes.length])).toEqual([
			['Vol', 80, 0],
			['Zul', 30, 1]
		]);
		expect(professions.find((p) => p.id === 'cooking')!.artisans).toMatchObject([{ characterId: zul.id, player: 'Joueur a1', skill: 13 }]);
		expect(vol.id).toBeGreaterThan(0);
	});

	it('recharges : prêt d’abord, puis le plus tôt prêt, puis les artisans jamais relevés', () => {
		const NOW = 1_800_000_000;
		const arcanite = [{ id: 17187, name: 'Transmutation d’arcanite' }];
		const alchemist = (id: string, name: string, cooldowns?: object) => {
			createUser(id);
			const c = sheet(id, name, [{ id: 'alchemy', level: 275 }]);
			db().update(schema.characters).set({ knownRecipes: [{ profession: 'alchemy', skill: 275, recipes: arcanite, ...(cooldowns && { cooldowns }) } as never] }).where(eq(schema.characters.id, c.id)).run();
		};
		alchemist('c1', 'Ancien');
		alchemist('c2', 'Occupe', { at: NOW - 60, list: [{ id: 17187, readyAt: NOW + 7200 }] });
		// Recharge relevée il y a longtemps, finie depuis : disponible sans nouvel export.
		alchemist('c3', 'Pret', { at: NOW - 200_000, list: [{ id: 17187, readyAt: NOW - 10 }] });
		createUser('c4');
		const tanner = sheet('c4', 'Tanneur', [{ id: 'leatherworking', level: 250 }]);
		// Le Tamis à sel est un objet : pas de recette, il suffit que l'addon l'ait listé.
		db().update(schema.characters).set({ knownRecipes: [{ profession: 'leatherworking', skill: 250, recipes: [], cooldowns: { at: NOW, list: [{ id: 19566 }] } }] }).where(eq(schema.characters.id, tanner.id)).run();

		const result = craftCooldowns(undefined, NOW * 1000);
		expect(result.map((c) => c.key)).toEqual(['transmute', '19566']);
		expect(result[0].name).toBe('Transmutations');
		// Relevé de plus de 2 jours : prêt, mais signalé comme ancien, après les prêts récents.
		expect(result[0].artisans.map((a) => [a.name, a.wait, a.stale])).toEqual([['Pret', 0, true], ['Occupe', 7200, false], ['Ancien', null, false]]);
		expect(result[1].artisans.map((a) => [a.name, a.wait])).toEqual([['Tanneur', 0]]);
		expect([59, 3600, 50_000, 86_400, 169_000].map(formatWait)).toEqual(['1 min', '1 h', '14 h', '1 j', '1 j 23 h']);
	});

	it('transmutations : une seule recharge par alchimiste, avec les transmutations connues', () => {
		const NOW = 1_800_000_000;
		createUser('t1');
		const c = sheet('t1', 'Transmuteur', [{ id: 'alchemy', level: 300 }]);
		const recipes = [
			{ id: 17187, name: 'Transmutation d’arcanite' },
			{ id: 1317279, name: 'Transmutation : légionite' },
			{ id: 17560, name: 'Transmutation du Feu en Terre' }
		];
		// L'addon relève la même fin de recharge pour chaque transmutation ; une seule peut manquer.
		const cooldowns = { at: NOW - 60, list: [{ id: 17187, readyAt: NOW + 3600 }, { id: 1317279, readyAt: NOW + 3600 }] };
		db().update(schema.characters).set({ knownRecipes: [{ profession: 'alchemy', skill: 300, recipes, cooldowns } as never] }).where(eq(schema.characters.id, c.id)).run();
		const line = craftCooldowns(undefined, NOW * 1000).find((l) => l.key === 'transmute')!;
		const t = line.artisans.find((a) => a.name === 'Transmuteur')!;
		expect(t.wait).toBe(3600);
		expect(t.known.map((k) => k.short)).toEqual(['Arcanite', 'Légionite', 'Feu en Terre']);
		expect(line.artisans.filter((a) => a.name === 'Transmuteur')).toHaveLength(1);
		expect(['Transmutation de l’Air en Feu', 'Transmutation de la Terre en Eau', 'Transmutation du Non-mort en Eau', 'Étoffe lunaire'].map(shortCraftName)).toEqual([
			'Air en Feu',
			'Terre en Eau',
			'Non-mort en Eau',
			'Étoffe lunaire'
		]);
	});

	it('ramène une recharge décalée d’un tour de l’horloge du jeu (49 j 17 h)', () => {
		const at = 1_796_000_000;
		// Dekka : Tamis à sel relevé avec 50 j 17 h d'attente, en réalité un peu plus d'un jour.
		expect(fixClockWrap(Math.floor(at + GAME_CLOCK_WRAP + 90_000), at)).toBe(at + 90_000);
		// Une vraie recharge de 4 jours (étoffe lunaire) ne bouge pas.
		expect(fixClockWrap(at + 4 * 86_400, at)).toBe(at + 4 * 86_400);
	});

	it('bulles Wowhead désactivées tant que la guilde ne les choisit pas', () => {
		expect(getWowheadTooltips()).toBe(false);
		setWowheadTooltips(true);
		expect(getWowheadTooltips()).toBe(true);
	});
});
