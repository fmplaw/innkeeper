import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { asMember, createUser, formData, horde } from '../../test/helpers';
import { actions } from '../../routes/admin/revue/+page.server';
import { createCharacter } from './characters';
import { db, schema } from './db';
import { recordSeenRoles, updateRole } from './permissions';
import { guildReview, reviewCount } from './review';
import { getRankKinds, setGameRoster, setRankKinds } from './settings';

horde();
const MEMBER = '500000000000000011';
recordSeenRoles([MEMBER]);
updateRole(MEMBER, { label: 'Vétéran', permission: 'member' });

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const sheet = (userId: string, name: string, lastOnline: Date) => {
	const c = createCharacter(userId, {
		name,
		surname: 'Test',
		race: 'orc',
		class: 'shaman',
		spec: 'restoration',
		role: 'healer',
		spec2: null,
		role2: null,
		level: 60,
		professions: [],
		recipes: null,
		pve: null,
		pvp: null,
		notes: null,
		isMain: true
	});
	db().update(schema.characters).set({ lastOnlineAt: lastOnline, gameSyncedAt: new Date() }).where(eq(schema.characters.id, c.id)).run();
	return c;
};
const event = (values: Record<string, string>) => ({ locals: asMember('chef', 'officer'), request: new Request('http://x', { method: 'POST', body: formData(values) }) }) as never;

createUser('chef', [MEMBER]);
createUser('actif', [MEMBER]);
sheet('actif', 'Actif', daysAgo(1));
createUser('dormeur', [MEMBER]);
sheet('dormeur', 'Dormeur', daysAgo(60));
createUser('ecarte', [MEMBER]);
sheet('ecarte', 'Ecarte', daysAgo(60));
createUser('mort', [MEMBER], { pausedAt: daysAgo(10), pauseKind: 'gone' });
sheet('mort', 'Mort', daysAgo(40));
createUser('archive', [MEMBER], { archived: true, leftAt: daysAgo(5), leftBy: 'Chef' });
sheet('archive', 'Archive', daysAgo(50));
createUser('range', [], { archived: true, leftAt: daysAgo(5), leftBy: 'Chef' });
sheet('range', 'Range', daysAgo(50));

const member = (name: string, rank: string) => ({ name: `${name} Test`, level: 60, class: 'SHAMAN', rank });
setGameRoster({
	appliedAt: Math.floor(Date.now() / 1000),
	exportedAt: Math.floor(Date.now() / 1000),
	by: 'Battle.net',
	via: 'battlenet',
	roster: [
		member('Actif', 'Vétéran'),
		member('Dormeur', 'Vétéran'),
		member('Ecarte', 'Ancêtre'),
		member('Mort', 'Vétéran'),
		member('Archive', 'Sang-Neuf'),
		member('Range', 'Ancêtre'),
		{ name: 'Coffre Fort', level: 1, class: 'WARRIOR', rank: 'Banque' },
		{ name: 'Nouveau Venu', level: 12, class: 'MAGE', rank: 'Sang-Neuf' }
	]
});
setRankKinds({ Ancêtre: 'retired', Banque: 'ignored' });

const ids = (list: { id: string }[]) => list.map((p) => p.id);

describe('Revue de la guilde', () => {
	it('croise le registre en jeu, le site et Discord, et ne garde que ce qui demande une décision', async () => {
		const r = await guildReview();
		// Archivé, encore Sang-Neuf en jeu et Vétéran sur Discord ; celui passé à « Ancêtre » est déjà traité en jeu.
		expect(ids(r.leftInGame)).toEqual(['archive']);
		expect(ids(r.leftOnDiscord)).toEqual(['archive']);
		expect(r.leftOnDiscord[0].memberRoles).toEqual(['Vétéran']);
		// Inactif sans statut ; le joueur rangé en « Ancêtre » va dans sa propre liste.
		expect(ids(r.inactive)).toEqual(['dormeur']);
		expect(ids(r.retiredWithoutStatus)).toEqual(['ecarte']);
		// « Mort au combat » sur le site, encore Vétéran en jeu.
		expect(ids(r.goneStillRanked)).toEqual(['mort']);
		// Sans fiche : la banque est ignorée.
		expect(r.withoutSheet.map((m) => m.name)).toEqual(['Nouveau Venu']);
		expect(r.withoutAccount).toBeNull();
		expect(r.ranks.find((k) => k.name === 'Ancêtre')).toEqual({ name: 'Ancêtre', kind: 'retired', count: 2 });
		expect(await reviewCount()).toBe(5);
	});

	it('un statut posé sort le joueur de la liste des inactifs', async () => {
		await actions.pause(event({ userId: 'dormeur', kind: 'absent' }));
		expect(ids((await guildReview()).inactive)).toEqual([]);
		await actions.resume(event({ userId: 'dormeur' }));
	});

	it('les officiers règlent le sens des rangs, tracé au journal', async () => {
		expect(await actions.ranks(event({ 'rank:Ancêtre': 'retired', 'rank:Banque': 'ignored', 'rank:Sang-Neuf': 'retired', 'rank:Vétéran': 'member' }))).toEqual({ ranksSaved: true });
		expect(getRankKinds()).toEqual({ Ancêtre: 'retired', Banque: 'ignored', 'Sang-Neuf': 'retired' });
		// Sang-Neuf devenu un rang de mise à l'écart : l'archivé n'est plus à traiter en jeu.
		expect(ids((await guildReview()).leftInGame)).toEqual([]);
		const log = db().select().from(schema.auditLog).all().filter((l) => l.action === 'ranks.update');
		expect(log.at(-1)?.details).toEqual({ 'Sang-Neuf': { avant: 'member', apres: 'retired' } });
		expect(await actions.ranks(event({ 'rank:Vétéran': 'chef' }))).toMatchObject({ status: 400 });
	});

	it('sans bot, pas de retrait de rôles Discord depuis la revue', async () => {
		expect(await actions.stripRoles(event({ userId: 'archive' }))).toMatchObject({ status: 400 });
	});
});
