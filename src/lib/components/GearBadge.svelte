<script lang="ts">
	import { gearLevel, gearSummary, type Gear } from '$lib/gear';

	// Indice d'équipement en une pastille : niveau d'objet moyen, marque violette s'il porte des épiques.
	let { gear, at = null, label = false }: { gear: Gear | null; at?: Date | null; label?: boolean } = $props();
	const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
	const title = $derived(gear ? `${gearSummary(gear)}${at ? ` · équipement porté le ${date.format(at)}` : ''}` : 'Équipement pas encore relevé dans l’Armurerie');
</script>

{#if gear}
	<span class="gear num" {title}>
		{#if label}<span class="muted">Niv. d’objet</span>{/if}
		<strong>{gearLevel(gear)}</strong>
		{#if gear.epics}<span class="epics" aria-label="{gear.epics} épiques">◆{gear.epics}</span>{/if}
	</span>
{:else}
	<span class="muted" {title}>—</span>
{/if}

<style>
	.gear {
		display: inline-flex;
		align-items: baseline;
		gap: 0.3rem;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.epics {
		font-size: 0.8125rem;
		color: #b366f2;
	}
</style>
