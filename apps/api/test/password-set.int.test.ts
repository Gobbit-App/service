import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import {
  deckDomains,
  magicLinks,
  passwordCredentials,
  sessions,
  users,
  rememberedDevices,
} from '@gobbit/db';
import { createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { hashPassword, verifyPassword } from '../src/auth/password-hash';
import { generateToken, hashToken } from '../src/lib/tokens';
import { captureLogger, expectDecision } from './capture-logger';
import { json, sessionTokenFromSetCookie, setupApiTest, TEST_API_URL } from './helpers';

vi.mock('../src/auth/password-hash', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/auth/password-hash')>();
  return { ...actual, hashPassword: vi.fn(actual.hashPassword) };
});

const APP_URL = 'http://app.test';
const PASSWORD = 'correct horse battery';
const OLD = 'the old horse battery';
const LIMIT = 5;

let seq = 0;
const nextIp = () => `10.66.${Math.floor(++seq / 250)}.${seq % 250}`;
const nextEmail = () => `set-${++seq}@example.test`;

function harness(mode: 'open' | 'waitlist') {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: {
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
      REGISTRATION_MODE: mode,
      CALLBACK_PER_IP_PER_HOUR: String(LIMIT),
    },
    logger: capture.logger,
  });
  beforeAll(async () => {
    await ctx.sessionFor(ctx.world.owner);
  });
  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    ctx.app.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-ip': nextIp(), ...headers },
      body: JSON.stringify(body),
    });
  const mailed = () => ctx.mailer.last()!.text;

  /** Asks for a password link and returns the token from the mail's fragment. */
  async function passwordLink(email: string, extra: Record<string, unknown> = {}) {
    const res = await post('/auth/magic-link', { email, setPassword: true, ...extra });
    expect(res.status).toBe(200);
    return /#t=([A-Za-z0-9_-]+)&email=/.exec(mailed())![1];
  }
  async function signInLink(email: string, extra: Record<string, unknown> = {}) {
    expect((await post('/auth/magic-link', { email, ...extra })).status).toBe(200);
    return /[?&]token=([A-Za-z0-9_-]+)/.exec(mailed())![1];
  }
  const set = (
    token: string,
    email: string,
    password = PASSWORD,
    headers: Record<string, string> = {},
  ) => post('/auth/password', { token, email, password }, headers);
  const click = (token: string, headers: Record<string, string> = {}) =>
    ctx.app.request(`/auth/callback?token=${token}`, {
      headers: { 'x-test-ip': nextIp(), ...headers },
    });

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const userRows = (email: string) =>
    q('SELECT id, registered_via, registered_by FROM users WHERE email = $1', [email]);
  const linkRow = async (token: string) =>
    (
      await ctx.t.db
        .select()
        .from(magicLinks)
        .where(eq(magicLinks.tokenHash, hashToken(token)))
    )[0];
  const credential = async (userId: string) =>
    (
      await ctx.t.db
        .select()
        .from(passwordCredentials)
        .where(eq(passwordCredentials.userId, userId))
    )[0];
  const live = (userId: string) =>
    ctx.t.db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  /** A member who already has a password and one session. */
  async function member() {
    const user = await createAccountUser(ctx.t.db, { email: nextEmail() });
    await ctx.t.db
      .insert(passwordCredentials)
      .values({ userId: user.id, passwordHash: await hashPassword(OLD) });
    const cookie = await openSession(ctx.t.db, user, { kind: 'cookie' });
    const bearer = await openSession(ctx.t.db, user, { kind: 'bearer' });
    return { user, cookie: cookie.token, bearer: bearer.token };
  }
  const reason = (res: Response) =>
    new URL(res.headers.get('Location')!, APP_URL).searchParams.get('reason');

  /** The decision events of one registration, without the per-request parts. */
  async function registerEvents() {
    await capture.flush();
    return capture.lines
      .filter((l) => ['users.register', 'waitlist.registered'].includes(l.event as string))
      .map(({ event, outcome, reason: why, via }) => ({ event, outcome, reason: why, via }));
  }

  return {
    ctx,
    capture,
    post,
    passwordLink,
    signInLink,
    set,
    click,
    q,
    userRows,
    linkRow,
    credential,
    live,
    member,
    reason,
    registerEvents,
  };
}

