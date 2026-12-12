import { upcomingOutings, withOutingTypes } from '$lib/server/outings';
import { listPolls } from '$lib/server/polls';
import { getGuild } from '$lib/server/settings';
import { publicStats } from '$lib/server/stats';
import type { PageServerLoad } from './$types';

// Accueil public : présentation de la guilde, visible sans connexion.
export const load: PageServerLoad = async ({ locals }) => {
	const guild = getGuild();
	// Membre connecté : la prochaine sortie, en tête de l'accueil. Une panne de Raid-Helper ne bloque pas la page.
	const next = locals.user ? ((await upcomingOutings()).events?.[0] ?? null) : null;
	const nextOuting = next && withOutingTypes([next])[0];
	// Sondage ouvert auquel le membre n'a pas encore répondu : rappelé sous le message d'accueil.
	const pendingPolls = locals.user ? listPolls(locals.user.id).filter((p) => p.open && !p.answered) : [];
	return {
		nextOuting,
		pendingPoll: pendingPolls[0] ? { id: pendingPolls[0].id, title: pendingPolls[0].title, others: pendingPolls.length - 1 } : null,
		timezone: guild?.timezone ?? 'Europe/Paris',
		profile: guild && {
			description: guild.description,
			ambitions: guild.ambitions,
			schedule: guild.schedule,
			recruitment: guild.recruitment,
			discordInvite: guild.discordInvite
		},
		stats: guild?.publicStats ? publicStats() : null
	};
};
