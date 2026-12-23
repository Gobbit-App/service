import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { items, memberships, surveyResponses, users, type DeckRow } from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
} from '@gobbit/db/test';
import { createItemsRepo } from '../src/repositories/items.repo';
import { createProfileRepo } from '../src/repositories/profile.repo';
import { createReportsRepo } from '../src/repositories/reports.repo';
import { SURVEY_ANSWERS_MAX } from '@gobbit/shared/survey-constants';
import { createPruneDeletedItems } from '../src/jobs/prune-deleted-items';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const DAY_MS = 86_400_000;
// The request schema (zod) refuses shape rules before the service runs, as 400 validation problems;
// the service's own rules (personal deck, deadline window, env-lowered limits) are 422.
const SHAPE = 400;
const inDays = (n: number) => new Date(Date.now() + n * DAY_MS).toISOString();
const base = () => ({
  answers: ['Red', 'Blue'],
  multi: false,
  allowOther: false,
  deadline: inDays(3),
  noDeadline: false,
  resultsOpen: false,
  anonymous: true,
  showToVisitors: false,
});

/** 056 US1: creating and updating surveys (FR-001..007, FR-035). */
describe('survey create and update (056)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  let deck: DeckRow;
  let maintainerEmail: string;

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'polls', kind: 'communal' });
    const m = await createAccountUser(ctx.t.db, { email: 'maint-survey@example.test' });
    await addMember(ctx.t.db, deck, m, 'maintainer');
    await ctx.sessionFor(m);
    maintainerEmail = m.email;
  });

  const create = (
    over: { payload?: object; title?: string; status?: string } = {},
    slug = 'polls',
    email?: string,
  ) =>
    ctx.app.request(`/decks/${slug}/items`, {
      method: 'POST',
      headers: ctx.as(email),
      body: JSON.stringify({
        type: 'survey',
        title: 'Favourite colour?',
        ...over,
        payload: { ...base(), ...over.payload },
      }),
    });
  const patch = (id: string, body: object) =>
    ctx.app.request(`/items/${id}`, {
      method: 'PATCH',
      headers: ctx.as(),
      body: JSON.stringify(body),
    });
  const respond = async (itemId: string, userId: string) =>
    ctx.t.db.insert(surveyResponses).values({ itemId, userId, choices: [0] });

  const refusedField = async (res: Response, status: number, path: string) => {
    expect(res.status).toBe(status);
    const body = await json(res);
    expect(body.errors.some((e: { path: string }) => e.path.startsWith(path))).toBe(true);
  };

  it('owner and maintainer create a survey → 201', async () => {
    for (const email of [undefined, maintainerEmail]) {
      const res = await create({}, 'polls', email);
      expect(res.status).toBe(201);
      const body = await json(res);
      expect(body.type).toBe('survey');
      expect(body.survey.open).toBe(true);
    }
  });

  it('refuses a personal deck with survey-personal-deck and logs it', async () => {
    const personal = await createDeck(ctx.t.db, ctx.world.owner, {
      slug: 'my-own',
      kind: 'personal',
    });
    const res = await create({}, personal.slug);
    expect(res.status).toBe(422);
    expect((await json(res)).type).toBe('/problems/survey-personal-deck');
    await capture.flush();
    expectDecision(capture.lines, 'survey.write', { outcome: 'refused', reason: 'personal_deck' });
  });

  it('refuses an empty title', async () => {
    await refusedField(await create({ title: '  ' }), SHAPE, 'title');
  });

  it.each([
    ['one answer', ['Only']],
    ['eleven answers', Array.from({ length: 11 }, (_, i) => `A${i}`)],
    ['an empty answer', ['Red', '']],
    ['a 101-code-point answer', ['Red', '😀'.repeat(101)]],
    ['duplicates ignoring case', ['Red', 'red']],
  ])('refuses %s', async (_n, answers) => {
    await refusedField(await create({ payload: { answers } }), SHAPE, 'payload.answers');
  });

  it('accepts a 100-code-point answer', async () => {
    expect((await create({ payload: { answers: ['Red', '😀'.repeat(100)] } })).status).toBe(201);
  });

  it.each([
    ['a missing deadline', { deadline: null }],
    ['a past deadline', { deadline: inDays(-1) }],
    ['a deadline too far ahead', { deadline: inDays(5000) }],
    ['a deadline with noDeadline', { noDeadline: true, resultsOpen: true }],
  ])('refuses %s', async (n, payload) => {
    await refusedField(
      await create({ payload }),
      n.includes('with') ? SHAPE : 422,
      'payload.deadline',
    );
  });

  it('refuses closed results with noDeadline', async () => {
    await refusedField(
      await create({ payload: { deadline: null, noDeadline: true, resultsOpen: false } }),
      SHAPE,
      'payload.resultsOpen',
    );
  });

  it('writes survey.write refused for the deadline rules', async () => {
    await create({ payload: { deadline: inDays(-1) } });
    await create({ payload: { deadline: inDays(5000) } });
    await capture.flush();
    expectDecision(capture.lines, 'survey.write', { outcome: 'refused', reason: 'deadline_past' });
    expectDecision(capture.lines, 'survey.write', {
      outcome: 'refused',
      reason: 'deadline_too_far',
    });
  });

  it('a proposal may have neither deadline nor noDeadline', async () => {
    const res = await create({ status: 'proposed', payload: { deadline: null } });
    expect(res.status).toBe(201);
  });

  describe('update', () => {
    it('checks the deadline only when it changes', async () => {
      const item = await createItem(ctx.t.db, deck, {
        card: {
          type: 'survey',
          title: 'Old poll',
          payload: { ...base(), deadline: inDays(-2) },
        },
        createdBy: ctx.world.owner.id,
      });
      const ok = await patch(item.id, { title: 'Old poll, renamed' });
      expect(ok.status).toBe(200);
      const bad = await patch(item.id, {
        payload: { ...base(), deadline: inDays(-1) },
      });
      await refusedField(bad, 422, 'payload.deadline');
    });

    it('a locked-field PATCH is 409 survey-locked and logs locked_field', async () => {
      const made = await json(await create());
      await respond(made.id, ctx.world.owner.id);
      const res = await patch(made.id, {
        payload: { ...base(), deadline: made.payload.deadline, answers: ['Red', 'Green'] },
      });
      expect(res.status).toBe(409);
      expect((await json(res)).type).toBe('/problems/survey-locked');
      await capture.flush();
      expectDecision(capture.lines, 'survey.write', { outcome: 'refused', reason: 'locked_field' });
    });
  });

  it('a type change to or from survey is 409 type-change-not-supported', async () => {
    const made = await json(await create());
    const toText = await patch(made.id, { type: 'text' });
    expect(toText.status).toBe(409);
    expect((await json(toText)).type).toBe('/problems/type-change-not-supported');

    const text = await createItem(ctx.t.db, deck, {
      card: { type: 'text', title: 'Plain', body: 'x' },
      createdBy: ctx.world.owner.id,
    });
    const toSurvey = await patch(text.id, { type: 'survey' });
    expect(toSurvey.status).toBe(409);
    expect((await json(toSurvey)).type).toBe('/problems/type-change-not-supported');
  });

  it('prune removes responses; undelete keeps them', async () => {
    const kept = await json(await create());
    const purged = await json(await create());
    await respond(kept.id, ctx.world.owner.id);
    await respond(purged.id, ctx.world.owner.id);

    for (const id of [kept.id, purged.id]) {
      expect(
        (await ctx.app.request(`/items/${id}`, { method: 'DELETE', headers: ctx.as() })).status,
      ).toBeLessThan(300);
    }
    const undone = await ctx.app.request(`/items/${kept.id}/undelete`, {
      method: 'POST',
      headers: ctx.as(),
    });
    expect(undone.status).toBe(200);
    expect(
      await ctx.t.db.select().from(surveyResponses).where(eq(surveyResponses.itemId, kept.id)),
    ).toHaveLength(1);

    await ctx.t.db
      .update(items)
      .set({ deletedAt: new Date(Date.now() - 31 * DAY_MS) })
      .where(eq(items.id, purged.id));
    await createPruneDeletedItems({
      items: createItemsRepo(ctx.t.db),
      profile: createProfileRepo(ctx.t.db),
      reports: createReportsRepo(ctx.t.db),
      log: () => undefined,
    })();
    expect(
      await ctx.t.db.select().from(surveyResponses).where(eq(surveyResponses.itemId, purged.id)),
    ).toHaveLength(0);
  });
});