describe('setting a password, open registration (065 US2)', () => {
  const h = harness('open');
  const { ctx, capture } = h;

  /** Every refusal of a link gives this one answer. */
  async function gone(res: Response) {
    expect(res.status).toBe(410);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    const body = await json(res);
    delete body.requestId;
    delete body.instance;
    return body;
  }
  const GONE = { type: '/problems/gone', title: 'Gone', status: 410 };
  async function refusedAs(res: Response, why: string) {
    expect(await gone(res)).toMatchObject(GONE);
    await capture.flush();
    expectDecision(capture.lines, 'auth.password_set', { outcome: 'failed', reason: why });
    capture.lines.length = 0;
  }

  it('registers a stranger with the rows and events of a sign-in link', async () => {
    const byLink = nextEmail();
    const token0 = await h.signInLink(byLink);
    expect(await h.userRows(byLink)).toEqual([]);
    expect((await h.click(token0)).status).toBe(303);
    const expected = await h.registerEvents();
    capture.lines.length = 0;

    const email = nextEmail();
    const token = await h.passwordLink(email);
    expect(await h.userRows(email)).toEqual([]);
    const res = await h.set(token, ` ${email.toUpperCase()} `);

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ next: '/', created: true });
    expect(await h.registerEvents()).toEqual(expected);
    const [user] = await h.userRows(email);
    const [other] = await h.userRows(byLink);
    expect(user.registered_via).toBe(other.registered_via);
    expect(
      await h.q(
        'SELECT 1 FROM decks d JOIN users u ON u.account_id = d.owner_account_id WHERE u.id = $1',
        [user.id],
      ),
    ).toHaveLength(1);
    expect(await verifyPassword((await h.credential(user.id))!.passwordHash, PASSWORD)).toBe(true);
    const cookie = sessionTokenFromSetCookie(res)!;
    const me = await ctx.app.request('/me', { headers: { Cookie: `gobbit_session=${cookie}` } });
    expect((await json(me)).user.id).toBe(user.id);
    expect(expectDecision(capture.lines, 'auth.password_set', { outcome: 'set' })).toMatchObject({
      userId: user.id,
      created: true,
      replaced: false,
      sessionsRevoked: 0,
      devicesForgotten: 0,
    });
  });

  it('keeps a safe next path', async () => {
    const email = nextEmail();
    const token = await h.passwordLink(email, { next: '/d/family' });
    expect((await json(await h.set(token, email))).next).toBe('/d/family');
  });

  it('a wrong length is 400 and leaves the link usable', async () => {
    const email = nextEmail();
    const token = await h.passwordLink(email);
    for (const bad of ['elevenchars', 'x'.repeat(129), 'x'.repeat(600)]) {
      const res = await h.set(token, email, bad);
      expect(res.status).toBe(400);
      expect(await res.text()).not.toContain(bad);
    }
    expect((await h.linkRow(token)).usedAt).toBeNull();
    expect((await h.set(token, email)).status).toBe(200);
  });

  it('refuses every unusable link with one 410 body and the right reason', async () => {
    const bodies: unknown[] = [];
    const check = async (res: Response, why: string) => {
      const copy = res.clone();
      await refusedAs(res, why);
      bodies.push(await gone(copy));
    };

    await check(await h.set('nope', nextEmail()), 'invalid');

    const email = nextEmail();
    const token = await h.passwordLink(email);
    await check(await h.set(token, nextEmail()), 'address_mismatch');
    const plain = await h.signInLink(email);
    await check(await h.set(plain, email), 'wrong_kind');
    expect((await h.linkRow(plain)).usedAt).toBeNull();
    expect((await h.linkRow(token)).usedAt).toBeNull();
    expect(await h.userRows(email)).toEqual([]);

    expect((await h.set(token, email)).status).toBe(200);
    await check(await h.set(token, email), 'used');

    const late = nextEmail();
    const stale = await h.passwordLink(late);
    await h.q("UPDATE magic_links SET expires_at = now() - interval '1 minute' WHERE email = $1", [
      late,
    ]);
    await check(await h.set(stale, late), 'expired');

    const { user } = await h.member();
    const closing = await h.passwordLink(user.email);
    await ctx.t.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, user.id));
    await check(await h.set(closing, user.email), 'closed');
    expect((await h.linkRow(closing)).usedAt).toBeNull();

    for (const body of bodies) expect(body).toEqual(bodies[0]);
  });

  it('a flagged link is refused at the callback and still works', async () => {
    const email = nextEmail();
    const token = await h.passwordLink(email);
    const res = await h.click(token);
    expect(res.status).toBe(303);
    expect(h.reason(res)).toBe('invalid');
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect((await h.set(token, email)).status).toBe(200);
  });

  it('two submissions of one link at once give one winner', async () => {
    const email = nextEmail();
    const token = await h.passwordLink(email);
    const res = await Promise.all([h.set(token, email), h.set(token, email)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 410]);
    await capture.flush();
    expectDecision(capture.lines, 'auth.password_set', { outcome: 'failed', reason: 'used' });
  });

  it('two password links of one address at once give one 200 and one 410', async () => {
    const { user } = await h.member();
    for (let i = 0; i < 2; i++) {
      const a = await h.passwordLink(user.email);
      const b = await h.passwordLink(user.email);
      const res = await Promise.all([h.set(a, user.email), h.set(b, user.email)]);
      expect(res.map((r) => r.status).sort()).toEqual([200, 410]);
      expect(await h.live(user.id)).toHaveLength(1);
      await h.q('DELETE FROM rate_limit_counters');
    }
  });

  it('a failure after the credential write changes nothing', async () => {
    const { user } = await h.member();
    const token = await h.passwordLink(user.email);
    const before = await h.credential(user.id);
    await h.q(`CREATE FUNCTION fail_session() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'injected'; END $$`);
    await h.q(
      'CREATE TRIGGER fail_session BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION fail_session()',
    );
    try {
      expect((await h.set(token, user.email)).status).toBe(500);
    } finally {
      await h.q('DROP TRIGGER fail_session ON sessions');
      await h.q('DROP FUNCTION fail_session');
    }
    expect((await h.linkRow(token)).usedAt).toBeNull();
    expect((await h.credential(user.id))!.passwordHash).toBe(before!.passwordHash);
    expect(await h.live(user.id)).toHaveLength(2);
    expect((await h.set(token, user.email)).status).toBe(200);
  });

  it('applies the per-IP limit before hashing', async () => {
    const ip = { 'x-test-ip': '10.99.0.1' };
    for (let i = 0; i < LIMIT; i++) {
      expect((await h.set('nope', nextEmail(), PASSWORD, ip)).status).toBe(410);
    }
    vi.mocked(hashPassword).mockClear();
    const res = await h.set('nope', nextEmail(), PASSWORD, ip);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(hashPassword).not.toHaveBeenCalled();
    await capture.flush();
    expectDecision(capture.lines, 'auth.password_set', { outcome: 'failed', reason: 'per_ip' });
  });

  it('keeps password and token out of logs and answers', async () => {
    const email = nextEmail();
    const token = await h.passwordLink(email);
    const bodies = [
      await (await h.set(token, nextEmail(), 'unmistakable-secret-1')).text(),
      await (await h.set(token, email, 'unmistakable-secret-2')).text(),
      await (await h.set(token, email, 'unmistakable-secret-3')).text(),
    ];
    await capture.flush();
    const all = `${JSON.stringify(capture.lines)}${bodies.join('')}`;
    for (const secret of ['unmistakable', token, email]) expect(all).not.toContain(secret);
  });

  it('refuses a password link request on a deck host', async () => {
    const hostname = 'set.deck.test';
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status: 'active', providerId: 'p-set' });
    const res = await h.post(
      '/auth/magic-link',
      { email: nextEmail(), setPassword: true },
      { host: hostname, Origin: `http://${hostname}` },
    );
    expect(res.status).toBe(400);
    expect((await json(res)).type).toBe('/problems/validation');
    expect(ctx.mailer.sent).toHaveLength(0);
  });

  // D653 (US3): replacing ends everything issued before it.
  describe('replacing a password', () => {
    async function deckDomain() {
      const hostname = `r${++seq}.deck.test`;
      const deck = await createDeck(ctx.t.db, ctx.world.owner);
      const [domain] = await ctx.t.db
        .insert(deckDomains)
        .values({ deckId: deck.id, hostname, status: 'active', providerId: `p-${seq}` })
        .returning();
      return { hostname, domain };
    }
    async function handoffLink(email: string, domainId: string) {
      const token = generateToken();
      await ctx.t.db.insert(magicLinks).values({
        email,
        tokenHash: hashToken(token),
        purpose: 'handoff',
        domainId,
        expiresAt: new Date(Date.now() + 60_000),
      });
      return token;
    }

    it('ends every session and the old password, and reports the count', async () => {
      const { user, cookie, bearer } = await h.member();
      const { domain } = await deckDomain();
      await openSession(ctx.t.db, user, { kind: 'cookie' });
      await ctx.t.db.insert(sessions).values({
        userId: user.id,
        tokenHash: hashToken(generateToken()),
        kind: 'cookie',
        domainId: domain.id,
        expiresAt: new Date(Date.now() + 60_000),
      });
      await ctx.t.db.insert(rememberedDevices).values({
        tokenHash: hashToken(generateToken()),
        userId: user.id,
        domainId: domain.id,
        passedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });
      const token = await h.passwordLink(user.email);

      const res = await h.set(token, user.email);

      expect(await json(res)).toEqual({ next: '/', created: false });
      expect(await h.live(user.id)).toHaveLength(1);
      for (const headers of <Record<string, string>[]>[
        { Cookie: `gobbit_session=${cookie}` },
        { Authorization: `Bearer ${bearer}` },
      ]) {
        expect((await ctx.app.request('/me', { headers })).status).toBe(401);
      }
      const signIn = (password: string) =>
        h.post('/auth/password/sign-in', { identifier: user.email, password });
      expect((await signIn(OLD)).status).toBe(401);
      expect((await signIn(PASSWORD)).status).toBe(204);
      await capture.flush();
      expect(expectDecision(capture.lines, 'auth.password_set', { outcome: 'set' })).toMatchObject({
        replaced: true,
        created: false,
        sessionsRevoked: 4,
        devicesForgotten: 1,
      });
    });

    it('stops unused hand-off and password links, not sign-in links or ingest tokens', async () => {
      const { user, cookie } = await h.member();
      const { hostname, domain } = await deckDomain();
      const created = await h.post(
        '/me/ingest-tokens',
        { label: 'phone' },
        { Cookie: `gobbit_session=${cookie}`, Origin: TEST_API_URL },
      );
      expect(created.status).toBe(201);
      const handoff = await handoffLink(user.email, domain.id);
      const second = await h.passwordLink(user.email);
      const plain = await h.signInLink(user.email);
      const token = await h.passwordLink(user.email);

      expect((await h.set(token, user.email)).status).toBe(200);

      expect(h.reason(await h.click(handoff, { host: hostname }))).toBe('expired');
      expect((await h.set(second, user.email)).status).toBe(410);
      expect((await h.click(plain)).headers.get('Set-Cookie')).toContain('gobbit_session=');
      expect(
        await h.q('SELECT revoked_at FROM ingest_tokens WHERE user_id = $1', [user.id]),
      ).toEqual([{ revoked_at: null }]);
    });

    it('leaves no deck-domain session behind a hand-off being used at that moment', async () => {
      const { user } = await h.member();
      const { domain } = await deckDomain();
      const handoff = await handoffLink(user.email, domain.id);
      const token = await h.passwordLink(user.email);

      // The hand-off's own transaction, held open between using its link and opening its session.
      const client = await ctx.t.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('UPDATE magic_links SET used_at = now() WHERE token_hash = $1', [
          hashToken(handoff),
        ]);
        const pending = h.set(token, user.email);
        await vi.waitFor(
          async () => {
            const waiting = await h.q(
              "SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%magic_links%' AND datname = current_database()",
            );
            expect(waiting).toHaveLength(1);
          },
          { timeout: 10_000 },
        );
        await client.query(
          `INSERT INTO sessions (user_id, token_hash, kind, domain_id, expires_at)
           VALUES ($1, $2, 'cookie', $3, now() + interval '1 day')`,
          [user.id, hashToken(generateToken()), domain.id],
        );
        await client.query('COMMIT');
        expect((await pending).status).toBe(200);
      } finally {
        // A no-op after COMMIT; after a failure it frees the row lock before the client is reused.
        await client.query('ROLLBACK');
        client.release();
      }
      const left = await h.live(user.id);
      expect(left.map((s) => s.domainId)).toEqual([null]);
    });

    it('cannot be done with a session alone', async () => {
      const { user, cookie } = await h.member();
      const headers = { Cookie: `gobbit_session=${cookie}`, Origin: TEST_API_URL };
      const without = await h.post(
        '/auth/password',
        { email: user.email, password: PASSWORD },
        headers,
      );
      expect(without.status).toBe(400);
      expect((await h.set(cookie, user.email, PASSWORD, headers)).status).toBe(410);
      expect(await verifyPassword((await h.credential(user.id))!.passwordHash, OLD)).toBe(true);
      expect(await h.live(user.id)).toHaveLength(2);
    });
  });
});

