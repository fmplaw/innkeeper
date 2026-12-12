import { requireOfficer } from '$lib/server/guards';
import { listPolls } from '$lib/server/polls';
import { getGuild } from '$lib/server/settings';
import type { PageServerLoad } from './$types';

// Admin → Sondages : création et suivi. Les membres répondent depuis l'accueil (/sondages/<id>).
export const load: PageServerLoad = ({ locals }) => {
	requireOfficer(locals);
	const polls = listPolls(locals.user?.id ?? null);
	return {
		open: polls.filter((p) => p.open),
		closed: polls.filter((p) => !p.open),
		timezone: getGuild()?.timezone ?? 'Europe/Paris'
	};
};
