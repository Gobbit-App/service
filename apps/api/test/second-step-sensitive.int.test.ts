import { beforeEach, describe, expect, it } from 'vitest';
import { authenticatorApps, recoveryCodes, rememberedDevices, type UserRow } from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
  openSession,
} from '@gobbit/db/test';
import { ROUTE_CLASSES } from '../src/access/route-scope';
import { createAnonRateLimiter } from '../src/lib/anon-rate-limiter';
import { SESSION_COOKIE } from '../src/lib/cookies';
import { generateToken, hashToken } from '../src/lib/tokens';
import { hashRecoveryCode, newRecoveryCodes } from '../src/second-step/recovery-codes';
import { captureLogger, expectDecision } from './capture-logger';
import { json, sessionTokenFromSetCookie, setupApiTest, tokenFromMail } from './helpers';

const PROBLEM = '/problems/second-step-required';
const ADMIN_EMAIL = 'sensitive-admin@example.test';
const HOUR = 60 * 60_000;
const MINUTE = 60_000;
/** The default window is four hours; the clock runs on, so both ages keep a minute of room. */
const OLD = 4 * HOUR + MINUTE;
const RECENT = 4 * HOUR - MINUTE;

type Kind = 'shared' | 'communal' | 'personal';
/** The deck under test and what hangs on it. */
interface World {
  deckId: string;
  memberId: string;
  categoryId: string;
  inviteId: string;
  linkId: string;
}
interface Row {
  /** The `route-scope.ts` key. */
  route: string;
  what: string;
  kind: Kind;
  body?: (w: World) => object;
}

const row = (route: string, what: string, kind: Kind, body?: Row['body']): Row => ({
  route,
  what,
  kind,
  body,
});

const DECK = '/decks/:id';
const CATEGORY = 'PATCH /decks/:id/categories/:categoryId';
const NEW_CATEGORY = 'POST /decks/:id/categories';

/** contracts/api.md "Sensitive changes": asked of everyone the permission allows. */
const EVERYONE: Row[] = [
  row(`DELETE ${DECK}`, 'delete', 'shared'),
  row(`PUT ${DECK}/owner`, 'hand over', 'shared', (w) => ({ userId: w.memberId })),
  row(`PATCH ${DECK}`, 'slug', 'shared', () => ({ slug: `moved-${generateSlug()}` })),
  row(`PATCH ${DECK}`, 'isPublic', 'shared', () => ({ isPublic: true })),
  row(`PATCH ${DECK}`, 'surveysPublic', 'communal', () => ({ surveysPublic: true })),
  row(`PATCH ${DECK}`, 'autoPublishShares', 'shared', () => ({ autoPublishShares: true })),
  row(`PATCH ${DECK}/members/:userId`, 'role', 'shared', () => ({ role: 'editor' })),
  row(`DELETE ${DECK}/members/:userId`, 'remove a member', 'shared'),
  row(`POST ${DECK}/invites`, 'invite', 'shared', () => ({
    email: `invitee-${generateSlug()}@example.test`,
    role: 'reader',
  })),
  row(`DELETE ${DECK}/invites/:inviteId`, 'cancel an invite', 'shared'),
  row(`POST ${DECK}/invite-links`, 'make a link', 'shared', () => ({
    name: 'neighbours',
    role: 'reader',
  })),
  row(`DELETE ${DECK}/invite-links/:linkId`, 'revoke a link', 'shared'),
  row(CATEGORY, 'visibility', 'shared', () => ({ visibility: 'private' })),
  row(NEW_CATEGORY, 'with visibility', 'shared', () => ({
    name: 'Garden',
    visibility: 'shared',
  })),
];

/** Asked only of a platform administrator who maintains or owns a communal deck. */
const ADMIN_ONLY: Row[] = [
  row(`PATCH ${DECK}`, 'name', 'communal', () => ({ name: 'Renamed' })),
  row(`PATCH ${DECK}`, 'language', 'communal', () => ({ language: 'he' })),
  row(CATEGORY, 'name', 'communal', () => ({ name: 'Renamed' })),
  row(NEW_CATEGORY, 'without visibility', 'communal', () => ({ name: 'Garden' })),
];

function generateSlug(): string {
  return generateToken()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 10);
}

/** The language is an owner's to change; a maintainer may do the rest. */
const adminRole = (r: Row) => (r.what === 'language' ? 'owner' : 'maintainer');

const label = (r: Row) => `${r.route} (${r.what})`;
const cases = (rows: Row[]) => rows.map((r) => [label(r), r] as const);

