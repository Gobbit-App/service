import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { googleIdentities, googleSignIns, sessions, users } from '@gobbit/db';
import { createAccountUser } from '@gobbit/db/test';
import { GOOGLE_COOKIE } from '../src/lib/cookies';
import type { GoogleClient } from '../src/google/client';
import { captureLogger, expectDecision } from './capture-logger';
import { sessionTokenFromSetCookie, setupApiTest } from './helpers';

const APP_URL = 'http://app.test';
const CLIENT_ID = 'client-id';
const errorUrl = (reason: string) => `${APP_URL}/auth/error?reason=${reason}`;

type Claims = { sub: string; email: string; email_verified: boolean };
type Pending = { nonce: string; claims: Claims | 'throw' };

let seq = 0;
const nextIp = () => `10.6.0.${++seq}`;

/** A fake Google whose token answer is chosen per code, so trips can interleave. */
function fakeGoogle() {
  let nonce = '';
  const pending = new Map<string, Pending>();
  const client: GoogleClient = {
    authorizeUrl: async (p) => {
      nonce = p.nonce;
      return `https://google.test/authorize?state=${p.state}`;
    },
    exchangeCode: async ({ code }) => {
      const p = pending.get(code)!;
      if (p.claims === 'throw') throw new Error('google down');
      const body = {
        iss: 'https://accounts.google.com',
        aud: CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce: p.nonce,
        ...p.claims,
      };
      return `h.${Buffer.from(JSON.stringify(body)).toString('base64url')}.s`;
    },
  };
  return { client, pending, lastNonce: () => nonce };
}

const stateFrom = (res: Response) =>
  new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(res.headers.get('Set-Cookie') ?? '')![1];