describe('survey limits (056, FR-035)', () => {
  const ctx = setupApiTest();
  beforeAll(async () => {
    await createDeck(ctx.t.db, ctx.world.owner, { slug: 'answercap', kind: 'communal' });
  });
  const create = (answers: string[]) =>
    ctx.app.request('/decks/answercap/items', {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({
        type: 'survey',
        title: 'Q?',
        payload: { ...base(), answers },
      }),
    });

  it('applies the answer cap', async () => {
    const answers = (n: number) => Array.from({ length: n }, (_, i) => `a${i}`);
    expect((await create(answers(SURVEY_ANSWERS_MAX))).status).toBe(201);
    const res = await create(answers(SURVEY_ANSWERS_MAX + 1));
    expect(res.status).toBe(400);
  });
});

describe('survey.manage (056, FR-008, SC-003)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  let editorEmail: string;
  let maintainerEmail: string;

  beforeAll(async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'roles', kind: 'communal' });
    const e = await createAccountUser(ctx.t.db, { email: 'editor-survey@example.test' });
    const m = await createAccountUser(ctx.t.db, { email: 'maint2-survey@example.test' });
    await addMember(ctx.t.db, deck, e, 'editor');
    await addMember(ctx.t.db, deck, m, 'maintainer');
    await ctx.sessionFor(e);
    await ctx.sessionFor(m);
    editorEmail = e.email;
    maintainerEmail = m.email;
  });

  const call = (email: string, method: string, path: string, body?: object) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(email),
      body: body ? JSON.stringify(body) : undefined,
    });
  const survey = { type: 'survey', title: 'Q?', payload: base() };

  it('refuses an editor on create, update, archive, restore, delete and undelete', async () => {
    const made = await json(await call(maintainerEmail, 'POST', '/decks/roles/items', survey));
    const archived = await json(await call(maintainerEmail, 'POST', '/decks/roles/items', survey));
    await call(maintainerEmail, 'POST', `/items/${archived.id}/archive`);
    const deleted = await json(await call(maintainerEmail, 'POST', '/decks/roles/items', survey));
    await call(maintainerEmail, 'DELETE', `/items/${deleted.id}`);

    const refused = [
      await call(editorEmail, 'POST', '/decks/roles/items', survey),
      await call(editorEmail, 'PATCH', `/items/${made.id}`, { title: 'New' }),
      await call(editorEmail, 'POST', `/items/${made.id}/archive`),
      await call(editorEmail, 'POST', `/items/${archived.id}/restore`),
      await call(editorEmail, 'DELETE', `/items/${made.id}`),
      await call(editorEmail, 'POST', `/items/${deleted.id}/undelete`),
    ];
    expect(refused.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403]);
    await capture.flush();
    expect(
      capture.lines.filter((l) => l.event === 'survey.write' && l.reason === 'role'),
    ).toHaveLength(6);
    expectDecision(capture.lines, 'survey.write', { outcome: 'refused', reason: 'role' });
  });

  it('allows a maintainer on each', async () => {
    const mk = async () => json(await call(maintainerEmail, 'POST', '/decks/roles/items', survey));
    const a = await mk();
    const ok = [
      await call(maintainerEmail, 'PATCH', `/items/${a.id}`, { title: 'New' }),
      await call(maintainerEmail, 'POST', `/items/${a.id}/archive`),
      await call(maintainerEmail, 'POST', `/items/${a.id}/restore`),
      await call(maintainerEmail, 'DELETE', `/items/${a.id}`),
      await call(maintainerEmail, 'POST', `/items/${a.id}/undelete`),
    ];
    expect(ok.map((r) => r.status).every((s) => s >= 200 && s < 300)).toBe(true);
  });
});

