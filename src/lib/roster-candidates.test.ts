import { describe, expect, it } from 'vitest';
import { filterCandidates, type CandidateFilters, type RosterCandidate } from './roster-candidates';

const c = (o: Partial<RosterCandidate> & Pick<RosterCandidate, 'id' | 'name'>): RosterCandidate => ({
	surname: null,
	class: 'warrior',
	spec: null,
	role: 'melee',
	spec2: null,
	role2: null,
	level: 60,
	isMain: true,
	player: 'Joueur',
	...o
});

const list = [
	c({ id: 1, name: 'Rangwen', role: 'tank', spec: 'protection', player: 'Rangwen' }),
	c({ id: 2, name: 'Kolordz', role: 'melee', role2: 'tank', spec2: 'protection', player: 'KolordZ' }),
	c({ id: 3, name: 'Thoray', class: 'druid', role: 'healer', player: 'Thoray' }),
	c({ id: 4, name: 'Grolthar', role: 'tank', level: 30, player: 'Almiriad' }),
	c({ id: 5, name: 'Vinshield', role: 'tank', level: 60, isMain: false, player: 'Vinshal' }),
	c({ id: 6, name: 'Chaøs', class: 'paladin', role: 'healer', role2: 'tank', surname: 'Délgado', player: 'chaøss/delgadø', rosters: [{ id: 1, name: 'Raid 10 - 1/2' }] })
];
const all: CandidateFilters = { role: '', secondary: false, classId: '', minLevel: 0, type: 'tous', query: '' };
const ids = (f: Partial<CandidateFilters>) => filterCandidates(list, { ...all, ...f }).map((x) => x.id);

describe('panneau « Ajouter des persos » d’un roster', () => {
	it('sans filtre, propose tous les persos', () => {
		expect(ids({})).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it('filtre par rôle principal, ou aussi par spé secondaire si demandé', () => {
		expect(ids({ role: 'tank' })).toEqual([1, 4, 5]);
		expect(ids({ role: 'tank', secondary: true })).toEqual([1, 2, 4, 5, 6]);
	});

	it('combine classe, niveau minimum et type de perso', () => {
		expect(ids({ role: 'tank', minLevel: 60 })).toEqual([1, 5]);
		expect(ids({ role: 'tank', minLevel: 60, type: 'main' })).toEqual([1]);
		expect(ids({ type: 'reroll' })).toEqual([5]);
		expect(ids({ classId: 'druid' })).toEqual([3]);
	});

	it('peut ne garder que les persos qui ne sont dans aucun autre roster', () => {
		expect(ids({ role: 'tank', secondary: true, free: true })).toEqual([1, 2, 4, 5]);
		expect(ids({ free: false })).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it('cherche dans le perso, le nom de famille et le joueur, sans accents ni majuscules', () => {
		expect(ids({ query: 'chaos' })).toEqual([6]);
		expect(ids({ query: 'delgado' })).toEqual([6]);
		expect(ids({ query: 'VINSHAL' })).toEqual([5]);
		expect(ids({ query: '  ' })).toEqual([1, 2, 3, 4, 5, 6]);
	});
});