describe('google sign-in failures (058 US5)', () => {
  const capture = captureLogger();
  const g = fakeGoogle();
  const ctx = setupApiTest({
    env: {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
      MAGIC_LINK_PER_IP_PER_HOUR: '2',
      CALLBACK_PER_IP_PER_HOUR: '2',
    },
    googleClient: g.client,
    logger: capture.logger,
  });

  const start = (ip: string) =>
    ctx.app.request('/auth/google/start', { headers: { 'x-test-ip': ip } });
  const callback = (query: string, ip: string, cookie?: string) =>
    ctx.app.request(`/auth/google/callback?${query}`, {
      headers: { 'x-test-ip': ip, ...(cookie !== undefined && { Cookie: cookie }) },
    });
  const withCookie = (state: string) => `${GOOGLE_COOKIE}=${state}`;

  /** A started trip whose code answers with `claims`; returns what a callback needs. */
  async function begin(claims: Claims | 'throw') {
    const ip = nextIp();
    const res = await start(ip);
    expect(res.status).toBe(302);
    const state = stateFrom(res);
    const code = `code-${state}`;
    g.pending.set(code, { nonce: g.lastNonce(), claims });
    return { ip, state, code };
  }
  const unknown = (n: number): Claims => ({
    sub: `sub-f-${n}`,
    email: `nobody-${n}@example.test`,
    email_verified: true,
  });

  const snapshot = async () => ({
    users: (await ctx.t.db.select().from(users)).length,
    identities: (await ctx.t.db.select().from(googleIdentities)).length,
    sessions: (await ctx.t.db.select().from(sessions)).length,
  });

  /** One failed callback: where it went, nothing changed, cookie cleared, decision recorded. */
  async function expectFailure(
    res: Response,
    before: Awaited<ReturnType<typeof snapshot>>,
    reason: string,
    decision: string,
  ) {
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(errorUrl(reason));
    expect(sessionTokenFromSetCookie(res)).toBeFalsy();
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith(`${GOOGLE_COOKIE}=`));
    expect(cleared).toMatch(/Max-Age=0/);
    expect(await snapshot()).toEqual(before);
    await capture.flush();
    expectDecision(capture.lines, 'auth.google_callback', { outcome: 'failed', reason: decision });
  }

  it('google_cancelled on error=access_denied (no code), reason denied', async () => {
    const t = await begin(unknown(1));
    const before = await snapshot();
    const res = await callback(`error=access_denied&state=${t.state}`, t.ip, withCookie(t.state));
    await expectFailure(res, before, 'google_cancelled', 'denied');
  });

  it('google_cancelled when there is no code at all, reason cancelled', async () => {
    const t = await begin(unknown(2));
    const before = await snapshot();
    const res = await callback(`state=${t.state}`, t.ip, withCookie(t.state));
    await expectFailure(res, before, 'google_cancelled', 'cancelled');
  });

  it('google_failed for an oversized state, recorded invalid_query with no raw values', async () => {
    const ip = nextIp();
    const before = await snapshot();
    const res = await callback(`code=c&state=${'s'.repeat(300)}`, ip);
    await expectFailure(res, before, 'google_failed', 'invalid_query');
    expect(JSON.stringify(capture.lines)).not.toContain('s'.repeat(300));
  });

  it('google_failed with reason provider_error on another Google error', async () => {
    const t = await begin(unknown(3));
    const before = await snapshot();
    const res = await callback(`error=server_error&state=${t.state}`, t.ip, withCookie(t.state));
    await expectFailure(res, before, 'google_failed', 'provider_error');
  });

  it('google_failed when the attempt cookie is missing (state_mismatch)', async () => {
    const t = await begin(unknown(4));
    const before = await snapshot();
    const res = await callback(`code=${t.code}&state=${t.state}`, t.ip);
    await expectFailure(res, before, 'google_failed', 'state_mismatch');
  });

  it('google_failed when the cookie differs from state, and the attempt stays unused', async () => {
    const t = await begin(unknown(5));
    const other = await begin(unknown(55));
    const before = await snapshot();
    const res = await callback(`code=${t.code}&state=${t.state}`, t.ip, withCookie(other.state));
    await expectFailure(res, before, 'google_failed', 'state_mismatch');
    const rows = await ctx.t.db.select().from(googleSignIns);
    expect(rows.filter((r) => r.usedAt === null).length).toBeGreaterThanOrEqual(2);
  });

  it('google_failed for an unknown attempt (replayed)', async () => {
    const before = await snapshot();
    const res = await callback('code=x&state=never-issued', nextIp(), withCookie('never-issued'));
    await expectFailure(res, before, 'google_failed', 'replayed');
  });

  it('google_failed for an expired attempt', async () => {
    const t = await begin(unknown(7));
    await ctx.t.pool.query(`UPDATE google_sign_ins SET expires_at = now() - interval '1 minute'`);
    const before = await snapshot();
    const res = await callback(`code=${t.code}&state=${t.state}`, t.ip, withCookie(t.state));
    await expectFailure(res, before, 'google_failed', 'replayed');
  });

  it('google_failed for an attempt that was already used (a failed trip is not retryable)', async () => {
    const t = await begin({ ...unknown(8), email_verified: false });
    const q = `code=${t.code}&state=${t.state}`;
    const first = await callback(q, t.ip, withCookie(t.state));
    expect(first.headers.get('Location')).toBe(errorUrl('google_unverified'));
    const before = await snapshot();
    const again = await callback(q, t.ip, withCookie(t.state));
    await expectFailure(again, before, 'google_failed', 'replayed');
  });

  it('google_unverified for an unverified address, even for an existing account', async () => {
    const u = await createAccountUser(ctx.t.db, { email: 'g-unver-f@example.test' });
    const t = await begin({ sub: 'sub-f-9', email: u.email, email_verified: false });
    const before = await snapshot();
    const res = await callback(`code=${t.code}&state=${t.state}`, t.ip, withCookie(t.state));
    await expectFailure(res, before, 'google_unverified', 'unverified');
  });

  it('google_failed with reason provider_error when the client throws', async () => {
    const t = await begin('throw');
    const before = await snapshot();
    const res = await callback(`code=${t.code}&state=${t.state}`, t.ip, withCookie(t.state));
    await expectFailure(res, before, 'google_failed', 'provider_error');
  });

  it('two different subs racing to link one user: one wins, the other is identity_conflict, no 500', async () => {
    const u = await createAccountUser(ctx.t.db, { email: 'g-race@example.test' });
    const a = await begin({ sub: 'sub-race-a', email: u.email, email_verified: true });
    const b = await begin({ sub: 'sub-race-b', email: u.email, email_verified: true });
    const results = await Promise.all([
      callback(`code=${a.code}&state=${a.state}`, a.ip, withCookie(a.state)),
      callback(`code=${b.code}&state=${b.state}`, b.ip, withCookie(b.state)),
    ]);
    expect(results.every((r) => r.status === 303)).toBe(true);
    const signedIn = results.filter((r) => sessionTokenFromSetCookie(r));
    const refused = results.filter((r) => !sessionTokenFromSetCookie(r));
    expect(signedIn).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect(refused[0].headers.get('Location')).toBe(errorUrl('google_failed'));
    const ids = await ctx.t.db
      .select()
      .from(googleIdentities)
      .where(eq(googleIdentities.userId, u.id));
    expect(ids).toHaveLength(1);
    expect(await ctx.t.db.select().from(sessions).where(eq(sessions.userId, u.id))).toHaveLength(1);
    await capture.flush();
    expectDecision(capture.lines, 'auth.google_callback', {
      outcome: 'failed',
      reason: 'identity_conflict',
    });
  });

  it('start past the per-IP limit goes to google_failed, recorded refused per_ip', async () => {
    const ip = nextIp();
    const before = await snapshot();
    const attempts = (await ctx.t.db.select().from(googleSignIns)).length;
    expect((await start(ip)).status).toBe(302);
    expect((await start(ip)).status).toBe(302);
    const res = await start(ip);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(errorUrl('google_failed'));
    expect(res.headers.get('Set-Cookie') ?? '').not.toContain(`${GOOGLE_COOKIE}=`);
    expect((await ctx.t.db.select().from(googleSignIns)).length).toBe(attempts + 2);
    expect(await snapshot()).toEqual(before);
    await capture.flush();
    expectDecision(capture.lines, 'auth.google_start', { outcome: 'refused', reason: 'per_ip' });
  });

  it('callback past the per-IP limit goes to google_failed, recorded per_ip, attempt untouched', async () => {
    const t = await begin(unknown(12));
    await callback('error=access_denied', t.ip);
    await callback('error=access_denied', t.ip);
    const before = await snapshot();
    const res = await callback(`code=${t.code}&state=${t.state}`, t.ip, withCookie(t.state));
    await expectFailure(res, before, 'google_failed', 'per_ip');
    const rows = await ctx.t.db.select().from(googleSignIns);
    expect(rows.some((r) => r.usedAt === null)).toBe(true);
  });
});