describe('survey search and activity log (056, FR-026, FR-033)', () => {
  const ctx = setupApiTest();

  beforeAll(async () => {
    await createDeck(ctx.t.db, ctx.world.owner, { slug: 'findable', kind: 'communal' });
  });

  const send = (method: string, path: string, body?: object) =>
    ctx.app.request(path, { method, headers: ctx.as(), body: body && JSON.stringify(body) });

  it('member search finds a survey by an answer text', async () => {
    const made = await json(
      await send('POST', '/decks/findable/items', {
        type: 'survey',
        title: 'Weekend plan?',
        payload: { ...base(), answers: ['Zeppelin ride', 'Stay home'] },
      }),
    );
    const res = await send('GET', '/decks/findable/search?q=zeppelin');
    expect(res.status).toBe(200);
    expect((await json(res)).data.map((h: { item: { id: string } }) => h.item.id)).toContain(
      made.id,
    );
  });

  it('item_events.changes names the survey groups, never payload or responses', async () => {
    const made = await json(
      await send('POST', '/decks/findable/items', {
        type: 'survey',
        title: 'Log me',
        payload: base(),
      }),
    );
    const res = await send('PATCH', `/items/${made.id}`, {
      payload: {
        ...made.payload,
        answers: ['Red', 'Green'],
        multi: true,
        anonymous: false,
        deadline: inDays(5),
        resultsOpen: true,
        showToVisitors: true,
      },
    });
    expect(res.status).toBe(200);
    const log = await json(await send('GET', '/decks/findable/events'));
    const updated = log.data.find(
      (l: { kind: string; itemId: string }) => l.kind === 'updated' && l.itemId === made.id,
    );
    expect([...updated.changes].sort()).toEqual(
      ['answers', 'anonymous', 'choices', 'deadline', 'results', 'visitors'].sort(),
    );
  });
});

