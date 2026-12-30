<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import ClassEmblem from '$lib/components/ClassEmblem.svelte';
	import Glyph from '$lib/components/Glyph.svelte';
	import GearBadge from '$lib/components/GearBadge.svelte';
	import { className, classColor, specRole } from '$lib/labels';
	import { ROLES, ROLE_ICONS, ROLE_LABELS, type Role } from '$lib/roles';
	import { filterCandidates, type CandidateFilters, type RosterCandidate } from '$lib/roster-candidates';

	// Panneau d'un roster (officiers) : on filtre les persos de la guilde qui n'y sont pas encore
	// (les tanks, puis les soigneurs…), on coche ceux qu'on veut, et on les ajoute d'un coup.
	type Config = Parameters<typeof specRole>[0] & { classIcons: Record<string, string>; maxLevel: number };
	let { cfg, rosterId, candidates, open = false }: { cfg: Config; rosterId: number; candidates: RosterCandidate[]; open?: boolean } = $props();

	// Ouvert au départ si le roster est vide ; il reste ensuite comme l'officier l'a laissé.
	let isOpen = $state(untrack(() => open));
	let done = $state('');
	let filters = $state<CandidateFilters>({ role: '', secondary: false, classId: '', minLevel: 0, type: 'tous', free: false, query: '' });
	// Niveau maximum par défaut : un roster de raid se compose de persos au niveau maximum.
	let levelTouched = $state(false);
	const minLevel = $derived(levelTouched ? filters.minLevel : cfg.maxLevel);
	// Tri facultatif par équipement (le mieux équipé d'abord) ; sinon l'ordre du serveur (classe, main, nom).
	let byGear = $state(false);
	const shown = $derived.by(() => {
		const list = filterCandidates(candidates, { ...filters, minLevel });
		return byGear ? [...list].sort((a, b) => (b.gear?.average ?? -1) - (a.gear?.average ?? -1)) : list;
	});
	let selected = $state<number[]>([]);
	// La sélection garde les persos cochés quand on change de filtre ; ceux qui ont été ajoutés disparaissent.
	const picked = $derived(selected.filter((id) => candidates.some((c) => c.id === id)));
	const hidden = $derived(picked.filter((id) => !shown.some((c) => c.id === id)).length);
	const allShown = $derived(shown.length > 0 && shown.every((c) => picked.includes(c.id)));
	// Persos déjà dans un autre roster : la case « Sans autre roster » ne sert que s'il y en a.
	const taken = $derived(candidates.some((c) => c.rosters?.length));
	const levelSteps = $derived([0, 5, 10, 20, 30, 40, 50].map((d) => cfg.maxLevel - d).filter((l) => l > 1));
	const plural = (n: number) => `${n} perso${n > 1 ? 's' : ''}`;

	function toggle(id: number) {
		done = '';
		selected = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
	}
	// Un clic n'importe où sur la ligne coche le perso ; la case et le nom (son libellé) le font déjà seuls.
	function rowClick(e: MouseEvent, id: number) {
		if (!(e.target as HTMLElement).closest('input, label')) toggle(id);
	}
	function toggleAll() {
		const ids = shown.map((c) => c.id);
		selected = allShown ? picked.filter((id) => !ids.includes(id)) : [...new Set([...picked, ...ids])];
	}
	function setRole(r: Role | '') {
		filters.role = filters.role === r ? '' : r;
	}
</script>

