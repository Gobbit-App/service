import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deckDomains, passkeys, passwordCredentials, type UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { REMEMBER_DEVICE_DAYS } from '@gobbit/shared/limits';
import { ROUTE_CLASSES } from '../src/access/route-scope';
import { hashPassword } from '../src/auth/password-hash';
import type { GoogleClient } from '../src/google/client';
import { GOOGLE_COOKIE } from '../src/lib/cookies';
import { generateToken, hashToken } from '../src/lib/tokens';
import { totpCode } from '../src/second-step/totp';
import { captureLogger, expectDecision } from './capture-logger';
import { json, sessionTokenFromSetCookie, setupApiTest, tokenFromMail } from './helpers';
import { SoftwareAuthenticator } from './software-authenticator';
// @ts-expect-error plain .mjs without types
import { createServer } from '../../../e2e/fake-cloudflare/server.mjs';

const MAIN = 'app.test';
const APP_URL = `http://${MAIN}`;
const ADMIN_EMAIL = 'remember-admin@example.test';
const CLIENT_ID = 'client-id';
const PASSWORD = 'correct horse battery';
const DAY = 86_400_000;
const MINUTE = 60_000;

const server = createServer();
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const cfRoot = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

type Method = 'app' | 'passkey' | 'recovery';
type Way = 'link' | 'password' | 'google' | 'invite';
const METHODS: Method[] = ['app', 'passkey', 'recovery'];
const WAYS: Way[] = ['link', 'password', 'google', 'invite'];

interface Person {
  user: UserRow;
  key: string;
  authenticator: SoftwareAuthenticator;
  codes: string[];
}

/** An address the person is on: the main one, or a deck's domain. */
interface Site {
  host: string;
  domainId: string | null;
  session: string;
  device: string;
}
const MAIN_SITE: Site = {
  host: MAIN,
  domainId: null,
  session: 'gobbit_session',
  device: 'gobbit_device',
};

