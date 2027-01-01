// Onglets de la banque de guilde : boutons de la page Banque, avec le nombre d'objets de chacun.

type Tab = { name: string; items: unknown[] };

/** Un bouton par onglet, dans l'ordre du jeu. Deux onglets peuvent porter le même nom : on les repère par leur place. */
export const tabChoices = (tabs: Tab[]) => tabs.map((t, index) => ({ index, name: t.name, count: t.items.length }));

/** Onglet retenu par le navigateur (gardé par son nom) ; null = tous les onglets, aussi s'il a été renommé ou retiré. */
export function restoreTab(tabs: Tab[], saved: string | null | undefined) {
	if (!saved) return null;
	const index = tabs.findIndex((t) => t.name === saved);
	return index < 0 ? null : index;
}
