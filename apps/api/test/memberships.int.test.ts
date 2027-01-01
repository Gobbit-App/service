import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MemberRole } from '@gobbit/shared';
import type { UserRow } from '@gobbit/db';
import { addMember, createAccountUser } from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { json, OWNER_EMAIL, setupApiTest, tokenFromMail } from './helpers';

describe('memberships and the permission matrix (P2.4, D33–D36)', () => {
  const cap = captureLogger();
  const ctx = setupApiTest({ logger: cap.logger });
  let reader: UserRow;
  let pending: UserRow;
  let outsider: UserRow;

  /** A user with a membership on `family` and live test sessions. */
  async function member(role: MemberRole, acceptedAt: Date | null = new Date()): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, ctx.world.decks.family, user, role, { acceptedAt });
    await ctx.sessionFor(user);
    return user;
  }

  beforeAll(async () => {
    reader = await member('reader');
    pending = await member('reader', null);
    outsider = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(outsider);
  });

  const get = (path: string, email: string) => ctx.app.request(path, { headers: ctx.as(email) });
  const send = (method: string, path: string, email: string, body?: unknown) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(email),
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  describe('reader', () => {
    it('lists family with role reader and not the owner’s other decks', async () => {
      const body = await json(await get('/decks', reader.email));
      expect(body.data.map((d: { slug: string; role: string }) => [d.slug, d.role])).toEqual([
        ['family', 'reader'],
      ]);
    });

    it('reads items', async () => {
      expect((await get('/decks/family/items', reader.email)).status).toBe(200);
    });

    it('cannot create items (403 naming the permission)', async () => {
      const res = await send('POST', '/decks/family/items', reader.email, {
        type: 'text',
        title: 'Nope',
        payload: {},
      });
      expect(res.status).toBe(403);
      const body = await json(res);
      expect(body).toMatchObject({
        type: '/problems/forbidden',
        permission: 'item.create',
        role: 'reader',
      });
    });

    it('can favorite an item', async () => {
      const itemId = Object.values(ctx.world.cards)[0].id;
      expect((await send('POST', `/items/${itemId}/favorite`, reader.email)).status).toBe(204);
    });

    it('cannot delete the deck', async () => {
      const res = await send('DELETE', '/decks/family', reader.email);
      expect(res.status).toBe(403);
      expect((await json(res)).permission).toBe('deck.delete');
    });

    it('can list members but not remove the owner', async () => {
      expect((await get('/decks/family/members', reader.email)).status).toBe(200);
      const res = await send('DELETE', `/decks/family/members/${ctx.world.owner.id}`, reader.email);
      expect(res.status).toBe(403);
    });
  });

  it('a pending member gets 404', async () => {
    expect((await get('/decks/family', pending.email)).status).toBe(404);
    expect((await get('/decks/family/items', pending.email)).status).toBe(404);
  });

  it('an outsider gets 404', async () => {
    expect((await get('/decks/family', outsider.email)).status).toBe(404);
  });

  describe('owner', () => {
    it('removing a pending member logs deck_invite.cancel', async () => {
      const gone = await member('reader', null);
      const res = await send('DELETE', `/decks/family/members/${gone.id}`, ctx.world.owner.email);
      expect(res.status).toBe(204);
      await cap.flush();
      expect(
        expectDecision(cap.lines, 'deck_invite.cancel', { outcome: 'cancelled' }),
      ).toMatchObject({
        actorId: ctx.world.owner.id,
        deckId: ctx.world.decks.family.id,
      });
    });

    it('lists the implicit owner, the reader and the pending member', async () => {
      const body = await json(await get('/decks/family/members', ctx.world.owner.email));
      const byId = new Map(body.data.map((m: { userId: string }) => [m.userId, m]));

      expect(byId.get(ctx.world.owner.id)).toMatchObject({ role: 'owner', implicit: true });
      expect(byId.get(reader.id)).toMatchObject({ role: 'reader', implicit: false });
      expect(byId.get(pending.id)).toMatchObject({ role: 'reader', acceptedAt: null });
      expect(body.data[0].userId).toBe(ctx.world.owner.id);
    });

    it('removes a member, who then gets 404', async () => {
      const gone = await member('editor');
      expect((await get('/decks/family', gone.email)).status).toBe(200);

      const res = await send('DELETE', `/decks/family/members/${gone.id}`, ctx.world.owner.email);
      expect(res.status).toBe(204);
      expect((await get('/decks/family', gone.email)).status).toBe(404);
    });

    it('cannot remove themselves', async () => {
      const res = await send(
        'DELETE',
        `/decks/family/members/${ctx.world.owner.id}`,
        ctx.world.owner.email,
      );
      expect(res.status).toBe(400);
    });

    it('a co-owner (owner membership) can update but not delete the deck', async () => {
      const coOwner = await member('owner');
      const patch = await send('PATCH', '/decks/family', coOwner.email, { name: 'Family' });
      expect(patch.status).toBe(200);

      const res = await send('DELETE', '/decks/family', coOwner.email);
      expect(res.status).toBe(403);
      expect(await json(res)).toMatchObject({
        type: '/problems/forbidden',
        permission: 'deck.delete',
        role: 'owner',
      });
      expect((await get('/decks/family', ctx.world.owner.email)).status).toBe(200);
    });

    it('removing a non-member is 404', async () => {
      const res = await send(
        'DELETE',
        `/decks/family/members/${outsider.id}`,
        ctx.world.owner.email,
      );
      expect(res.status).toBe(404);
    });
  });
});