/** 072 US3 (D734): a sensitive change needs a second step from the last four hours. */
describe('second step for sensitive changes', () => {
  const capture = captureLogger();
  const unlimited = () => createAnonRateLimiter({ limit: 100_000 });
  const ctx = setupApiTest({
    logger: capture.logger,
    anonLimiter: unlimited(),
    env: { PLATFORM_ADMINS: ADMIN_EMAIL },
  });
  const q = async (query: string, args: unknown[] = []) =>
    (await ctx.t.pool.query(query, args)).rows;

  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  const ago = (ms: number) => new Date(ctx.clock.now().getTime() - ms);

  async function withMethod(user: UserRow): Promise<UserRow> {
    await ctx.t.db
      .insert(authenticatorApps)
      .values({ userId: user.id, keySealed: 'sealed', confirmedAt: ctx.clock.now(), lastStep: 1 });
    return user;
  }
  const person = async () => withMethod(await createAccountUser(ctx.t.db));

  let adminMemo: Promise<UserRow> | undefined;
  const admin = () =>
    (adminMemo ??= createAccountUser(ctx.t.db, { email: ADMIN_EMAIL }).then(withMethod));

  /** A cookie session whose second step is `age` old (null: never passed). */
  async function sessionOf(user: UserRow, age: number | null) {
    const { token, session } = await openSession(ctx.t.db, user, {
      kind: 'cookie',
      secondStepAt: age === null ? null : ago(age),
    });
    return { user, session, headers: { Cookie: `${SESSION_COOKIE}=${token}` } };
  }

  const send = (
    method: string,
    path: string,
    headers: Record<string, string>,
    body?: object,
  ): Response | Promise<Response> =>
    ctx.app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const pathOf = (pattern: string, w: World) =>
    pattern
      .replace('/decks/:id', `/decks/${w.deckId}`)
      .replace(':userId', w.memberId)
      .replace(':categoryId', w.categoryId)
      .replace(':inviteId', w.inviteId)
      .replace(':linkId', w.linkId);

  const request = (r: Row, w: World, headers: Record<string, string>) => {
    const [method, pattern] = r.route.split(' ') as [string, string];
    return send(method, pathOf(pattern, w), headers, r.body?.(w));
  };

  /**
   * A fresh deck of `owner` (or of someone else, with `helper` in `role`) with one reader, one
   * category, one waiting address invite and one waiting link.
   */
  async function world(
    kind: Kind,
    owner: UserRow,
    helper?: UserRow,
    role: 'maintainer' | 'owner' = 'maintainer',
  ): Promise<World & { slug: string }> {
    const db = ctx.t.db;
    const deck = await createDeck(db, owner, { kind, isDefault: kind === 'personal' });
    const member = await createAccountUser(db);
    if (helper) await addMember(db, deck, helper, role);
    const category = await createCategory(db, deck);
    const w = {
      deckId: deck.id,
      slug: deck.slug,
      memberId: member.id,
      categoryId: category.id,
      inviteId: '',
      linkId: '',
    };
    if (kind === 'personal') return w;
    await addMember(db, deck, member, 'reader');
    const { headers } = await sessionOf(owner, 0);
    const invite = await send('POST', `/decks/${deck.id}/invites`, headers, {
      email: `waiting-${generateSlug()}@example.test`,
      role: 'reader',
    });
    expect(invite.status).toBe(201);
    w.inviteId = (await json(invite)).member.inviteId;
    const link = await send('POST', `/decks/${deck.id}/invite-links`, headers, {
      name: 'waiting',
      role: 'reader',
    });
    expect(link.status).toBe(201);
    w.linkId = (await json(link)).id;
    ctx.mailer.clear();
    capture.lines.length = 0;
    return w;
  }

  /** Everything a refused change must leave as it was. */
  async function snapshot(deckId: string) {
    const all = (table: string, column = 'deck_id') =>
      q(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE ${column} = $1 ORDER BY t::text`, [
        deckId,
      ]);
    return {
      deck: await all('decks', 'id'),
      memberships: await all('memberships'),
      categories: await all('categories'),
      invites: await all('deck_invites'),
      links: await all('deck_invite_links'),
      ownerChanges: await all('deck_owner_changes'),
      mails: ctx.mailer.last() ?? null,
    };
  }

  async function expectRefused(
    res: Response,
    reason: 'not_fresh' | 'not_set_up',
    who: { user: UserRow; session: { id: string } },
    route: string,
  ) {
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({ type: PROBLEM, reason });
    await capture.flush();
    expect(capture.lines.filter((l) => l.event === 'auth.second_step_gate')).toHaveLength(1);
    expect(
      expectDecision(capture.lines, 'auth.second_step_gate', { outcome: 'required', reason }),
    ).toMatchObject({
      requestId: expect.any(String),
      userId: who.user.id,
      sessionId: who.session.id,
      route: route.split(' ')[1],
    });
  }

  /** The real pass in a passed session, with a recovery code. */
  async function passAgain(who: { user: UserRow; headers: Record<string, string> }) {
    const [code] = newRecoveryCodes();
    await ctx.t.db
      .insert(recoveryCodes)
      .values({ userId: who.user.id, codeHash: hashRecoveryCode(code!) });
    const res = await send('POST', '/auth/second-step', who.headers, { code });
    expect(res.status).toBe(204);
  }

  /** Refused with an old pass, nothing written, and the same request works after a new pass. */
  async function refusedThenPasses(r: Row, w: World, user: UserRow) {
    const who = await sessionOf(user, OLD);
    const before = await snapshot(w.deckId);
    capture.lines.length = 0;
    await expectRefused(await request(r, w, who.headers), 'not_fresh', who, r.route);
    expect(await snapshot(w.deckId)).toEqual(before);

    await passAgain(who);
    const res = await request(r, w, who.headers);
    expect(res.status, await res.clone().text()).toBeLessThan(300);
  }

  async function expectAllowed(res: Response) {
    expect(res.status, await res.clone().text()).toBeLessThan(300);
  }

  it.each(cases(EVERYONE))('refuses an old pass: %s', async (_, r) => {
    const owner = await person();
    await refusedThenPasses(r, await world(r.kind, owner), owner);
  });

  it.each(cases(EVERYONE))('allows a pass just inside the window: %s', async (_, r) => {
    const owner = await person();
    const w = await world(r.kind, owner);
    const who = await sessionOf(owner, RECENT);
    await expectAllowed(await request(r, w, who.headers));
  });

  it.each(cases(ADMIN_ONLY))('refuses an administrator with an old pass: %s', async (_, r) => {
    const user = await admin();
    const w = await world(r.kind, await person(), user, adminRole(r));
    await refusedThenPasses(r, w, user);
  });

  it.each(cases(ADMIN_ONLY))('allows an administrator just inside the window: %s', async (_, r) => {
    const user = await admin();
    const w = await world(r.kind, await person(), user, adminRole(r));
    const who = await sessionOf(user, RECENT);
    await expectAllowed(await request(r, w, who.headers));
  });

  it.each(cases(ADMIN_ONLY))('does not ask an ordinary owner: %s', async (_, r) => {
    const owner = await person();
    const w = await world(r.kind, owner);
    const who = await sessionOf(owner, OLD);
    await expectAllowed(await request(r, w, who.headers));
  });

  it.each(cases(ADMIN_ONLY))('does not ask an administrator in a shared deck: %s', async (_, r) => {
    const user = await admin();
    const w = await world('shared', await person(), user, adminRole(r));
    const who = await sessionOf(user, OLD);
    await expectAllowed(await request(r, w, who.headers));
  });

  it('does not ask for publishing', async () => {
    const owner = await person();
    for (const [user, kind] of [
      [owner, 'shared'],
      [await admin(), 'communal'],
    ] as const) {
      const deck = await createDeck(ctx.t.db, user, { kind });
      const item = await createItem(ctx.t.db, deck, { status: 'proposed', createdBy: user.id });
      const who = await sessionOf(user, OLD);
      await expectAllowed(await send('POST', `/items/${item.id}/publish`, who.headers, {}));
    }
  });

  it.each([
    ['a deck', `PATCH ${DECK}`, { name: 'Renamed', isPublic: true }],
    ['a deck, with the value it already has', `PATCH ${DECK}`, { name: 'Again', isPublic: false }],
    ['a category', CATEGORY, { name: 'Renamed', visibility: 'private' }],
  ])('refuses a mixed body as a whole: %s', async (_, route, body) => {
    const owner = await person();
    const w = await world('shared', owner);
    const who = await sessionOf(owner, OLD);
    const before = await snapshot(w.deckId);
    const res = await request(
      row(route, 'mixed', 'shared', () => body),
      w,
      who.headers,
    );
    await expectRefused(res, 'not_fresh', who, route);
    expect(await snapshot(w.deckId)).toEqual(before);
  });

  it('leaves a personal deck alone', async () => {
    // An administrator too: the communal rule never reaches a personal deck.
    for (const user of [await person(), await admin()]) {
      const w = await world('personal', user);
      const who = await sessionOf(user, OLD);
      const requests: [string, object][] = [
        [`PATCH ${DECK}`, { name: 'Mine' }],
        [`PATCH ${DECK}`, { autoPublishShares: true }],
        [NEW_CATEGORY, { name: 'Garden', visibility: 'private' }],
        [CATEGORY, { name: 'Shed', visibility: 'shared' }],
      ];
      for (const [route, body] of requests) {
        await expectAllowed(
          await request(
            row(route, 'personal', 'personal', () => body),
            w,
            who.headers,
          ),
        );
      }
      // The existing refusals of a personal deck stay as they are.
      const res = await send('DELETE', `/decks/${w.deckId}`, who.headers);
      expect(res.status).toBe(409);
    }
  });

  it.each(cases([...EVERYONE, ...ADMIN_ONLY]))(
    'answers the ordinary 403 without the permission and 404 to a stranger: %s',
    async (_, r) => {
      const w = await world(r.kind, await person());
      const reader = await person();
      await addMember(ctx.t.db, { id: w.deckId }, reader, 'reader');
      const before = await snapshot(w.deckId);

      const refused = await request(r, w, (await sessionOf(reader, OLD)).headers);
      expect(refused.status).toBe(403);
      expect((await json(refused)).type).not.toBe(PROBLEM);

      const stranger = await request(r, w, (await sessionOf(await person(), OLD)).headers);
      expect(stranger.status).toBe(404);
      expect(await snapshot(w.deckId)).toEqual(before);
    },
  );

  it('answers a co-owner who hands over a deck of another account with the ordinary 403', async () => {
    const w = await world('shared', await person());
    const coOwner = await person();
    await addMember(ctx.t.db, { id: w.deckId }, coOwner, 'owner');
    const who = await sessionOf(coOwner, OLD);
    const res = await send('PUT', `/decks/${w.deckId}/owner`, who.headers, { userId: w.memberId });
    expect(res.status).toBe(403);
    expect((await json(res)).type).not.toBe(PROBLEM);
  });

  it('answers `not_set_up` to an owner without a step who hands over', async () => {
    const owner = await createAccountUser(ctx.t.db);
    const deck = await createDeck(ctx.t.db, owner);
    const heir = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, heir, 'maintainer');
    const before = await snapshot(deck.id);
    const who = await sessionOf(owner, null);
    const res = await send('PUT', `/decks/${deck.id}/owner`, who.headers, { userId: heir.id });
    await expectRefused(res, 'not_set_up', who, `PUT ${DECK}/owner`);
    expect(await snapshot(deck.id)).toEqual(before);
  });

  it('keeps the old time in a remembered session and in the bearer session made from it', async () => {
    const owner = await person();
    const w = await world('shared', owner);
    const device = generateToken();
    await ctx.t.db.insert(rememberedDevices).values({
      tokenHash: hashToken(device),
      userId: owner.id,
      passedAt: ago(OLD),
      expiresAt: new Date(ctx.clock.now().getTime() + 24 * HOUR),
    });
    expect((await send('POST', '/auth/magic-link', {}, { email: owner.email })).status).toBe(200);
    const signedIn = await send('GET', `/auth/callback?token=${tokenFromMail(ctx.mailer)}`, {});
    const cookie = { Cookie: `${SESSION_COOKIE}=${sessionTokenFromSetCookie(signedIn)}` };
    // the device passes the new session at its first request
    await send('GET', '/me', { Cookie: `${cookie.Cookie}; gobbit_device=${device}` });
    const exchanged = await send('POST', '/auth/token-exchange', cookie, {});
    expect(exchanged.status, await exchanged.clone().text()).toBe(200);
    const bearer = { Authorization: `Bearer ${(await json(exchanged)).token}` };

    for (const headers of [cookie, bearer]) {
      const res = await send('PATCH', `/decks/${w.deckId}`, headers, { isPublic: true });
      expect(res.status).toBe(403);
      expect(await json(res)).toMatchObject({ type: PROBLEM, reason: 'not_fresh' });
    }
  });

  it('lists every route that writes to a deck, its members, invites, links or categories', () => {
    const writes =
      /^(POST|PUT|PATCH|DELETE) \/decks\/:id(\/(owner|members|invites|invite-links|categories)(\/.*)?)?$/;
    const listed = new Set([...EVERYONE, ...ADMIN_ONLY].map((r) => r.route));
    expect([...listed].sort()).toEqual(
      Object.keys(ROUTE_CLASSES)
        .filter((key) => writes.test(key))
        .sort(),
    );
  });
});

/** D734: only a platform admin makes a communal deck, and it counts as one of their changes. */
describe('second step for creating a communal deck', () => {
  const ctx = setupApiTest({ env: { PLATFORM_ADMINS: ADMIN_EMAIL } });

  async function create(age: number) {
    const user =
      (await ctx.t.db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, ADMIN_EMAIL) })) ??
      (await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL }));
    const { token } = await openSession(ctx.t.db, user, {
      kind: 'cookie',
      secondStepAt: new Date(ctx.clock.now().getTime() - age),
    });
    return ctx.app.request('/decks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: `${SESSION_COOKIE}=${token}` },
      body: JSON.stringify({ name: `Commons ${generateSlug()}`, kind: 'communal' }),
    });
  }

  it('needs a recent pass', async () => {
    const old = await create(OLD);
    expect(old.status).toBe(403);
    expect(await json(old)).toMatchObject({ type: PROBLEM, reason: 'not_fresh' });
    expect((await create(RECENT)).status).toBe(201);
  });
});
