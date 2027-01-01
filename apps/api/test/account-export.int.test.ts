import { beforeAll, describe, expect, it } from 'vitest';
import {
  analyticsConsentEvents,
  authenticatorApps,
  cardReports,
  deckInviteLinks,
  deckInvites,
  eventMutes,
  googleIdentities,
  ingestJobs,
  ingestTokens,
  itemReactions,
  items,
  passkeys,
  passwordCredentials,
  pushSubscriptions,
  recoveryCodes,
  rememberedDevices,
  searchQueries,
  surveyResponses,
  users,
  type DeckRow,
  type UserRow,
} from '@gobbit/db';
import {
  addFavorite,
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
  defaultCategory,
} from '@gobbit/db/test';
import { eq, sql } from 'drizzle-orm';
import { accountExportSchema, type AccountExport } from '@gobbit/shared/account-export';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const DAY_MS = 86_400_000;
const future = (days: number) => new Date(Date.now() + days * DAY_MS);

/** 060 US1: GET /me/export holds everything of the caller, nothing of anyone else (SC-001, SC-002). */
describe('account export (060)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  let a: UserRow;
  let shared: DeckRow;
  let body: string;
  let doc: AccountExport;
  const secrets: string[] = [];

  const get = (u: Pick<UserRow, 'email'>) =>
    ctx.app.request('/me/export', { headers: ctx.as(u.email) });
  const freshUser = async () => {
    const u = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(u);
    return u;
  };

  beforeAll(async () => {
    a = await createAccountUser(ctx.t.db, {
      username: 'alice-a',
      firstName: 'Alice',
      lastName: 'Anders',
      location: 'Paris',
    });
    await ctx.sessionFor(a);
    const b = await createAccountUser(ctx.t.db, {
      email: 'bob-secret@example.test',
      username: 'bobby-b',
      firstName: 'Bobbi',
      lastName: 'Brandt',
      location: 'Oslo',
    });
    secrets.push('Bobbi', 'Brandt', 'bobby-b', 'bob-secret', 'Oslo');

    const personal = await createDeck(ctx.t.db, a, { isDefault: true, name: 'My cards' });
    const recipes = await createCategory(ctx.t.db, personal, { name: 'Recipes' });
    await createItem(ctx.t.db, personal, {
      card: { type: 'text', title: 'Own soup', body: 'Boil it', payload: {} },
      categoryIds: [recipes.id],
      createdBy: a.id,
    });

    shared = await createDeck(ctx.t.db, b, { name: 'Family' });
    await addMember(ctx.t.db, shared, a, 'editor', { invitedBy: b.id });
    const hidden = await createCategory(ctx.t.db, shared, { visibility: 'private' });
    const general = (await defaultCategory(ctx.t.db, shared)).id;
    const mine = (card: Parameters<typeof createItem>[2] = {}) =>
      createItem(ctx.t.db, shared, { categoryIds: [general], createdBy: a.id, ...card });

    const text = await mine({ card: { type: 'text', title: 'Shared note', payload: {} } });
    await mine({
      card: { type: 'link', title: 'A link', payload: { url: 'https://example.com/a' } },
    });
    await mine({ card: { type: 'text', title: 'My proposal', payload: {} }, status: 'proposed' });
    const secretCard = await mine({
      card: { type: 'text', title: 'HIDDEN-CAT', payload: {} },
      categoryIds: [hidden.id],
    });
    const gone = await mine({ card: { type: 'text', title: 'DELETED-CARD', payload: {} } });
    await ctx.t.db.update(items).set({ deletedAt: new Date() }).where(eq(items.id, gone.id));
    const reminder = await createItem(ctx.t.db, shared, {
      card: {
        type: 'reminder',
        title: 'UNREVEALED-REMINDER',
        payload: {
          deadline: future(10).toISOString(),
          showBefore: { amount: 24, unit: 'hours' },
          dismiss: { mode: 'writers', userIds: [] },
          timeZone: 'UTC',
        },
      },
      createdBy: b.id,
    });
    await ctx.t.db
      .update(items)
      .set({ revealAt: future(9) })
      .where(eq(items.id, reminder.id));

    const theirs = await createItem(ctx.t.db, shared, {
      card: { type: 'text', title: 'B-FAV-TITLE', body: 'B-BODY-SECRET', payload: {} },
      createdBy: b.id,
    });
    // 064: a's two reports, plus another member's and a visitor's, which are not a's to export
    const report = { deckId: shared.id, reason: 'wrong' as const };
    await ctx.t.db.insert(cardReports).values([
      {
        ...report,
        itemId: theirs.id,
        reporterUserId: a.id,
        note: 'My report',
        // one statement shares now(), and the export orders by created_at
        createdAt: new Date(Date.now() - 1000),
      },
      {
        ...report,
        itemId: text.id,
        reporterUserId: a.id,
        state: 'fixed',
        closedByUserId: b.id,
        closedAt: new Date(),
      },
      { ...report, itemId: text.id, reporterUserId: b.id, note: 'B-REPORT-NOTE' },
      { ...report, itemId: text.id, fromVisitor: true, note: 'VISITOR-REPORT-NOTE' },
    ]);
    secrets.push('B-REPORT-NOTE', 'VISITOR-REPORT-NOTE');

    await addFavorite(ctx.t.db, a, text);
    await addFavorite(ctx.t.db, a, theirs);
    secrets.push('B-BODY-SECRET', 'HIDDEN-CAT', 'DELETED-CARD', 'UNREVEALED-REMINDER');

    // 066: a card in a deck a is not (or no longer) a member of
    const left = await createDeck(ctx.t.db, b, { name: 'Left deck' });
    const unreadable = await createItem(ctx.t.db, left, {
      card: { type: 'text', title: 'LEFT-DECK-CARD', payload: {} },
      createdBy: b.id,
    });
    secrets.push('LEFT-DECK-CARD');
    // inserted newest first, so the order can only come from created_at
    await ctx.t.db.insert(itemReactions).values(
      [
        { itemId: text.id, userId: a.id, kind: 'useful' as const },
        { itemId: theirs.id, userId: a.id, kind: 'like' as const },
        { itemId: theirs.id, userId: b.id, kind: 'useful' as const },
        ...[secretCard.id, gone.id, reminder.id, unreadable.id].map((itemId) => ({
          itemId,
          userId: a.id,
          kind: 'like' as const,
        })),
      ].map((r, i) => ({ ...r, createdAt: new Date(Date.now() - (i + 1) * 1000) })),
    );

    const event = await createItem(ctx.t.db, shared, {
      card: {
        type: 'event',
        title: 'Street fair',
        payload: {
          allDay: false,
          start: future(10).toISOString(),
          timeZone: 'UTC',
          notify: {
            before: [{ amount: 1, unit: 'hours' }],
            audience: { mode: 'everyone', userIds: [] },
          },
        } as never,
      },
      createdBy: b.id,
    });
    await ctx.t.db.insert(eventMutes).values({ itemId: event.id, userId: a.id, muted: true });

    const survey = await createItem(ctx.t.db, shared, {
      card: {
        type: 'survey',
        title: 'Colour?',
        payload: {
          answers: ['Red', 'Blue'],
          multi: false,
          allowOther: false,
          deadline: future(3).toISOString(),
          noDeadline: false,
          resultsOpen: false,
          anonymous: true,
          showToVisitors: false,
        } as never,
      },
      createdBy: b.id,
    });
    await ctx.t.db
      .insert(surveyResponses)
      .values({ itemId: survey.id, userId: a.id, choices: [1] });

    await ctx.t.db.insert(ingestJobs).values({ userId: a.id, deckId: shared.id, channel: 'paste' });
    await ctx.t.db.insert(deckInvites).values({
      deckId: shared.id,
      email: 'invitee-secret@example.test',
      role: 'reader',
      invitedBy: a.id,
      expiresAt: future(7),
    });
    await ctx.t.db.insert(deckInviteLinks).values({
      deckId: shared.id,
      token: 'linktoken-secret',
      name: 'LINK-SECRET-NAME',
      role: 'reader',
      createdBy: a.id,
      expiresAt: future(7),
    });
    await ctx.t.db.insert(searchQueries).values({
      deckId: shared.id,
      userId: a.id,
      mode: 'search',
      qNormalized: 'tomato soup',
      resultCount: 1,
      latencyMs: 5,
    });
    await ctx.t.db.insert(pushSubscriptions).values({
      userId: a.id,
      endpoint: 'https://push.example/secret-endpoint',
      p256dh: 'P256SECRET',
      auth: 'AUTHSECRET',
    });
    await ctx.t.db.insert(ingestTokens).values({
      userId: a.id,
      label: 'My phone',
      tokenHash: 'TOKENHASHSECRET',
      prefix: 'ing_ab12',
    });
    await ctx.t.db.insert(googleIdentities).values({ userId: a.id, subject: 'google-sub-secret' });
    await ctx.t.db.insert(passwordCredentials).values({
      userId: a.id,
      passwordHash: '$argon2id$v=19$HASHSECRET',
      createdAt: new Date('2026-01-02T03:04:05.000Z'),
      updatedAt: new Date('2026-02-03T04:05:06.000Z'),
    });
    // 072: one of each for a, and b's own, which is not a's to export
    const on = (day: number) => new Date(Date.UTC(2026, 2, day));
    await ctx.t.db.insert(authenticatorApps).values({
      userId: a.id,
      keySealed: 'SEALEDKEYSECRET',
      confirmedAt: on(2),
      lastStep: 987654321,
      lastUsedAt: on(3),
      createdAt: on(1),
    });
    const passkey = { publicKey: Buffer.from('PUBLICKEYSECRET') };
    await ctx.t.db.insert(passkeys).values([
      { ...passkey, userId: a.id, credentialId: 'CREDENTIALSECRET-2', createdAt: on(5) },
      {
        ...passkey,
        userId: a.id,
        credentialId: 'CREDENTIALSECRET-1',
        createdAt: on(4),
        lastUsedAt: on(6),
      },
      { ...passkey, userId: b.id, credentialId: 'CREDENTIALSECRET-B', createdAt: on(20) },
    ]);
    await ctx.t.db.insert(recoveryCodes).values([
      { userId: a.id, codeHash: 'c0de'.repeat(16), createdAt: on(7), usedAt: on(8) },
      { userId: a.id, codeHash: 'beef'.repeat(16), createdAt: on(9) },
      { userId: b.id, codeHash: 'fade'.repeat(16), createdAt: on(21) },
    ]);
    await ctx.t.db.insert(rememberedDevices).values([
      { tokenHash: 'd00d'.repeat(16), userId: a.id, passedAt: on(10), expiresAt: on(24) },
      { tokenHash: 'f00d'.repeat(16), userId: b.id, passedAt: on(22), expiresAt: on(28) },
    ]);
    secrets.push(
      'SEALEDKEYSECRET',
      '987654321',
      'CREDENTIALSECRET',
      'PUBLICKEYSECRET',
      passkey.publicKey.toString('base64'),
      ...['c0de', 'beef', 'd00d'].map((h) => h.repeat(16)),
    );
    await ctx.t.db
      .update(users)
      .set({
        analyticsConsent: 'allowed',
        analyticsConsentAt: new Date(),
        analyticsConsentSource: 'prompt',
      })
      .where(eq(users.id, a.id));
    await ctx.t.db.insert(analyticsConsentEvents).values({
      userId: a.id,
      fromValue: null,
      toValue: 'allowed',
      source: 'prompt',
      requestId: 'req-x',
    });
    secrets.push(
      'linktoken-secret',
      'LINK-SECRET-NAME',
      'invitee-secret',
      'secret-endpoint',
      'P256SECRET',
      'AUTHSECRET',
      'TOKENHASHSECRET',
      'google-sub-secret',
      'HASHSECRET',
      'argon2',
      ctx.as(a.email).Authorization.replace('Bearer ', ''),
    );

    const res = await get(a);
    expect(res.status).toBe(200);
    body = await res.text();
    doc = accountExportSchema.parse(JSON.parse(body));
  });

  it('holds every kind of record', () => {
    expect(doc).toMatchObject({ format: 'gobbit-account-export', version: 1 });
    expect(doc.profile).toMatchObject({
      email: a.email,
      username: 'alice-a',
      firstName: 'Alice',
      lastName: 'Anders',
      location: 'Paris',
      analyticsConsent: { state: 'allowed', history: [{ state: 'allowed' }] },
    });
    const personal = doc.decks.find((d) => d.kind === 'personal')!;
    expect(personal.categories.map((c) => c.name)).toContain('Recipes');
    expect(personal.cards.map((c) => c.title)).toEqual(['Own soup']);
    expect(personal.cards[0]).toMatchObject({ categories: ['Recipes'], body: 'Boil it' });

    const family = doc.decks.find((d) => d.name === 'Family')!;
    expect(family.role).toBe('editor');
    expect(family.cards.map((c) => [c.title, c.status, c.favorite])).toEqual([
      ['Shared note', 'published', true],
      ['A link', 'published', false],
      ['My proposal', 'proposed', false],
    ]);
    expect(family.cards[1]!.sources).toEqual([{ label: 'link', url: 'https://example.com/a' }]);

    expect(doc.favorites).toEqual([{ deck: 'Family', title: 'B-FAV-TITLE' }]);
    expect(doc.surveyAnswers).toMatchObject([
      { deck: 'Family', survey: 'Colour?', answer: 'Blue' },
    ]);
    expect(doc.sharesSent).toMatchObject([{ channel: 'paste', deck: 'Family' }]);
    expect(doc.eventMutes).toMatchObject([{ deck: 'Family', card: 'Street fair' }]);
    expect(doc.invitesSent).toMatchObject([{ deck: 'Family', role: 'reader', state: 'pending' }]);
    expect(doc.searches).toMatchObject([{ query: 'tomato soup' }]);
    expect(doc.devices.sessions.length).toBeGreaterThan(0);
    expect(doc.devices.pushSubscriptions).toHaveLength(1);
    expect(doc.devices.shareTokens).toMatchObject([{ label: 'My phone' }]);
    expect(doc.devices.googleSignIn).toMatchObject({ linked: true });
    expect(doc.devices.password).toEqual({
      setAt: '2026-01-02T03:04:05.000Z',
      changedAt: '2026-02-03T04:05:06.000Z',
    });
  });

  it('lists the second step with dates only, oldest first (072, FR-028)', () => {
    const on = (day: number) => new Date(Date.UTC(2026, 2, day)).toISOString();
    // the raw body: parsing would strip a field that must not be there
    expect(JSON.parse(body).secondStep).toEqual({
      authenticatorApp: { createdAt: on(1), confirmedAt: on(2), lastUsedAt: on(3) },
      passkeys: [
        { createdAt: on(4), lastUsedAt: on(6) },
        { createdAt: on(5), lastUsedAt: null },
      ],
      recoveryCodes: [
        { createdAt: on(7), usedAt: on(8) },
        { createdAt: on(9), usedAt: null },
      ],
      rememberedDevices: [{ passedAt: on(10), expiresAt: on(24) }],
    });
  });

  it('lists the reactions on readable cards, oldest first (066, FR-015)', () => {
    expect(doc.reactions).toEqual([
      { deck: 'Family', title: 'B-FAV-TITLE', kind: 'like' },
      { deck: 'Family', title: 'Shared note', kind: 'useful' },
    ]);
  });

  it('holds only the reports the person made, outside the decks (064, FR-025)', () => {
    expect(doc.reportsMade).toMatchObject([
      { deckSlug: shared.slug, reason: 'wrong', note: 'My report', state: 'open', closedAt: null },
      { deckSlug: shared.slug, reason: 'wrong', note: null, state: 'fixed' },
    ]);
    expect(doc.reportsMade[1]!.closedAt).toEqual(expect.any(String));
    expect(JSON.stringify(doc.decks)).not.toMatch(/My report|reportsMade|reporter/);
  });

  it('leaves out other people, hidden or removed cards, invite links and every secret', () => {
    expect(doc.invitesSent).toHaveLength(1);
    for (const s of secrets) expect(body, s).not.toContain(s);
  });

  it('is never cached and includes the own unrevealed reminder', async () => {
    const u = await freshUser();
    const deck = await createDeck(ctx.t.db, u, { isDefault: true });
    const mine = await createItem(ctx.t.db, deck, {
      card: {
        type: 'reminder',
        title: 'MY-HIDDEN-REMINDER',
        payload: {
          deadline: future(10).toISOString(),
          showBefore: { amount: 24, unit: 'hours' },
          dismiss: { mode: 'writers', userIds: [] },
          timeZone: 'UTC',
        },
      },
      createdBy: u.id,
    });
    await ctx.t.db
      .update(items)
      .set({ revealAt: future(9) })
      .where(eq(items.id, mine.id));
    const res = await get(u);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const raw = await json(res);
    expect(raw.secondStep).toEqual({
      authenticatorApp: null,
      passkeys: [],
      recoveryCodes: [],
      rememberedDevices: [],
    });
    const mineDoc = accountExportSchema.parse(raw);
    expect(mineDoc.devices.password).toBeNull(); // 065: none set
    expect(mineDoc.decks[0]!.cards.map((c) => c.title)).toEqual(['MY-HIDDEN-REMINDER']);
    expect(mineDoc.decks[0]!.cards[0]!.categories).toHaveLength(1);
  });

  it('files cards with their categories beyond one bind list (66k cards)', async () => {
    const u = await freshUser();
    const deck = await createDeck(ctx.t.db, u, { isDefault: true });
    const cat = await defaultCategory(ctx.t.db, deck);
    await ctx.t.db.execute(sql`
      with n as (select gen_random_uuid() id, g from generate_series(1, 66000) g),
      i as (insert into items (id, deck_id, type, status, title, created_by)
            select id, ${deck.id}, 'text', 'published', 'c' || g, ${u.id} from n returning id)
      insert into item_categories (item_id, category_id, deck_id)
      select id, ${cat.id}, ${deck.id} from i`);
    const res = await get(u);
    expect(res.status).toBe(200);
    const big = accountExportSchema.parse(await res.json()).decks[0]!.cards;
    expect(big).toHaveLength(66_000);
    expect(big[0]!.categories).toHaveLength(1);
  }, 120_000);

  it('answers a third request in the same hour with 429 and logs both outcomes', async () => {
    capture.lines.length = 0;
    const u = await freshUser();
    await createItem(ctx.t.db, await createDeck(ctx.t.db, u, { isDefault: true }), {
      createdBy: u.id,
    });
    expect((await get(u)).status).toBe(200);
    expect((await get(u)).status).toBe(200);
    const res = await get(u);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toMatch(/^\d+$/);
    expect((await json(res)).type).toMatch(/\/problems\/rate-limited$/);

    await capture.flush();
    const served = expectDecision(capture.lines, 'me.export', { outcome: 'served' });
    expect(served).toMatchObject({ cardCount: 1 });
    expect(served.bytes).toBeGreaterThan(100);
    expectDecision(capture.lines, 'me.export', { outcome: 'limited' });
  });

  it('serves a few hundred cards well within 30 s', async () => {
    const u = await freshUser();
    const deck = await createDeck(ctx.t.db, u, { isDefault: true });
    for (let i = 0; i < 300; i++) {
      await createItem(ctx.t.db, deck, {
        card: { type: 'text', title: `Card ${i}`, body: 'x'.repeat(500), payload: {} },
        createdBy: u.id,
      });
    }
    const t0 = Date.now();
    const res = await get(u);
    expect(Date.now() - t0).toBeLessThan(30_000);
    expect(res.status).toBe(200);
    expect(accountExportSchema.parse(await res.json()).decks[0]!.cards).toHaveLength(300);
  }, 60_000);
});
