import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { deckDomains, passwordCredentials, sessions, users, type UserRow } from '@gobbit/db';
import { createAccountUser, createDeck } from '@gobbit/db/test';
import { hashPassword } from '../src/auth/password-hash';
import { captureLogger, expectDecision } from './capture-logger';
import { json, sessionTokenFromSetCookie, setupApiTest, TEST_API_URL } from './helpers';

const PASSWORD = 'correct horse battery';
const WRONG = 'wrong horse battery';
let seq = 0;
const nextIp = () => `10.65.0.${++seq}`;

/** 065 US1: sign in with an address or username and a password. */
describe('password sign-in (065)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { CLIENT_IP_HEADER: 'x-test-ip' },
    logger: capture.logger,
  });
  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  async function person(password: string | null = PASSWORD): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db, { username: `Signer${++seq}` });
    if (password) {
      await ctx.t.db
        .insert(passwordCredentials)
        .values({ userId: user.id, passwordHash: await hashPassword(password) });
    }
    return user;
  }

  const signIn = (
    identifier: string,
    password = PASSWORD,
    headers: Record<string, string> = {},
    ip = nextIp(),
  ) =>
    ctx.app.request('/auth/password/sign-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-ip': ip, ...headers },
      body: JSON.stringify({ identifier, password }),
    });

  /** Everything a caller can see, minus the per-request id. */
  async function seen(res: Response) {
    const headers = [...res.headers].filter(([name]) => !['x-request-id', 'date'].includes(name));
    return { status: res.status, headers, body: await res.text() };
  }

  const liveSessions = (userId: string) =>
    ctx.t.db.select().from(sessions).where(eq(sessions.userId, userId));

  it('signs in by address and by username in capitals', async () => {
    const u = await person();
    for (const identifier of [` ${u.email.toUpperCase()} `, u.username!.toUpperCase()]) {
      const res = await signIn(identifier);
      expect(res.status).toBe(204);
      const cookie = sessionTokenFromSetCookie(res)!;
      const me = await ctx.app.request('/me', { headers: { Cookie: `gobbit_session=${cookie}` } });
      expect(me.status).toBe(200);
      expect((await json(me)).user.id).toBe(u.id);
    }
    await capture.flush();
    const line = expectDecision(capture.lines, 'auth.password_sign_in', { outcome: 'signed_in' });
    expect(line.userId).toBe(u.id);
  });

  it('the old username stops working after a rename', async () => {
    const u = await person();
    const next = `Renamed${seq}`;
    await ctx.t.db.update(users).set({ username: next }).where(eq(users.id, u.id));
    expect((await signIn(u.username!)).status).toBe(401);
    expect((await signIn(next)).status).toBe(204);
  });

  it('answers the four failures with equal 401s', async () => {
    const good = await person();
    const bare = await person(null);
    const closed = await person();
    await ctx.t.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, closed.id));

    const answers = [];
    for (const [identifier, password, reason] of [
      ['nobody@example.test', PASSWORD, 'unknown'],
      [bare.email, PASSWORD, 'no_password'],
      [good.email, WRONG, 'wrong_password'],
      [closed.email, PASSWORD, 'closed'],
      [closed.username!, PASSWORD, 'closed'],
    ]) {
      capture.lines.length = 0;
      const answer = await seen(await signIn(identifier, password));
      expect(answer.status).toBe(401);
      expect(answer.headers.map(([name]) => name)).not.toContain('set-cookie');
      answers.push(answer);
      await capture.flush();
      expectDecision(capture.lines, 'auth.password_sign_in', { outcome: 'refused', reason });
    }
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(JSON.parse(answers[0].body).type).toBe('/problems/sign-in-refused');
  });

  it.each([
    ['a known address', async () => (await person()).email],
    ['an unknown address', async () => `ghost${++seq}@example.test`],
  ])('the eleventh try for %s is 429, the mail link still works', async (_name, address) => {
    const email = await address();
    for (let i = 0; i < 10; i++) {
      expect((await signIn(email, WRONG)).status).toBe(401);
    }
    const res = await signIn(email, PASSWORD);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    const link = await ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-ip': nextIp() },
      body: JSON.stringify({ email }),
    });
    expect(link.status).toBe(200);
    await capture.flush();
    expectDecision(capture.lines, 'auth.password_sign_in', {
      outcome: 'refused',
      reason: 'per_identifier',
    });
  });

  it('refuses a form-encoded post', async () => {
    const u = await person();
    const res = await ctx.app.request('/auth/password/sign-in', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: TEST_API_URL,
        'x-test-ip': nextIp(),
      },
      body: new URLSearchParams({ identifier: u.email, password: PASSWORD }).toString(),
    });
    expect(res.status).toBe(415);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(await res.text()).not.toContain(PASSWORD);
  });

  it('a validation problem never echoes the password', async () => {
    const long = `leaky-${'x'.repeat(600)}`;
    const res = await signIn('nobody@example.test', long);
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain('leaky-');
  });

  it('refuses a NUL byte as input validation, logging no identifier', async () => {
    const res = await signIn('unmistakable\u0000x');
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain('unmistakable');
    await capture.flush();
    expect(JSON.stringify(capture.lines)).not.toContain('unmistakable');
  });

  it('answers on a deck host as other main-only routes do', async () => {
    const hostname = 'password.deck.test';
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status: 'active', providerId: 'p-password' });
    const u = await person();
    const mainOnly = await ctx.app.request('/auth/google/start', { headers: { host: hostname } });
    const res = await signIn(u.email, PASSWORD, { host: hostname, Origin: `http://${hostname}` });
    expect(res.status).toBe(mainOnly.status);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(await liveSessions(u.id)).toHaveLength(0);
  });

  it('ignores a stale session cookie', async () => {
    const u = await person();
    const res = await signIn(u.email, PASSWORD, {
      Cookie: 'gobbit_session=stale',
      Origin: TEST_API_URL,
    });
    expect(res.status).toBe(204);
  });

  it('leaves neither password nor identifier in logs or answers', async () => {
    const u = await person('unmistakable-secret-1');
    const bodies = [
      await (await signIn(u.username!, 'unmistakable-secret-1')).text(),
      await (await signIn(u.email.toUpperCase(), 'unmistakable-secret-2')).text(),
      await (await signIn('Unmistakable.Stranger', 'unmistakable-secret-3')).text(),
    ];
    await capture.flush();
    expect(capture.lines.length).toBeGreaterThan(0);
    const all = `${JSON.stringify(capture.lines)}${bodies.join('')}`.toLowerCase();
    for (const secret of ['unmistakable', u.email, u.username!]) {
      expect(all).not.toContain(secret.toLowerCase());
    }
  });

  it('refuses as changed when the credential is replaced after verification', async () => {
    const u = await person();
    const replacement = await hashPassword('a brand new password');
    const client = await ctx.t.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE password_credentials SET password_hash = $1 WHERE user_id = $2', [
        replacement,
        u.id,
      ]);
      // The plain read still sees the old hash; the locking re-check has to wait for us.
      const pending = signIn(u.email);
      await vi.waitFor(async () => {
        const { rows } = await ctx.t.pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
        );
        expect(rows.length).toBeGreaterThan(0);
      }, 10_000);
      await client.query('COMMIT');
      expect((await pending).status).toBe(401);
    } finally {
      client.release();
    }
    expect(await liveSessions(u.id)).toHaveLength(0);
    await capture.flush();
    expectDecision(capture.lines, 'auth.password_sign_in', {
      outcome: 'refused',
      reason: 'changed',
    });
  });
});