<details class="card add-panel" bind:open={isOpen}>
	<summary>
		<Glyph name="plus" size={16} /> Ajouter des persos
		<span class="muted small">{plural(candidates.length)} hors du roster</span>
	</summary>

	<div class="filters">
		<div class="seg roles" role="group" aria-label="Rôle">
			<button type="button" aria-pressed={filters.role === ''} onclick={() => setRole('')}>Tous</button>
			{#each ROLES as r (r)}
				<button type="button" aria-pressed={filters.role === r} onclick={() => setRole(r)}>
					<span style:color="var(--r-{r})"><Glyph name={ROLE_ICONS[r]} size={15} /></span>{ROLE_LABELS[r]}
				</button>
			{/each}
		</div>
		<label class="check"><input id="add-secondary" type="checkbox" bind:checked={filters.secondary} /> Spé secondaire comprise</label>
		{#if taken}<label class="check"><input id="add-free" type="checkbox" bind:checked={filters.free} /> Sans autre roster</label>{/if}
		<select id="add-class" bind:value={filters.classId} aria-label="Classe">
			<option value="">Toutes les classes</option>
			{#each cfg.classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
		</select>
		<select
			id="add-level"
			value={minLevel}
			onchange={(e) => {
				levelTouched = true;
				filters.minLevel = Number(e.currentTarget.value);
			}}
			aria-label="Niveau minimum"
		>
			<option value={0}>Tous les niveaux</option>
			{#each levelSteps as l (l)}<option value={l}>{l === cfg.maxLevel ? `Niveau ${l}` : `Niveau ${l} et plus`}</option>{/each}
		</select>
		<select id="add-type" bind:value={filters.type} aria-label="Type de perso">
			<option value="tous">Mains et rerolls</option>
			<option value="main">Mains</option>
			<option value="reroll">Rerolls</option>
		</select>
		<input id="add-query" type="search" bind:value={filters.query} placeholder="Perso ou joueur" aria-label="Chercher un perso ou un joueur" />
	</div>

	{#if shown.length === 0}
		<p class="muted empty">Aucun perso hors du roster ne correspond à ces filtres.</p>
	{:else}
		<div class="list">
			<table>
				<thead>
					<tr>
						<th class="tick">
							<input id="add-all" type="checkbox" checked={allShown} onchange={toggleAll} aria-label="Tout cocher ({plural(shown.length)})" />
						</th>
						<th>Perso</th>
						<th>Spé</th>
						<th class="wide">Spé secondaire</th>
						<th class="num">Niv.</th>
						<th class="num" aria-sort={byGear ? 'descending' : undefined}>
							<button type="button" class="sort" onclick={() => (byGear = !byGear)} title="Trier par niveau d’objet moyen">Équip.<span aria-hidden="true">{byGear ? '▼' : '↕'}</span></button>
						</th>
						<th class="wide">Joueur</th>
					</tr>
				</thead>
				<tbody>
					{#each shown as c (c.id)}
						<tr class:on={picked.includes(c.id)} onclick={(e) => rowClick(e, c.id)}>
							<td class="tick">
								<input
									id="add-{c.id}"
									type="checkbox"
									checked={picked.includes(c.id)}
									onchange={() => toggle(c.id)}
									aria-label="Ajouter {c.name}"
								/>
							</td>
							<td>
								<span class="perso">
									<ClassEmblem {cfg} classId={c.class} role={c.role} size={26} />
									<label for="add-{c.id}" style:color={classColor(cfg, c.class)}>{c.name}</label>
									{#if !c.isMain}<span class="tag">reroll</span>{/if}
									{#each c.rosters ?? [] as r (r.id)}<span class="tag taken" title="Déjà dans le roster {r.name}">{r.name}</span>{/each}
								</span>
								<span class="narrow muted small">{c.player}{c.role2 ? ` · spé 2 : ${specRole(cfg, c.class, c.spec2, c.role2)}` : ''}</span>
							</td>
							<td>{specRole(cfg, c.class, c.spec, c.role) || className(cfg, c.class)}</td>
							<td class="muted wide">{c.role2 ? specRole(cfg, c.class, c.spec2, c.role2) : '—'}</td>
							<td class="num">{c.level}</td>
							<td class="num"><GearBadge gear={c.gear ?? null} /></td>
							<td class="wide">{c.player}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	<form
		method="POST"
		action="?/addMany"
		class="foot"
		use:enhance={() =>
			async ({ result, update }) => {
				if (result.type === 'success') {
					const n = (result.data?.bulk as { count?: number } | undefined)?.count ?? 0;
					done = n ? `${plural(n)} ajouté${n > 1 ? 's' : ''} au roster.` : 'Aucun perso ajouté.';
					selected = [];
				}
				await update();
			}}
	>
		<input type="hidden" name="rosterId" value={rosterId} />
		{#each picked as id (id)}<input type="hidden" name="characterId" value={id} />{/each}
		{#if done && !picked.length}<span class="notice ok small" role="status">{done}</span>{/if}
		<span class="muted small">
			{picked.length ? `${plural(picked.length)} coché${picked.length > 1 ? 's' : ''}` : 'Coche les persos à ajouter.'}
			{#if hidden}(dont {hidden} masqué{hidden > 1 ? 's' : ''} par les filtres){/if}
		</span>
		{#if picked.length}<button type="button" class="link" onclick={() => (selected = [])}>Tout décocher</button>{/if}
		<button disabled={!picked.length}>Ajouter la sélection{picked.length ? ` (${picked.length})` : ''}</button>
	</form>
</details>

<style>
	.add-panel {
		margin-bottom: 2rem;
		padding: 0;
	}
	summary {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.875rem 1.25rem;
		font-weight: 600;
		cursor: pointer;
	}
	summary .small {
		font-weight: 400;
		margin-left: auto;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0 1.25rem 1rem;
	}
	.filters select,
	.filters input[type='search'] {
		width: auto;
		min-height: 38px;
		padding-block: 0.25rem;
	}
	.filters input[type='search'] {
		flex: 1 1 12rem;
	}
	.roles button {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		margin: 0;
		font-weight: 400;
		color: var(--text);
	}
	.list {
		max-height: 26rem;
		overflow: auto;
		border-block: 1px solid var(--border);
	}
	table {
		width: 100%;
	}
	thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--surface);
	}
	tbody tr {
		cursor: pointer;
	}
	tbody tr:hover {
		background: color-mix(in oklab, var(--accent) 6%, transparent);
	}
	tbody tr.on {
		background: color-mix(in oklab, var(--accent) 12%, transparent);
	}
	.sort {
		padding: 0;
		min-height: 0;
		border: 0;
		background: none;
		box-shadow: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.tick {
		width: 2.5rem;
		text-align: center;
	}
	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.perso {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
	.perso label {
		margin: 0;
		font-weight: 600;
		cursor: pointer;
	}
	.tag {
		font-size: 0.75rem;
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: 999px;
		padding: 0 0.4rem;
	}
	.narrow {
		display: none;
	}
	/* Petit écran : spé secondaire et joueur passent sous le nom du perso. */
	@media (max-width: 640px) {
		.wide {
			display: none;
		}
		.narrow {
			display: block;
			margin-top: 0.125rem;
		}
		summary {
			flex-wrap: wrap;
		}
		summary .small {
			margin-left: 0;
			flex-basis: 100%;
		}
	}
	.tag.taken {
		color: var(--accent-ink);
		border-color: color-mix(in oklab, var(--accent) 45%, var(--border));
		white-space: nowrap;
	}
	.perso {
		flex-wrap: wrap;
	}
	.empty {
		padding: 0 1.25rem 1rem;
		margin: 0;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.75rem;
		padding: 0.875rem 1.25rem;
	}
	.foot .small {
		margin-right: auto;
	}
</style>
