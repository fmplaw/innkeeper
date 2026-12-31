// Activité d'un joueur, d'après sa dernière connexion en jeu (tous persos confondus).
// Partagé entre serveur et navigateur.

export const ACTIVITY_STATUSES = ['active', 'quiet', 'inactive', 'paused', 'absent', 'gone', 'unknown'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];
/** Statuts posés à la main : ils priment sur la dernière connexion et la présence dans le registre. */
export const MANUAL_STATUSES = ['paused', 'absent', 'gone'] as const satisfies readonly ActivityStatus[];

export const ACTIVITY_LABELS: Record<ActivityStatus, string> = { active: 'Actif', quiet: 'Peu actif', inactive: 'Inactif', paused: 'En pause', absent: 'Absent', gone: 'Mort au combat', unknown: 'Inconnu' };
export const ACTIVITY_PLURALS: Record<ActivityStatus, string> = { active: 'Actifs', quiet: 'Peu actifs', inactive: 'Inactifs', paused: 'En pause', absent: 'Absents', gone: 'Morts au combat', unknown: 'Inconnus' };
export const ACTIVITY_COLORS: Record<ActivityStatus, string> = {
	active: 'var(--good)',
	quiet: 'var(--warn)',
	inactive: 'var(--danger)',
	paused: 'var(--r-ranged)',
	absent: 'var(--r-tank)',
	gone: 'color-mix(in srgb, var(--muted) 80%, var(--bg))',
	unknown: 'color-mix(in srgb, var(--muted) 45%, var(--bg))'
};

/** Actif jusqu'à `activeDays` jours sans connexion, peu actif jusqu'à `quietDays`, inactif au-delà. */
export interface ActivityThresholds {
	activeDays: number;
	quietDays: number;
}

const DAY = 86_400_000;

/**
 * Statut posé à la main. `pause` : absence annoncée, avec date de retour facultative (le joueur
 * peut la poser lui-même). `absent` : plus de nouvelles. `gone` (« mort au combat ») : a arrêté
 * le jeu, on ne l'attend plus. Les deux derniers sont posés par un officier, sans date de retour.
 */
export const PAUSE_KINDS = ['pause', 'absent', 'gone'] as const;
export type PauseKind = (typeof PAUSE_KINDS)[number];
const STATUS_OF: Record<PauseKind, ActivityStatus> = { pause: 'paused', absent: 'absent', gone: 'gone' };
export const pauseLabel = (kind: PauseKind) => ACTIVITY_LABELS[STATUS_OF[kind]];

export interface Pause {
	kind: PauseKind;
	since: Date;
	until: Date | null;
	note: string | null;
}

export const isPauseKind = (v: unknown): v is PauseKind => PAUSE_KINDS.includes(v as PauseKind);

/** Statut en cours ; une pause s'arrête d'elle-même après la date de retour. */
export function currentPause(
	u: { pausedAt: Date | null; pausedUntil: Date | null; pauseNote: string | null; pauseKind?: string | null },
	now = Date.now()
): Pause | null {
	if (!u.pausedAt || (u.pausedUntil && u.pausedUntil.getTime() <= now)) return null;
	return { kind: isPauseKind(u.pauseKind) ? u.pauseKind : 'pause', since: u.pausedAt, until: u.pausedUntil, note: u.pauseNote };
}

/** Absent ou mort au combat, mais revu en jeu depuis : à signaler aux officiers. */
export const seenSincePause = (pause: Pause | null, lastInGame: Date | null) =>
	Boolean(pause && pause.kind !== 'pause' && lastInGame && lastInGame > pause.since);

/** Un statut posé à la main prime sur la dernière connexion. */
export function activityOf(lastInGame: Date | null, t: ActivityThresholds, now = Date.now(), pause: Pause | null = null): ActivityStatus {
	if (pause) return STATUS_OF[pause.kind];
	if (!lastInGame) return 'unknown';
	const days = (now - lastInGame.getTime()) / DAY;
	return days <= t.activeDays ? 'active' : days <= t.quietDays ? 'quiet' : 'inactive';
}

/** Ce que recouvre chaque statut, avec les seuils de la guilde. */
export const activityHint = (status: ActivityStatus, t: ActivityThresholds) =>
	({
		active: `${t.activeDays} j ou moins`,
		quiet: `${t.activeDays + 1} à ${t.quietDays} j`,
		inactive: `plus de ${t.quietDays} j`,
		paused: 'absence annoncée',
		absent: 'plus de nouvelles',
		gone: 'a arrêté le jeu',
		unknown: 'date inconnue'
	})[status];

/** « moins de 24 h », « 1 jour », « 12 jours ». */
export function sinceLabel(date: Date, now = Date.now()) {
	const days = Math.floor((now - date.getTime()) / DAY);
	return days < 1 ? 'moins de 24 h' : `${days} jour${days > 1 ? 's' : ''}`;
}

/** Ancienneté : en jours le premier mois, puis en mois. */
export function seniorityLabel(days: number) {
	return days < 31 ? `${days} jour${days > 1 ? 's' : ''}` : `${Math.floor(days / 30.44)} mois`;
}
