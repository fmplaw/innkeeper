import { describe, expect, it } from 'vitest';
import { restoreTab, tabChoices } from './bank-tabs';

const tabs = [
	{ name: 'BdG', items: [1, 2, 3] },
	{ name: 'Raids', items: [1] },
	{ name: 'Vide', items: [] }
];

describe('onglets de la banque', () => {
	it('un bouton par onglet, dans l’ordre du jeu, avec son nombre d’objets', () => {
		expect(tabChoices(tabs)).toEqual([
			{ index: 0, name: 'BdG', count: 3 },
			{ index: 1, name: 'Raids', count: 1 },
			{ index: 2, name: 'Vide', count: 0 }
		]);
	});

	it('retrouve l’onglet gardé par son nom, sinon revient à tous les onglets', () => {
		expect(restoreTab(tabs, 'Raids')).toBe(1);
		expect(restoreTab(tabs, 'Ancien nom')).toBeNull();
		expect(restoreTab(tabs, null)).toBeNull();
		expect(restoreTab(tabs, '')).toBeNull();
	});

	it('deux onglets du même nom : le premier est retenu', () => {
		expect(restoreTab([...tabs, { name: 'BdG', items: [] }], 'BdG')).toBe(0);
	});
});
