import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deckDomains,
  ingestTokens,
  magicLinks,
  passkeys,
  rememberedDevices,
  type UserRow,
} from '@gobbit/db';
import { createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { SESSION_COOKIE } from '../src/lib/cookies';
import { RATE_WINDOW_MS } from '../src/lib/rate-window';
import { generateToken, hashToken } from '../src/lib/tokens';
import { hashRecoveryCode } from '../src/second-step/recovery-codes';
import { seal } from '../src/second-step/seal';
import { totpCode } from '../src/second-step/totp';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';
import { SoftwareAuthenticator } from './software-authenticator';

function fromBase32(text: string): Buffer {
  const bits = [...text]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

/** 072 US1: the `/me/second-step` settings routes (contracts/api.md "Settings"). */
describe('second step settings', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  const q = async (query: string, args: unknown[] = []) =>
    (await ctx.t.pool.query(query, args)).rows;

  beforeEach(() => ctx.mailer.clear());

  /** A fresh account with no method, whose sessions have not passed a second step. */
  async function person(): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(user, { secondStepAt: null });
    return user;
  }

  const send = (method: string, path: string, headers: Record<string, string>, body?: object) =>
    ctx.app.request(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const call = (user: UserRow, method: string, path = '', body?: object) =>
    send(method, `/me/second-step${path}`, ctx.asCookie(user.email), body);
  const status = async (user: UserRow) => {
    const res = await call(user, 'GET');
    expect(res.status).toBe(200);
    return json(res);
  };

  const codeFor = (key: string, offset = 0) =>
    totpCode(fromBase32(key), Math.floor(ctx.clock.now().getTime() / 30_000) + offset);
  const wrongCodeFor = (key: string) => {
    const right = [-1, 0, 1].map((o) => codeFor(key, o));
    return ['000000', '111111', '222222', '333333'].find((c) => !right.includes(c))!;
  };

  async function startApp(user: UserRow): Promise<string> {
    const res = await call(user, 'POST', '/app');
    expect(res.status).toBe(200);
    return (await json(res)).key;
  }
  const confirmApp = (user: UserRow, code: string) => call(user, 'POST', '/app/confirm', { code });
  async function addApp(user: UserRow): Promise<string[] | null> {
    const res = await confirmApp(user, codeFor(await startApp(user)));
    expect(res.status).toBe(200);
    return (await json(res)).recoveryCodes;
  }

  async function addPasskey(user: UserRow) {
    const authenticator = new SoftwareAuthenticator();
    const options = await call(user, 'POST', '/passkeys/options');
    expect(options.status).toBe(200);
    const res = await call(user, 'POST', '/passkeys', {
      credential: authenticator.register(await json(options)),
    });
    expect(res.status).toBe(200);
    return { authenticator, res };
  }

  const remember = (user: UserRow, over: { domainId?: string; expiresAt?: Date } = {}) =>
    ctx.t.db.insert(rememberedDevices).values({
      tokenHash: hashToken(generateToken()),
      userId: user.id,
      passedAt: ctx.clock.now(),
      expiresAt: new Date(ctx.clock.now().getTime() + 86_400_000),
      ...over,
    });
  const devicesOf = async (user: UserRow) =>
    (await q('SELECT 1 FROM remembered_devices WHERE user_id = $1', [user.id])).length;

  async function domain() {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const id = generateToken().slice(0, 8).toLowerCase().replace(/[_-]/g, 'x');
    const [row] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: `${id}.deck.test`, status: 'active', providerId: id })
      .returning();
    return row;
  }

  const sessionSteps = async (user: UserRow) =>
    q('SELECT kind, second_step_at FROM sessions WHERE user_id = $1 ORDER BY kind::text', [
      user.id,
    ]);
  const codeRows = async (user: UserRow) =>
    (await q('SELECT code_hash FROM recovery_codes WHERE user_id = $1', [user.id])).map(
      (r) => r.code_hash as string,
    );

  it('answers an empty status for a person without a method', async () => {
    const user = await person();
    expect(await status(user)).toEqual({
      app: null,
      passkeys: [],
      recoveryCodesLeft: 0,
      rememberedDevices: 0,
      required: false,
    });
    await createDeck(ctx.t.db, user);
    expect((await status(user)).required).toBe(true);
  });

  it('sets up an app, passes this session only and gives ten codes once', async () => {
    const user = await person();
    const setup = await call(user, 'POST', '/app');
    expect(setup.status).toBe(200);
    expect(setup.headers.get('Cache-Control')).toBe('no-store');
    const { key, uri } = await json(setup);
    expect(uri).toMatch(/^otpauth:\/\/totp\//);
    expect(uri).toContain(key);
    expect((await status(user)).app).toBeNull();

    const res = await confirmApp(user, codeFor(key));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const { recoveryCodes } = await json(res);
    expect(new Set(recoveryCodes).size).toBe(10);
    expect((await codeRows(user)).sort()).toEqual(recoveryCodes.map(hashRecoveryCode).sort());
    expect(await status(user)).toMatchObject({
      app: { addedAt: expect.any(String), paused: false },
      recoveryCodesLeft: 10,
    });

    const [bearer, cookie] = await sessionSteps(user);
    expect(cookie.second_step_at).not.toBeNull();
    expect(bearer.second_step_at).toBeNull();

    expect((await call(user, 'POST', '/app')).status).toBe(409);
  });

  it('turns nothing on for a wrong code, and needs a started setup', async () => {
    const user = await person();
    expect((await confirmApp(user, '123456')).status).toBe(409);

    const key = await startApp(user);
    expect((await confirmApp(user, wrongCodeFor(key))).status).toBe(422);
    expect((await status(user)).app).toBeNull();
    expect(await codeRows(user)).toEqual([]);
    expect((await sessionSteps(user)).every((s) => s.second_step_at === null)).toBe(true);
    // the same picture still works
    expect((await confirmApp(user, codeFor(key))).status).toBe(200);
  });

  it('replaces an unfinished setup with a second start', async () => {
    const user = await person();
    const first = await startApp(user);
    const second = await startApp(user);
    expect(second).not.toBe(first);
    expect((await confirmApp(user, codeFor(first))).status).toBe(422);
    expect((await confirmApp(user, codeFor(second))).status).toBe(200);
  });

  it('counts setup confirmations towards the hourly limit', async () => {
    const user = await person();
    const key = await startApp(user);
    for (let i = 0; i < 10; i++) {
      expect((await confirmApp(user, wrongCodeFor(key))).status).toBe(422);
    }
    const res = await confirmApp(user, codeFor(key));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await status(user)).app).toBeNull();
    // wrong setup codes never pause the app
    const [app] = await q('SELECT wrong_in_a_row FROM authenticator_apps WHERE user_id = $1', [
      user.id,
    ]);
    expect(app.wrong_in_a_row).toBe(0);
  });

  it('adds a passkey, and gives codes only for the first method', async () => {
    const user = await person();
    const { authenticator, res } = await addPasskey(user);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await json(res)).recoveryCodes).toHaveLength(10);
    const [stored] = await q('SELECT credential_id FROM passkeys WHERE user_id = $1', [user.id]);
    expect(stored.credential_id).toBe(authenticator.credentialId);
    expect((await status(user)).passkeys).toEqual([
      { id: expect.any(String), addedAt: expect.any(String), lastUsedAt: null },
    ]);

    expect(await addApp(user)).toBeNull();
    expect((await json((await addPasskey(user)).res)).recoveryCodes).toBeNull();
    expect(await codeRows(user)).toHaveLength(10);

    const appFirst = await person();
    expect(await addApp(appFirst)).toHaveLength(10);
    expect((await json((await addPasskey(appFirst)).res)).recoveryCodes).toBeNull();
  });

  it('refuses a passkey answer for another origin or without a prompt', async () => {
    const user = await person();
    const authenticator = new SoftwareAuthenticator();
    const prompt = await call(user, 'POST', '/passkeys/options');
    expect(prompt.status).toBe(200);
    const options = await json(prompt);
    const elsewhere = authenticator.register(options, { origin: 'http://evil.test' });
    expect((await call(user, 'POST', '/passkeys', { credential: elsewhere })).status).toBe(422);
    // the prompt was used up by the refused answer
    const late = authenticator.register(options);
    expect((await call(user, 'POST', '/passkeys', { credential: late })).status).toBe(422);
    expect((await status(user)).passkeys).toEqual([]);
  });

  it('holds ten passkeys at most, also when two are added at once', async () => {
    const user = await person();
    await ctx.sessionFor(user);
    await ctx.t.db.insert(passkeys).values(
      Array.from({ length: 9 }, (_, i) => ({
        userId: user.id,
        credentialId: `seeded-${user.id}-${i}`,
        publicKey: Buffer.from('k'),
      })),
    );
    const second = await openSession(ctx.t.db, user, {
      kind: 'cookie',
      secondStepAt: ctx.clock.now(),
    });
    const sessions = [
      ctx.asCookie(user.email),
      { ...ctx.asCookie(user.email), Cookie: `${SESSION_COOKIE}=${second.token}` },
    ];
    // one prompt per session, so two sessions
    const answers = await Promise.all(
      sessions.map(async (headers) => {
        const res = await send('POST', '/me/second-step/passkeys/options', headers);
        expect(res.status).toBe(200);
        return new SoftwareAuthenticator().register(await json(res));
      }),
    );
    const results = await Promise.all(
      sessions.map((headers, i) =>
        send('POST', '/me/second-step/passkeys', headers, { credential: answers[i] }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await status(user)).passkeys).toHaveLength(10);
    expect((await call(user, 'POST', '/passkeys/options')).status).toBe(409);
  });

  it('replaces the recovery codes and ends the old ones', async () => {
    const user = await person();
    expect((await call(user, 'POST', '/recovery-codes')).status).toBe(409);

    const old = (await addApp(user))!;
    const res = await call(user, 'POST', '/recovery-codes');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const { recoveryCodes } = await json(res);
    expect(recoveryCodes).toHaveLength(10);
    expect(recoveryCodes.filter((c: string) => old.includes(c))).toEqual([]);
    expect((await codeRows(user)).sort()).toEqual(recoveryCodes.map(hashRecoveryCode).sort());
  });

  it("does not let one person remove another's passkey", async () => {
    const owner = await person();
    await addPasskey(owner);
    const [{ id }] = (await status(owner)).passkeys;

    const stranger = await person();
    await ctx.sessionFor(stranger);
    expect((await call(stranger, 'DELETE', `/passkeys/${id}`)).status).toBe(404);
    expect((await status(owner)).passkeys).toHaveLength(1);
  });

  it('forgets remembered devices on removing any method, also not the last', async () => {
    const user = await person();
    await addApp(user);
    await addPasskey(user);
    await addPasskey(user);
    const [first] = (await status(user)).passkeys;

    await remember(user);
    await remember(user, { domainId: (await domain()).id });
    expect((await call(user, 'DELETE', `/passkeys/${first.id}`)).status).toBe(204);
    expect(await devicesOf(user)).toBe(0);

    await remember(user);
    expect((await call(user, 'DELETE', '/app')).status).toBe(204);
    expect(await devicesOf(user)).toBe(0);

    expect((await call(user, 'DELETE', '/app')).status).toBe(404);
    // a method remains, so the step stays on
    expect(await codeRows(user)).toHaveLength(10);
    expect((await sessionSteps(user)).some((s) => s.second_step_at !== null)).toBe(true);
  });

  it.each(['app', 'passkey'] as const)(
    'turns the step off when the last method (%s) is removed',
    async (method) => {
      const user = await person();
      const other = await person();
      await ctx.sessionFor(other);
      await addApp(other);
      if (method === 'app') await addApp(user);
      else await addPasskey(user);
      // confirm the bearer session as well
      await q('UPDATE sessions SET second_step_at = now() WHERE user_id = $1', [user.id]);

      const site = await domain();
      for (const u of [user, other]) {
        await ctx.t.db.insert(ingestTokens).values({
          userId: u.id,
          label: 'phone',
          tokenHash: hashToken(generateToken()),
          prefix: 'ing_test',
          secondStepAt: ctx.clock.now(),
        });
        await ctx.t.db.insert(magicLinks).values({
          email: u.email,
          tokenHash: hashToken(generateToken()),
          purpose: 'handoff',
          domainId: site.id,
          expiresAt: new Date(ctx.clock.now().getTime() + 60_000),
          secondStepAt: ctx.clock.now(),
        });
      }
      await remember(user);

      const path = method === 'app' ? '/app' : `/passkeys/${(await status(user)).passkeys[0].id}`;
      expect((await call(user, 'DELETE', path)).status).toBe(204);

      const left = async (u: UserRow) => ({
        codes: (await codeRows(u)).length,
        sessions: (await sessionSteps(u)).filter((s) => s.second_step_at !== null).length,
        tokens: (
          await q('SELECT 1 FROM ingest_tokens WHERE user_id = $1 AND second_step_at IS NOT NULL', [
            u.id,
          ])
        ).length,
        links: (
          await q(
            "SELECT 1 FROM magic_links WHERE email = $1 AND purpose = 'handoff' AND used_at IS NULL",
            [u.email],
          )
        ).length,
      });
      expect(await left(user)).toEqual({ codes: 0, sessions: 0, tokens: 0, links: 0 });
      expect(await left(other)).toEqual({ codes: 10, sessions: 2, tokens: 1, links: 1 });
      expect(await devicesOf(user)).toBe(0);
    },
  );

  it('counts the devices not expired, and forgets only the caller’s, with no fresh step', async () => {
    const user = await person();
    const other = await person();
    await addApp(user);
    // an old pass: enough to read and to forget, not to change methods
    await q("UPDATE sessions SET second_step_at = now() - interval '1 day' WHERE user_id = $1", [
      user.id,
    ]);
    const stale = await call(user, 'DELETE', '/app');
    expect(stale.status).toBe(403);
    expect(await json(stale)).toMatchObject({
      type: '/problems/second-step-required',
      reason: 'not_fresh',
    });

    await remember(user);
    await remember(user, { domainId: (await domain()).id });
    await remember(user, { expiresAt: new Date(ctx.clock.now().getTime() - 1000) });
    await remember(other);
    expect((await status(user)).rememberedDevices).toBe(2);

    const before = await q('SELECT id FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [
      user.id,
    ]);
    expect((await call(user, 'DELETE', '/devices')).status).toBe(204);
    expect(await devicesOf(user)).toBe(0);
    expect(await devicesOf(other)).toBe(1);
    expect(
      await q('SELECT id FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [user.id]),
    ).toEqual(before);
    expect((await call(user, 'DELETE', '/devices')).status).toBe(204);
  });

  it('refuses a bearer session on every settings route', async () => {
    const user = await person();
    await ctx.sessionFor(user);
    const routes: [string, string, object?][] = [
      ['GET', ''],
      ['POST', '/app'],
      ['POST', '/app/confirm', { code: '123456' }],
      ['DELETE', '/app'],
      ['POST', '/passkeys/options'],
      ['POST', '/passkeys', { credential: { id: 'abc' } }],
      ['DELETE', '/passkeys/00000000-0000-4000-8000-000000000000'],
      ['POST', '/recovery-codes'],
      ['DELETE', '/devices'],
    ];
    for (const [method, path, body] of routes) {
      const res = await send(method, `/me/second-step${path}`, ctx.as(user.email), body);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect((await json(res)).type).toBe('/problems/cookie-session-required');
    }
  });

  /** 072 US2: passing the step (contracts/api.md "At sign-in"). */
  describe('at sign-in', () => {
    const COMMON = { type: '/problems/second-step-refused', status: 422 };

    beforeEach(() => capture.lines.splice(0));
    afterEach(() => ctx.clock.reset());

    /** Rate windows are clock hours: starting one keeps a test from straddling two. */
    const nextHour = () =>
      // a minute in, so a small step back of the machine clock stays in the new window
      ctx.clock.advance(RATE_WINDOW_MS - (ctx.clock.now().getTime() % RATE_WINDOW_MS) + 60_000);

    async function enrol({ app = true, passkey = true } = {}) {
      const user = await person();
      let key = '';
      let codes: string[] = [];
      let authenticator!: SoftwareAuthenticator;
      if (app) {
        key = await startApp(user);
        const res = await confirmApp(user, codeFor(key));
        expect(res.status).toBe(200);
        codes = (await json(res)).recoveryCodes;
      }
      if (passkey) {
        const added = await addPasskey(user);
        authenticator = added.authenticator;
        codes = (await json(added.res)).recoveryCodes ?? codes;
      }
      // a fresh hour: setup spent one app try, and its code's step counts as used
      nextHour();
      ctx.mailer.clear();
      return { user, key, codes, authenticator };
    }

    /** A new cookie session, pending unless told otherwise. */
    async function open(user: UserRow, secondStepAt: Date | null = null) {
      const { token, session } = await openSession(ctx.t.db, user, {
        kind: 'cookie',
        secondStepAt,
      });
      const headers = { ...ctx.asCookie(user.email), Cookie: `${SESSION_COOKIE}=${token}` };
      return { headers, id: session.id };
    }
    type Session = Awaited<ReturnType<typeof open>>;

    const passedAt = async (s: Session) =>
      (await q('SELECT second_step_at FROM sessions WHERE id = $1', [s.id]))[0]
        .second_step_at as Date | null;
    const enter = (s: Session, code: string) =>
      send('POST', '/auth/second-step', s.headers, { code });
    const prompt = async (s: Session) => {
      const res = await send('POST', '/auth/second-step/passkey-options', s.headers);
      expect(res.status).toBe(200);
      return json(res);
    };
    const answer = (s: Session, credential: object) =>
      send('POST', '/auth/second-step/passkey', s.headers, { credential });
    const usePasskey = async (
      s: Session,
      authenticator: SoftwareAuthenticator,
      over: Parameters<SoftwareAuthenticator['authenticate']>[1] = {},
    ) => answer(s, authenticator.authenticate(await prompt(s), over));

    /** The 422 every code gets, without what differs per request. */
    async function refusal(res: Response) {
      expect(res.status).toBe(422);
      const { type, title, status, detail } = await json(res);
      return { type, title, status, detail };
    }
    async function refusedFor(res: Response, reason: string) {
      expect(await refusal(res)).toMatchObject(COMMON);
      await capture.flush();
      expectDecision(capture.lines, 'auth.second_step', { outcome: 'refused', reason });
    }
    const appRow = async (user: UserRow) =>
      (await q('SELECT wrong_in_a_row FROM authenticator_apps WHERE user_id = $1', [user.id]))[0];
    const setWrong = (user: UserRow, n: number) =>
      q('UPDATE authenticator_apps SET wrong_in_a_row = $2 WHERE user_id = $1', [user.id, n]);
    const unknownRecoveryCode = 'aaaa-aaaa-aaaa-aaaa';

    it('says which methods can pass it', async () => {
      for (const methods of [
        { app: true, passkey: false },
        { app: false, passkey: true },
      ]) {
        const { user } = await enrol(methods);
        const res = await send('GET', '/auth/second-step', (await open(user)).headers);
        expect(res.status).toBe(200);
        expect(await json(res)).toEqual(methods);
      }
    });

    it('passes with an app code', async () => {
      const { user, key } = await enrol();
      const session = await open(user);
      expect((await enter(session, codeFor(key, 1))).status).toBe(204);
      expect(await passedAt(session)).not.toBeNull();
    });

    it('passes with a recovery code and mails that one was used', async () => {
      const { user, codes } = await enrol();
      const session = await open(user);
      // typed with other case and spaces (D725)
      const typed = codes[0].toUpperCase().replaceAll('-', ' ');
      expect((await enter(session, typed)).status).toBe(204);
      expect(await passedAt(session)).not.toBeNull();
      expect(ctx.mailer.sent.map((m) => m.to)).toEqual([user.email]);
      expect(JSON.stringify(ctx.mailer.sent)).not.toContain(codes[1]);
    });

    it('passes with a passkey', async () => {
      const { user, authenticator } = await enrol();
      const session = await open(user);
      expect((await usePasskey(session, authenticator)).status).toBe(204);
      expect(await passedAt(session)).not.toBeNull();
    });

    it.each(['app code', 'recovery code'])('accepts the same %s once', async (kind) => {
      const { user, key, codes } = await enrol();
      const code = kind === 'app code' ? codeFor(key, 1) : codes[0];
      expect((await enter(await open(user), code)).status).toBe(204);
      const again = await open(user);
      expect(await refusal(await enter(again, code))).toMatchObject(COMMON);
      expect(await passedAt(again)).toBeNull();
    });

    it.each(['app code', 'recovery code'])(
      'accepts one of two tries with the same %s at once',
      async (kind) => {
        const { user, key, codes } = await enrol();
        const code = kind === 'app code' ? codeFor(key, 1) : codes[0];
        const sessions = [await open(user), await open(user)];
        const results = await Promise.all(sessions.map((s) => enter(s, code)));
        expect(results.map((r) => r.status).sort()).toEqual([204, 422]);
        const passed = await Promise.all(sessions.map(passedAt));
        expect(passed.filter(Boolean)).toHaveLength(1);
      },
    );

    it('gives one answer for every bad code', async () => {
      const { user, key, codes } = await enrol();
      const session = await open(user);
      const answers = [];
      const bad = async (code: string) => answers.push(await refusal(await enter(session, code)));

      await bad(wrongCodeFor(key));
      await bad(codeFor(key, -3));
      await bad(unknownRecoveryCode);
      const used = codeFor(key, 1);
      expect((await enter(await open(user), used)).status).toBe(204);
      await bad(used);
      expect((await enter(await open(user), codes[0])).status).toBe(204);
      await bad(codes[0]);
      await setWrong(user, 50);
      ctx.clock.advance(60_000);
      await bad(codeFor(key));
      // a person without a method
      const none = await open(await person());
      answers.push(await refusal(await enter(none, '123456')));
      answers.push(await refusal(await enter(none, unknownRecoveryCode)));

      expect(answers[0]).toMatchObject(COMMON);
      for (const a of answers) expect(a).toEqual(answers[0]);
      expect(await passedAt(session)).toBeNull();
    });

    it('allows ten app codes an hour, counted also when refused', async () => {
      const { user, key, codes, authenticator } = await enrol();
      const session = await open(user);
      for (let i = 0; i < 10; i++) {
        expect((await enter(session, wrongCodeFor(key))).status).toBe(422);
      }
      expect((await appRow(user)).wrong_in_a_row).toBe(10);
      const res = await enter(session, codeFor(key));
      expect(res.status).toBe(429);
      expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await passedAt(session)).toBeNull();

      // the other kind is counted separately, and a passkey is never limited
      expect((await enter(await open(user), codes[0])).status).toBe(204);
      expect((await usePasskey(session, authenticator)).status).toBe(204);

      nextHour();
      expect((await enter(await open(user), codeFor(key))).status).toBe(204);
    });

    it('allows ten recovery codes an hour, counted also when refused', async () => {
      const { user, key, codes, authenticator } = await enrol();
      const session = await open(user);
      for (let i = 0; i < 10; i++) {
        expect((await enter(session, unknownRecoveryCode)).status).toBe(422);
      }
      const res = await enter(session, codes[0]);
      expect(res.status).toBe(429);
      expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await passedAt(session)).toBeNull();

      expect((await enter(await open(user), codeFor(key))).status).toBe(204);
      expect((await usePasskey(session, authenticator)).status).toBe(204);

      nextHour();
      // the refused code was not used up
      expect((await enter(await open(user), codes[0])).status).toBe(204);
    });

    it.each(['passkey', 'recovery code'] as const)(
      'pauses app codes after 50 wrong in a row, until a %s passes',
      async (lift) => {
        const { user, key, codes, authenticator } = await enrol();
        const session = await open(user);
        await setWrong(user, 48);
        const wrong = async () =>
          expect((await enter(session, wrongCodeFor(key))).status).toBe(422);

        await wrong();
        expect(ctx.mailer.sent).toEqual([]);
        await wrong();
        await wrong();
        expect(ctx.mailer.sent.map((m) => m.to)).toEqual([user.email]);
        expect(JSON.stringify(ctx.mailer.sent)).not.toContain(key);
        expect((await appRow(user)).wrong_in_a_row).toBe(50);

        // time does not lift it
        nextHour();
        expect(await refusal(await enter(session, codeFor(key)))).toMatchObject(COMMON);
        expect((await status(user)).app.paused).toBe(true);

        const other = await open(user);
        const res =
          lift === 'passkey'
            ? await usePasskey(other, authenticator)
            : await enter(other, codes[0]);
        expect(res.status).toBe(204);
        expect((await appRow(user)).wrong_in_a_row).toBe(0);
        expect((await status(user)).app.paused).toBe(false);
        expect((await enter(await open(user), codeFor(key))).status).toBe(204);
      },
    );

    it('mails once when two wrong codes reach the pause at once', async () => {
      const { user, key } = await enrol();
      await setWrong(user, 49);
      const sessions = [await open(user), await open(user)];
      const results = await Promise.all(sessions.map((s) => enter(s, wrongCodeFor(key))));
      expect(results.map((r) => r.status)).toEqual([422, 422]);
      expect(ctx.mailer.sent).toHaveLength(1);
    });

    it("refuses someone else's passkey", async () => {
      const { user } = await enrol();
      const stranger = await enrol();
      const session = await open(user);
      await refusedFor(await usePasskey(session, stranger.authenticator), 'bad_passkey');
      expect(await passedAt(session)).toBeNull();
    });

    it.each([{ origin: 'http://evil.test' }, { rpId: 'evil.test' }])(
      'refuses a passkey answer made for %o',
      async (over) => {
        const { user, authenticator } = await enrol();
        const session = await open(user);
        await refusedFor(await usePasskey(session, authenticator, over), 'bad_passkey');
        expect(await passedAt(session)).toBeNull();
      },
    );

    it('offers no passkey prompt without a passkey', async () => {
      const { user } = await enrol({ passkey: false });
      const res = await send(
        'POST',
        '/auth/second-step/passkey-options',
        (await open(user)).headers,
      );
      expect(res.status).toBe(422);
    });

    it('refuses a counter that goes back or stands still', async () => {
      const { user, authenticator } = await enrol();
      const use = async (counter: number) =>
        usePasskey(await open(user), authenticator, { counter });
      expect((await use(5)).status).toBe(204);
      await refusedFor(await use(4), 'bad_passkey');
      await refusedFor(await use(5), 'bad_passkey');
      await refusedFor(await use(0), 'bad_passkey');
      expect((await use(6)).status).toBe(204);
    });

    it('accepts 0 after 0, as synced passkeys send', async () => {
      const { user, authenticator } = await enrol();
      for (let i = 0; i < 2; i++) {
        expect((await usePasskey(await open(user), authenticator)).status).toBe(204);
      }
    });

    it('takes a prompt once', async () => {
      const { user, authenticator } = await enrol();
      const session = await open(user);
      const credential = authenticator.authenticate(await prompt(session));
      expect((await answer(session, credential)).status).toBe(204);
      await refusedFor(await answer(session, credential), 'no_prompt');
    });

    it('takes a prompt for five minutes', async () => {
      const { user, authenticator } = await enrol();
      const session = await open(user);
      let options = await prompt(session);
      ctx.clock.advance(4 * 60_000);
      expect((await answer(session, authenticator.authenticate(options))).status).toBe(204);

      const late = await open(user);
      options = await prompt(late);
      ctx.clock.advance(5 * 60_000 + 1000);
      await refusedFor(await answer(late, authenticator.authenticate(options)), 'no_prompt');
    });

    it('takes a prompt only in its own session', async () => {
      const { user, authenticator } = await enrol();
      const own = await open(user);
      const other = await open(user);
      const credential = authenticator.authenticate(await prompt(own));
      await refusedFor(await answer(other, credential), 'no_prompt');
      expect(await passedAt(other)).toBeNull();
      expect((await answer(own, credential)).status).toBe(204);
    });

    it('does not take a setup prompt to pass the step', async () => {
      const { user, authenticator } = await enrol();
      const session = await open(user, ctx.clock.now());
      const res = await send('POST', '/me/second-step/passkeys/options', session.headers);
      expect(res.status).toBe(200);
      const { challenge, rp } = await json(res);
      const credential = authenticator.authenticate({ challenge, rpId: rp.id });
      await refusedFor(await answer(session, credential), 'no_prompt');
    });

    it('does not take a sign-in prompt to add a passkey', async () => {
      const { user } = await enrol();
      const session = await open(user, ctx.clock.now());
      const path = '/me/second-step/passkeys';
      const creation = await json(await send('POST', `${path}/options`, session.headers));
      const { challenge } = await prompt(session);
      const credential = new SoftwareAuthenticator().register({ ...creation, challenge });
      expect((await send('POST', path, session.headers, { credential })).status).toBe(422);
      expect((await status(user)).passkeys).toHaveLength(1);
    });

    it('answers an unreadable app key like any bad code and says so in the log', async () => {
      const { user, key, codes } = await enrol();
      await q('UPDATE authenticator_apps SET key_sealed = $2 WHERE user_id = $1', [
        user.id,
        seal(fromBase32(key), user.id, 'another-server-key-'.repeat(2)),
      ]);
      const session = await open(user);
      const unreadable = await refusal(await enter(session, codeFor(key)));
      expect(unreadable).toEqual(await refusal(await enter(session, unknownRecoveryCode)));
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.second_step', { outcome: 'unreadable' }).level,
      ).toBe('error');
      // the other methods still work
      expect((await enter(session, codes[0])).status).toBe(204);
    });
  });
});