function fromBase32(text: string): Buffer {
  const bits = [...text]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

/** 072 D733: "Remember this device" for 14 days (contracts/api.md "At sign-in"). */
describe('second step: remembered devices', () => {
  const capture = captureLogger();
  let google: { nonce: string; email: string; sub: string };
  const googleClient: GoogleClient = {
    authorizeUrl: async (p) => {
      google.nonce = p.nonce;
      return `https://google.test/authorize?state=${p.state}`;
    },
    exchangeCode: async () => {
      const body = {
        iss: 'https://accounts.google.com',
        aud: CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce: google.nonce,
        sub: google.sub,
        email: google.email,
        email_verified: true,
      };
      return `h.${Buffer.from(JSON.stringify(body)).toString('base64url')}.s`;
    },
  };
  const ctx = setupApiTest({
    env: {
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
      PLATFORM_ADMINS: ADMIN_EMAIL,
      CLOUDFLARE_API_TOKEN: 't',
      CLOUDFLARE_ZONE_ID: 'z',
      CLOUDFLARE_API_URL: cfRoot,
    },
    googleClient,
    logger: capture.logger,
  });
  /** Every device token a test was given: none may reach a log line. */
  const issued: string[] = [];
  let admin: UserRow;
  let n = 0;

  beforeAll(async () => {
    admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await ctx.sessionFor(ctx.world.owner);
  });
  afterAll(() => server.close());
  beforeEach(() => {
    ctx.clock.reset();
    ctx.mailer.clear();
    capture.lines.length = 0;
    issued.length = 0;
    google = { nonce: '', email: '', sub: '' };
  });
  afterEach(async () => {
    await capture.flush();
    const log = JSON.stringify(capture.lines);
    for (const token of issued) {
      expect(log).not.toContain(token);
      expect(log).not.toContain(hashToken(token));
    }
  });

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const ip = () => `10.72.${Math.floor(++n / 250)}.${n % 250}`;

  function send(
    method: string,
    path: string,
    opts: { site?: Site; cookie?: string; headers?: Record<string, string>; body?: unknown } = {},
  ) {
    const site = opts.site ?? MAIN_SITE;
    return ctx.app.request(path, {
      method,
      headers: {
        host: site.host,
        Origin: `http://${site.host}`,
        'Content-Type': 'application/json',
        'x-test-ip': ip(),
        ...(opts.cookie ? { Cookie: opts.cookie } : {}),
        ...opts.headers,
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  }
  const cookies = (session: string, device?: string, site: Site = MAIN_SITE) =>
    `${site.session}=${session}` + (device ? `; ${site.device}=${device}` : '');

  const pending = async (user: UserRow, site: Site = MAIN_SITE) =>
    (
      await openSession(ctx.t.db, user, {
        kind: 'cookie',
        domainId: site.domainId ?? undefined,
        secondStepAt: null,
      })
    ).token;
  const passed = async (user: UserRow) =>
    (await openSession(ctx.t.db, user, { kind: 'cookie', secondStepAt: ctx.clock.now() })).token;

  const stepAt = async (token: string): Promise<Date | null> =>
    (await q('SELECT second_step_at FROM sessions WHERE token_hash = $1', [hashToken(token)]))[0]
      .second_step_at;
  const devicesOf = (user: UserRow) =>
    q('SELECT * FROM remembered_devices WHERE user_id = $1 ORDER BY passed_at', [user.id]);
  const livePassed = async (user: UserRow) =>
    (
      await q(
        'SELECT 1 FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND second_step_at IS NOT NULL',
        [user.id],
      )
    ).length;

  /** An account with all three methods, set up through the settings routes. */
  async function enrol(): Promise<Person> {
    const user = await createAccountUser(ctx.t.db);
    const cookie = cookies(await pending(user));
    const start = await send('POST', '/me/second-step/app', { cookie });
    expect(start.status).toBe(200);
    const { key } = await json(start);
    const confirm = await send('POST', '/me/second-step/app/confirm', {
      cookie,
      body: { code: codeFor(key) },
    });
    expect(confirm.status).toBe(200);
    const codes = (await json(confirm)).recoveryCodes as string[];
    const authenticator = new SoftwareAuthenticator(APP_URL);
    const options = await send('POST', '/me/second-step/passkeys/options', { cookie });
    expect(options.status).toBe(200);
    const added = await send('POST', '/me/second-step/passkeys', {
      cookie,
      body: { credential: authenticator.register(await json(options)) },
    });
    expect(added.status).toBe(200);
    ctx.mailer.clear();
    capture.lines.length = 0;
    return { user, key, authenticator, codes };
  }

  const codeFor = (key: string) =>
    totpCode(fromBase32(key), Math.floor(ctx.clock.now().getTime() / 30_000));

  const deviceCookiesOf = (res: Response) =>
    res.headers.getSetCookie().filter((c) => /^(__Host-)?gobbit_device=/.test(c));

  /** Passes the second step in `session`; returns the answer and the device token it set. */
  async function pass(
    person: Person,
    method: Method,
    {
      session,
      remember,
      device,
      site = MAIN_SITE,
    }: { session: string; remember?: boolean; device?: string; site?: Site },
  ) {
    const cookie = cookies(session, device, site);
    let res: Response;
    if (method === 'passkey') {
      const options = await send('POST', '/auth/second-step/passkey-options', { site, cookie });
      expect(options.status).toBe(200);
      res = await send('POST', '/auth/second-step/passkey', {
        site,
        cookie,
        body: { credential: person.authenticator.authenticate(await json(options)), remember },
      });
    } else {
      // an app code works once: move to a later one
      if (method === 'app') ctx.clock.advance(MINUTE);
      const code = method === 'app' ? codeFor(person.key) : person.codes.pop()!;
      res = await send('POST', '/auth/second-step', { site, cookie, body: { code, remember } });
    }
    const set = deviceCookiesOf(res);
    const token = set[0] ? /=([^;]*)/.exec(set[0])![1] : undefined;
    if (token) issued.push(token);
    return { res, set, token };
  }

  /** Passes with "remember" in a fresh session and returns the device token. */
  async function remember(person: Person, method: Method = 'recovery', site: Site = MAIN_SITE) {
    const session = await pending(person.user, site);
    const { res, token } = await pass(person, method, { session, remember: true, site });
    expect(res.status).toBe(204);
    expect(token).toBeTruthy();
    return token!;
  }

  /** A first step through the real routes; returns the new session's token. */
  async function signIn(way: Way, { user }: Person): Promise<string> {
    let res: Response;
    if (way === 'link') {
      expect((await send('POST', '/auth/magic-link', { body: { email: user.email } })).status).toBe(
        200,
      );
      res = await send('GET', `/auth/callback?token=${tokenFromMail(ctx.mailer)}`);
    } else if (way === 'password') {
      await ctx.t.db
        .insert(passwordCredentials)
        .values({ userId: user.id, passwordHash: await hashPassword(PASSWORD) })
        .onConflictDoNothing();
      res = await send('POST', '/auth/password/sign-in', {
        body: { identifier: user.email, password: PASSWORD },
      });
    } else if (way === 'google') {
      google.email = user.email;
      google.sub = `sub-${user.id}`;
      const start = await send('GET', '/auth/google/start');
      const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
        start.headers.get('Set-Cookie') ?? '',
      )![1];
      res = await send('GET', `/auth/google/callback?code=c&state=${state}`, {
        cookie: `${GOOGLE_COOKIE}=${state}`,
      });
    } else {
      await ctx.sessionFor(ctx.world.owner);
      const deck = await createDeck(ctx.t.db, ctx.world.owner);
      const invite = await send('POST', `/decks/${deck.id}/invites`, {
        headers: ctx.as(),
        body: { email: user.email, role: 'reader' },
      });
      expect(invite.status).toBeLessThan(300);
      res = await send('GET', `/auth/callback?token=${tokenFromMail(ctx.mailer)}`);
    }
    const token = sessionTokenFromSetCookie(res);
    expect(token, `${way}: ${res.status}`).toBeTruthy();
    return token!;
  }

  /** One request from `session` with the device cookie; returns the session's time afterwards. */
  async function arrive(session: string, device?: string, site: Site = MAIN_SITE) {
    await send('GET', '/me', { site, cookie: cookies(session, device, site) });
    return stepAt(session);
  }

  async function domainSite(member: UserRow): Promise<Site> {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'shared' });
    const host = `r${++n}.deck.test`;
    const [domain] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: host, status: 'active', providerId: `p-${host}` })
      .returning();
    await addMember(ctx.t.db, deck, member, 'editor');
    return {
      host,
      domainId: domain.id,
      session: '__Host-gobbit_session',
      device: '__Host-gobbit_device',
    };
  }

  it.each(METHODS)(
    'remembers the device after %s, and every later sign-in is passed',
    async (method) => {
      const person = await enrol();
      const session = await pending(person.user);
      const { res, set, token } = await pass(person, method, { session, remember: true });
      expect(res.status).toBe(204);
      expect(set).toHaveLength(1);
      const attributes = set[0].split('; ');
      expect(attributes[0]).toBe(`gobbit_device=${token}`);
      expect(attributes).toEqual(
        expect.arrayContaining([
          'HttpOnly',
          'SameSite=Lax',
          'Path=/',
          `Max-Age=${REMEMBER_DEVICE_DAYS * 86_400}`,
        ]),
      );
      expect(attributes.some((a) => a.startsWith('Domain='))).toBe(false);

      const at = (await stepAt(session))!;
      expect(await devicesOf(person.user)).toMatchObject([
        {
          token_hash: hashToken(token!),
          domain_id: null,
          passed_at: at,
          expires_at: new Date(at.getTime() + REMEMBER_DEVICE_DAYS * DAY),
        },
      ]);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.second_step', { outcome: 'passed' }),
      ).toMatchObject({ userId: person.user.id, remembered: true });

      for (const way of WAYS) {
        capture.lines.length = 0;
        const next = await signIn(way, person);
        expect(await stepAt(next), `${way} opens a pending session`).toBeNull();
        expect(await arrive(next, token), way).toEqual(at);
        await capture.flush();
        const skipped = capture.lines.filter(
          (l) => l.event === 'auth.second_step' && l.method === 'remembered_device',
        );
        expect(skipped, way).toMatchObject([{ outcome: 'passed', userId: person.user.id }]);
      }
      // signing in does not move the end
      expect((await devicesOf(person.user))[0].expires_at).toEqual(
        new Date(at.getTime() + REMEMBER_DEVICE_DAYS * DAY),
      );
    },
  );

  it('lets a remembered session through every route of a signed-in person', async () => {
    const person = await enrol();
    const device = await remember(person);
    const [row] = await devicesOf(person.user);
    // removing the app on the walk must leave a method in place
    await ctx.t.db
      .insert(passkeys)
      .values({ userId: person.user.id, credentialId: 'walk', publicKey: Buffer.from('k') });

    // The invite preview never reads credentials (D174), so no cookie makes a session pass there.
    const routes = Object.entries(ROUTE_CLASSES).filter(
      ([key, cls]) =>
        !['anon', 'auth', 'main-only'].includes(cls) && key !== 'GET /invites/preview',
    );
    for (const [route] of routes) {
      const [method, pattern] = route.split(' ');
      // some routes of the walk forget the devices: put this one back
      await q(
        `INSERT INTO remembered_devices (token_hash, user_id, passed_at, expires_at)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [row.token_hash, person.user.id, row.passed_at, row.expires_at],
      );
      const session = await pending(person.user);
      const path = pattern.replace(':slug', 'none').replace(/:\w+/g, () => randomUUID());
      const res = await send(method, path, {
        cookie: cookies(session, device),
        body: method === 'GET' ? undefined : {},
      });
      expect(res.status, route).not.toBe(401);
      expect(await res.text(), route).not.toContain('second-step-required');
      expect(await stepAt(session), route).toEqual(row.passed_at);
    }
  });

  it('sets no device cookie without `remember`, and the next sign-in is pending', async () => {
    const person = await enrol();
    for (const method of METHODS) {
      const session = await pending(person.user);
      const { res, set } = await pass(person, method, {
        session,
        remember: method === 'app' ? false : undefined,
        device: generateToken(),
      });
      expect(res.status).toBe(204);
      expect(set, method).toEqual([]);
      expect(await stepAt(session)).not.toBeNull();
    }
    expect(await devicesOf(person.user)).toEqual([]);
    await capture.flush();
    expect(
      capture.lines.filter((l) => l.event === 'auth.second_step' && l.remembered === true),
    ).toEqual([]);
    expect(await arrive(await signIn('link', person))).toBeNull();
  });

  it('ignores the cookie of another person, an unknown one and one past 14 days', async () => {
    const person = await enrol();
    const other = await enrol();
    const device = await remember(person);
    const [{ passed_at: at }] = await devicesOf(person.user);

    expect(await arrive(await pending(other.user), device)).toBeNull();
    expect(await arrive(await pending(person.user), generateToken())).toBeNull();
    expect(await arrive(await pending(person.user), device)).toEqual(at);

    ctx.clock.advance((REMEMBER_DEVICE_DAYS - 1) * DAY);
    expect(await arrive(await pending(person.user), device)).toEqual(at);
    ctx.clock.advance(DAY + MINUTE);
    expect(await arrive(await pending(person.user), device)).toBeNull();
  });

  it("keeps a device to its address, with the prefixed cookie on a deck's domain", async () => {
    const person = await enrol();
    const site = await domainSite(person.user);
    const mainDevice = await remember(person);

    expect(await arrive(await pending(person.user, site), mainDevice, site)).toBeNull();

    const session = await pending(person.user, site);
    const { res, set, token } = await pass(person, 'recovery', { session, remember: true, site });
    expect(res.status).toBe(204);
    const attributes = set[0].split('; ');
    expect(attributes[0]).toBe(`__Host-gobbit_device=${token}`);
    expect(attributes).toEqual(expect.arrayContaining(['Secure', 'HttpOnly', 'Path=/']));
    expect(attributes.some((a) => a.startsWith('Domain='))).toBe(false);
    expect((await devicesOf(person.user)).map((d) => d.domain_id).sort()).toEqual(
      [site.domainId, null].sort(),
    );

    expect(await arrive(await pending(person.user, site), token, site)).toEqual(
      await stepAt(session),
    );
    expect(await arrive(await pending(person.user), token)).toBeNull();
    // the unprefixed name counts for nothing on a deck's domain
    const plain = { ...site, device: 'gobbit_device' };
    expect(await arrive(await pending(person.user, site), token, plain)).toBeNull();
  });

  it('keeps the device at sign-out', async () => {
    const person = await enrol();
    const device = await remember(person);
    const out = await send('POST', '/auth/logout', {
      cookie: cookies(await passed(person.user), device),
    });
    expect(out.status).toBe(204);
    expect(deviceCookiesOf(out)).toEqual([]);
    expect(await devicesOf(person.user)).toHaveLength(1);
    expect(await arrive(await signIn('link', person), device)).not.toBeNull();
  });

  it('keeps the time of the real pass, so settings changes ask again', async () => {
    const person = await enrol();
    const device = await remember(person);
    const [{ passed_at: at }] = await devicesOf(person.user);
    ctx.clock.advance(11 * MINUTE);
    const session = await signIn('link', person);
    const id = randomUUID();
    const routes: [string, string, object?][] = [
      ['POST', '/app'],
      ['POST', '/app/confirm', { code: '123456' }],
      ['DELETE', '/app'],
      ['POST', '/passkeys/options'],
      ['POST', '/passkeys', { credential: { id: 'abc' } }],
      ['DELETE', `/passkeys/${id}`],
      ['POST', '/recovery-codes'],
    ];
    for (const [method, path, body] of routes) {
      const res = await send(method, `/me/second-step${path}`, {
        cookie: cookies(session, device),
        body,
      });
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(await json(res), `${method} ${path}`).toMatchObject({
        type: '/problems/second-step-required',
        reason: 'not_fresh',
      });
    }
    expect(await stepAt(session)).toEqual(at);
  });

  it('never uses the cookie for a bearer session', async () => {
    const person = await enrol();
    const device = await remember(person);
    const bearer = await openSession(ctx.t.db, person.user, {
      kind: 'bearer',
      secondStepAt: null,
    });
    await send('GET', '/me', {
      headers: { Authorization: `Bearer ${bearer.token}` },
      cookie: `gobbit_device=${device}`,
    });
    expect(await stepAt(bearer.token)).toBeNull();
  });

  it('replaces the first person when another remembers the same browser', async () => {
    const first = await enrol();
    const second = await enrol();
    const old = await remember(first);
    const session = await pending(second.user);
    const { res, token } = await pass(second, 'recovery', {
      session,
      remember: true,
      device: old,
    });
    expect(res.status).toBe(204);
    expect(token).not.toBe(old);
    expect(await devicesOf(first.user)).toEqual([]);
    expect(await devicesOf(second.user)).toHaveLength(1);
    expect(await arrive(await pending(first.user), old)).toBeNull();
  });

  it('forgets the devices at a password reset', async () => {
    const person = await enrol();
    const device = await remember(person);
    const { email } = person.user;
    const asked = await send('POST', '/auth/magic-link', { body: { email, setPassword: true } });
    expect(asked.status).toBe(200);
    const token = /#t=([A-Za-z0-9_-]+)&email=/.exec(ctx.mailer.last()!.text)![1];
    const set = await send('POST', '/auth/password', {
      body: { token, email, password: PASSWORD },
    });
    expect(set.status).toBeLessThan(300);
    expect(await devicesOf(person.user)).toEqual([]);
    expect(await arrive(await pending(person.user), device)).toBeNull();
    await capture.flush();
    expect(capture.lines.filter((l) => l.event === 'auth.password_set')).toMatchObject([
      { devicesForgotten: 1 },
    ]);
  });

  it('forgets the devices at sign out everywhere, and records it only when there were any', async () => {
    const person = await enrol();
    const site = await domainSite(person.user);
    const device = await remember(person);
    await remember(person, 'recovery', site);
    const everywhere = async () => {
      capture.lines.length = 0;
      const res = await send('POST', '/auth/logout-all', {
        cookie: cookies(await passed(person.user)),
      });
      expect(res.status).toBe(204);
      await capture.flush();
      return capture.lines.filter((l) => l.event === 'auth.second_step_change');
    };

    expect(await everywhere()).toMatchObject([
      {
        outcome: 'devices_forgotten',
        reason: 'signed_out_everywhere',
        userId: person.user.id,
        devicesForgotten: 2,
      },
    ]);
    expect(await devicesOf(person.user)).toEqual([]);
    expect(await arrive(await pending(person.user), device)).toBeNull();
    expect(await everywhere()).toEqual([]);
  });

  it('forgets the devices when the account is closed', async () => {
    const person = await enrol();
    await remember(person);
    await ctx.sessionFor(person.user);
    const res = await send('POST', '/me/deletion', {
      headers: ctx.as(person.user.email),
      body: { confirm: true, acknowledged: true, decks: [] },
    });
    expect(res.status).toBe(204);
    expect(await devicesOf(person.user)).toEqual([]);
    await capture.flush();
    expect(
      expectDecision(capture.lines, 'account.delete', { outcome: 'closed' }).devicesForgotten,
    ).toBe(1);
  });

  it("forgets a domain's devices when it fails, and keeps the main one", async () => {
    await ctx.sessionFor(admin);
    const person = await enrol();
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'shared' });
    await addMember(ctx.t.db, deck, person.user, 'editor');
    const hostname = `rf${++n}.example.org`;
    const asAdmin = (path: string, body?: unknown) =>
      send('POST', path, { headers: ctx.as(ADMIN_EMAIL), body });
    const control = (status: string) =>
      fetch(`${cfRoot}/__control/custom_hostnames/${hostname}`, {
        method: 'POST',
        body: JSON.stringify({ status, sslStatus: 'active' }),
      });
    const created = await asAdmin('/admin/domains', { deckId: deck.id, hostname });
    const { id } = await json(created);
    await control('active');
    await asAdmin(`/admin/domains/${id}/check`);
    const site = {
      host: hostname,
      domainId: id as string,
      session: '__Host-gobbit_session',
      device: '__Host-gobbit_device',
    };
    await remember(person);
    await remember(person, 'recovery', site);

    capture.lines.length = 0;
    await control('moved');
    await asAdmin(`/admin/domains/${id}/check`);
    expect((await devicesOf(person.user)).map((d) => d.domain_id)).toEqual([null]);
    await capture.flush();
    expect(
      expectDecision(capture.lines, 'domain.sessions_ended', { outcome: 'ended' }).devicesForgotten,
    ).toBe(1);
  });

  const everywhere = async (user: UserRow) => {
    const res = await send('POST', '/auth/logout-all', { cookie: cookies(await passed(user)) });
    expect(res.status).toBe(204);
  };
  /** Removes both methods; the last removal turns the step off. */
  const turnOff = async (user: UserRow) => {
    const cookie = cookies(await passed(user));
    expect((await send('DELETE', '/me/second-step/app', { cookie })).status).toBe(204);
    const [{ id }] = await q('SELECT id FROM passkeys WHERE user_id = $1', [user.id]);
    expect((await send('DELETE', `/me/second-step/passkeys/${id}`, { cookie })).status).toBe(204);
  };

  it.each([
    ['sign out everywhere', everywhere],
    ['removing the last method', turnOff],
  ])('leaves no device and no passed session when a pass races with %s', async (_, end) => {
    // a few rounds, so that both orders have a chance
    for (let round = 0; round < 3; round++) {
      const person = await enrol();
      const session = await pending(person.user);
      const [{ res }] = await Promise.all([
        pass(person, 'recovery', { session, remember: true }),
        end(person.user),
      ]);
      // passed first, or lost: the session is gone, or the method is
      expect([204, 401, 422]).toContain(res.status);
      expect(await devicesOf(person.user)).toEqual([]);
      // the session that ended the step off stays open, unconfirmed
      expect(await livePassed(person.user)).toBe(0);
    }
  });

  it.each([
    ['sign out everywhere', everywhere],
    ['removing the last method', turnOff],
  ])('leaves no passed session when a remembered sign-in races with %s', async (_, end) => {
    for (let round = 0; round < 3; round++) {
      const person = await enrol();
      const device = await remember(person);
      const session = await pending(person.user);
      await Promise.all([arrive(session, device), end(person.user)]);
      expect(await devicesOf(person.user)).toEqual([]);
      expect(await livePassed(person.user)).toBe(0);
    }
  });
});
