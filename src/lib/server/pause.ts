import { fail, type RequestEvent } from '@sveltejs/kit';
import { and, eq, isNull } from 'drizzle-orm';
import { isPauseKind, pauseLabel, type PauseKind } from '$lib/activity';
import { audit } from './audit';
import { db, schema } from './db';
import { requireOfficer } from './guards';
import { zonedToUnix } from './outings';
import { getGuild } from './settings';

const { users } = schema;
const MAX_NOTE = 300;

type PauseInput = { kind: PauseKind; until: Date | null; note: string | null };

/**
 * Lit le statut, « jusqu'au » (facultatif, jour compris dans le fuseau de la guilde, pour une
 * pause seulement) et la note. Seul un officier pose « absent » ou « mort au combat » (`officer`).
 */
export function parsePause(form: FormData, now = Date.now(), officer = false): PauseInput | { error: string } {
	const asked = String(form.get('kind') ?? 'pause') || 'pause';
	if (!isPauseKind(asked) || (asked !== 'pause' && !officer)) return { error: 'Statut inconnu.' };
	const raw = asked === 'pause' ? String(form.get('until') ?? '') : '';
	let until: Date | null = null;
	if (raw) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) return { error: 'Date de retour invalide.' };
		until = new Date(zonedToUnix(raw, '23:59', getGuild()?.timezone ?? 'Europe/Paris') * 1000);
		if (until.getTime() <= now) return { error: 'La date de retour est déjà passée.' };
	}
	const note = String(form.get('note') ?? '').trim();
	if (note.length > MAX_NOTE) return { error: `Note : ${MAX_NOTE} caractères au plus.` };
	return { kind: asked, until, note: note || null };
}

/**
 * Pose un statut, ou le modifie : la date de début est gardée si le statut en cours est le même
 * (une pause prolongée), elle repart d'aujourd'hui sinon. Sans `kind`, c'est une pause.
 */
export function setPause(userId: string, pause: { kind?: PauseKind; until: Date | null; note: string | null }, now = new Date()) {
	const kind = pause.kind ?? 'pause';
	const user = db().select({ since: users.pausedAt, until: users.pausedUntil, kind: users.pauseKind }).from(users).where(eq(users.discordId, userId)).get();
	const running = user?.since && (!user.until || user.until > now) && (user.kind ?? 'pause') === kind;
	db()
		.update(users)
		.set({ pausedAt: running ? user.since : now, pausedUntil: kind === 'pause' ? pause.until : null, pauseNote: pause.note, pauseKind: kind === 'pause' ? null : kind })
		.where(eq(users.discordId, userId))
		.run();
}

export const endPause = (userId: string) => db().update(users).set({ pausedAt: null, pausedUntil: null, pauseNote: null, pauseKind: null }).where(eq(users.discordId, userId)).run();

const target = (form: FormData) =>
	db()
		.select({ id: users.discordId, name: users.displayName })
		.from(users)
		.where(and(eq(users.discordId, String(form.get('userId') ?? '')), isNull(users.leftAt)))
		.get();

/** Actions des officiers, communes à Admin → Joueurs et Admin → Progression. */
export const pauseActions = {
	pause: async ({ locals, request }: Pick<RequestEvent, 'locals' | 'request'>) => {
		requireOfficer(locals);
		const form = await request.formData();
		const user = target(form);
		if (!user) return fail(404, { error: 'Joueur introuvable.' });
		const pause = parsePause(form, Date.now(), true);
		if ('error' in pause) return fail(400, { error: pause.error });
		setPause(user.id, pause);
		audit(
			locals,
			'member.pause',
			{ label: user.name, url: `/joueurs/${user.id}` },
			{ statut: pauseLabel(pause.kind), jusquau: pause.until ? String(form.get('until')) : undefined, note: pause.note ?? undefined }
		);
	},
	resume: async ({ locals, request }: Pick<RequestEvent, 'locals' | 'request'>) => {
		requireOfficer(locals);
		const user = target(await request.formData());
		if (!user) return fail(404, { error: 'Joueur introuvable.' });
		endPause(user.id);
		audit(locals, 'member.resume', { label: user.name, url: `/joueurs/${user.id}` });
	}
};
