<script lang="ts">
	import { GEAR_SLOTS, QUALITY_COLORS, SLOT_LABELS, gearSummary, type Gear } from '$lib/gear';
	import { itemUrl } from '$lib/wowhead';

	// Équipement porté d'un perso, d'après l'Armurerie, dans l'ordre des emplacements du jeu.
	let { gear, at = null }: { gear: Gear; at?: Date | null } = $props();
	const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
	const order = (slot: string) => (GEAR_SLOTS as readonly string[]).indexOf(slot);
	const items = $derived([...gear.items].sort((a, b) => order(a.slot) - order(b.slot)));
</script>

<details class="gear-list">
	<summary>Équipement : {gearSummary(gear).replace('Niveau d’objet moyen', 'niveau d’objet moyen')}</summary>
	<ul>
		{#each items as it (it.slot)}
			<li>
				<span class="muted slot">{SLOT_LABELS[it.slot] ?? it.slot}</span>
				<a href={itemUrl(it.id)} target="_blank" rel="noopener noreferrer" style:color={QUALITY_COLORS[it.quality] ?? 'inherit'}>{it.name || `Objet ${it.id}`}</a>
				<span class="num muted">{it.level ?? '?'}</span>
			</li>
		{/each}
	</ul>
	<p class="muted small">
		Porté à la dernière déconnexion{at ? `, le ${date.format(at)}` : ''}, d’après l’Armurerie ; niveaux d’objet de Wowhead. Un emplacement vide compte zéro, une arme à deux mains compte pour les deux mains.
	</p>
</details>

<style>
	.gear-list summary {
		cursor: pointer;
	}
	ul {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		display: grid;
		gap: 0.25rem;
	}
	li {
		display: grid;
		grid-template-columns: 7.5rem 1fr auto;
		gap: 0.5rem;
		align-items: baseline;
	}
	li a {
		text-decoration: none;
		overflow-wrap: anywhere;
	}
	li a:hover {
		text-decoration: underline;
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	@media (max-width: 480px) {
		li {
			grid-template-columns: 5.5rem 1fr auto;
		}
	}
</style>
