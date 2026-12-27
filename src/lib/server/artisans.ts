import { eq, isNull } from 'drizzle-orm';
import { COOLDOWN_CRAFTS, COOLDOWN_GROUPS, STALE_READING_S, fixClockWrap, shortCraftName, type CooldownCraft } from '$lib/game/cooldowns';
import { PROFESSIONS } from '$lib/game/forever';
import { db, schema } from './db';
import type { ArmoryStatus, KnownRecipes, Recipe } from './db/schema';

// Page Artisans : les persos de la guilde regroupés par métier, avec leur niveau (fiche ou
// jeu) et les recettes exportées par l'addon. Un métier connu seulement par ses recettes
// (fiche pas encore à jour) compte aussi.

export interface Artisan {
	characterId: number;
	name: string;
	surname: string | null;
	class: string;
	role: string;
	isMain: boolean;
	player: string;
	playerId: string;
	/** Vérification dans l'Armurerie (lien vers sa page quand le perso y a été trouvé). */
	armoryStatus: ArmoryStatus | null;
	skill: number | null;
	recipes: Recipe[];
	cooldowns: KnownRecipes['cooldowns'];
}

export function artisansByProfession() {
	const rows = db()
		.select({ c: schema.characters, player: schema.users.displayName })
		.from(schema.characters)
		.innerJoin(schema.users, eq(schema.users.discordId, schema.characters.userId))
		// Les anciens membres ne craftent plus pour la guilde.
		.where(isNull(schema.users.leftAt))
		.all();
	const byProfession = new Map<string, Artisan[]>();
	for (const { c, player } of rows) {
		const ids = new Set([...c.professions.map((p) => p.id), ...(c.knownRecipes ?? []).map((k) => k.profession)]);
		for (const id of ids) {
			if (!PROFESSIONS.some((p) => p.id === id)) continue;
			const known = c.knownRecipes?.find((k) => k.profession === id);
			const level = c.professions.find((p) => p.id === id)?.level ?? null;
			const list = byProfession.get(id) ?? [];
			list.push({
				characterId: c.id,
				name: c.name,
				surname: c.surname,
				class: c.class,
				role: c.role,
				isMain: c.isMain,
				player,
				playerId: c.userId,
				armoryStatus: c.armoryStatus,
				skill: Math.max(level ?? 0, known?.skill ?? 0) || null,
				recipes: known?.recipes ?? [],
				cooldowns: known?.cooldowns
			});
			byProfession.set(id, list);
		}
	}
	// Métiers dans l'ordre du jeu ; artisans du plus haut niveau au plus bas.
	return PROFESSIONS.filter((p) => byProfession.has(p.id)).map((p) => ({
		id: p.id,
		artisans: byProfession.get(p.id)!.sort((a, b) => (b.skill ?? 0) - (a.skill ?? 0) || b.recipes.length - a.recipes.length || a.name.localeCompare(b.name, 'fr'))
	}));
}

/**
 * Fabrications à longue recharge connues dans la guilde, avec l'état de chaque artisan : prêt d'abord,
 * puis le plus tôt prêt, puis ceux dont la recharge n'a pas été relevée. `wait` en secondes ; null :
 * jamais relevé (addon trop ancien). Une recharge partagée (transmutations) tient sur une seule ligne,
 * avec pour chaque artisan les fabrications qu'il connaît (`known`). `stale` : prêt, mais d'après un
 * relevé de plus de 2 jours, la recharge a pu être relancée depuis.
 */
export function craftCooldowns(professions = artisansByProfession(), now = Date.now()) {
	const seconds = Math.floor(now / 1000);
	// Une ligne par fabrication, ou par groupe de recharge partagée, dans l'ordre de COOLDOWN_CRAFTS.
	const lines: { key: string; crafts: CooldownCraft[] }[] = [];
	for (const craft of COOLDOWN_CRAFTS) {
		const key = craft.group ?? String(craft.id);
		const line = lines.find((l) => l.key === key);
		if (line) line.crafts.push(craft);
		else lines.push({ key, crafts: [craft] });
	}
	return lines
		.map(({ key, crafts }) => {
			const [first] = crafts;
			const group = first.group ? COOLDOWN_GROUPS[first.group] : null;
			const ids = new Set(crafts.map((c) => c.id));
			const artisans = (professions.find((p) => p.id === first.profession)?.artisans ?? []).flatMap((a) => {
				const running = a.cooldowns?.list.filter((c) => ids.has(c.id)) ?? [];
				const known = crafts.filter((c) => a.recipes.some((r) => r.id === c.id) || running.some((r) => r.id === c.id));
				if (!known.length) return [];
				const readyAt = Math.max(0, ...running.map((r) => (r.readyAt ? fixClockWrap(r.readyAt, a.cooldowns!.at) : 0)));
				const wait = a.cooldowns ? Math.max(0, readyAt - seconds) : null;
				const at = a.cooldowns?.at ?? null;
				return [
					{
						characterId: a.characterId,
						name: a.name,
						class: a.class,
						playerId: a.playerId,
						player: a.player,
						wait,
						at,
						stale: wait === 0 && at !== null && seconds - at > STALE_READING_S,
						known: group ? known.map((c) => ({ id: c.id, name: c.name, short: shortCraftName(c.name) })) : []
					}
				];
			});
			return {
				key,
				id: first.id,
				name: group?.name ?? first.name,
				note: group?.note ?? null,
				grouped: Boolean(group),
				profession: first.profession,
				item: first.item ?? false,
				artisans: artisans.sort((a, b) => (a.wait ?? 1e9) - (b.wait ?? 1e9) || Number(a.stale) - Number(b.stale) || a.name.localeCompare(b.name, 'fr'))
			};
		})
		.filter((c) => c.artisans.length);
}
