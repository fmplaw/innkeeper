// Indice d'équipement, partagé entre serveur et navigateur : niveau d'objet moyen de ce que le
// perso portait à sa dernière déconnexion (Armurerie + niveaux d'objet de Wowhead).

/** Emplacements comptés : tout sauf la chemise et le tabard. */
export const GEAR_SLOTS = [
	'HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
	'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND', 'OFF_HAND', 'RANGED'
] as const;

export interface GearItem {
	/** Emplacement Battle.net : HEAD, MAIN_HAND… */
	slot: string;
	id: number;
	name: string;
	/** Qualité Battle.net : POOR, COMMON, UNCOMMON, RARE, EPIC, LEGENDARY… */
	quality: string;
	/** Niveau d'objet (Wowhead) ; null si inconnu. */
	level: number | null;
}

export interface Gear {
	/** Niveau d'objet moyen sur les emplacements comptés (une arme à deux mains compte double). */
	average: number;
	/** Emplacements comptés (17) et emplacements vides parmi eux. */
	slots: number;
	empty: number;
	epics: number;
	items: GearItem[];
}

export const SLOT_LABELS: Record<string, string> = {
	HEAD: 'Tête', NECK: 'Cou', SHOULDER: 'Épaules', BACK: 'Dos', CHEST: 'Torse', WRIST: 'Poignets', HANDS: 'Mains',
	WAIST: 'Taille', LEGS: 'Jambes', FEET: 'Pieds', FINGER_1: 'Doigt', FINGER_2: 'Doigt', TRINKET_1: 'Bijou',
	TRINKET_2: 'Bijou', MAIN_HAND: 'Main droite', OFF_HAND: 'Main gauche', RANGED: 'À distance'
};

/** Couleur de qualité, comme dans le jeu. */
export const QUALITY_COLORS: Record<string, string> = {
	POOR: '#9d9d9d', COMMON: '#e6e6e6', UNCOMMON: '#1eff00', RARE: '#3d8fe8', EPIC: '#a335ee', LEGENDARY: '#ff8000', ARTIFACT: '#e6cc80', HEIRLOOM: '#00ccff'
};

/** « 58,4 » */
export const gearLevel = (g: Pick<Gear, 'average'>) => g.average.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Résumé pour une bulle : « Niveau d'objet moyen 58,4 · 3 épiques · 1 emplacement vide ». */
export function gearSummary(g: Gear) {
	return [
		`Niveau d’objet moyen ${gearLevel(g)}`,
		g.epics ? `${g.epics} épique${g.epics > 1 ? 's' : ''}` : '',
		g.empty ? `${g.empty} emplacement${g.empty > 1 ? 's' : ''} vide${g.empty > 1 ? 's' : ''}` : ''
	]
		.filter(Boolean)
		.join(' · ');
}
