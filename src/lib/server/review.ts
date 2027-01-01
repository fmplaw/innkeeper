import { activityOf, currentPause, type ActivityStatus, type Pause } from '$lib/activity';
import { botReady, listMembers } from './bot';
import { db, schema } from './db';
import { nameKey, planImport } from './game-import';
import { membersWithoutAccount, type MissingAccount } from './missing-accounts';
import { permissionFor } from './permissions';
import { getActivity, getGameRanks, getGameRoster, getRankKinds, getRecruitment, type RankKind } from './settings';

// Revue de la guilde : croise les trois sources (registre de la guilde en jeu, comptes du site,
// rôles Discord) et ne garde que ce qui demande une décision des officiers. Rien n'est changé
// tout seul : chaque ligne propose l'action qui convient, en jeu ou sur le site.

const { users, characters, discordRoles } = schema;

export interface ReviewCharacter {
	id: number;
	name: string;
	surname: string | null;
	class: string;
	level: number;
	isMain: boolean;
	rank: string | null;
	rankKind: RankKind;
	lastOnlineAt: Date | null;
}

export interface ReviewPerson {
	id: string;
	name: string;
	avatar: string | null;
	/** Sur le serveur Discord, et rôles de membre (permission Membre ou rôle d'arrivée) qu'il y porte. */
	onDiscord: boolean;
	memberRoles: string[];
	/** Statut sur le site. */
	status: ActivityStatus;
	pause: Pause | null;
	archived: boolean;
	leftAt: Date | null;
	lastInGame: Date | null;
	/** Persos présents dans le registre de la guilde en jeu. */
	inGame: ReviewCharacter[];
	/** Autres persos du joueur, absents du registre. */
	others: ReviewCharacter[];
	officer: boolean;
}

export interface GuildReview {
	/** Date du registre de la guilde utilisé ; null avant la première synchronisation. */
	rosterAt: Date | null;
	/** Rôles Discord relus en direct (bot), ou tirés du cache des connexions. */
	liveRoles: boolean;
	thresholds: { activeDays: number; quietDays: number };
	/** Partis ou archivés sur le site, mais encore dans la guilde en jeu (hors rangs de mise à l'écart). */
	leftInGame: ReviewPerson[];
	/** Partis ou archivés, mais encore avec des rôles de membre sur Discord. */
	leftOnDiscord: ReviewPerson[];
	/** Membres sans connexion en jeu depuis le seuil « inactif », sans statut posé. */
	inactive: ReviewPerson[];
	/** Rang de mise à l'écart en jeu, mais aucun statut (absent, mort au combat) sur le site. */
	retiredWithoutStatus: ReviewPerson[];
	/** « Mort au combat » sur le site, mais encore un rang de membre en jeu. */
	goneStillRanked: ReviewPerson[];
	/** Dans la guilde en jeu (rang de membre), sans fiche sur le site. */
	withoutSheet: { name: string; level: number; class: string | null; rank: string | null }[];
	/** Sur Discord avec des droits, sans compte sur le site (bot nécessaire ; null sinon). */
	withoutAccount: MissingAccount[] | null;
	/** Rangs vus en jeu, avec leur sens et le nombre de persos qui les portent. */
	ranks: { name: string; kind: RankKind; count: number }[];
}

/**
 * `live` : relire les rôles et la liste des membres sur Discord par le bot (page de la revue).
 * Sans lui (compteur du menu), seules les données déjà en base servent, sans appel extérieur.
 */
