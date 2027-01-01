import { fail } from '@sveltejs/kit';
import { audit, diff } from '$lib/server/audit';
import { botReady } from '$lib/server/bot';
import { stripFormerRoles } from '$lib/server/departures';
import { requireOfficer } from '$lib/server/guards';
import { pauseActions } from '$lib/server/pause';
import { guildReview } from '$lib/server/review';
import { RANK_KINDS, getRankKinds, getRecruitment, setRankKinds, type RankKind } from '$lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireOfficer(locals);
	return { review: await guildReview({ live: true }), botReady: botReady(), demoteFormer: getRecruitment().demoteFormer };
};

export const actions: Actions = {
	...pauseActions,
	// Ancien membre ou compte archivé encore membre sur Discord : le bot retire ses rôles.
	stripRoles: async ({ locals, request }) => {
		requireOfficer(locals);
		if (!botReady()) return fail(400, { error: 'Le bot n’est pas configuré : retire ses rôles directement sur Discord.' });
		const done = await stripFormerRoles(String((await request.formData()).get('userId') ?? ''), locals);
		if (!done) return fail(404, { error: 'Ancien membre introuvable.' });
		return { stripped: done.user.displayName, discord: done.discord };
	},
	// Sens des rangs en jeu : un champ `rank:<nom>` par rang.
	ranks: async ({ locals, request }) => {
		requireOfficer(locals);
		const form = await request.formData();
		const before = getRankKinds();
		const kinds: Record<string, RankKind> = {};
		for (const [key, value] of form) {
			if (!key.startsWith('rank:') || typeof value !== 'string') continue;
			const name = key.slice(5).trim();
			if (!name || name.length > 64) continue;
			if (!RANK_KINDS.includes(value as RankKind)) return fail(400, { error: `Sens inconnu pour le rang « ${name} ».` });
			// « Membre » est le sens par défaut : inutile de le garder.
			if (value !== 'member') kinds[name] = value as RankKind;
		}
		setRankKinds(kinds);
		const names = [...new Set([...Object.keys(before), ...Object.keys(kinds)])];
		const changes = diff(
			Object.fromEntries(names.map((n) => [n, before[n] ?? 'member'])),
			Object.fromEntries(names.map((n) => [n, kinds[n] ?? 'member'])),
			names
		);
		if (Object.keys(changes).length) audit(locals, 'ranks.update', { label: 'Revue de la guilde', url: '/admin/revue' }, changes);
		return { ranksSaved: true };
	}
};
