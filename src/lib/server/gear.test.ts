import { describe, expect, it } from 'vitest';
import { db, schema } from './db';
import { fetchWowheadItemLevel, gearScore, itemLevels, parseEquipment } from './gear';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const tooltip = (level: number) => json({ name: 'Objet', quality: 3, tooltip: `<b class="q3">Objet</b><span class="q"><br>Niveau d'objet <!--ilvl-->${level}</span>` });

const equipped = (slot: string, id: number, quality = 'RARE', inventory = slot) => ({
	item: { id },
	slot: { type: slot, name: slot },
	inventory_type: { type: inventory },
	quality: { type: quality },
	name: `Objet ${id}`
});

describe('indice d’équipement', () => {
	it('lit les objets portés de l’Armurerie', () => {
		const items = parseEquipment({ equipped_items: [equipped('HEAD', 1), equipped('MAIN_HAND', 2, 'EPIC', 'TWOHWEAPON')] });
		expect(items).toEqual([
			{ slot: 'HEAD', id: 1, name: 'Objet 1', quality: 'RARE', twoHand: false },
			{ slot: 'MAIN_HAND', id: 2, name: 'Objet 2', quality: 'EPIC', twoHand: true }
		]);
		expect(parseEquipment({ equipped_items: 'non' })).toBeNull();
		expect(parseEquipment({})).toEqual([]);
	});

	it('moyenne sur 17 emplacements : vide = 0, arme à deux mains comptée deux fois, chemise et tabard ignorés', () => {
		const slots = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'RANGED'];
		const items = parseEquipment({
			equipped_items: [
				...slots.map((s, i) => equipped(s, 100 + i)),
				equipped('MAIN_HAND', 200, 'EPIC', 'TWOHWEAPON'),
				equipped('SHIRT', 300, 'COMMON'),
				equipped('TABARD', 301, 'COMMON')
			]
		})!;
		const levels = new Map<number, number | null>([...slots.map((_, i) => [100 + i, 60] as [number, number]), [200, 77], [300, 1], [301, 1]]);
		const full = gearScore(items, levels);
		expect(full.average).toBe(Math.round(((15 * 60 + 2 * 77) / 17) * 10) / 10);
		expect(full).toMatchObject({ slots: 17, empty: 0, epics: 1 });
		expect(full.items.map((i) => i.slot)).not.toContain('SHIRT');

		// Arme à une main sans main gauche : un emplacement vide qui compte zéro.
		const oneHand = gearScore(items.map((i) => (i.id === 200 ? { ...i, twoHand: false } : i)), levels);
		expect(oneHand.empty).toBe(1);
		expect(oneHand.average).toBe(Math.round(((15 * 60 + 77) / 17) * 10) / 10);

		// Niveau inconnu : l'objet ne compte pas, sans faire baisser la moyenne.
		const unknown = gearScore(items, new Map([...levels, [100, null]]));
		expect(unknown.average).toBe(Math.round(((14 * 60 + 2 * 77) / 16) * 10) / 10);
		expect(unknown.items.find((i) => i.id === 100)?.level).toBeNull();
	});

	it('lit le niveau d’objet dans la bulle Wowhead', async () => {
		expect(await fetchWowheadItemLevel(1, (async () => tooltip(63)) as unknown as typeof fetch)).toBe(63);
		expect(await fetchWowheadItemLevel(1, (async () => json({ error: 'ID is out of range' }, 404)) as unknown as typeof fetch)).toBeNull();
		expect(await fetchWowheadItemLevel(1, (async () => json({ tooltip: '<b>sans niveau</b>' })) as unknown as typeof fetch)).toBeNull();
		expect(await fetchWowheadItemLevel(1, (async () => { throw new Error('hors ligne'); }) as unknown as typeof fetch)).toBeNull();
	});

	it('garde les niveaux d’objet et ne redemande un objet inconnu qu’après quelques jours', async () => {
		const asked: string[] = [];
		const fetchFn = (async (input: string | URL) => {
			const url = new URL(String(input));
			expect(url.hostname).toBe('nether.wowhead.com');
			expect(url.searchParams.get('dataEnv')).toBe('16');
			asked.push(url.pathname);
			return url.pathname.endsWith('/9001') ? json({ error: 'ID is out of range' }, 404) : tooltip(58);
		}) as unknown as typeof fetch;
		const t0 = new Date('2027-01-01T12:00:00Z');
		const first = await itemLevels([18526, 18526, 9001], fetchFn, t0);
		expect(first.get(18526)).toBe(58);
		expect(first.get(9001)).toBeNull();
		expect(asked).toEqual(['/tooltip/item/18526', '/tooltip/item/9001']);

		await itemLevels([18526, 9001], fetchFn, new Date(t0.getTime() + 86_400_000));
		expect(asked).toHaveLength(2);
		await itemLevels([18526, 9001], fetchFn, new Date(t0.getTime() + 4 * 86_400_000));
		expect(asked).toEqual(['/tooltip/item/18526', '/tooltip/item/9001', '/tooltip/item/9001']);
		expect(db().select().from(schema.itemLevels).all()).toHaveLength(2);
	});
});
