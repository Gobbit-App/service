import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  authenticatorApps,
  deckDomains,
  passwordCredentials,
  recoveryCodes,
  sessions,
  type UserRow,
} from '@gobbit/db';
import { addMember, createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { hashPassword } from '../src/auth/password-hash';
import type { GoogleClient } from '../src/google/client';
import { GOOGLE_COOKIE, SESSION_COOKIE } from '../src/lib/cookies';
import { hashToken } from '../src/lib/tokens';
import { createMagicLinksRepo } from '../src/repositories/magic-links.repo';
import { lockAddress } from '../src/repositories/users.repo';
import { hashRecoveryCode, newRecoveryCodes } from '../src/second-step/recovery-codes';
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

const MAIN = 'app.test';
const ADMIN_EMAIL = 'handoff-admin@example.test';

/** 072 D728, D733: what a deck domain gets from the main address. */
describe('second step and deck domains', () => {
  const ctx = setupApiTest({
    env: { APP_URL: `http://${MAIN}`, CLIENT_IP_HEADER: 'x-test-ip', PLATFORM_ADMINS: ADMIN_EMAIL },
  });

  function send(
    method: string,
    path: string,
    opts: { host?: string; cookie?: string; headers?: Record<string, string>; body?: unknown } = {},
  ) {
    const host = opts.host ?? MAIN;
    return ctx.app.request(path, {
      method,
      headers: {
        host,
        Origin: `http://${host}`,
        'Content-Type': 'application/json',
        'x-test-ip': nextIp(),
        ...(opts.cookie ? { Cookie: opts.cookie } : {}),
        ...opts.headers,
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  }

  const addApp = (user: UserRow) =>
    ctx.t.db
      .insert(authenticatorApps)
      .values({ userId: user.id, keySealed: 'sealed', confirmedAt: ctx.clock.now(), lastStep: 1 });

  const stepAt = async (token: string) =>
    (
      await ctx.t.db
        .select()
        .from(sessions)
        .where(eq(sessions.tokenHash, hashToken(token)))
    )[0].secondStepAt;

  let n = 0;
  /** A member of a deck with a domain, with or without a second step, and a main session. */
  async function setup({ method = true, passed = true } = {}) {
    const user = await createAccountUser(ctx.t.db);
    const codes = newRecoveryCodes();
    if (method) {
      await addApp(user);
      await ctx.t.db
        .insert(recoveryCodes)
        .values(codes.map((c) => ({ userId: user.id, codeHash: hashRecoveryCode(c) })));
    }
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'shared' });
    const hostname = `ss${++n}.deck.test`;
    const [domain] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status: 'active', providerId: `p-${hostname}` })
      .returning();
    await addMember(ctx.t.db, deck, user, 'editor');
    const { token } = await openSession(ctx.t.db, user, {
      kind: 'cookie',
      secondStepAt: method && passed ? ctx.clock.now() : null,
    });
    return { user, codes, deck, domain, hostname, token, cookie: `${SESSION_COOKIE}=${token}` };
  }
  type Setup = Awaited<ReturnType<typeof setup>>;

  const issue = async (s: Setup) => {
    const res = await send('POST', `/decks/${s.deck.id}/handoff`, { cookie: s.cookie, body: {} });
    expect(res.status).toBe(200);
    return new URL((await json(res)).url).searchParams.get('token')!;
  };
  const use = (s: Setup, token: string) =>
    send('GET', `/auth/callback?token=${encodeURIComponent(token)}`, { host: s.hostname });
  const deckToken = (res: Response) =>
    /__Host-gobbit_session=([^;]+)/.exec(res.headers.get('Set-Cookie') ?? '')?.[1];
  const onDeck = (token: string) => `__Host-gobbit_session=${token}`;

  /** The link signs nobody in. */
  async function expectNothing(s: Setup, token: string) {
    const res = await use(s, token);
    expect(res.headers.get('Location')).toMatch(/^\/auth\/error\?reason=/);
    expect(res.headers.get('Set-Cookie')).toBeNull();
  }

  const turnOff = async (s: Setup) =>
    expect((await send('DELETE', '/me/second-step/app', { cookie: s.cookie })).status).toBe(204);

  async function reset(s: Setup) {
    const admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await addApp(admin);
    const { token } = await openSession(ctx.t.db, admin, {
      kind: 'bearer',
      secondStepAt: ctx.clock.now(),
    });
    const res = await send('POST', '/admin/second-step-reset', {
      headers: { Authorization: `Bearer ${token}` },
      body: { email: s.user.email },
    });
    expect(res.status).toBe(204);
  }

  it('a hand-off from a confirmed session is confirmed, with the same time', async () => {
    const s = await setup();
    const deck = deckToken(await use(s, await issue(s)))!;
    expect(await stepAt(deck)).toEqual(await stepAt(s.token));
    expect((await send('GET', '/me', { host: s.hostname, cookie: onDeck(deck) })).status).toBe(200);
  });

  it('a hand-off from an unconfirmed session is not, also when the step is turned on later', async () => {
    const s = await setup({ method: false });
    const before = await issue(s);
    const deck = deckToken(await use(s, await issue(s)))!;
    expect(await stepAt(deck)).toBeNull();

    await addApp(s.user);
    const late = deckToken(await use(s, before))!;
    expect(await stepAt(late)).toBeNull();
    const res = await send('GET', '/me', { host: s.hostname, cookie: onDeck(late) });
    expect(await json(res)).toMatchObject({ reason: 'pending' });
  });

  it('a hand-off made before the step was turned off or reset gives nothing', async () => {
    const off = await setup();
    const first = await issue(off);
    await turnOff(off);
    await expectNothing(off, first);

    const gone = await setup();
    const second = await issue(gone);
    await reset(gone);
    await expectNothing(gone, second);
  });

  it('a hand-off issued while the last method is removed is not confirmed', async () => {
    const s = await setup();
    let pending!: Promise<string>;
    await ctx.t.db.transaction(async (tx) => {
      await lockAddress(tx, s.user.email);
      await tx.delete(authenticatorApps).where(eq(authenticatorApps.userId, s.user.id));
      await tx.update(sessions).set({ secondStepAt: null }).where(eq(sessions.userId, s.user.id));
      pending = issue(s);
      await sleep(500);
    });
    expect(await stepAt(deckToken(await use(s, await pending))!)).toBeNull();
  });

  it('a hand-off used while a removal is under way waits for it', async () => {
    const s = await setup();
    const link = await issue(s);
    let pending!: Promise<Response>;
    await ctx.t.db.transaction(async (tx) => {
      await lockAddress(tx, s.user.email);
      await tx.update(sessions).set({ secondStepAt: null }).where(eq(sessions.userId, s.user.id));
      pending = Promise.resolve(use(s, link));
      await sleep(500);
      await createMagicLinksRepo(tx).voidHandoffs(s.user.email, ctx.clock.now());
    });
    expect((await pending).headers.get('Set-Cookie')).toBeNull();
  });

  it('a hand-off after a renewed pass on the main address brings the new time', async () => {
    const s = await setup();
    const old = await stepAt(s.token);
    ctx.clock.advance(60_000);
    try {
      const res = await send('POST', '/auth/second-step', {
        cookie: s.cookie,
        body: { code: s.codes[0] },
      });
      expect(res.status).toBe(204);
      const renewed = await stepAt(s.token);
      expect(renewed!.getTime()).toBeGreaterThan(old!.getTime());
      expect(await stepAt(deckToken(await use(s, await issue(s)))!)).toEqual(renewed);
    } finally {
      ctx.clock.reset();
    }
  });

  it('a deck domain accepts a code but no passkey', async () => {
    const s = await setup();
    const { token } = await openSession(ctx.t.db, s.user, {
      kind: 'cookie',
      domainId: s.domain.id,
      secondStepAt: null,
    });
    const at = { host: s.hostname, cookie: onDeck(token) };
    for (const path of ['/auth/second-step/passkey-options', '/auth/second-step/passkey']) {
      const res = await send('POST', path, { ...at, body: { credential: { id: 'x' } } });
      expect(res.status, path).toBe(403);
      // the route scope refuses it, not the second-step gate
      expect((await json(res)).type, path).not.toBe('/problems/second-step-required');
      expect(await stepAt(token)).toBeNull();
    }
    const res = await send('POST', '/auth/second-step', { ...at, body: { code: s.codes[0] } });
    expect(res.status).toBe(204);
    expect(await stepAt(token)).not.toBeNull();
  });

  it('a device remembered on one address is not remembered on the other', async () => {
    const s = await setup({ passed: false });
    const pendingOn = async (domainId?: string) =>
      (await openSession(ctx.t.db, s.user, { kind: 'cookie', domainId, secondStepAt: null })).token;

    for (const [i, from] of (['main', 'deck'] as const).entries()) {
      const deck = from === 'deck';
      const host = deck ? s.hostname : MAIN;
      const session = await pendingOn(deck ? s.domain.id : undefined);
      const cookie = deck ? onDeck(session) : `${SESSION_COOKIE}=${session}`;
      const res = await send('POST', '/auth/second-step', {
        host,
        cookie,
        body: { code: s.codes[i], remember: true },
      });
      expect(res.status).toBe(204);
      const name = deck ? '__Host-gobbit_device' : 'gobbit_device';
      const device = new RegExp(`${name}=([^;]+)`).exec(res.headers.get('Set-Cookie') ?? '')![1];

      // the token is offered under the other address's cookie name, as a hostile browser could
      const other = await pendingOn(deck ? undefined : s.domain.id);
      await send('GET', '/me', {
        host: deck ? MAIN : s.hostname,
        cookie: deck
          ? `${SESSION_COOKIE}=${other}; gobbit_device=${device}`
          : `${onDeck(other)}; __Host-gobbit_device=${device}`,
      });
      expect(await stepAt(other), `remembered on ${from}`).toBeNull();
    }
  });
});
