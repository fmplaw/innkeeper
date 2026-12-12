import { requireViewer } from '$lib/server/guards';
import { listPolls } from '$lib/server/polls';
import { getGuild } from '$lib/server/settings';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	requireViewer(locals);
	const polls = listPolls(locals.user?.id ?? null);
	return {
		open: polls.filter((p) => p.open),
		closed: polls.filter((p) => !p.open),
		officer: Boolean(locals.admin || locals.user?.permission === 'officer'),
		voter: Boolean(locals.user),
		timezone: getGuild()?.timezone ?? 'Europe/Paris'
	};
};
