import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { authenticatorApps, passwordCredentials, sessions, type UserRow } from '@gobbit/db';
import { createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { hashPassword } from '../src/auth/password-hash';
import type { GoogleClient } from '../src/google/client';
import { GOOGLE_COOKIE, SESSION_COOKIE } from '../src/lib/cookies';
import { hashToken } from '../src/lib/tokens';
import { lockAddress } from '../src/repositories/users.repo';
import { json, sessionTokenFromSetCookie, setupApiTest, tokenFromMail } from './helpers';

const CLIENT_ID = 'client-id';
const PASSWORD = 'correct horse battery';

let seq = 0;
const nextIp = () => `10.72.0.${++seq}`;

/** 072 US2 (D719, D720, D728): every way in opens a pending session; copies carry the pass. */
describe('second step at sign-in', () => {
  let nonce = '';
  let claims = { sub: '', email: '' };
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
        email_verified: true,
        ...claims,
      };
      return `h.${Buffer.from(JSON.stringify(body)).toString('base64url')}.s`;
    },
  };
  const ctx = setupApiTest({
    env: {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
      CLIENT_IP_HEADER: 'x-test-ip',
    },
    googleClient,
  });

  const withIp = (headers: Record<string, string> = {}) => ({
    'Content-Type': 'application/json',
    'x-test-ip': nextIp(),
    ...headers,
  });
  const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    ctx.app.request(path, {
      method: 'POST',
      headers: withIp(headers),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const get = (path: string, headers: Record<string, string> = {}) =>
    ctx.app.request(path, { headers: withIp(headers) });

  const cookieOf = (token: string) => ({ Cookie: `${SESSION_COOKIE}=${token}` });
  const bearerOf = (token: string) => ({ Authorization: `Bearer ${token}` });

  const addMethod = (user: UserRow) =>
    ctx.t.db
      .insert(authenticatorApps)
      .values({ userId: user.id, keySealed: 'sealed', confirmedAt: ctx.clock.now(), lastStep: 1 });

  /** An account with a second step and no session. */
  async function person(): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db);
    await addMethod(user);
    return user;
  }

  const passedAt = async (token: string) =>
    (
      await ctx.t.db
        .select()
        .from(sessions)
        .where(eq(sessions.tokenHash, hashToken(token)))
    )[0].secondStepAt;

  async function expectPending(token: string, headers: Record<string, string> = cookieOf(token)) {
    expect(await passedAt(token)).toBeNull();
    const res = await get('/me', headers);
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({
      type: '/problems/second-step-required',
      reason: 'pending',
    });
  }

  /** The session a sign-in response opened is pending. */
  async function expectPendingFrom(res: Response) {
    const token = sessionTokenFromSetCookie(res);
    expect(token, `no session cookie, status ${res.status}`).toBeTruthy();
    await expectPending(token!);
  }

  async function mailLink(email: string, extra: Record<string, unknown> = {}) {
    ctx.mailer.clear();
    expect((await post('/auth/magic-link', { email, ...extra })).status).toBe(200);
    return ctx.mailer.last()!.text!;
  }

  it('mail link', async () => {
    const u = await person();
    await mailLink(u.email);
    await expectPendingFrom(await get(`/auth/callback?token=${tokenFromMail(ctx.mailer)}`));
  });

  it('password', async () => {
    const u = await person();
    await ctx.t.db
      .insert(passwordCredentials)
      .values({ userId: u.id, passwordHash: await hashPassword(PASSWORD) });
    await expectPendingFrom(
      await post('/auth/password/sign-in', { identifier: u.email, password: PASSWORD }),
    );
  });

  it('password reset', async () => {
    const u = await person();
    const token = /#t=([A-Za-z0-9_-]+)/.exec(await mailLink(u.email, { setPassword: true }))![1];
    await expectPendingFrom(
      await post('/auth/password', { token, email: u.email, password: PASSWORD }),
    );
  });

  it('Google', async () => {
    const u = await person();
    claims = { sub: `sub-${u.id}`, email: u.email };
    const ip = { 'x-test-ip': nextIp() };
    const start = await get('/auth/google/start', ip);
    const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
      start.headers.get('Set-Cookie') ?? '',
    )![1];
    await expectPendingFrom(
      await get(`/auth/google/callback?code=c&state=${state}`, {
        ...ip,
        Cookie: `${GOOGLE_COOKIE}=${state}`,
      }),
    );
  });

  it('invite', async () => {
    const u = await person();
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    ctx.mailer.clear();
    const invited = await post(
      `/decks/${deck.id}/invites`,
      { email: u.email, role: 'reader' },
      ctx.as(),
    );
    expect(invited.status).toBeLessThan(300);
    await expectPendingFrom(await get(`/auth/callback?token=${tokenFromMail(ctx.mailer)}`));
  });

  it('reopening a closed account', async () => {
    const u = await person();
    await ctx.sessionFor(u);
    ctx.mailer.clear();
    const closed = await post(
      '/me/deletion',
      { confirm: true, acknowledged: true, decks: [] },
      ctx.as(u.email),
    );
    expect(closed.status).toBe(204);
    const token = /t=([^\s"]+)/.exec(ctx.mailer.sent.find((m) => m.to === u.email)!.text!)![1];
    await expectPendingFrom(await post('/auth/reopen', { token }));
  });

  it('a session open on another device becomes pending when a method is added', async () => {
    const u = await createAccountUser(ctx.t.db);
    const here = await openSession(ctx.t.db, u, { kind: 'cookie', secondStepAt: null });
    const there = await openSession(ctx.t.db, u, { kind: 'cookie', secondStepAt: null });
    expect((await get('/me', cookieOf(there.token))).status).toBe(200);

    await addMethod(u);
    await ctx.t.db
      .update(sessions)
      .set({ secondStepAt: ctx.clock.now() })
      .where(eq(sessions.id, here.session.id));

    await expectPending(there.token);
    expect((await get('/me', cookieOf(here.token))).status).toBe(200);
  });

  const exchange = async (cookie: string) => {
    const res = await post('/auth/token-exchange', undefined, cookieOf(cookie));
    expect(res.status).toBe(200);
    return (await json(res)).token as string;
  };
  const removeApp = (cookie: string) =>
    ctx.app.request('/me/second-step/app', {
      method: 'DELETE',
      headers: withIp(cookieOf(cookie)),
    });

  it('a token made from a confirmed session is confirmed until the step is turned off', async () => {
    const u = await person();
    const { token: cookie } = await openSession(ctx.t.db, u, {
      kind: 'cookie',
      secondStepAt: ctx.clock.now(),
    });
    const bearer = await exchange(cookie);
    expect(await passedAt(bearer)).toEqual(await passedAt(cookie));
    expect((await get('/me', bearerOf(bearer))).status).toBe(200);

    expect((await removeApp(cookie)).status).toBe(204);
    expect(await passedAt(bearer)).toBeNull();
  });

  it('a token made before the step was set up becomes pending', async () => {
    const u = await createAccountUser(ctx.t.db);
    const { token: cookie } = await openSession(ctx.t.db, u, {
      kind: 'cookie',
      secondStepAt: null,
    });
    const bearer = await exchange(cookie);
    await addMethod(u);
    await expectPending(bearer, bearerOf(bearer));
  });

  it('an exchange that races with removing the last method leaves no confirmed token', async () => {
    const u = await person();
    const { token: cookie } = await openSession(ctx.t.db, u, {
      kind: 'cookie',
      secondStepAt: ctx.clock.now(),
    });

    // A removal held open under the address lock: the exchange still reads the old, passed session.
    let pending!: Promise<string>;
    await ctx.t.db.transaction(async (tx) => {
      await lockAddress(tx, u.email);
      await tx.delete(authenticatorApps).where(eq(authenticatorApps.userId, u.id));
      await tx.update(sessions).set({ secondStepAt: null }).where(eq(sessions.userId, u.id));
      pending = exchange(cookie);
      await sleep(500);
    });

    expect(await passedAt(await pending)).toBeNull();
  });
});
