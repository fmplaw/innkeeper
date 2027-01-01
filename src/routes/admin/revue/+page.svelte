<script lang="ts">
	import { enhance } from '$app/forms';
	import { ACTIVITY_COLORS, ACTIVITY_LABELS, sinceLabel, type PauseKind } from '$lib/activity';
	import PauseForm from '$lib/components/PauseForm.svelte';
	import { keepValues } from '$lib/forms';
	import { classColor, className } from '$lib/labels';
	import type { ReviewCharacter, ReviewPerson } from '$lib/server/review';

	let { data, form } = $props();
	const cfg = $derived(data.config);
	const r = $derived(data.review);
	const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
	const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

	const KIND_LABELS = { member: 'Membre suivi', retired: 'Mise à l’écart', ignored: 'À ignorer' } as const;
	const retiredRanks = $derived(r.ranks.filter((k) => k.kind === 'retired').map((k) => `« ${k.name} »`));
	const toRetiredRank = $derived(retiredRanks.length ? `le passer au rang ${retiredRanks.join(' ou ')}` : 'le passer à un rang de mise à l’écart');

	const sections = $derived([
		{ id: 'partis-en-jeu', label: 'Partis, encore dans la guilde en jeu', n: r.leftInGame.length },
		{ id: 'partis-discord', label: 'Partis, encore membres sur Discord', n: r.leftOnDiscord.length },
		{ id: 'inactifs', label: 'Inactifs sans statut', n: r.inactive.length },
		{ id: 'rang-ecart', label: 'Mis à l’écart en jeu, sans statut', n: r.retiredWithoutStatus.length },
		{ id: 'morts-classes', label: 'Morts au combat, encore classés en jeu', n: r.goneStillRanked.length }
	]);
	const todo = $derived(sections.reduce((n, s) => n + s.n, 0));

	let copied = $state(false);
	async function copyMentions() {
		await navigator.clipboard.writeText((r.withoutAccount ?? []).map((m) => `<@${m.id}>`).join(' '));
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<h1>Revue de la guilde</h1>
<p class="muted intro">
	Les trois sources côte à côte : le registre de la guilde en jeu, les comptes du site et les rôles Discord. Seuls les joueurs qui demandent une décision apparaissent ;
	rien n'est changé tout seul.
</p>
<p class="muted small sources">
	{#if r.rosterAt}Registre en jeu du {when.format(r.rosterAt)}{:else}Aucun registre de la guilde pour l'instant : configure Battle.net ou envoie un export dans <a href="/admin/import">Import du jeu</a>{/if}
	· rôles Discord {r.liveRoles ? 'relus à l’instant par le bot' : 'd’après les dernières connexions au site'}
	· inactif = plus de {r.thresholds.quietDays} jours sans connexion en jeu (<a href="/admin#seuils">seuils</a>)
</p>

{#if form?.error}<p class="notice bad">{form.error}</p>{/if}
{#if form?.stripped}<p class="notice ok">{form.stripped} : {form.discord}</p>{/if}
{#if form?.ranksSaved}<p class="notice ok">Sens des rangs enregistré.</p>{/if}

<nav class="summary" aria-label="À traiter">
	{#each sections as s (s.id)}
		<a class="chip-link" class:zero={!s.n} href="#{s.id}"><span class="num n">{s.n}</span> {s.label}</a>
	{/each}
</nav>
{#if !todo}<p class="notice ok">Rien à traiter : le site, le jeu et Discord sont d'accord.</p>{/if}

{#snippet character(c: ReviewCharacter)}
	<li>
		<span class="dot" style:--c={classColor(cfg, c.class)}></span>{c.name}{c.surname ? ` ${c.surname}` : ''}
		<span class="muted">{className(cfg, c.class)} niv. {c.level}{c.isMain ? ' · main' : ''}</span>
		{#if c.rank}<span class="tag rank {c.rankKind}">{c.rank}</span>{/if}
		{#if c.lastOnlineAt}<span class="muted small" title={day.format(c.lastOnlineAt)}>vu il y a {sinceLabel(c.lastOnlineAt)}</span>{/if}
	</li>
{/snippet}

{#snippet person(p: ReviewPerson, action?: import('svelte').Snippet)}
	<li class="card person">
		<div class="who">
			{#if p.avatar}<img src={p.avatar} alt="" loading="lazy" />{:else}<span class="initial" aria-hidden="true">{p.name[0]?.toUpperCase()}</span>{/if}
			<div class="grow">
				<a href="/joueurs/{p.id}"><strong>{p.name}</strong></a>
				{#if p.officer}<span class="tag">officier</span>{/if}
				<dl class="sources-row">
					<div>
						<dt>Site</dt>
						<dd>
							{#if p.leftAt}{p.archived ? 'Archivé' : 'Ancien membre'} le {day.format(p.leftAt)}
							{:else}<span class="dot" style:--c={ACTIVITY_COLORS[p.status]}></span>{ACTIVITY_LABELS[p.status]}{#if p.pause && p.pause.kind !== 'pause'} depuis le {day.format(p.pause.since)}{/if}{/if}
						</dd>
					</div>
					<div>
						<dt>Discord</dt>
						<dd>{#if !p.onDiscord}Plus sur le serveur{:else if p.memberRoles.length}{p.memberRoles.join(', ')}{:else}Sur le serveur, sans rôle de membre{/if}</dd>
					</div>
					<div>
						<dt>En jeu</dt>
						<dd>{#if p.lastInGame}dernière connexion il y a {sinceLabel(p.lastInGame)}{:else}aucune connexion connue{/if}</dd>
					</div>
				</dl>
				{#if p.inGame.length}<ul class="chars">{#each p.inGame as c (c.id)}{@render character(c)}{/each}</ul>{/if}
			</div>
		</div>
		{#if action}<div class="action">{@render action()}</div>{/if}
	</li>
{/snippet}

{#snippet status(p: ReviewPerson, suggest: PauseKind)}
	<details>
		<summary class="small">Poser un statut sur le site</summary>
		<PauseForm pause={p.pause} userId={p.id} {suggest} />
	</details>
{/snippet}

<section id="partis-en-jeu">
	<h2>Partis ou archivés, encore dans la guilde en jeu <span class="muted">({r.leftInGame.length})</span></h2>
	<p class="muted small intro">Ils n'ont plus accès au site, mais un de leurs persos est encore dans le registre avec un rang de membre. À faire en jeu : {toRetiredRank}, ou le renvoyer de la guilde.</p>
	{#if r.leftInGame.length}
		<ul class="list">{#each r.leftInGame as p (p.id)}{@render person(p)}{/each}</ul>
	{:else}<p class="muted small">Personne.</p>{/if}
</section>

<section id="partis-discord">
	<h2>Partis ou archivés, encore membres sur Discord <span class="muted">({r.leftOnDiscord.length})</span></h2>
	<p class="muted small intro">
		Ils portent encore un rôle de membre ou le rôle d'arrivée.
		{#if data.botReady}« Retirer ses rôles » les fait retirer par le bot{data.demoteFormer ? ' (un ancien membre reçoit le rôle des anciens membres)' : ''}.{:else}Sans le bot, retire-les directement sur Discord.{/if}
	</p>
	{#if r.leftOnDiscord.length}
		<ul class="list">
			{#each r.leftOnDiscord as p (p.id)}
				{#snippet strip()}
					{#if data.botReady}
						<form method="POST" action="?/stripRoles" use:enhance={keepValues}>
							<input type="hidden" name="userId" value={p.id} />
							<button class="secondary small">Retirer ses rôles</button>
						</form>
					{/if}
				{/snippet}
				{@render person(p, strip)}
			{/each}
		</ul>
	{:else}<p class="muted small">Personne.</p>{/if}
</section>

<section id="inactifs">
	<h2>Inactifs sans statut <span class="muted">({r.inactive.length})</span></h2>
	<p class="muted small intro">
		Plus de {r.thresholds.quietDays} jours sans connexion en jeu, et aucun statut posé. À décider : en pause, absent, mort au combat, ou l'archiver depuis
		<a href="/admin">Joueurs</a>. Du plus ancien au plus récent.
	</p>
	{#if r.inactive.length}
		<ul class="list">
			{#each r.inactive as p (p.id)}
				{#snippet act()}{@render status(p, 'absent')}{/snippet}
				{@render person(p, act)}
			{/each}
		</ul>
	{:else}<p class="muted small">Personne.</p>{/if}
</section>

<section id="rang-ecart">
	<h2>Mis à l'écart en jeu, sans statut sur le site <span class="muted">({r.retiredWithoutStatus.length})</span></h2>
	<p class="muted small intro">Leurs persos suivis ont tous un rang de mise à l'écart en jeu, mais le site les compte encore comme des membres ordinaires. Pose « Absent » ou « Mort au combat », ou archive le compte.</p>
	{#if r.retiredWithoutStatus.length}
		<ul class="list">
			{#each r.retiredWithoutStatus as p (p.id)}
				{#snippet act()}{@render status(p, 'gone')}{/snippet}
				{@render person(p, act)}
			{/each}
		</ul>
	{:else}<p class="muted small">Personne.</p>{/if}
</section>

<section id="morts-classes">
	<h2>Morts au combat, encore classés en jeu <span class="muted">({r.goneStillRanked.length})</span></h2>
	<p class="muted small intro">« Mort au combat » sur le site, mais un de leurs persos a encore un rang de membre. À faire en jeu : {toRetiredRank}. S'il est revenu, retire plutôt le statut.</p>
	{#if r.goneStillRanked.length}
		<ul class="list">
			{#each r.goneStillRanked as p (p.id)}
				{#snippet act()}{@render status(p, 'gone')}{/snippet}
				{@render person(p, act)}
			{/each}
		</ul>
	{:else}<p class="muted small">Personne.</p>{/if}
</section>

<h2>Sans compte sur le site</h2>
<div class="pair">
	<div class="card">
		<h3>Dans la guilde en jeu, sans fiche <span class="muted">({r.withoutSheet.length})</span></h3>
		<p class="muted small">Rangs de membre seulement (ni banque, ni rerolls, ni mise à l'écart). Rapprochements possibles dans <a href="/admin/import">Import du jeu</a>.</p>
		{#if r.withoutSheet.length}
			<div class="table-wrap">
				<table>
					<thead><tr><th scope="col">Perso</th><th scope="col">Niv.</th><th scope="col">Rang</th></tr></thead>
					<tbody>
						{#each r.withoutSheet as m (m.name)}
							<tr><td>{m.name}{m.class ? ` · ${m.class}` : ''}</td><td class="num">{m.level}</td><td>{m.rank ?? '·'}</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}<p class="muted small">Aucun.</p>{/if}
	</div>
	<div class="card">
		<h3>Sur Discord avec des droits, sans compte {#if r.withoutAccount}<span class="muted">({r.withoutAccount.length})</span>{/if}</h3>
		{#if !r.withoutAccount}
			<p class="muted small">Le bot est nécessaire pour lire la liste des membres du serveur.</p>
		{:else if r.withoutAccount.length}
			<p class="muted small">Ils ont accès au site mais ne s'y sont jamais connectés.</p>
			<ul class="plain">
				{#each r.withoutAccount as m (m.id)}<li>{m.name} <span class="muted small">{m.topRole ?? ''}</span></li>{/each}
			</ul>
			<button type="button" class="secondary small" onclick={copyMentions}>{copied ? 'Mentions copiées ✔' : 'Copier les mentions'}</button>
		{:else}<p class="muted small">Aucun : tout le monde s'est connecté.</p>{/if}
	</div>
</div>

<h2 id="rangs">Sens des rangs en jeu</h2>
<p class="muted small intro">
	Ce que veut dire chaque rang pour la revue. <strong>Membre suivi</strong> : un joueur de la guilde. <strong>Mise à l'écart</strong> : le rang où vous rangez les
	joueurs partis ou qui ont arrêté (ancien, mort au combat…). <strong>À ignorer</strong> : banque, rerolls, tout ce qui ne dit rien du joueur. Un nouveau rang créé en jeu
	apparaît ici après la synchronisation suivante, en « Membre suivi ».
</p>
{#if r.ranks.length}
	<form method="POST" action="?/ranks" use:enhance={keepValues} class="card ranks">
		<table>
			<thead><tr><th scope="col">Rang</th><th scope="col">Persos</th><th scope="col">Sens</th></tr></thead>
			<tbody>
				{#each r.ranks as k, i (k.name)}
					<tr>
						<td><label for="rank-{i}">{k.name}</label></td>
						<td class="num">{k.count}</td>
						<td>
							<select id="rank-{i}" name="rank:{k.name}" value={k.kind}>
								{#each Object.entries(KIND_LABELS) as [v, label] (v)}<option value={v}>{label}</option>{/each}
							</select>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<button class="secondary">Enregistrer</button>
	</form>
{:else}
	<p class="muted small">Aucun rang connu pour l'instant.</p>
{/if}

<style>
	.intro {
		max-width: 75ch;
	}
	.sources {
		margin-top: -0.25rem;
	}
	h2 {
		font-size: 1.1rem;
		margin: 1.75rem 0 0.5rem;
	}
	h3 {
		font-size: 1rem;
		margin: 0 0 0.25rem;
	}
	section {
		scroll-margin-top: 5rem;
	}
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 1rem 0;
	}
	.chip-link {
		display: inline-flex;
		align-items: baseline;
		gap: 0.4rem;
		padding: 0.35rem 0.75rem;
		border: 1px solid var(--gold);
		border-radius: 999px;
		color: var(--text);
		text-decoration: none;
		font-size: 0.9rem;
	}
	.chip-link .n {
		font-weight: 700;
		color: var(--gold);
	}
	.chip-link.zero {
		border-color: var(--border);
		color: var(--muted);
	}
	.chip-link.zero .n {
		color: var(--muted);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.6rem;
	}
	.person {
		display: grid;
		gap: 0.5rem;
	}
	.who {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
	}
	.grow {
		min-width: 0;
		flex: 1;
	}
	.who a {
		color: var(--text);
		text-decoration: none;
	}
	.who img,
	.initial {
		width: 36px;
		height: 36px;
		border-radius: 50%;
		flex-shrink: 0;
	}
	.initial {
		display: grid;
		place-items: center;
		background: var(--tint);
		color: var(--accent-ink);
		font-weight: 700;
	}
	.sources-row {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0.25rem 1rem;
		margin: 0.35rem 0 0;
		font-size: 0.9rem;
	}
	.sources-row dt {
		color: var(--muted);
		font-size: 0.8rem;
	}
	.sources-row dd {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex-wrap: wrap;
	}
	.chars {
		list-style: none;
		margin: 0.4rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.2rem;
		font-size: 0.9rem;
	}
	.chars li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
	}
	.rank.retired {
		border-color: var(--muted);
		color: var(--muted);
	}
	.rank.member {
		border-color: var(--gold);
		color: var(--gold);
	}
	.action {
		padding-left: calc(36px + 0.75rem);
	}
	.action summary {
		cursor: pointer;
		margin-bottom: 0.5rem;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
		gap: 0.75rem;
		align-items: start;
	}
	.table-wrap {
		overflow-x: auto;
		max-height: 24rem;
	}
	.plain {
		list-style: none;
		padding: 0;
		margin: 0 0 0.5rem;
		display: grid;
		gap: 0.15rem;
	}
	.ranks {
		display: grid;
		gap: 0.75rem;
		justify-items: start;
		max-width: 32rem;
	}
	.ranks table {
		width: 100%;
	}
	.ranks select {
		width: auto;
	}
	@media (max-width: 640px) {
		.action {
			padding-left: 0;
		}
	}
</style>
