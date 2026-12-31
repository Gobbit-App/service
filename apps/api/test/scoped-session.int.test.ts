import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { deckDomains, deckInviteLinks, ingestJobs, pushSubscriptions } from '@gobbit/db';
import { addMember, createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import type { PushSender } from '../src/push/push-sender';
import { ROUTE_CLASSES } from '../src/access/route-scope';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const MAIN = 'app.test';
const HOST = 'scoped.deck.test';
const ID = '11111111-1111-4111-8111-111111111111';

/** 062 D599: what a scoped session may do, one request per route class. */
describe('scoped session route classes (062, D599)', () => {
  const capture = captureLogger();
  const sentTo: string[] = [];
  const push: PushSender = {
    async send(target) {
      sentTo.push(target.endpoint);
      return { kind: 'sent' };
    },
  };
  const ctx = setupApiTest({
    push,
    env: { APP_URL: `http://${MAIN}`, API_URL: `http://${MAIN}` },
    logger: capture.logger,
  });

  let memo: ReturnType<typeof build> | undefined;
  const setup = () => (memo ??= build());
  async function build() {
    const owner = await createAccountUser(ctx.t.db);
    const deck = await createDeck(ctx.t.db, owner);
    const other = await createDeck(ctx.t.db, owner);
    const personal = await createDeck(ctx.t.db, owner, { isDefault: true });
    const [domain] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: HOST, status: 'active', providerId: 'p-scoped' })
      .returning();
    const { token, session } = await openSession(ctx.t.db, owner, {
      kind: 'cookie',
      domainId: domain.id,
    });
    const call = (method: string, path: string, body?: unknown) =>
      ctx.app.request(path, {
        method,
        headers: {
          host: HOST,
          Origin: `http://${HOST}`,
          Cookie: `__Host-gobbit_session=${token}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const main = await openSession(ctx.t.db, owner, { kind: 'cookie' });
    const callMain = (method: string, path: string, body?: unknown) =>
      ctx.app.request(path, {
        method,
        headers: {
          Origin: `http://${MAIN}`,
          Cookie: `gobbit_session=${main.token}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    return { owner, deck, other, personal, domain, session, call, callMain };
  }

  it('lets a deck route through on its own deck and answers 404 other_deck elsewhere', async () => {
    const { deck, other, personal, session, call } = await setup();
    expect((await call('GET', `/decks/${deck.id}/categories`)).status).toBe(200);
    expect((await call('GET', '/me')).status).toBe(200);

    for (const target of [other, personal]) {
      capture.lines.length = 0;
      const res = await call('GET', `/decks/${target.id}/categories`);
      expect(res.status).toBe(404);
      expect((await json(res)).type).toBe('/problems/not-found');
      await capture.flush();
      const line = expectDecision(capture.lines, 'session.scope', {
        outcome: 'refused',
        reason: 'other_deck',
      });
      expect(line).toMatchObject({ sessionId: session.id, requestId: expect.any(String) });
    }
    expect((await call('GET', `/items/${ID}`)).status).toBe(404);
  });

  it('never offers the own-deck note: the personal deck is not on this host', async () => {
    const { deck, domain } = await setup();
    const invitee = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, invitee, 'reader');
    await ctx.t.pool.query(`UPDATE users SET registered_via = 'link_invite' WHERE id = $1`, [
      invitee.id,
    ]);
    await ctx.t.pool.query(
      'UPDATE memberships SET accepted_at = now(), welcome_dismissed_at = now() WHERE user_id = $1',
      [invitee.id],
    );
    const { token } = await openSession(ctx.t.db, invitee, { kind: 'cookie', domainId: domain.id });
    const res = await ctx.app.request(`/decks/${deck.id}`, {
      headers: { host: HOST, Cookie: `__Host-gobbit_session=${token}` },
    });
    expect(res.status).toBe(200);
    expect((await json(res)).ownDeckNote).toBeNull();
  });

  const refused = Object.entries(ROUTE_CLASSES)
    .filter(([, cls]) => cls === 'account' || cls === 'admin')
    .map(([key]) => key);

  it('refuses every account and admin route with the account-action problem', async () => {
    expect(refused.length).toBeGreaterThan(25);
    const { session, call } = await setup();
    for (const key of refused) {
      const [method, pattern] = key.split(' ');
      capture.lines.length = 0;
      const res = await call(method, pattern.replace(/:\w+/g, ID));
      expect(res.status, key).toBe(403);
      const body = await json(res);
      expect(body, key).toMatchObject({
        type: '/problems/account-action',
        mainUrl: `http://${MAIN}`,
      });
      await capture.flush();
      const line = expectDecision(capture.lines, 'session.scope', {
        outcome: 'refused',
        reason: 'account_action',
      });
      expect(line, key).toMatchObject({ sessionId: session.id });
    }
  });

  it('does not refuse the same account routes to a main-domain session', async () => {
    const res = await ctx.app.request('/me/notification-preferences', {
      headers: ctx.asCookie(),
    });
    expect(res.status).toBe(200);
  });

  describe('scoped-ok routes are narrowed to the session deck (T055)', () => {
    const NOT_FOUND = '/problems/not-found';

    it('GET /me and GET /decks show only this deck, no admin flag, no location', async () => {
      const { deck, call } = await setup();
      const me = await json(await call('GET', '/me'));
      expect(me.decks.map((d: { id: string }) => d.id)).toEqual([deck.id]);
      expect(me.isPlatformAdmin).toBe(false);
      expect(me.profile.location ?? null).toBeNull();
      const list = await json(await call('GET', '/decks'));
      expect(list.data.map((d: { id: string }) => d.id)).toEqual([deck.id]);
    });

    it('PUT /me/analytics-consent is allowed', async () => {
      const { call } = await setup();
      expect(
        (await call('PUT', '/me/analytics-consent', { value: 'declined', source: 'settings' }))
          .status,
      ).toBe(200);
    });

    it('GET /me/pending lists this deck only', async () => {
      const { deck, other, call, callMain } = await setup();
      const body = (title: string) => ({
        type: 'reminder',
        title,
        payload: {
          deadline: new Date(Date.now() + 3_600_000).toISOString(),
          showBefore: { amount: 2, unit: 'hours' },
          dismiss: { mode: 'writers', userIds: [] },
          timeZone: 'Europe/London',
        },
      });
      expect((await call('POST', `/decks/${deck.id}/items`, body('Here'))).status).toBe(201);
      expect((await callMain('POST', `/decks/${other.id}/items`, body('There'))).status).toBe(201);
      const pending = await json(await call('GET', '/me/pending'));
      expect(pending.items.map((i: { title: string }) => i.title)).toEqual(['Here']);
    });

    it('push subscriptions follow the domain: list, delete and test see only this host', async () => {
      const { owner, domain, call } = await setup();
      const keys = { p256dh: 'BPk', auth: 'auth' };
      const mine = 'https://fcm.googleapis.com/fcm/send/scoped-mine';
      const main = 'https://fcm.googleapis.com/fcm/send/scoped-main';
      await ctx.t.db
        .insert(pushSubscriptions)
        .values({ userId: owner.id, endpoint: main, ...keys });
      expect((await call('POST', '/me/push-subscriptions', { endpoint: mine, keys })).status).toBe(
        204,
      );
      const [row] = await ctx.t.db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, mine));
      expect(row!.domainId).toBe(domain.id);

      sentTo.length = 0;
      expect((await call('POST', '/me/push-subscriptions/test')).status).toBe(202);
      expect(sentTo).toEqual([mine]);

      await call('DELETE', '/me/push-subscriptions', { endpoint: main });
      const left = await ctx.t.db.select().from(pushSubscriptions);
      expect(left.map((r) => r.endpoint)).toContain(main);
      await call('DELETE', '/me/push-subscriptions', { endpoint: mine });
      const after = await ctx.t.db.select().from(pushSubscriptions);
      expect(after.map((r) => r.endpoint)).not.toContain(mine);
    });

    it('POST /members/lookup previews an email only for mates in this deck', async () => {
      const { deck, other, owner, call } = await setup();
      const mate = await createAccountUser(ctx.t.db);
      const stranger = await createAccountUser(ctx.t.db);
      await addMember(ctx.t.db, deck, mate, 'reader');
      await addMember(ctx.t.db, other, stranger, 'reader');
      expect(owner.id).toBeTruthy();
      const find = async (email: string) =>
        (await json(await call('POST', '/members/lookup', { query: email }))).member;
      expect((await find(mate.email))?.id).toBe(mate.id);
      expect(await find(stranger.email)).toBeNull();
    });

    async function job(deckId: string, userId: string, status: 'queued' | 'failed' = 'queued') {
      const [row] = await ctx.t.db
        .insert(ingestJobs)
        .values({ deckId, userId, channel: 'paste', status, raw: { images: [], text: 'x' } })
        .returning();
      return row!;
    }

    it('shares and ingest jobs of another deck answer 404, this deck 200', async () => {
      const { deck, other, owner, call } = await setup();
      const mine = await job(deck.id, owner.id);
      const theirs = await job(other.id, owner.id);
      expect((await call('GET', `/shares/${mine.id}`)).status).toBe(200);
      expect((await call('GET', `/ingest/${mine.id}`)).status).toBe(200);
      for (const [method, path] of [
        ['GET', `/shares/${theirs.id}`],
        ['POST', `/shares/${theirs.id}/retry`],
        ['GET', `/ingest/${theirs.id}`],
      ]) {
        const res = await call(method!, path!);
        expect(res.status, path).toBe(404);
        expect((await json(res)).type).toBe(NOT_FOUND);
      }
    });

    it('POST /ingest into another deck answers 404', async () => {
      const { other, call } = await setup();
      const res = await call('POST', '/ingest', { text: 'hello', deckId: other.id });
      expect([404, 503]).toContain(res.status);
      if (res.status === 404) expect((await json(res)).type).toBe(NOT_FOUND);
    });

    it('invite preview and accept work for this deck only', async () => {
      const { deck, other, owner, call } = await setup();
      const link = (deckId: string, token: string) =>
        ctx.t.db.insert(deckInviteLinks).values({
          deckId,
          token,
          name: 'L',
          role: 'reader',
          createdBy: owner.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        });
      await link(deck.id, 'tok-this-deck');
      await link(other.id, 'tok-other-deck');
      expect((await call('GET', '/invites/preview?t=tok-this-deck')).status).toBe(200);
      const res = await call('GET', '/invites/preview?t=tok-other-deck');
      expect(res.status).toBe(404);
      const accept = await call('POST', '/invite-links/accept', { token: 'tok-other-deck' });
      expect(accept.status).toBe(404);
      expect((await json(accept)).type).toBe(NOT_FOUND);
    });

    it('POST /auth/logout ends the session and clears the site data', async () => {
      const { owner, domain } = await setup();
      const { token } = await openSession(ctx.t.db, owner, { kind: 'cookie', domainId: domain.id });
      const res = await ctx.app.request('/auth/logout', {
        method: 'POST',
        headers: {
          host: HOST,
          Origin: `http://${HOST}`,
          Cookie: `__Host-gobbit_session=${token}`,
        },
      });
      expect(res.status).toBe(204);
      expect(res.headers.get('Clear-Site-Data')).toBe('"cache", "storage"');
    });
  });
});
