import { beforeAll, describe, expect, it } from 'vitest';
import { authenticatorApps } from '@gobbit/db';
import {
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
  openSession,
} from '@gobbit/db/test';
import { ROUTE_CLASSES } from '../src/access/route-scope';
import type { IngestQueue } from '../src/jobs/ingest-queue';
import { createAnonRateLimiter } from '../src/lib/anon-rate-limiter';
import { SESSION_COOKIE } from '../src/lib/cookies';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const PROBLEM = '/problems/second-step-required';
const ID = '11111111-1111-4111-8111-111111111111';

const silentQueue: IngestQueue = { async enqueue() {} };

/** D720: the only routes a pending session keeps. */
const PENDING_ROUTES = [
  'POST /auth/logout',
  'GET /auth/second-step',
  'POST /auth/second-step',
  'POST /auth/second-step/passkey-options',
  'POST /auth/second-step/passkey',
];

/** 072 US2 (D719, D720, D729): what a session that has not passed the second step may do. */
describe('second step gate', () => {
  const capture = captureLogger();
  const unlimited = () => createAnonRateLimiter({ limit: 100_000 });
  const ctx = setupApiTest({
    logger: capture.logger,
    anonLimiter: unlimited(),
    anonSearchLimiter: unlimited(),
    waitlistLimiter: unlimited(),
    ingest: { enabled: true, uploads: null, queue: silentQueue },
  });

  // Registered before the first request: Hono builds its matcher then.
  beforeAll(() => {
    ctx.app.get('/unclassified-route', (c) => c.body(null, 204));
  });

  let memo: ReturnType<typeof build> | undefined;
  const setup = () => (memo ??= build());
  async function build() {
    const db = ctx.t.db;
    const user = await createAccountUser(db);
    const deck = await createDeck(db, user, { kind: 'communal', isPublic: true });
    // The default category is not public, and the public pages only show cards in one that is.
    const category = await createCategory(db, deck, { visibility: 'public' });
    const item = await createItem(db, deck, { createdBy: user.id, categoryIds: [category.id] });
    // Made before the method, so its sessions are pending afterwards (FR-015).
    await ctx.sessionFor(user, { secondStepAt: null });
    const created = await ctx.app.request('/me/ingest-tokens', {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify({ label: 'shortcut', deckId: deck.id }),
    });
    expect(created.status).toBe(201);
    const ingestToken: string = (await json(created)).token;
    await db
      .insert(authenticatorApps)
      .values({ userId: user.id, keySealed: 'sealed', confirmedAt: new Date(), lastStep: 1 });
    const params: Record<string, string> = {
      ':slug': deck.slug,
      ':category': category.slug,
      ':itemId': item.id,
    };
    const pathOf = (pattern: string) => pattern.replace(/:\w+/g, (p) => params[p] ?? ID);
    return { user, deck, item, ingestToken, pathOf };
  }

  const send = (method: string, path: string, headers: Record<string, string>) =>
    ctx.app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : '{}',
    });

  /** A new pending cookie session per call: sign-out ends the one it is given. */
  async function pending(method: string, path: string) {
    const { user } = await setup();
    const { token, session } = await openSession(ctx.t.db, user, {
      kind: 'cookie',
      secondStepAt: null,
    });
    const res = await send(method, path, { Cookie: `${SESSION_COOKIE}=${token}` });
    return { res, session };
  }

  const problemType = async (res: Response) => {
    const text = await res.text();
    return res.headers.get('Content-Type')?.includes('json') ? JSON.parse(text)?.type : undefined;
  };

  async function expectRefused(method: string, pattern: string, path: string) {
    const { user } = await setup();
    capture.lines.length = 0;
    const { res, session } = await pending(method, path);
    const key = `${method} ${pattern}`;
    expect(res.status, key).toBe(403);
    expect(await json(res), key).toMatchObject({ type: PROBLEM, reason: 'pending' });
    await capture.flush();
    const line = expectDecision(capture.lines, 'auth.second_step_gate', {
      outcome: 'required',
      reason: 'pending',
    });
    expect(line, key).toMatchObject({
      requestId: expect.any(String),
      userId: user.id,
      sessionId: session.id,
      route: pattern,
    });
  }

  // The invite preview never reads credentials (D174), so it answers a pending person as a stranger.
  const ignores = (key: string) =>
    ['anon', 'auth', 'main-only'].includes(ROUTE_CLASSES[key]!) ||
    key === 'POST /auth/reopen' ||
    key === 'GET /invites/preview';
  const keys = Object.keys(ROUTE_CLASSES).filter((key) => !PENDING_ROUTES.includes(key));

  it('refuses a pending session on every other classified route', async () => {
    const { pathOf } = await setup();
    const refused = keys.filter((key) => !ignores(key));
    expect(refused.length).toBeGreaterThan(80);
    for (const key of refused) {
      const [method, pattern] = key.split(' ') as [string, string];
      await expectRefused(method, pattern, pathOf(pattern));
    }
  });

  it('treats a pending session as signed out on anon, auth and main-only routes', async () => {
    const { pathOf } = await setup();
    // Location without its query: sign-in redirects carry a random state.
    const answer = (res: Response) => ({
      status: res.status,
      location: res.headers.get('Location')?.split('?')[0],
    });
    for (const key of keys.filter(ignores)) {
      const [method, pattern] = key.split(' ') as [string, string];
      const anonymous = await send(method, pathOf(pattern), {});
      const { res } = await pending(method, pathOf(pattern));
      expect(answer(res), key).toEqual(answer(anonymous));
    }
  });

  it('keeps the pending session on the routes of the step and sign-out', async () => {
    for (const key of PENDING_ROUTES) {
      const [method, path] = key.split(' ') as [string, string];
      const { res } = await pending(method, path);
      if (key === 'POST /auth/logout') expect(res.status).toBe(204);
      expect(await problemType(res), key).not.toBe(PROBLEM);
    }
  });

  it('refuses a pending bearer session too', async () => {
    const { user } = await setup();
    const res = await ctx.app.request('/me', { headers: ctx.as(user.email) });
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({ type: PROBLEM, reason: 'pending' });
  });

  it('records a refusal thrown further down, once', async () => {
    const { user } = await setup();
    const { token, session } = await openSession(ctx.t.db, user, {
      kind: 'cookie',
      secondStepAt: new Date(ctx.clock.now().getTime() - 60 * 60_000),
    });
    capture.lines.length = 0;
    const res = await send('POST', '/me/second-step/recovery-codes', {
      Cookie: `${SESSION_COOKIE}=${token}`,
    });
    expect(await json(res)).toMatchObject({ type: PROBLEM, reason: 'not_fresh' });
    await capture.flush();
    expect(capture.lines.filter((l) => l.event === 'auth.second_step_gate')).toMatchObject([
      {
        outcome: 'required',
        reason: 'not_fresh',
        userId: user.id,
        sessionId: session.id,
        route: '/me/second-step/recovery-codes',
      },
    ]);
  });

  it('refuses a route without a class', async () => {
    await expectRefused('GET', '/unclassified-route', '/unclassified-route');
  });

  it('treats a pending member as a stranger on a public page', async () => {
    const { user, deck, item } = await setup();
    const passed = await openSession(ctx.t.db, user, { kind: 'cookie' });
    for (const path of [`/p/${deck.slug}`, `/p/${deck.slug}/i/${item.id}`]) {
      // A member who has passed is sent to the app (D178).
      const member = await send('GET', path, { Cookie: `${SESSION_COOKIE}=${passed.token}` });
      expect(member.status, path).toBe(302);
      const { res } = await pending('GET', path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get('Location'), path).toBeNull();
    }
  });

  it('never treats an ing_ token as a pending session', async () => {
    const { deck, ingestToken } = await setup();
    const res = await ctx.app.request('/ingest', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ingestToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ deckId: deck.id, text: 'from the shortcut' }),
    });
    expect(res.status).toBe(202);
  });
});
