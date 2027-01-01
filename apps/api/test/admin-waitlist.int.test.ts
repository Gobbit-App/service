import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import {
  adminDeckListSchema,
  adminWaitlistInviteResultSchema,
  adminWaitlistPageSchema,
  meSchema,
  problemSchema,
  type WaitlistKind,
  type WaitlistStatus,
} from '@gobbit/shared';
import {
  users,
  waitlistEntries,
  waitlistEvents,
  type UserRow,
  type WaitlistEntryRow,
} from '@gobbit/db';
import { addMember, createAccountUser, createDeck, type CreateDeckOptions } from '@gobbit/db/test';
import { SESSION_COOKIE } from '../src/lib/cookies';
import { createPruneWaitlist } from '../src/jobs/prune-waitlist';
import { createWaitlistRepo } from '../src/repositories/waitlist.repo';
import { adminTxRepos } from '../src/services/admin-wiring';
import { createWaitlistAdminService } from '../src/services/waitlist-admin.service';
import { createPlatformAdmins, type PlatformAdmin } from '../src/access/platform-admin';
import { captureLogger, expectDecision } from './capture-logger';
import { createApp } from '../src/app';
import {
  json,
  sessionTokenFromSetCookie,
  setupApiTest,
  testEnv,
  tokenFromMail,
  withMainHost,
  PASSED,
} from './helpers';

const ADMIN_EMAIL = 'platform-admin@example.test';
const DAY_MS = 86_400_000;
const APP_URL = 'http://app.test';
const ADMIN2_EMAIL = 'platform-admin-2@example.test';
const ADMIN3_EMAIL = 'platform-admin-3@example.test';
const GHOST_ADMIN_EMAIL = 'ghost-admin@example.test';
const MISSING_ID = '00000000-0000-4000-8000-00000000dead';

let emailSeq = 0;
const nextEmail = () => `admin-wl-${++emailSeq}@example.test`;

