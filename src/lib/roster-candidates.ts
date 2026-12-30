import type { Gear } from '$lib/gear';
import type { Role } from '$lib/roles';

/** Perso proposé dans le panneau « Ajouter des persos » d'un roster. */
export interface RosterCandidate {
	id: number;
	name: string;
	surname: string | null;
	class: string;
	spec: string | null;
	role: Role;
	spec2: string | null;
	role2: Role | null;
	level: number;
	/** Indice d'équipement (Armurerie) ; null si pas encore relevé. */
	gear?: Gear | null;
	isMain: boolean;
	player: string;
	/** Autres rosters où le perso figure déjà. */
	rosters?: { id: number; name: string }[];
}

export interface CandidateFilters {
	/** Rôle voulu ; vide = tous. */
	role: Role | '';
	/** Compter aussi la spé secondaire pour le rôle. */
	secondary: boolean;
	/** Classe ; vide = toutes. */
	classId: string;
	/** Niveau minimum (0 ou 1 = tous). */
	minLevel: number;
	type: 'tous' | 'main' | 'reroll';
	/** Seulement les persos qui ne sont dans aucun autre roster. */
	free?: boolean;
	/** Recherche dans le perso, son nom de famille et le joueur, sans tenir compte des accents. */
	query: string;
}

// Les lettres sans décomposition (ø, æ, œ) sont remplacées à la main : « Chaøs » se trouve avec « chaos ».
export const fold = (s: string) => s.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ø/g, 'o');

export function hasRole(c: Pick<RosterCandidate, 'role' | 'role2'>, role: Role | '', secondary: boolean) {
	return !role || c.role === role || (secondary && c.role2 === role);
}

export function filterCandidates<T extends RosterCandidate>(list: T[], f: CandidateFilters): T[] {
	const q = fold(f.query.trim());
	return list.filter(
		(c) =>
			hasRole(c, f.role, f.secondary) &&
			(!f.classId || c.class === f.classId) &&
			c.level >= f.minLevel &&
			(f.type === 'tous' || (f.type === 'main') === c.isMain) &&
			(!f.free || !c.rosters?.length) &&
			(!q || fold(`${c.name} ${c.surname ?? ''} ${c.player}`).includes(q))
	);
}