export async function guildReview({ live = false, now = Date.now() }: { live?: boolean; now?: number } = {}): Promise<GuildReview> {
	const roster = getGameRoster();
	const kinds = getRankKinds();
	const kindOf = (rank: string | null): RankKind => (rank ? (kinds[rank] ?? 'member') : 'member');

	// Registre en jeu → fiches, avec la même correspondance que l'import (prénom + nom de famille).
	const plan = roster ? planImport({ format: 1, exportedAt: roster.exportedAt, roster: roster.roster }) : null;
	const byKey = new Map((roster?.roster ?? []).map((m) => [nameKey(m.name), m]));
	const rankOf = new Map<number, string | null>();
	for (const u of plan?.updates ?? []) rankOf.set(u.characterId, byKey.get(nameKey(u.gameName ?? u.name))?.rank ?? null);

	// Rôles Discord : en direct si on le demande et que le bot est là, sinon le cache.
	let live_: Map<string, string[]> | null = null;
	let withoutAccount: MissingAccount[] | null = null;
	if (live && botReady()) {
		const members = await listMembers().catch(() => null);
		if (members) live_ = new Map(members.filter((m) => !m.user.bot).map((m) => [m.user.id, m.roles]));
		withoutAccount = await membersWithoutAccount().catch(() => null);
	}
	const { arrivalRoleId } = getRecruitment();
	const roleRows = db().select().from(discordRoles).all();
	const memberRoleIds = new Set(roleRows.filter((r) => r.permission === 'member' || r.id === arrivalRoleId).map((r) => r.id));
	const roleName = (id: string) => {
		const r = roleRows.find((k) => k.id === id);
		return r?.label ?? r?.name ?? id;
	};

	const thresholds = getActivity();
	const allChars = db().select().from(characters).all();
	const review: GuildReview = {
		rosterAt: roster ? new Date(roster.appliedAt * 1000) : null,
		liveRoles: Boolean(live_),
		thresholds,
		leftInGame: [],
		leftOnDiscord: [],
		inactive: [],
		retiredWithoutStatus: [],
		goneStillRanked: [],
		withoutSheet: (plan?.withoutSheet ?? []).filter((m) => kindOf(m.rank) === 'member'),
		withoutAccount,
		ranks: []
	};

	for (const u of db().select().from(users).all()) {
		const own = allChars.filter((c) => c.userId === u.discordId);
		const view = (c: (typeof own)[number]): ReviewCharacter => {
			const rank = rankOf.get(c.id) ?? null;
			return { id: c.id, name: c.name, surname: c.surname, class: c.class, level: c.level, isMain: c.isMain, rank, rankKind: kindOf(rank), lastOnlineAt: c.lastOnlineAt };
		};
		const inGame = own.filter((c) => rankOf.has(c.id)).map(view);
		const member = !u.leftAt && Boolean(permissionFor(u) || own.length);
		if (!member && !u.leftAt) continue; // candidat, ou compte sans rien

		const roles = live_ ? (live_.get(u.discordId) ?? []) : u.inGuild ? u.roles : [];
		const onDiscord = live_ ? live_.has(u.discordId) : u.inGuild;
		const seen = own.reduce<Date | null>((max, c) => (c.lastOnlineAt && (!max || c.lastOnlineAt > max) ? c.lastOnlineAt : max), null);
		const pause = u.leftAt ? null : currentPause(u, now);
		const person: ReviewPerson = {
			id: u.discordId,
			name: u.displayName,
			avatar: u.avatar,
			onDiscord,
			memberRoles: roles.filter((id) => memberRoleIds.has(id)).map(roleName),
			status: activityOf(seen, thresholds, now, pause),
			pause,
			archived: u.archived,
			leftAt: u.leftAt,
			lastInGame: seen,
			inGame,
			others: own.filter((c) => !rankOf.has(c.id)).map(view),
			officer: u.instanceAdmin || permissionFor({ ...u, leftAt: null }) === 'officer'
		};

		if (u.leftAt) {
			// Un perso passé à un rang de mise à l'écart a déjà été traité en jeu.
			if (inGame.some((c) => c.rankKind !== 'retired')) review.leftInGame.push(person);
			if (person.memberRoles.length) review.leftOnDiscord.push(person);
			continue;
		}
		// Les persos de banque ou de reroll ne disent rien du joueur.
		const followed = inGame.filter((c) => c.rankKind !== 'ignored');
		const retired = followed.length > 0 && followed.every((c) => c.rankKind === 'retired');
		if (retired && person.status !== 'absent' && person.status !== 'gone') review.retiredWithoutStatus.push(person);
		else if (person.status === 'inactive') review.inactive.push(person);
		if (person.status === 'gone' && followed.some((c) => c.rankKind === 'member')) review.goneStillRanked.push(person);
	}

	const byOldest = (a: ReviewPerson, b: ReviewPerson) => (a.lastInGame?.getTime() ?? 0) - (b.lastInGame?.getTime() ?? 0);
	review.inactive.sort(byOldest);
	for (const list of [review.leftInGame, review.leftOnDiscord, review.retiredWithoutStatus, review.goneStillRanked]) list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));

	// Rangs dans l'ordre du jeu quand on le connaît (numéros appris de l'addon), sinon par nom.
	const counts = new Map<string, number>();
	for (const m of roster?.roster ?? []) if (m.rank) counts.set(m.rank, (counts.get(m.rank) ?? 0) + 1);
	for (const name of Object.keys(kinds)) if (!counts.has(name)) counts.set(name, 0);
	const order = new Map(Object.entries(getGameRanks()).map(([i, name]) => [name, Number(i)]));
	review.ranks = [...counts]
		.map(([name, count]) => ({ name, kind: kindOf(name), count }))
		.sort((a, b) => (order.get(a.name) ?? 99) - (order.get(b.name) ?? 99) || a.name.localeCompare(b.name, 'fr'));
	return review;
}

/** Nombre de lignes à traiter, pour le compteur du menu (sans appel à Discord). */
export async function reviewCount(now = Date.now()) {
	const r = await guildReview({ now });
	return r.leftInGame.length + r.leftOnDiscord.length + r.inactive.length + r.retiredWithoutStatus.length + r.goneStillRanked.length;
}