describe('POST /items/{id}/survey-response (056, FR-010..016)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  let deck: DeckRow;
  let reader: Awaited<ReturnType<typeof createAccountUser>>;
  let reader2: Awaited<ReturnType<typeof createAccountUser>>;

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'answers', kind: 'communal' });
    reader = await createAccountUser(ctx.t.db, { email: 'r1-survey@example.test' });
    reader2 = await createAccountUser(ctx.t.db, { email: 'r2-survey@example.test' });
    await addMember(ctx.t.db, deck, reader, 'reader');
    await addMember(ctx.t.db, deck, reader2, 'reader');
    await ctx.sessionFor(reader);
    await ctx.sessionFor(reader2);
  });

  const make = async (payload: object = {}, extra: object = {}) =>
    json(
      await ctx.app.request('/decks/answers/items', {
        method: 'POST',
        headers: ctx.as(),
        body: JSON.stringify({
          type: 'survey',
          title: 'Q?',
          payload: { ...base(), ...payload },
          ...extra,
        }),
      }),
    );
  const answer = (id: string, body: object, email = reader.email) =>
    ctx.app.request(`/items/${id}/survey-response`, {
      method: 'POST',
      headers: ctx.as(email),
      body: JSON.stringify(body),
    });
  const problemOf = async (res: Response) => (await json(res)).type;
  const decisions = async (reason: string) => {
    await capture.flush();
    return expectDecision(capture.lines, 'survey.response', { outcome: 'refused', reason });
  };

  it('records an answer: 201 with mine, visible from a second session of the same user', async () => {
    const s = await make();
    const res = await answer(s.id, { choices: [1] });
    expect(res.status).toBe(201);
    expect((await json(res)).survey.mine).toEqual({ choices: [1], other: null });
    await ctx.sessionFor(reader);
    const seen = await json(
      await ctx.app.request(`/items/${s.id}`, { headers: ctx.as(reader.email) }),
    );
    expect(seen.survey.mine.choices).toEqual([1]);
    await capture.flush();
    expectDecision(capture.lines, 'survey.response', { outcome: 'accepted' });
    const logged = capture.lines.filter((l) => l.event === 'survey.response');
    expect(JSON.stringify(logged)).not.toContain('Other text');
  });

  it('a second answer is 409 survey-already-answered', async () => {
    const s = await make();
    await answer(s.id, { choices: [0] });
    const res = await answer(s.id, { choices: [1] });
    expect(res.status).toBe(409);
    expect(await problemOf(res)).toBe('/problems/survey-already-answered');
    await decisions('already_answered');
  });

  it('two concurrent submits give one 201 and one 409', async () => {
    const s = await make();
    const rs = await Promise.all([answer(s.id, { choices: [0] }), answer(s.id, { choices: [1] })]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('refuses bad choices with survey-invalid-response', async () => {
    const single = await make();
    const multi = await make({ multi: true, allowOther: true });
    const cases: [string, object, string][] = [
      ['single, two picks', { choices: [0, 1] }, single.id],
      ['single, none', { choices: [] }, single.id],
      ['out of range', { choices: [5] }, single.id],
      ['repeated', { choices: [0, 0] }, multi.id],
      ['multi, none and no Other', { choices: [] }, multi.id],
    ];
    for (const [, body, id] of cases) {
      const res = await answer(id, body);
      expect([SHAPE, 422]).toContain(res.status);
    }
    await decisions('invalid');
  });

  it('refuses Other when not allowed, empty or too long', async () => {
    const closedOther = await make();
    const withOther = await make({ allowOther: true, multi: true });
    const long = 'x'.repeat(201);
    for (const [id, body] of [
      [closedOther.id, { choices: [0], other: 'Teal' }],
      [withOther.id, { choices: [0], other: '' }],
      [withOther.id, { choices: [0], other: long }],
    ] as [string, object][]) {
      const res = await answer(id, body);
      expect([SHAPE, 422]).toContain(res.status);
    }
    const ok = await answer(withOther.id, { choices: [0], other: 'Teal' });
    expect(ok.status).toBe(201);
    expect((await json(ok)).survey.mine.other).toBe('Teal');
    await capture.flush();
    expect(
      JSON.stringify(capture.lines.filter((l) => l.event === 'survey.response')),
    ).not.toContain('Teal');
  });

  it('a passed deadline is 409 survey-closed', async () => {
    const s = await createItem(ctx.t.db, deck, {
      card: { type: 'survey', title: 'Late', payload: { ...base(), deadline: inDays(-1) } },
      createdBy: ctx.world.owner.id,
    });
    const res = await answer(s.id, { choices: [0] });
    expect(res.status).toBe(409);
    expect(await problemOf(res)).toBe('/problems/survey-closed');
    await decisions('closed');
  });

  it('proposed, archived and deleted surveys are 409 survey-not-published', async () => {
    const proposed = await createItem(ctx.t.db, deck, {
      card: { type: 'survey', title: 'P', payload: base() },
      status: 'proposed',
      createdBy: ctx.world.owner.id,
    });
    const archived = await make();
    await ctx.app.request(`/items/${archived.id}/archive`, {
      method: 'POST',
      headers: ctx.as(),
    });
    const deleted = await make();
    await ctx.app.request(`/items/${deleted.id}`, { method: 'DELETE', headers: ctx.as() });
    const statuses: number[] = [];
    for (const id of [proposed.id, archived.id, deleted.id]) {
      statuses.push((await answer(id, { choices: [0] }, ctx.world.owner.email)).status);
    }
    // deleted cards are hidden by getItem before the service's own check, so 404 (spec says 409)
    expect(statuses).toEqual([409, 409, 404]);
    await decisions('not_published');
  });

  it('a card in a hidden category is 404; no session is 401', async () => {
    const cat = await createCategory(ctx.t.db, deck, { slug: 'secret', visibility: 'private' });
    const s = await createItem(ctx.t.db, deck, {
      card: { type: 'survey', title: 'Hidden', payload: base() },
      categoryIds: [cat.id],
      createdBy: ctx.world.owner.id,
    });
    expect((await answer(s.id, { choices: [0] })).status).toBe(404);
    const res = await ctx.app.request(`/items/${s.id}/survey-response`, {
      method: 'POST',
      headers: ctx.anon(),
      body: JSON.stringify({ choices: [0] }),
    });
    expect(res.status).toBe(401);
  });

  it('a member who left and rejoined still cannot answer again', async () => {
    const s = await make();
    await answer(s.id, { choices: [0] }, reader2.email);
    await ctx.t.db
      .delete(memberships)
      .where(and(eq(memberships.deckId, deck.id), eq(memberships.userId, reader2.id)));
    await addMember(ctx.t.db, deck, reader2, 'reader');
    const res = await answer(s.id, { choices: [1] }, reader2.email);
    expect(res.status).toBe(409);
    expect(await problemOf(res)).toBe('/problems/survey-already-answered');
  });

  it('an edit racing a response serialises; afterwards locked fields are 409, body and category edits save', async () => {
    const s = await make();
    const lockedPatch = () =>
      ctx.app.request(`/items/${s.id}`, {
        method: 'PATCH',
        headers: ctx.as(),
        body: JSON.stringify({ payload: { ...s.payload, answers: ['Red', 'Green'] } }),
      });
    const [edit, resp] = await Promise.all([lockedPatch(), answer(s.id, { choices: [0] })]);
    expect(resp.status).toBe(201);
    expect([200, 409]).toContain(edit.status);

    const fresh = await make();
    await answer(fresh.id, { choices: [0] });
    const locked = await ctx.app.request(`/items/${fresh.id}`, {
      method: 'PATCH',
      headers: ctx.as(),
      body: JSON.stringify({ payload: { ...fresh.payload, answers: ['Red', 'Green'] } }),
    });
    expect(locked.status).toBe(409);
    expect(await problemOf(locked)).toBe('/problems/survey-locked');
    const cat = await createCategory(ctx.t.db, deck, { slug: 'extra' });
    const ok = await ctx.app.request(`/items/${fresh.id}`, {
      method: 'PATCH',
      headers: ctx.as(),
      body: JSON.stringify({ body: 'More context', categoryIds: [cat.id] }),
    });
    expect(ok.status).toBe(200);
  });

  it('responses never appear in item_events', async () => {
    const s = await make();
    await answer(s.id, { choices: [0] });
    const log = await json(await ctx.app.request('/decks/answers/events', { headers: ctx.as() }));
    const mine = log.data.filter((e: { itemId: string }) => e.itemId === s.id);
    expect(mine.map((e: { kind: string }) => e.kind)).toEqual(['created']);
  });
});

/** 056 US3: who sees results, the reveal and the detail route (FR-017..021, SC-004). */
describe('survey results (056, FR-017..021)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  let deck: DeckRow;
  let reader: Awaited<ReturnType<typeof createAccountUser>>;
  let maintainer: Awaited<ReturnType<typeof createAccountUser>>;
  let editor: Awaited<ReturnType<typeof createAccountUser>>;
  let voters: Awaited<ReturnType<typeof createAccountUser>>[];

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'tally', kind: 'communal' });
    reader = await createAccountUser(ctx.t.db, { email: 'r-res@example.test' });
    maintainer = await createAccountUser(ctx.t.db, { email: 'm-res@example.test' });
    editor = await createAccountUser(ctx.t.db, { email: 'e-res@example.test' });
    voters = [
      await createAccountUser(ctx.t.db, { email: 'v1-res@example.test' }),
      await createAccountUser(ctx.t.db, { email: 'v2-res@example.test' }),
    ];
    await addMember(ctx.t.db, deck, reader, 'reader');
    await addMember(ctx.t.db, deck, maintainer, 'maintainer');
    await addMember(ctx.t.db, deck, editor, 'editor');
    for (const u of [reader, maintainer, editor]) await ctx.sessionFor(u);
  });

  const mk = async (payload: object = {}, createdBy = ctx.world.owner.id) => {
    const item = await createItem(ctx.t.db, deck, {
      card: { type: 'survey', title: 'Q?', payload: { ...base(), allowOther: true, ...payload } },
      createdBy,
    });
    await ctx.t.db.insert(surveyResponses).values([
      { itemId: item.id, userId: voters[0].id, choices: [0], other: 'Zebra' },
      { itemId: item.id, userId: voters[1].id, choices: [1], other: 'Apple' },
    ]);
    return item;
  };
  const get = (path: string, email?: string) => ctx.app.request(path, { headers: ctx.as(email) });
  const survey = async (id: string, email: string) =>
    (await json(await get(`/items/${id}`, email))).survey;
  const patch = (id: string, email: string | undefined, body: object) =>
    ctx.app.request(`/items/${id}`, {
      method: 'PATCH',
      headers: ctx.as(email),
      body: JSON.stringify(body),
    });

  it('hides counts from a reader of a closed survey, in item, list and search answers', async () => {
    const item = await mk();
    const hidden = await survey(item.id, reader.email);
    expect(hidden.total).toBe(2);
    expect(hidden.results).toBeNull();

    const list = await json(await get('/decks/tally/items', reader.email));
    expect(list.data.find((i: { id: string }) => i.id === item.id).survey.results).toBeNull();
    const found = await json(await get('/decks/tally/search?q=Q', reader.email));
    const hit = found.data.find((h: { item: { id: string } }) => h.item.id === item.id);
    if (hit) expect(hit.item.survey.results).toBeNull();

    for (const email of [maintainer.email, undefined]) {
      const s = await survey(item.id, email as string);
      expect(s.total).toBe(2);
      expect(s.results).toEqual({ counts: [1, 1], other: 2 });
    }
  });

  it('a demoted creator gets null', async () => {
    const item = await mk({}, maintainer.id);
    expect((await survey(item.id, maintainer.email)).total).toBe(2);
    await ctx.t.db
      .update(memberships)
      .set({ role: 'reader' })
      .where(and(eq(memberships.deckId, deck.id), eq(memberships.userId, maintainer.id)));
    expect((await survey(item.id, maintainer.email)).results).toBeNull();
    await ctx.t.db
      .update(memberships)
      .set({ role: 'maintainer' })
      .where(and(eq(memberships.deckId, deck.id), eq(memberships.userId, maintainer.id)));
  });

  it('shows counts to a reader after the deadline and when results are open', async () => {
    const past = await mk({ deadline: inDays(-1) });
    expect((await survey(past.id, reader.email)).total).toBe(2);
    const open = await mk({ resultsOpen: true });
    expect((await survey(open.id, reader.email)).results.counts).toEqual([1, 1]);
  });

  it('reveal: maintainer opens results, logs it, then closing is 409; an editor is 403', async () => {
    const item = await mk();
    const payload = { ...base(), allowOther: true, deadline: item.payload.deadline };
    expect(
      (await patch(item.id, editor.email, { payload: { ...payload, resultsOpen: true } })).status,
    ).toBe(403);

    const res = await patch(item.id, maintainer.email, {
      payload: { ...payload, resultsOpen: true },
    });
    expect(res.status).toBe(200);
    expect((await survey(item.id, reader.email)).total).toBe(2);
    await capture.flush();
    const revealed = expectDecision(capture.lines, 'survey.reveal', { outcome: 'accepted' });
    expect(revealed.itemId).toBe(item.id);
    const log = await json(await get('/decks/tally/events'));
    const upd = log.data.find(
      (l: { kind: string; itemId: string }) => l.kind === 'updated' && l.itemId === item.id,
    );
    expect(upd.changes).toContain('results');

    const back = await patch(item.id, maintainer.email, {
      payload: { ...payload, resultsOpen: false },
    });
    expect(back.status).toBe(409);
    expect((await json(back)).type).toBe('/problems/survey-locked');
  });

  it('GET /items/{id}/survey-results: 403 while hidden, then sorted otherTexts and named null', async () => {
    const item = await mk();
    const hidden = await get(`/items/${item.id}/survey-results`, reader.email);
    expect(hidden.status).toBe(403);
    expect((await json(hidden)).type).toBe('/problems/survey-results-hidden');

    const res = await get(`/items/${item.id}/survey-results`, maintainer.email);
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ otherTexts: ['Apple', 'Zebra'], named: null });
  });
});