describe('admin waitlist (032)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: {
      PLATFORM_ADMINS: ` ${ADMIN_EMAIL.toUpperCase()} , ${ADMIN2_EMAIL}, ${ADMIN3_EMAIL}, ${GHOST_ADMIN_EMAIL}`,
      WAITLIST_INVITE_TTL_DAYS: '5',
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
    },
    logger: capture.logger,
  });
  let admin: UserRow;
  let ipSeq = 0;
  const members: Record<'reader' | 'editor' | 'coOwner', UserRow> = {} as never;

  beforeAll(async () => {
    admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL, firstName: 'Admin' });
    await ctx.sessionFor(admin);
    await ctx.sessionFor(await createAccountUser(ctx.t.db, { email: ADMIN2_EMAIL }));
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    for (const [key, role] of [
      ['reader', 'reader'],
      ['editor', 'editor'],
      ['coOwner', 'owner'],
    ] as const) {
      members[key] = await createAccountUser(ctx.t.db);
      await addMember(ctx.t.db, deck, members[key], role);
      await ctx.sessionFor(members[key]);
    }
  });

  beforeEach(async () => {
    ctx.mailer.clear();
    capture.lines.length = 0;
    // Each test owns its entries; the list assertions read whole statuses.
    await ctx.t.db.delete(waitlistEvents);
    await ctx.t.db.delete(waitlistEntries);
  });

  /** An entry in any status, with the timestamps its CHECKs need. */
  async function seed(
    status: WaitlistStatus,
    over: Partial<typeof waitlistEntries.$inferInsert> = {},
  ): Promise<WaitlistEntryRow> {
    const at = ctx.clock.now();
    const [row] = await ctx.t.db
      .insert(waitlistEntries)
      .values({
        email: nextEmail(),
        kind: 'family',
        source: 'landing',
        status,
        confirmTokenHash: status === 'pending' ? `h-${emailSeq}` : null,
        confirmExpiresAt: status === 'pending' ? new Date(at.getTime() + DAY_MS) : null,
        confirmedAt: status === 'pending' || status === 'removed' ? null : at,
        invitedAt: status === 'invited' ? at : null,
        removedAt: status === 'removed' ? at : null,
        ...over,
      })
      .returning();
    return row;
  }

  const list = (query = '', email = ADMIN_EMAIL) =>
    ctx.app.request(`/admin/waitlist${query}`, { headers: ctx.as(email) });
  const invite = (id: string, body?: Record<string, unknown>, email = ADMIN_EMAIL) =>
    ctx.app.request(`/admin/waitlist/${id}/invite`, {
      method: 'POST',
      headers: ctx.as(email),
      body: body ? JSON.stringify(body) : undefined,
    });
  const click = (token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, {
      headers: { 'x-test-ip': `10.5.0.${++ipSeq}` },
    });
  const failureReason = (res: Response) =>
    new URL(res.headers.get('Location') ?? '', APP_URL).searchParams.get('reason');
  const landing = (res: Response) => res.headers.get('Location');
  const tokenOf = () => tokenFromMail(ctx.mailer);
  const communal = (opts: CreateDeckOptions = {}) =>
    createDeck(ctx.t.db, ctx.world.owner, { kind: 'communal', ...opts });
  const deckInvites = async (deckId: string, email: string) =>
    (
      await ctx.t.pool.query('SELECT * FROM deck_invites WHERE deck_id = $1 AND email = $2', [
        deckId,
        email,
      ])
    ).rows;
  const acceptedOn = async (deckId: string, email: string) =>
    (
      await ctx.t.pool.query(
        'SELECT m.* FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.deck_id = $1 AND u.email = $2 AND m.accepted_at IS NOT NULL',
        [deckId, email],
      )
    ).rows;
  const remove = (id: string, email = ADMIN_EMAIL) =>
    ctx.app.request(`/admin/waitlist/${id}`, { method: 'DELETE', headers: ctx.as(email) });
  const entry = async (id: string) =>
    (await ctx.t.db.select().from(waitlistEntries).where(eq(waitlistEntries.id, id)))[0];
  const events = async (id: string) =>
    ctx.t.db
      .select({ action: waitlistEvents.action, actorId: waitlistEvents.actorId })
      .from(waitlistEvents)
      .where(eq(waitlistEvents.entryId, id))
      .orderBy(asc(waitlistEvents.createdAt));
  const userRow = async (email: string) =>
    (
      await ctx.t.pool.query(
        'SELECT id, registered_via, registered_by FROM users WHERE email = $1',
        [email],
      )
    ).rows as { id: string; registered_via: string; registered_by: string | null }[];

  describe('who may see it (D234)', () => {
    it('GET /me says whether the caller is a platform admin', async () => {
      const mine = meSchema.parse(
        await json(await ctx.app.request('/me', { headers: ctx.as(ADMIN_EMAIL) })),
      );
      expect(mine.isPlatformAdmin).toBe(true);
      const owner = meSchema.parse(await json(await ctx.app.request('/me', { headers: ctx.as() })));
      expect(owner.isPlatformAdmin).toBe(false);
    });

    it('signed out → 401 on every admin route', async () => {
      const e = await seed('confirmed');
      for (const [method, path] of [
        ['GET', '/admin/waitlist'],
        ['POST', `/admin/waitlist/${e.id}/invite`],
        ['DELETE', `/admin/waitlist/${e.id}`],
      ]) {
        expect((await ctx.app.request(path, { method, headers: ctx.anon() })).status).toBe(401);
      }
      await capture.flush();
      expectDecision(capture.lines, 'admin.denied', { outcome: 'denied', reason: 'signed_out' });
    });

    it('deck roles do not count: reader, editor, owner and co-owner get the unknown-route 404', async () => {
      const e = await seed('confirmed');
      const unknown = await json(await ctx.app.request('/no-such-route', { headers: ctx.as() }));
      const callers = [
        members.reader.email,
        members.editor.email,
        members.coOwner.email,
        ctx.world.owner.email,
      ];
      for (const email of callers) {
        for (const res of [
          await list('?limit=999', email),
          await invite(e.id, undefined, email),
          await remove(e.id, email),
        ]) {
          expect(res.status).toBe(404);
          expect(await json(res)).toEqual(unknown);
        }
      }
      expect((await entry(e.id)).status).toBe('confirmed');
      await capture.flush();
      const denied = capture.lines.filter((l) => l.event === 'admin.denied');
      expect(denied).toHaveLength(callers.length * 3);
      expect(denied.map((l) => l.route)).toContain(`POST /admin/waitlist/{id}/invite`);
      expect(JSON.stringify(denied)).not.toContain(e.id);
      expect(JSON.stringify(denied)).not.toContain('@example.test');
    });
  });

  describe('list', () => {
    it('defaults to confirmed, oldest-confirmed first, pages by keyset, counts follow the kind', async () => {
      const t0 = ctx.clock.now().getTime();
      const confirmed = [];
      for (let i = 0; i < 3; i++) {
        confirmed.push(await seed('confirmed', { confirmedAt: new Date(t0 - (3 - i) * 60_000) }));
      }
      await seed('confirmed', { kind: 'community', confirmedAt: new Date(t0) });
      await seed('pending');
      await seed('removed');

      const first = adminWaitlistPageSchema.parse(await json(await list('?kind=family&limit=2')));
      expect(first.items.map((i) => i.id)).toEqual([confirmed[0].id, confirmed[1].id]);
      expect(first.counts).toEqual({
        pending: 1,
        confirmed: 3,
        invited: 0,
        removed: 1,
        registered: 0,
      });
      expect(first.items[0]).not.toHaveProperty('confirmTokenHash');
      const next = adminWaitlistPageSchema.parse(
        await json(await list(`?kind=family&limit=2&cursor=${first.nextCursor}`)),
      );
      expect(next.items.map((i) => i.id)).toEqual([confirmed[2].id]);
      expect(next.nextCursor).toBeNull();

      const all = adminWaitlistPageSchema.parse(await json(await list()));
      expect(all.items).toHaveLength(4);
      expect(all.counts.confirmed).toBe(4);
      const pending = adminWaitlistPageSchema.parse(await json(await list('?status=pending')));
      expect(pending.items.map((i) => i.status)).toEqual(['pending']);

      await capture.flush();
      const line = expectDecision(capture.lines, 'waitlist.admin_list', { outcome: 'listed' });
      expect(line).toMatchObject({ actorId: admin.id, status: 'pending', returned: 1 });
      expect(
        JSON.stringify(capture.lines.filter((l) => l.event === 'waitlist.admin_list')),
      ).not.toContain('@example.test');
    });

    it('limit over the max and a bad cursor are 400', async () => {
      expect((await list('?limit=101')).status).toBe(400);
      expect((await list('?cursor=nope')).status).toBe(400);
    });
  });

  describe('invite', () => {
    it('a deleted inviter is no name on the list, never a fallback', async () => {
      const gone = await createAccountUser(ctx.t.db);
      const e = await seed('invited', { invitedBy: gone.id, invitedAt: ctx.clock.now() });
      await ctx.t.db.delete(users).where(eq(users.id, gone.id));
      const body = await json(await list('?status=invited'));
      const row = body.items.find((x: { id: string }) => x.id === e.id);
      expect(row.invitedBy).toBeNull();
    });

    it('confirmed → invited with no account, a mailed sign-in link and a personal-deck landing (FR-002)', async () => {
      const e = await seed('confirmed', { kind: 'community' as WaitlistKind });
      const res = await invite(e.id);
      expect(res.status).toBe(201);
      const body = adminWaitlistInviteResultSchema.parse(await json(res));
      expect(body).toMatchObject({ mailSent: true, deckSkipped: null });
      expect(body.entry).toMatchObject({
        status: 'invited',
        invitedBy: { id: admin.id, displayName: 'Admin' },
        deck: null,
      });
      expect(body.entry.inviteMailedAt).not.toBeNull();

      expect(await userRow(e.email)).toHaveLength(0);
      const row = await entry(e.id);
      expect(row).toMatchObject({ status: 'invited', invitedBy: admin.id, userId: null });
      const ttl = row.inviteExpiresAt!.getTime() - ctx.clock.now().getTime();
      expect(ttl).toBeGreaterThan(5 * DAY_MS - 60_000);
      expect(ttl).toBeLessThanOrEqual(5 * DAY_MS);
      expect(row.inviteMailedAt).toBeInstanceOf(Date);
      expect(row.registeredAt).toBeNull();
      expect(await events(e.id)).toEqual([{ action: 'invited', actorId: admin.id }]);

      const [link] = (
        await ctx.t.pool.query(
          'SELECT purpose, waitlist_entry_id, expires_at FROM magic_links WHERE email = $1',
          [e.email],
        )
      ).rows;
      expect(link.purpose).toBe('sign_in');
      expect(link.waitlist_entry_id).toBe(e.id);
      expect(link.expires_at.getTime() - ctx.clock.now().getTime()).toBeLessThanOrEqual(5 * DAY_MS);

      const mail = ctx.mailer.last()!;
      expect(mail.to).toBe(e.email);
      expect(mail.subject).toBe("You're in — welcome to Gobbit");
      const callback = await click(tokenFromMail(ctx.mailer));
      const session = sessionTokenFromSetCookie(callback);
      expect(session).toBeTruthy();
      const me = meSchema.parse(
        await json(
          await ctx.app.request('/me', { headers: { Cookie: `${SESSION_COOKIE}=${session}` } }),
        ),
      );
      expect(me.decks).toHaveLength(1);
      expect(me.decks[0]).toMatchObject({ kind: 'personal', role: 'owner' });
      expect(landing(callback)).toBe(`${APP_URL}/d/${me.decks[0].slug}`);

      await capture.flush();
      expect(expectDecision(capture.lines, 'waitlist.admin', { outcome: 'invited' })).toMatchObject(
        { actorId: admin.id, entryId: e.id, mailSent: true },
      );
      expectDecision(capture.lines, 'waitlist.mail', { outcome: 'sent' });
      expect(
        JSON.stringify(capture.lines.filter((l) => String(l.event).startsWith('waitlist.'))),
      ).not.toContain(e.email);
    });

    it('a communal deck and reader write a deck invite from the admin, who need not be a member', async () => {
      const deck = await communal();
      const e = await seed('confirmed');
      const res = await invite(e.id, { deckId: deck.id, role: 'reader' });
      expect(res.status).toBe(201);
      const body = adminWaitlistInviteResultSchema.parse(await json(res));
      expect(body.deckSkipped).toBeNull();
      expect(body.entry).toMatchObject({
        deck: { id: deck.id, name: deck.name },
        role: 'reader',
      });
      expect(await userRow(e.email)).toHaveLength(0);
      const [di] = await deckInvites(deck.id, e.email);
      expect(di).toMatchObject({ invited_by: admin.id, role: 'reader' });
      expect(di.expires_at.getTime()).toBe((await entry(e.id)).inviteExpiresAt!.getTime());
      expect((await entry(e.id)).deckInviteId).toBe(di.id);
      await capture.flush();
      expect(expectDecision(capture.lines, 'waitlist.admin', { outcome: 'invited' })).toMatchObject(
        { deckId: deck.id, role: 'reader' },
      );
    });

    it('the ride-along shows as a pending invite from the admin; an owner cancel sends the mail to the personal deck', async () => {
      const deck = await communal();
      const e = await seed('confirmed');
      await invite(e.id, { deckId: deck.id, role: 'editor' });
      const members = await json(
        await ctx.app.request(`/decks/${deck.id}/members`, { headers: ctx.as() }),
      );
      const pending = members.data.find((m: { inviteId?: string | null }) => m.inviteId);
      expect(pending).toMatchObject({
        role: 'editor',
        acceptedAt: null,
        inviteId: expect.any(String),
      });
      expect(pending.invitedBy).toBeTruthy();

      const del = await ctx.app.request(`/decks/${deck.id}/invites/${pending.inviteId}`, {
        method: 'DELETE',
        headers: ctx.as(),
      });
      expect(del.status).toBe(204);
      const cb = await click(tokenFromMail(ctx.mailer));
      expect(landing(cb)).not.toContain(`/d/${deck.slug}`);
      expect(await acceptedOn(deck.id, e.email)).toHaveLength(0);
      expect(await userRow(e.email)).toHaveLength(1);
    });

    it('an existing account gets the mail but no membership or deck invite (account_exists, D532)', async () => {
      const deck = await communal();
      const existing = await createAccountUser(ctx.t.db, { email: nextEmail() });
      const e = await seed('confirmed', { email: existing.email });
      const res = await invite(e.id, { deckId: deck.id, role: 'reader' });
      expect(res.status).toBe(201);
      const body = adminWaitlistInviteResultSchema.parse(await json(res));
      expect(body).toMatchObject({ deckSkipped: 'account_exists', mailSent: true });
      expect(body.entry.deck).toBeNull();
      expect(await userRow(existing.email)).toHaveLength(1);
      expect(await deckInvites(deck.id, existing.email)).toHaveLength(0);
      expect(
        (
          await ctx.t.pool.query('SELECT 1 FROM memberships WHERE deck_id = $1 AND user_id = $2', [
            deck.id,
            existing.id,
          ])
        ).rowCount,
      ).toBe(0);
      expect(ctx.mailer.sent).toHaveLength(1);
      await capture.flush();
      expectDecision(capture.lines, 'waitlist.admin', {
        outcome: 'deck_skipped',
        reason: 'account_exists',
      });
    });

    it("a platform admin's address gets no deck invite (admin_address)", async () => {
      const deck = await communal();
      const e = await seed('confirmed', { email: GHOST_ADMIN_EMAIL });
      const res = await invite(e.id, { deckId: deck.id, role: 'reader' });
      expect(res.status).toBe(201);
      const body = adminWaitlistInviteResultSchema.parse(await json(res));
      expect(body.deckSkipped).toBe('admin_address');
      expect(body.entry.deck).toBeNull();
      expect(await deckInvites(deck.id, e.email)).toHaveLength(0);
      await capture.flush();
      expectDecision(capture.lines, 'waitlist.admin', {
        outcome: 'deck_skipped',
        reason: 'admin_address',
      });
    });

    it('invited → 200 resend: no account, a new link, older links replaced (FR-018)', async () => {
      const e = await seed('confirmed');
      expect((await invite(e.id)).status).toBe(201);
      const first = tokenFromMail(ctx.mailer);
      ctx.clock.advance(1000);
      const again = await invite(e.id);
      expect(again.status).toBe(200);
      expect(await userRow(e.email)).toHaveLength(0);
      expect((await events(e.id)).map((r) => r.action)).toEqual(['invited', 'invite_resent']);
      const links = await ctx.t.pool.query('SELECT 1 FROM magic_links WHERE email = $1', [e.email]);
      expect(links.rowCount).toBe(2);
      expect(failureReason(await click(first))).toBe('replaced');
      expect(landing(await click(tokenFromMail(ctx.mailer)))).toContain(`${APP_URL}/d/`);
      ctx.clock.reset();
      await capture.flush();
      expectDecision(capture.lines, 'waitlist.admin', { outcome: 'resent' });
    });

    it('resend keeps the deck and role and renews the entry and the open deck invite', async () => {
      const deck = await communal();
      const e = await seed('confirmed');
      await invite(e.id, { deckId: deck.id, role: 'editor' });
      const before = await entry(e.id);
      ctx.clock.advance(DAY_MS);
      await ctx.sessionFor(admin); // D734: the day-old pass no longer writes
      const res = await invite(e.id, { deckId: MISSING_ID, role: 'reader' });
      expect(res.status).toBe(200);
      const body = adminWaitlistInviteResultSchema.parse(await json(res));
      expect(body.entry).toMatchObject({ deck: { id: deck.id }, role: 'editor' });
      const after = await entry(e.id);
      expect(after.inviteExpiresAt!.getTime()).toBeGreaterThan(before.inviteExpiresAt!.getTime());
      const [di] = await deckInvites(deck.id, e.email);
      expect(di.expires_at.getTime()).toBe(after.inviteExpiresAt!.getTime());
      expect(di.role).toBe('editor');
      ctx.clock.reset();
      await capture.flush();
      expect(expectDecision(capture.lines, 'waitlist.admin', { outcome: 'resent' })).toMatchObject({
        deckId: deck.id,
        role: 'editor',
      });
    });

    it('a resend after the owner cancelled the ride-along renews nothing on the deck', async () => {
      const deck = await communal();
      const e = await seed('confirmed');
      await invite(e.id, { deckId: deck.id, role: 'reader' });
      const [di] = await deckInvites(deck.id, e.email);
      await ctx.app.request(`/decks/${deck.id}/invites/${di.id}`, {
        method: 'DELETE',
        headers: ctx.as(),
      });
      ctx.clock.advance(DAY_MS);
      await ctx.sessionFor(admin); // D734: the day-old pass no longer writes
      const res = await invite(e.id);
      expect(res.status).toBe(200);
      expect(adminWaitlistInviteResultSchema.parse(await json(res)).entry.deck).toBeNull();
      const [after] = await deckInvites(deck.id, e.email);
      expect(after.cancelled_at).not.toBeNull();
      expect(after.expires_at.getTime()).toBe(di.expires_at.getTime());
      ctx.clock.reset();
    });

    describe('refusals (FR-014)', () => {
      it.each(['personal', 'shared', 'deleted', 'unknown'] as const)(
        'a %s deck is 409 deck-not-communal and nothing is invited',
        async (kind) => {
          const e = await seed('confirmed');
          let deckId = MISSING_ID;
          if (kind === 'personal')
            deckId = (
              await createDeck(ctx.t.db, await createAccountUser(ctx.t.db), { isDefault: true })
            ).id;
          if (kind === 'shared') deckId = (await createDeck(ctx.t.db, ctx.world.owner)).id;
          if (kind === 'deleted') {
            deckId = (await communal()).id;
            await ctx.t.pool.query('UPDATE decks SET deleted_at = now() WHERE id = $1', [deckId]);
          }
          const res = await invite(e.id, { deckId, role: 'reader' });
          expect(res.status).toBe(409);
          expect(problemSchema.parse(await json(res)).type).toBe('/problems/deck-not-communal');
          expect((await entry(e.id)).status).toBe('confirmed');
          expect(ctx.mailer.sent).toHaveLength(0);
          expect(await userRow(e.email)).toHaveLength(0);
        },
      );

      it.each(['owner', 'maintainer'])(
        'role %s is 409 invite-role and nothing is invited',
        async (role) => {
          const deck = await communal();
          const e = await seed('confirmed');
          const res = await invite(e.id, { deckId: deck.id, role });
          expect(res.status).toBe(409);
          expect(problemSchema.parse(await json(res)).type).toBe('/problems/invite-role');
          expect((await entry(e.id)).status).toBe('confirmed');
          expect(await deckInvites(deck.id, e.email)).toHaveLength(0);
          expect(ctx.mailer.sent).toHaveLength(0);
          await capture.flush();
          expectDecision(capture.lines, 'waitlist.admin', {
            outcome: 'refused',
            reason: 'invite_role',
          });
        },
      );
    });

    describe('collisions (D532)', () => {
      it('an open owner invite gives already_invited, entry.deck null, the owner row untouched', async () => {
        const deck = await communal();
        const e = await seed('confirmed');
        const owner = await ctx.app.request(`/decks/${deck.id}/invites`, {
          method: 'POST',
          headers: ctx.as(),
          body: JSON.stringify({ email: e.email, role: 'editor' }),
        });
        expect(owner.status).toBe(201);
        const [before] = await deckInvites(deck.id, e.email);
        const res = await invite(e.id, { deckId: deck.id, role: 'reader' });
        const body = adminWaitlistInviteResultSchema.parse(await json(res));
        expect(body.deckSkipped).toBe('already_invited');
        expect(body.entry.deck).toBeNull();
        const [after] = await deckInvites(deck.id, e.email);
        expect(after).toEqual(before);
        expect((await entry(e.id)).deckInviteId).toBeNull();
      });

      it('an existing membership on the deck gives already_member', async () => {
        const deck = await communal();
        const member = await createAccountUser(ctx.t.db, { email: nextEmail() });
        await addMember(ctx.t.db, deck, member, 'reader');
        const e = await seed('confirmed', { email: member.email });
        const body = adminWaitlistInviteResultSchema.parse(
          await json(await invite(e.id, { deckId: deck.id, role: 'editor' })),
        );
        expect(body.deckSkipped).toMatch(/^already_member$|^account_exists$/);
        expect(body.entry.deck).toBeNull();
        expect(await deckInvites(deck.id, member.email)).toHaveLength(0);
      });

      it('an owner re-invite over a ride-along updates the row and detaches it', async () => {
        const deck = await communal();
        const e = await seed('confirmed');
        await invite(e.id, { deckId: deck.id, role: 'reader' });
        const waitlistMail = tokenOf();
        const [ride] = await deckInvites(deck.id, e.email);
        const re = await ctx.app.request(`/decks/${deck.id}/invites`, {
          method: 'POST',
          headers: ctx.as(),
          body: JSON.stringify({ email: e.email, role: 'editor' }),
        });
        expect(re.status).toBeLessThan(300);
        const rows = await deckInvites(deck.id, e.email);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          id: ride.id,
          role: 'editor',
          invited_by: ctx.world.owner.id,
        });
        expect((await entry(e.id)).deckInviteId).toBeNull();
        const page = adminWaitlistPageSchema.parse(await json(await list('?status=invited')));
        expect(page.items.find((i) => i.id === e.id)!.deck).toBeNull();

        const ownerMail = tokenOf();
        const first = await click(waitlistMail);
        expect(landing(first)).not.toContain(`/d/${deck.slug}`);
        expect(await acceptedOn(deck.id, e.email)).toHaveLength(0);
        const second = await click(ownerMail);
        expect(landing(second)).toBe(`${APP_URL}/d/${deck.slug}`);
        expect((await acceptedOn(deck.id, e.email))[0].role).toBe('editor');
      });
    });

    describe('callback (D510, D531)', () => {
      it('unexpired, no account: registers waitlist_invite by the admin, accepts the deck, lands on it', async () => {
        const deck = await communal();
        const e = await seed('confirmed');
        await invite(e.id, { deckId: deck.id, role: 'editor' });
        const cb = await click(tokenOf());
        expect(landing(cb)).toBe(`${APP_URL}/d/${deck.slug}`);
        const [user] = await userRow(e.email);
        expect(user).toMatchObject({ registered_via: 'waitlist_invite', registered_by: admin.id });
        const [m] = await acceptedOn(deck.id, e.email);
        expect(m.role).toBe('editor');
        expect((await entry(e.id)).registeredAt).toBeInstanceOf(Date);
        expect((await entry(e.id)).status).toBe('invited');
        await capture.flush();
        expect(
          expectDecision(capture.lines, 'waitlist.registered', {
            outcome: 'registered',
            via: 'waitlist_invite',
          }),
        ).toMatchObject({ entryId: e.id, userId: user.id });
      });

      it('no deck: lands on the personal deck', async () => {
        const e = await seed('confirmed');
        await invite(e.id);
        const cb = await click(tokenOf());
        expect(landing(cb)).toBe(`${APP_URL}/d/me`);
        expect((await entry(e.id)).registeredAt).toBeInstanceOf(Date);
      });

      it('past invite_expires_at: expired, nothing created', async () => {
        const e = await seed('confirmed');
        await invite(e.id);
        await ctx.t.pool.query(
          "UPDATE waitlist_entries SET invite_expires_at = now() - interval '1 minute' WHERE id = $1",
          [e.id],
        );
        expect(failureReason(await click(tokenOf()))).toBe('expired');
        expect(await userRow(e.email)).toHaveLength(0);
        expect((await entry(e.id)).registeredAt).toBeNull();
        await capture.flush();
        expectDecision(capture.lines, 'waitlist.registered', {
          outcome: 'refused',
          reason: 'expired',
        });
      });

      it('a removed entry: invite_gone, nothing created', async () => {
        const e = await seed('confirmed');
        await invite(e.id);
        await ctx.t.pool.query(
          "UPDATE waitlist_entries SET status = 'removed', removed_at = now(), registered_at = NULL WHERE id = $1",
          [e.id],
        );
        expect(failureReason(await click(tokenOf()))).toBe('invite_gone');
        expect(await userRow(e.email)).toHaveLength(0);
        await capture.flush();
        expectDecision(capture.lines, 'waitlist.registered', {
          outcome: 'refused',
          reason: 'removed',
        });
      });

      it('an account made first through a sign-in link: signs in, accepts a live ride-along, sets registered_at', async () => {
        const deck = await communal();
        const e = await seed('confirmed');
        await invite(e.id, { deckId: deck.id, role: 'reader' });
        const token = tokenOf();
        await createAccountUser(ctx.t.db, { email: e.email });
        const cb = await click(token);
        expect(landing(cb)).toBe(`${APP_URL}/d/${deck.slug}`);
        expect(sessionTokenFromSetCookie(cb)).toBeTruthy();
        expect(await acceptedOn(deck.id, e.email)).toHaveLength(1);
        expect((await entry(e.id)).registeredAt).toBeInstanceOf(Date);
      });

      it('an account made first and an entry with no ride-along lands on the personal deck', async () => {
        const e = await seed('confirmed');
        await invite(e.id);
        const token = tokenOf();
        await createAccountUser(ctx.t.db, { email: e.email });
        const cb = await click(token);
        expect(landing(cb)).toBe(`${APP_URL}/d/me`);
        expect((await entry(e.id)).registeredAt).toBeInstanceOf(Date);
      });

      it('the admin soft-deleted: invite_gone, nothing created; a resend by another admin works', async () => {
        const e = await seed('confirmed');
        const third = await createAccountUser(ctx.t.db, { email: ADMIN3_EMAIL });
        await ctx.sessionFor(third);
        expect((await invite(e.id, undefined, ADMIN3_EMAIL)).status).toBe(201);
        const token = tokenOf();
        await ctx.t.pool.query('UPDATE users SET deleted_at = now() WHERE id = $1', [third.id]);
        expect(failureReason(await click(token))).toBe('invite_gone');
        expect(await userRow(e.email)).toHaveLength(0);
        await capture.flush();
        expectDecision(capture.lines, 'waitlist.registered', {
          outcome: 'refused',
          reason: 'inviter_gone',
        });
        expect((await invite(e.id)).status).toBe(200);
        expect(failureReason(await click(token))).toBe('replaced');
        expect(landing(await click(tokenOf()))).toContain(`${APP_URL}/d/`);
        expect(await userRow(e.email)).toHaveLength(1);
      });

      it('a service rebuilt without the admin in PLATFORM_ADMINS: invite_gone; a resend by another admin works', async () => {
        const e = await seed('confirmed');
        expect((await invite(e.id, undefined, ADMIN2_EMAIL)).status).toBe(201);
        const token = tokenOf();
        const rebuiltEnv = testEnv({
          APP_URL,
          CLIENT_IP_HEADER: 'x-test-ip',
          PLATFORM_ADMINS: ADMIN_EMAIL,
        });
        const rebuilt = withMainHost(
          createApp({
            db: ctx.t.db,
            pool: ctx.t.pool,
            env: rebuiltEnv,
            mailer: ctx.mailer,
            now: ctx.clock.now,
            logger: capture.logger,
          }),
          rebuiltEnv,
        );
        const open = (t: string) =>
          rebuilt.request(`/auth/callback?token=${encodeURIComponent(t)}`, {
            headers: { 'x-test-ip': `10.6.0.${++ipSeq}` },
          });
        expect(failureReason(await open(token))).toBe('invite_gone');
        expect(await userRow(e.email)).toHaveLength(0);
        await capture.flush();
        expectDecision(capture.lines, 'waitlist.registered', {
          outcome: 'refused',
          reason: 'inviter_gone',
        });
        const resend = await rebuilt.request(`/admin/waitlist/${e.id}/invite`, {
          method: 'POST',
          headers: ctx.as(ADMIN_EMAIL),
        });
        expect(resend.status).toBe(200);
        expect((await entry(e.id)).invitedBy).toBe(admin.id);
        expect(landing(await open(tokenOf()))).toContain(`${APP_URL}/d/`);
        expect(await userRow(e.email)).toHaveLength(1);
      });

      it('a ride-along deck deleted since: registers waitlist_invite, no membership, personal deck', async () => {
        const deck = await communal();
        const e = await seed('confirmed');
        await invite(e.id, { deckId: deck.id, role: 'reader' });
        await ctx.t.pool.query('UPDATE decks SET deleted_at = now() WHERE id = $1', [deck.id]);
        const cb = await click(tokenOf());
        expect(landing(cb)).not.toContain(`/d/${deck.slug}`);
        expect(landing(cb)).toContain(`${APP_URL}/d/`);
        const [user] = await userRow(e.email);
        expect(user.registered_via).toBe('waitlist_invite');
        expect(await acceptedOn(deck.id, e.email)).toHaveLength(0);
        expect((await entry(e.id)).registeredAt).toBeInstanceOf(Date);
      });
    });

    describe('counts and decks', () => {
      it('counts.registered counts invited entries with registered_at', async () => {
        const at = ctx.clock.now();
        const over = { invitedAt: at, inviteExpiresAt: new Date(at.getTime() + DAY_MS) };
        await seed('invited', { ...over, registeredAt: at });
        await seed('invited', over);
        await seed('confirmed');
        const page = adminWaitlistPageSchema.parse(await json(await list()));
        expect(page.counts).toMatchObject({ invited: 2, registered: 1 });
      });

      it('GET /admin/decks lists only live communal decks sorted by name; non-admins are refused', async () => {
        const mk = (name: string) => communal({ name });
        await mk('zz-Zeta');
        await mk('zz-Alpha');
        const gone = await mk('zz-Gone');
        await ctx.t.pool.query('UPDATE decks SET deleted_at = now() WHERE id = $1', [gone.id]);
        await createDeck(ctx.t.db, ctx.world.owner, { name: 'zz-Shared' });
        await createDeck(ctx.t.db, await createAccountUser(ctx.t.db), {
          name: 'zz-Personal',
          isDefault: true,
        });
        const res = await ctx.app.request('/admin/decks', { headers: ctx.as(ADMIN_EMAIL) });
        expect(res.status).toBe(200);
        const body = adminDeckListSchema.parse(await json(res));
        const names = body.data.map((d) => d.name);
        expect(names.filter((n) => n.startsWith('zz-'))).toEqual(['zz-Alpha', 'zz-Zeta']);
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
        expect((await ctx.app.request('/admin/decks', { headers: ctx.as() })).status).toBe(404);
        expect((await ctx.app.request('/admin/decks', { headers: ctx.anon() })).status).toBe(401);
      });
    });

    it.each([
      ['pending', '/problems/waitlist-not-confirmed'],
      ['removed', '/problems/waitlist-removed'],
    ] as const)('refuses a %s entry with 409 %s', async (status, type) => {
      const e = await seed(status);
      const res = await invite(e.id);
      expect(res.status).toBe(409);
      expect(problemSchema.parse(await json(res)).type).toBe(type);
      expect(await userRow(e.email)).toHaveLength(0);
      expect(ctx.mailer.sent).toHaveLength(0);
      await capture.flush();
      expectDecision(capture.lines, 'waitlist.admin', {
        outcome: 'refused',
        reason: 'not_invitable',
      });
    });

    it('unknown and malformed ids are 404', async () => {
      expect((await invite(MISSING_ID)).status).toBe(404);
      expect((await invite('not-a-uuid')).status).toBe(404);
    });

    it('a failure after markInvited rolls back the entry, its event, the account and the link', async () => {
      const e = await seed('confirmed');
      const service = createWaitlistAdminService({
        env: ctx.env,
        now: ctx.clock.now,
        mailer: ctx.mailer,
        waitlist: createWaitlistRepo(ctx.t.db),
        platformAdmins: createPlatformAdmins({ admins: [ADMIN_EMAIL], windowHours: 4 }),
        transaction: (fn) =>
          ctx.t.db.transaction((tx) =>
            fn({
              ...adminTxRepos(tx),
              magicLinks: {
                expireUnusedForWaitlistEntry: async () => {},
                create: async () => {
                  throw new Error('forced');
                },
              },
            }),
          ),
      });
      const asAdmin: PlatformAdmin = { ...admin, ...PASSED, platformAdmin: true };
      await expect(service.invite(asAdmin, e.id, { requestId: 'r-1' })).rejects.toThrow('forced');
      expect((await entry(e.id)).status).toBe('confirmed');
      expect(await events(e.id)).toEqual([]);
      expect(await userRow(e.email)).toHaveLength(0);
      expect(ctx.mailer.sent).toHaveLength(0);
    });
  });

  describe('remove', () => {
    it.each(['pending', 'confirmed'] as const)(
      '%s → 204 removed with who and when',
      async (status) => {
        const e = await seed(status);
        expect((await remove(e.id)).status).toBe(204);
        const row = await entry(e.id);
        expect(row).toMatchObject({ status: 'removed', removedBy: admin.id });
        expect(row.removedAt).toBeInstanceOf(Date);
        expect(await events(e.id)).toEqual([{ action: 'removed', actorId: admin.id }]);
        await capture.flush();
        expectDecision(capture.lines, 'waitlist.admin', { outcome: 'removed' });
      },
    );

    it('already removed → 204 no-op without an event', async () => {
      const e = await seed('removed');
      expect((await remove(e.id)).status).toBe(204);
      expect(await events(e.id)).toEqual([]);
      await capture.flush();
      expectDecision(capture.lines, 'waitlist.admin', { outcome: 'unchanged' });
    });

    it('invited → 409 waitlist-invited; unknown → 404', async () => {
      const e = await seed('invited');
      const res = await remove(e.id);
      expect(res.status).toBe(409);
      expect(problemSchema.parse(await json(res)).type).toBe('/problems/waitlist-invited');
      expect((await remove(MISSING_ID)).status).toBe(404);
      await capture.flush();
      expectDecision(capture.lines, 'waitlist.admin', { outcome: 'refused', reason: 'invited' });
    });

    it('removed without removed_at violates the CHECK', async () => {
      const e = await seed('confirmed');
      await expect(
        ctx.t.pool.query(`UPDATE waitlist_entries SET status = 'removed' WHERE id = $1`, [e.id]),
      ).rejects.toThrow(/waitlist_removed_has_time/);
    });

    it('the removed event outlives the entry after the prune', async () => {
      const e = await seed('confirmed');
      expect((await remove(e.id)).status).toBe(204);
      const prune = createPruneWaitlist({
        waitlist: createWaitlistRepo(ctx.t.db),
        now: () => new Date(ctx.clock.now().getTime() + 31 * DAY_MS),
      });
      expect((await prune('job-1')).removedDeleted).toBe(1);
      expect(await entry(e.id)).toBeUndefined();
      expect((await events(e.id)).map((r) => r.action)).toEqual(['removed']);
    });
  });
});