describe('setting a password through invitations, waitlist mode (065 US2)', () => {
  const h = harness('waitlist');
  const { ctx, capture } = h;

  async function invite(deckId: string, email: string) {
    const res = await ctx.app.request(`/decks/${deckId}/invites`, {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ email, role: 'reader' }),
    });
    expect([200, 201]).toContain(res.status);
  }
  async function inviteLink(deckId: string) {
    const res = await ctx.app.request(`/decks/${deckId}/invite-links`, {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
    });
    const link = await json(res);
    return { id: link.id as string, t: new URL(link.url).searchParams.get('t')! };
  }
  const memberOf = (deckId: string, email: string) =>
    h.q(
      `SELECT m.role, (m.accepted_at IS NOT NULL) AS accepted FROM memberships m
       JOIN users u ON u.id = m.user_id WHERE u.email = $1 AND m.deck_id = $2`,
      [email, deckId],
    );

  it('registers through a waiting deck invite as a sign-in link does', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const [byLink, email] = [nextEmail(), nextEmail()];
    await invite(deck.id, byLink);
    await invite(deck.id, email);
    ctx.mailer.clear();
    capture.lines.length = 0;
    await h.click(await h.signInLink(byLink));
    const expected = await h.registerEvents();
    capture.lines.length = 0;

    const res = await h.set(await h.passwordLink(email), email);

    expect(res.status).toBe(200);
    expect((await json(res)).created).toBe(true);
    expect(await h.registerEvents()).toEqual(expected);
    const [user] = await h.userRows(email);
    const [other] = await h.userRows(byLink);
    expect(user).toMatchObject({ registered_via: 'deck_invite' });
    expect(user.registered_by).toBe(other.registered_by);
    expect(await memberOf(deck.id, email)).toEqual(await memberOf(deck.id, byLink));
  });

  it('registers and joins through a link invite', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const { t } = await inviteLink(deck.id);
    const email = nextEmail();

    const res = await h.set(await h.passwordLink(email, { invite: t }), email);

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ next: `/d/${deck.slug}`, created: true });
    expect(await h.userRows(email)).toMatchObject([
      { registered_via: 'link_invite', registered_by: ctx.world.owner.id },
    ]);
    expect(await memberOf(deck.id, email)).toEqual([{ role: 'reader', accepted: true }]);
  });

  it('refuses when the invitation is gone, and makes no account', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const { id, t } = await inviteLink(deck.id);
    const email = nextEmail();
    const token = await h.passwordLink(email, { invite: t });
    await h.q('UPDATE deck_invite_links SET revoked_at = now() WHERE id = $1', [id]);

    const res = await h.set(token, email);

    expect(res.status).toBe(410);
    expect(await h.userRows(email)).toEqual([]);
    expect((await h.linkRow(token)).usedAt).toBeNull();
    await capture.flush();
    expectDecision(capture.lines, 'auth.password_set', {
      outcome: 'failed',
      reason: 'invite_gone',
    });
  });
});
