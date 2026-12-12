import { error, fail, redirect } from '@sveltejs/kit';
import { audit } from '$lib/server/audit';
import { requireOfficer, requireUser, requireViewer } from '$lib/server/guards';
import {
	canSeeResults,
	deletePoll,
	getPoll,
	getResponse,
	isOpen,
	listResponses,
	nonRespondents,
	parsePollForm,
	responseCount,
	saveResponse,
	setClosed,
	tally,
	updatePoll,
	withdrawResponse
} from '$lib/server/polls';
import { getGuild } from '$lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

const timezone = () => getGuild()?.timezone ?? 'Europe/Paris';
const isOfficer = (locals: App.Locals) => Boolean(locals.admin || locals.user?.permission === 'officer');

function pollOr404(id: string) {
	const poll = getPoll(Number(id));
	if (!poll) error(404, 'Sondage introuvable');
	return poll;
}

export const load: PageServerLoad = ({ locals, params, url }) => {
	requireViewer(locals);
	const poll = pollOr404(params.id);
	const officer = isOfficer(locals);
	const mine = locals.user ? (getResponse(poll.id, locals.user.id) ?? null) : null;
	const showResults = canSeeResults(poll, { officer, answered: Boolean(mine) });
	const responses = showResults ? listResponses(poll.id) : [];
	return {
		poll,
		open: isOpen(poll),
		mine: mine && { answers: mine.answers, comment: mine.comment, updatedAt: mine.updatedAt },
		voter: Boolean(locals.user),
		officer,
		results: showResults ? tally(poll, responses) : null,
		responseCount: responseCount(poll.id),
		// Officiers : qui a répondu quoi, et qui n'a pas encore répondu.
		responses: officer ? responses.map(({ userId, name, answers, comment, updatedAt }) => ({ userId, name, answers, comment, updatedAt })) : [],
		missing: officer ? nonRespondents(poll.id) : [],
		timezone: timezone(),
		announceProblem: url.searchParams.get('annonce')
	};
};

/** Officier (ou admin local), puis le sondage visé. */
function managed(locals: App.Locals, id: string) {
	requireOfficer(locals);
	return pollOr404(id);
}

export const actions: Actions = {
	vote: async ({ locals, params, request }) => {
		const user = requireUser(locals);
		const poll = pollOr404(params.id);
		const result = saveResponse(poll, user.id, await request.formData());
		if (result.error) return fail(400, { error: result.error });
		return { done: result.updated ? 'updated' : 'voted' };
	},
	withdraw: async ({ locals, params }) => {
		const user = requireUser(locals);
		const result = withdrawResponse(pollOr404(params.id), user.id);
		if (result.error) return fail(400, { error: result.error });
		return { done: 'withdrawn' };
	},
	edit: async ({ locals, params, request }) => {
		const poll = managed(locals, params.id);
		const form = await request.formData();
		const parsed = parsePollForm(form, { timeZone: timezone(), withQuestions: responseCount(poll.id) === 0 });
		if ('error' in parsed) return fail(400, { error: parsed.error, editing: true });
		const updated = updatePoll(poll, parsed.data);
		audit(locals, 'poll.update', { label: updated.title, url: `/sondages/${poll.id}` });
		return { done: 'edited' };
	},
	close: ({ locals, params }) => {
		const poll = managed(locals, params.id);
		setClosed(poll, true);
		audit(locals, 'poll.close', { label: poll.title, url: `/sondages/${poll.id}` });
		return { done: 'closed' };
	},
	reopen: ({ locals, params }) => {
		const poll = managed(locals, params.id);
		setClosed(poll, false);
		audit(locals, 'poll.reopen', { label: poll.title, url: `/sondages/${poll.id}` });
		return { done: 'reopened' };
	},
	delete: ({ locals, params }) => {
		const poll = managed(locals, params.id);
		const reponses = responseCount(poll.id);
		deletePoll(poll.id);
		audit(locals, 'poll.delete', { label: poll.title }, { reponses });
		redirect(303, '/admin/sondages');
	}
};
