import { inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from './db';
import { GEAR_SLOTS, type Gear, type GearItem } from '$lib/gear';

// Indice d'équipement : niveau d'objet moyen de ce que le perso portait à sa dernière déconnexion.
// L'Armurerie (Battle.net) donne les objets portés, mais pas leur niveau d'objet pour Forever :
// on le demande à Wowhead, une fois par objet (seul le numéro de l'objet lui est envoyé).

type Fetch = typeof fetch;

const WOWHEAD_ITEM = 'https://nether.wowhead.com/tooltip/item';
// dataEnv 16 : WoW Forever (CLASSICPLUS) ; locale 2 : français.
const WOWHEAD_QUERY = 'dataEnv=16&locale=2';
const PARALLEL = 4;
// Objet inconnu de Wowhead ou Wowhead injoignable : nouvel essai quelques jours plus tard.
const RETRY_MS = 3 * 86_400_000;

const equipmentSchema = z.object({
	equipped_items: z
		.array(
			z.object({
				item: z.object({ id: z.number().int().positive() }),
				slot: z.object({ type: z.string() }),
				inventory_type: z.object({ type: z.string() }).nullish(),
				quality: z.object({ type: z.string() }).nullish(),
				name: z.string().nullish()
			})
		)
		.default([])
});

export interface EquippedItem {
	slot: string;
	id: number;
	name: string;
	quality: string;
	twoHand: boolean;
}

/** Objets portés d'après la réponse `/equipment` de Battle.net ; null si la réponse est inattendue. */
export function parseEquipment(raw: unknown): EquippedItem[] | null {
	const parsed = equipmentSchema.safeParse(raw);
	if (!parsed.success) return null;
	return parsed.data.equipped_items.map((e) => ({
		slot: e.slot.type,
		id: e.item.id,
		name: (e.name ?? '').slice(0, 120),
		quality: e.quality?.type ?? 'COMMON',
		twoHand: e.inventory_type?.type === 'TWOHWEAPON'
	}));
}

/**
 * Niveau d'objet moyen sur les 17 emplacements : un emplacement vide compte zéro, une arme à deux
 * mains sans main gauche compte pour les deux mains. Les objets dont le niveau est inconnu ne
 * comptent pas.
 */
export function gearScore(items: EquippedItem[], levels: Map<number, number | null>): Gear {
	const counted = items.filter((i) => (GEAR_SLOTS as readonly string[]).includes(i.slot));
	const bySlot = new Map(counted.map((i) => [i.slot, i]));
	let sum = 0;
	let known = 0;
	let empty = 0;
	for (const slot of GEAR_SLOTS) {
		let item = bySlot.get(slot);
		if (!item && slot === 'OFF_HAND' && bySlot.get('MAIN_HAND')?.twoHand) item = bySlot.get('MAIN_HAND');
		if (!item) {
			empty++;
			known++;
			continue;
		}
		const level = levels.get(item.id);
		if (level == null) continue;
		sum += level;
		known++;
	}
	const gearItems: GearItem[] = counted.map((i) => ({ slot: i.slot, id: i.id, name: i.name, quality: i.quality, level: levels.get(i.id) ?? null }));
	return {
		average: known ? Math.round((sum / known) * 10) / 10 : 0,
		slots: GEAR_SLOTS.length,
		empty,
		epics: counted.filter((i) => i.quality === 'EPIC' || i.quality === 'LEGENDARY').length,
		items: gearItems
	};
}

/** Niveau d'objet d'un objet sur Wowhead ; null si inconnu ou injoignable. */
export async function fetchWowheadItemLevel(id: number, fetchFn: Fetch = fetch): Promise<number | null> {
	try {
		const res = await fetchFn(`${WOWHEAD_ITEM}/${id}?${WOWHEAD_QUERY}`, { signal: AbortSignal.timeout(8_000) });
		if (!res.ok) return null;
		const body = (await res.json()) as { tooltip?: unknown };
		if (typeof body.tooltip !== 'string') return null;
		// Le niveau suit un repère indépendant de la langue : « Niveau d'objet <!--ilvl-->63 ».
		const level = Number(/<!--ilvl-->\s*(\d{1,3})/.exec(body.tooltip)?.[1]);
		return Number.isInteger(level) && level > 0 ? level : null;
	} catch {
		return null;
	}
}

/** Niveaux d'objet connus ; demande à Wowhead ceux qui manquent (quelques-uns à la fois). */
export async function itemLevels(ids: number[], fetchFn: Fetch = fetch, now = new Date()): Promise<Map<number, number | null>> {
	const unique = [...new Set(ids)];
	const levels = new Map<number, number | null>();
	const stale: number[] = [];
	for (let i = 0; i < unique.length; i += 500) {
		const rows = db().select().from(schema.itemLevels).where(inArray(schema.itemLevels.id, unique.slice(i, i + 500))).all();
		for (const r of rows) levels.set(r.id, r.level);
		for (const r of rows) if (r.level === null && now.getTime() - r.checkedAt.getTime() > RETRY_MS) stale.push(r.id);
	}
	const missing = [...unique.filter((id) => !levels.has(id)), ...stale];
	for (let i = 0; i < missing.length; i += PARALLEL) {
		await Promise.all(
			missing.slice(i, i + PARALLEL).map(async (id) => {
				const level = await fetchWowheadItemLevel(id, fetchFn);
				levels.set(id, level);
				db()
					.insert(schema.itemLevels)
					.values({ id, level, checkedAt: now })
					.onConflictDoUpdate({ target: schema.itemLevels.id, set: { level, checkedAt: now } })
					.run();
			})
		);
	}
	return levels;
}