describe('google sign-in when Google is off (058 US5)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { APP_URL, CLIENT_IP_HEADER: 'x-test-ip' },
    logger: capture.logger,
  });

  it('start and callback answer google_off, recorded refused off, and change nothing', async () => {
    const count = async () => ({
      users: (await ctx.t.db.select().from(users)).length,
      sessions: (await ctx.t.db.select().from(sessions)).length,
      attempts: (await ctx.t.db.select().from(googleSignIns)).length,
    });
    const before = await count();
    const s = await ctx.app.request('/auth/google/start', { headers: { 'x-test-ip': '10.7.0.1' } });
    expect(s.status).toBe(303);
    expect(s.headers.get('Location')).toBe(errorUrl('google_off'));
    expect(s.headers.get('Set-Cookie') ?? '').not.toContain(`${GOOGLE_COOKIE}=`);

    const c = await ctx.app.request('/auth/google/callback?code=c&state=abc', {
      headers: { 'x-test-ip': '10.7.0.1', Cookie: `${GOOGLE_COOKIE}=abc` },
    });
    expect(c.status).toBe(303);
    expect(c.headers.get('Location')).toBe(errorUrl('google_off'));
    expect(sessionTokenFromSetCookie(c)).toBeFalsy();
    expect(c.headers.getSetCookie().find((h) => h.startsWith(`${GOOGLE_COOKIE}=`))).toMatch(
      /Max-Age=0/,
    );
    expect(await count()).toEqual(before);
    await capture.flush();
    expectDecision(capture.lines, 'auth.google_start', { outcome: 'refused', reason: 'off' });
    expectDecision(capture.lines, 'auth.google_callback', { outcome: 'failed', reason: 'off' });
  });
});
