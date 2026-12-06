import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { googleIdentities, sessions, users } from '@gobbit/db';
import { createAccountUser } from '@gobbit/db/test';
import { GOOGLE_COOKIE, SESSION_COOKIE } from '../src/lib/cookies';
import type { GoogleClient } from '../src/google/client';
import { captureLogger, expectDecision } from './capture-logger';
import { json, sessionTokenFromSetCookie, setupApiTest, tokenFromMail } from './helpers';

const APP_URL = 'http://app.test';
const CLIENT_ID = 'client-id';
const SECRET_NAME = 'Secret Person';
const TOKEN_MARK = 'tok-marker-do-not-store';

type Claims = { sub: string; email: string; email_verified: boolean };

let seq = 0;
const nextIp = () => `10.5.0.${++seq}`;

describe('google sign-in for existing accounts (058 US1)', () => {
  const capture = captureLogger();
  let nonce = '';
  let claims: Claims;
  const googleClient: GoogleClient = {
    authorizeUrl: async (p) => {
      nonce = p.nonce;
      return `https://google.test/authorize?state=${p.state}`;
    },
    exchangeCode: async () => {
      const body = {
        iss: 'https://accounts.google.com',
        aud: CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce,
        name: SECRET_NAME,
        picture: 'https://google.test/photo',
        marker: TOKEN_MARK,
        ...claims,
      };
      return `h.${Buffer.from(JSON.stringify(body)).toString('base64url')}.s`;
    },
  };
  const ctx = setupApiTest({
    env: {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
    },
    googleClient,
    logger: capture.logger,
  });

  beforeEach(() => ctx.mailer.clear());

  async function trip(c: Claims, extraCookie = '') {
    claims = c;
    const ip = nextIp();
    const start = await ctx.app.request('/auth/google/start', { headers: { 'x-test-ip': ip } });
    expect(start.status).toBe(302);
    const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
      start.headers.get('Set-Cookie') ?? '',
    )![1];
    return ctx.app.request(`/auth/google/callback?code=c&state=${state}`, {
      headers: { 'x-test-ip': ip, Cookie: `${GOOGLE_COOKIE}=${state}${extraCookie}` },
    });
  }

  const identityOf = (userId: string) =>
    ctx.t.db.select().from(googleIdentities).where(eq(googleIdentities.userId, userId));
  const sessionCount = async (userId: string) =>
    (await ctx.t.db.select().from(sessions).where(eq(sessions.userId, userId))).length;
  const me = (res: Response) =>
    ctx.app.request('/me', {
      headers: { Cookie: `${SESSION_COOKIE}=${sessionTokenFromSetCookie(res)}` },
    });
  const member = (email: string) => createAccountUser(ctx.t.db, { email });
  const ok = (email: string, sub: string): Claims => ({ sub, email, email_verified: true });

  it('signs in by verified address: no mail, session, identity linked, same landing as a link', async () => {
    const u = await member('g-linked@example.test');
    const res = await trip(ok('G-Linked@Example.test', 'sub-linked'));
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/`);
    expect(ctx.mailer.sent).toHaveLength(0);
    expect((await json(await me(res))).user.id).toBe(u.id);
    expect(await identityOf(u.id)).toMatchObject([{ subject: 'sub-linked' }]);
    expectDecision(capture.lines, 'auth.google_callback', { outcome: 'signed_in' });
  });

  it('a mail link and Google reach one user, with the same /me', async () => {
    const u = await member('g-both@example.test');
    const g = await trip(ok(u.email, 'sub-both'));
    const gMe = await json(await me(g));
    const ip = nextIp();
    await ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-ip': ip },
      body: JSON.stringify({ email: u.email }),
    });
    const cb = await ctx.app.request(
      `/auth/callback?token=${encodeURIComponent(tokenFromMail(ctx.mailer))}`,
      { headers: { 'x-test-ip': ip } },
    );
    const mMe = await json(await me(cb));
    expect(mMe.user).toEqual(gMe.user);
    expect(mMe.user.id).toBe(u.id);
    expect(cb.headers.get('Location')).toBe(g.headers.get('Location'));
    expect(await ctx.t.db.select().from(users).where(eq(users.email, u.email))).toHaveLength(1);
  });

  it('keeps signing in by sub after an address change', async () => {
    const u = await member('g-moved@example.test');
    await trip(ok(u.email, 'sub-moved'));
    const res = await trip(ok('g-moved-new@example.test', 'sub-moved'));
    expect(res.status).toBe(303);
    expect((await json(await me(res))).user.id).toBe(u.id);
    expect(capture.lines.some((l) => l.identity === 'matched')).toBe(true);
    expect(
      await ctx.t.db.select().from(users).where(eq(users.email, 'g-moved-new@example.test')),
    ).toHaveLength(0);
  });

  it('signs in by sub, not the other account, when the new address belongs to someone else', async () => {
    const a = await member('g-a@example.test');
    const b = await member('g-b@example.test');
    await trip(ok(a.email, 'sub-a'));
    const res = await trip(ok(b.email, 'sub-a'));
    expect((await json(await me(res))).user.id).toBe(a.id);
    expect(await sessionCount(b.id)).toBe(0);
    expect(await identityOf(b.id)).toHaveLength(0);
    expect(capture.lines.some((l) => l.identity === 'mismatch')).toBe(true);
  });

  it('signs in as the Google account when the browser holds another account session (AC3)', async () => {
    const x = await member('g-held-x@example.test');
    const y = await member('g-held-y@example.test');
    const xRes = await trip(ok(x.email, 'sub-held-x'));
    const xToken = sessionTokenFromSetCookie(xRes)!;
    const xCookie = `${SESSION_COOKIE}=${xToken}`;

    const res = await trip(ok(y.email, 'sub-held-y'), `; ${xCookie}`);
    expect(res.status).toBe(303);
    const yToken = sessionTokenFromSetCookie(res)!;
    expect(yToken).toBeTruthy();
    expect(yToken).not.toBe(xToken);
    expect((await json(await me(res))).user.id).toBe(y.id);

    // Like a mail link, the old session is left alone.
    const still = await ctx.app.request('/me', { headers: { Cookie: xCookie } });
    expect((await json(still)).user.id).toBe(x.id);
  });

  it('refuses an unverified address and changes nothing', async () => {
    const u = await member('g-unver@example.test');
    const res = await trip({ ...ok(u.email, 'sub-unver'), email_verified: false });
    expect(res.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=google_unverified`);
    expect(sessionTokenFromSetCookie(res)).toBeFalsy();
    expect(await identityOf(u.id)).toHaveLength(0);
    expect(await sessionCount(u.id)).toBe(0);
    expectDecision(capture.lines, 'auth.google_callback', {
      outcome: 'failed',
      reason: 'unverified',
    });
  });

  it('refuses an account that already has another Google identity (identity_conflict)', async () => {
    const u = await member('g-conflict@example.test');
    await trip(ok(u.email, 'sub-first'));
    const sessionsBefore = await sessionCount(u.id);
    const res = await trip(ok(u.email, 'sub-second'));
    expect(res.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=google_failed`);
    expect(await sessionCount(u.id)).toBe(sessionsBefore);
    expect(await identityOf(u.id)).toMatchObject([{ subject: 'sub-first' }]);
    expectDecision(capture.lines, 'auth.google_callback', {
      outcome: 'failed',
      reason: 'identity_conflict',
    });
  });

  it('keeps nothing from the ID token beyond sub, and logs none of it (FR-012, FR-013)', async () => {
    const email = 'g-privacy@example.test';
    const u = await member(email);
    const before = (await ctx.t.db.select().from(users).where(eq(users.id, u.id)))[0];
    await trip(ok(email, 'sub-privacy'));
    await capture.flush();

    const after = (await ctx.t.db.select().from(users).where(eq(users.id, u.id)))[0];
    expect(after).toEqual(before);
    const ids = await identityOf(u.id);
    expect(Object.keys(ids[0]).sort()).toEqual(['createdAt', 'id', 'subject', 'userId']);

    const { rows } = await ctx.t.pool.query(
      `SELECT g::text AS t FROM google_identities g WHERE user_id = $1
       UNION ALL SELECT s::text FROM google_sign_ins s`,
      [u.id],
    );
    const stored = rows.map((r) => r.t).join('\n');
    for (const secret of [SECRET_NAME, TOKEN_MARK, 'photo', email]) {
      expect(stored).not.toContain(secret);
    }
    const logged = JSON.stringify(capture.lines);
    for (const secret of [SECRET_NAME, TOKEN_MARK, 'photo', email, 'sub-privacy']) {
      expect(logged).not.toContain(secret);
    }
  });
});