describe('existing-account invite expiry and inviter gone (055, FR-011, D531)', () => {
  const APP_URL = 'http://app.test';
  const DAY_MS = 86_400_000;
  const TTL_DAYS = 30;
  const ctx = setupApiTest({ env: { APP_URL, CLIENT_IP_HEADER: 'x-test-ip' } });
  let ipSeq = 0;

  beforeEach(() => ctx.mailer.clear());
  afterEach(() => ctx.clock.reset());

  const invite = (body: object, as = OWNER_EMAIL) =>
    ctx.app.request('/decks/family/invites', {
      method: 'POST',
      headers: ctx.as(as),
      body: JSON.stringify(body),
    });
  const click = (token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, {
      headers: { 'x-test-ip': `10.5.0.${++ipSeq}` },
    });
  const reason = (res: Response) =>
    new URL(res.headers.get('Location') ?? '', APP_URL).searchParams.get('reason');

  async function invitee(username?: string): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db, username ? { username } : {});
    await ctx.sessionFor(user);
    return user;
  }
  async function membership(user: UserRow) {
    const { rows } = await ctx.t.pool.query(
      'SELECT id, expires_at, accepted_at FROM memberships WHERE deck_id = $1 AND user_id = $2',
      [ctx.world.decks.family.id, user.id],
    );
    return rows[0];
  }
  async function linkExpiry(membershipId: string) {
    const { rows } = await ctx.t.pool.query(
      'SELECT expires_at FROM magic_links WHERE membership_id = $1 AND used_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [membershipId],
    );
    return rows[0]?.expires_at as Date | undefined;
  }
  const aboutTtl = (at: Date) =>
    expect(Math.abs(at.getTime() - (Date.now() + TTL_DAYS * DAY_MS))).toBeLessThan(60_000);

  it('invite and re-invite set expires_at to now + MEMBER_INVITE_TTL_DAYS, and the link matches', async () => {
    const user = await invitee();
    expect((await invite({ email: user.email, role: 'reader' })).status).toBe(201);
    const first = await membership(user);
    aboutTtl(first.expires_at);
    expect(await linkExpiry(first.id)).toEqual(first.expires_at);

    ctx.clock.advance(10 * DAY_MS);
    await ctx.sessionFor(ctx.world.owner); // D734: a pass from days ago no longer invites
    expect((await invite({ email: user.email, role: 'editor' })).status).toBeLessThan(300);
    const second = await membership(user);
    expect(second.expires_at.getTime()).toBeGreaterThan(first.expires_at.getTime());
    expect(await linkExpiry(second.id)).toEqual(second.expires_at);
  });

  it('a username invite gets the same expiry', async () => {
    const user = await invitee('ttl-username');
    expect((await invite({ username: 'ttl-username', role: 'reader' })).status).toBe(201);
    aboutTtl((await membership(user)).expires_at);
  });

  it('opening after expires_at answers expired, lists expired: true, and stays pending', async () => {
    const user = await invitee();
    await invite({ email: user.email, role: 'reader' });
    const token = tokenFromMail(ctx.mailer);
    ctx.clock.advance((TTL_DAYS + 1) * DAY_MS);

    expect(reason(await click(token))).toBe('expired');
    expect((await membership(user)).accepted_at).toBeNull();

    const list = await json(
      await ctx.app.request('/decks/family/members', { headers: ctx.as(OWNER_EMAIL) }),
    );
    expect(list.data.find((m: { userId: string }) => m.userId === user.id)).toMatchObject({
      acceptedAt: null,
      expired: true,
    });
  });

  it('a live pending invite lists expired: false', async () => {
    const user = await invitee();
    await invite({ email: user.email, role: 'reader' });
    const list = await json(
      await ctx.app.request('/decks/family/members', { headers: ctx.as(OWNER_EMAIL) }),
    );
    expect(list.data.find((m: { userId: string }) => m.userId === user.id).expired).toBe(false);
  });

  describe('inviter gone (D531)', () => {
    async function invitedBy(coOwner: UserRow): Promise<{ user: UserRow; token: string }> {
      const user = await invitee();
      expect((await invite({ email: user.email, role: 'reader' }, coOwner.email)).status).toBe(201);
      return { user, token: tokenFromMail(ctx.mailer) };
    }
    async function coOwner(): Promise<UserRow> {
      const user = await createAccountUser(ctx.t.db);
      await addMember(ctx.t.db, ctx.world.decks.family, user, 'owner');
      await ctx.sessionFor(user);
      return user;
    }

    it('soft-deleted inviter: invite_gone, membership stays pending', async () => {
      const inviter = await coOwner();
      const { user, token } = await invitedBy(inviter);
      await ctx.t.pool.query('UPDATE users SET deleted_at = now() WHERE id = $1', [inviter.id]);

      expect(reason(await click(token))).toBe('invite_gone');
      expect((await membership(user)).accepted_at).toBeNull();
    });

    it('inviter demoted from owner: invite_gone, membership stays pending', async () => {
      const inviter = await coOwner();
      const { user, token } = await invitedBy(inviter);
      await ctx.t.pool.query(
        "UPDATE memberships SET role = 'reader' WHERE deck_id = $1 AND user_id = $2",
        [ctx.world.decks.family.id, inviter.id],
      );

      expect(reason(await click(token))).toBe('invite_gone');
      expect((await membership(user)).accepted_at).toBeNull();
    });
  });
});
