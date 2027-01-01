<script lang="ts">
	// Statut posé à la main : par un officier (userId : pause, absent ou mort au combat), ou par le
	// joueur lui-même (sans userId : pause seulement).
	import { enhance } from '$app/forms';
	import { PAUSE_KINDS, pauseLabel, type Pause, type PauseKind } from '$lib/activity';
	import { keepValues } from '$lib/forms';

	let { pause, userId, suggest = 'pause' }: { pause: Pause | null; userId?: string; /** Statut proposé quand aucun n'est posé. */ suggest?: PauseKind } = $props();
	const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
	const isoDate = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
	const uid = $props.id();
	// svelte-ignore state_referenced_locally
	let kind = $state<PauseKind>(pause?.kind ?? suggest);
	const HINTS: Record<PauseKind, string> = {
		pause: 'Vacances, examens…',
		absent: 'Plus de nouvelles depuis…',
		gone: 'A arrêté le jeu, a prévenu…'
	};
</script>

{#if pause}
	<p class="state">
		{pauseLabel(pause.kind)} depuis le {dateFormat.format(pause.since)}{pause.kind === 'pause' ? (pause.until ? `, jusqu'au ${dateFormat.format(pause.until)}` : ', sans date de retour') : ''}.
	</p>
{/if}
<div class="forms">
	<form method="POST" action="?/pause" use:enhance={keepValues}>
		{#if userId}
			<input type="hidden" name="userId" value={userId} />
			<label for="{uid}-kind">Statut
				<select id="{uid}-kind" name="kind" bind:value={kind}>
					{#each PAUSE_KINDS as k (k)}<option value={k}>{pauseLabel(k)}</option>{/each}
				</select>
			</label>
		{/if}
		{#if kind === 'pause'}
			<label>Jusqu'au (facultatif) <input type="date" name="until" value={pause?.until ? isoDate(pause.until) : ''} /></label>
		{/if}
		<label>Note (facultative) <input name="note" maxlength="300" placeholder={HINTS[kind]} value={pause?.note ?? ''} /></label>
		<button class="secondary">{userId ? (pause ? 'Modifier le statut' : 'Poser le statut') : pause ? 'Modifier la pause' : 'Mettre en pause'}</button>
	</form>
	{#if pause}
		<form method="POST" action="?/resume" use:enhance={keepValues}>
			{#if userId}<input type="hidden" name="userId" value={userId} />{/if}
			<button class="secondary">{userId ? 'Retirer le statut' : pause.kind === 'pause' ? 'Terminer la pause' : 'Je suis de retour'}</button>
		</form>
	{/if}
</div>
{#if userId && kind !== 'pause'}
	<p class="muted small hint">Pas de date de retour : le statut reste jusqu'à ce qu'un officier le retire, même si ses persos sont encore dans le registre de la guilde. Le tableau signale quand il est revu en jeu.</p>
{/if}

<style>
	.state {
		margin: 0 0 0.5rem;
	}
	.forms,
	form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.5rem;
	}
	label {
		margin: 0;
	}
	label input,
	label select {
		display: block;
		width: auto;
		max-width: 100%;
		margin-top: 0.25rem;
	}
	.hint {
		margin: 0.5rem 0 0;
	}
</style>