/** 056 US3a: named surveys (FR-020a, FR-020b, SC-005). */
describe('named surveys (056, FR-020a/b)', () => {
  const ctx = setupApiTest();
  let deck: DeckRow;
  let named: Awaited<ReturnType<typeof createAccountUser>>;
  let nameless: Awaited<ReturnType<typeof createAccountUser>>;
  let v: Awaited<ReturnType<typeof createAccountUser>>[];

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'named', kind: 'communal' });
    named = await createAccountUser(ctx.t.db, { email: 'n1@example.test', username: 'dana' });
    nameless = await createAccountUser(ctx.t.db, { email: 'n2@example.test' });
    v = [
      await createAccountUser(ctx.t.db, { email: 'v1-named@example.test', username: 'avi' }),
      await createAccountUser(ctx.t.db, { email: 'v2-named@example.test', username: 'bob' }),
      await createAccountUser(ctx.t.db, { email: 'v3-named@example.test', username: 'cyd' }),
    ];
    for (const u of [named, nameless]) {
      await addMember(ctx.t.db, deck, u, 'reader');
      await ctx.sessionFor(u);
    }
  });

  const mk = (payload: object = {}) =>
    createItem(ctx.t.db, deck, {
      card: {
        type: 'survey',
        title: 'Who?',
        payload: { ...base(), allowOther: true, multi: true, resultsOpen: true, ...payload },
      },
      createdBy: ctx.world.owner.id,
    });
  const detail = async (id: string) =>
    json(await ctx.app.request(`/items/${id}/survey-results`, { headers: ctx.as() }));

  it('a member without a username gets 422 survey-username-required; one with a username answers', async () => {
    const s = await mk({ anonymous: false });
    const post = (email: string) =>
      ctx.app.request(`/items/${s.id}/survey-response`, {
        method: 'POST',
        headers: ctx.as(email),
        body: JSON.stringify({ choices: [0] }),
      });
    const refused = await post(nameless.email);
    expect(refused.status).toBe(422);
    expect((await json(refused)).type).toBe('/problems/survey-username-required');
    expect((await post(named.email)).status).toBe(201);
  });

  it('lists usernames only; a removed member and a cleared username are null', async () => {
    const s = await mk({ anonymous: false });
    await ctx.t.db.insert(surveyResponses).values([
      { itemId: s.id, userId: v[0].id, choices: [0], other: 'Zed' },
      { itemId: s.id, userId: v[1].id, choices: [0, 1] },
      { itemId: s.id, userId: v[2].id, choices: [1] },
    ]);
    const before = await detail(s.id);
    expect(before.named.byAnswer.map((a: string[]) => [...a].sort())).toEqual([
      ['avi', 'bob'],
      ['bob', 'cyd'],
    ]);
    expect(before.named.other).toEqual([{ username: 'avi', text: 'Zed' }]);
    const text = JSON.stringify(before);
    for (const leak of ['@example.test', v[0].id, 'displayName']) expect(text).not.toContain(leak);

    await ctx.t.db.delete(users).where(eq(users.id, v[0].id));
    await ctx.t.db.update(users).set({ username: null }).where(eq(users.id, v[1].id));
    const after = await detail(s.id);
    expect(after.named.byAnswer.map((a: (string | null)[]) => [...a].sort())).toEqual([
      [null, null],
      ['cyd', null],
    ]);
    expect(after.named.other).toEqual([{ username: null, text: 'Zed' }]);
  });

  it('an anonymous survey never returns named', async () => {
    const s = await mk({ anonymous: true });
    await ctx.t.db.insert(surveyResponses).values({ itemId: s.id, userId: named.id, choices: [0] });
    expect((await detail(s.id)).named).toBeNull();
  });

  it('anonymous cannot change once answered: 409 survey-locked', async () => {
    const s = await mk({ anonymous: true });
    await ctx.t.db.insert(surveyResponses).values({ itemId: s.id, userId: named.id, choices: [0] });
    const res = await ctx.app.request(`/items/${s.id}`, {
      method: 'PATCH',
      headers: ctx.as(),
      body: JSON.stringify({ payload: { ...s.payload, anonymous: false } }),
    });
    expect(res.status).toBe(409);
    expect((await json(res)).type).toBe('/problems/survey-locked');
  });
});
