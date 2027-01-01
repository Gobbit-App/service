import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DeckRow, UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';
import { createAnonRateLimiter } from '../src/lib/anon-rate-limiter';

const HOUR_MS = 3_600_000;
const { logger, lines, flush } = captureLogger();

describe('per-person request limits', () => {
  const ctx = setupApiTest({
    logger,
    userReadLimiter: createAnonRateLimiter({ limit: 4, windowMs: 60_000 }),
    env: {
      ITEM_CREATE_PER_USER_PER_MINUTE: '2',
      ITEM_CREATE_PER_USER_PER_HOUR: '3',
      ITEM_CREATE_PER_ADMIN_PER_MINUTE: '4',
      ITEM_CREATE_PER_ADMIN_PER_HOUR: '100',
      WRITE_PER_USER_PER_MINUTE: '5',
    },
  });
  let editor: UserRow;
  let maintainer: UserRow;
  let deck: DeckRow;

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'communal' });
  });

  beforeEach(async () => {
    // Start each test on a fresh hour, so no window rolls over halfway.
    ctx.clock.advance(HOUR_MS - (ctx.clock.now().getTime() % HOUR_MS));
    editor = await createAccountUser(ctx.t.db);
    maintainer = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, editor, 'editor');
    await addMember(ctx.t.db, deck, maintainer, 'maintainer');
    for (const user of [editor, maintainer]) await ctx.sessionFor(user);
    lines.length = 0;
  });

  const send = (user: UserRow, method: string, path: string, body?: unknown) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(user.email),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const create = (user: UserRow, over: object = {}) =>
    send(user, 'POST', `/decks/${deck.id}/items`, {
      type: 'text',
      title: 'A card',
      body: 'Text',
      payload: {},
      ...over,
    });
  const statuses = async (times: number, run: () => Response | Promise<Response>) => {
    const out: number[] = [];
    for (let i = 0; i < times; i++) out.push((await run()).status);
    return out;
  };

  it('stops an editor at the burst limit, then at the hourly one', async () => {
    expect(await statuses(2, () => create(editor))).toEqual([201, 201]);
    const burst = await create(editor);
    expect(burst.status).toBe(429);
    expect(Number(burst.headers.get('Retry-After'))).toBeLessThanOrEqual(60);
    expect((await json(burst)).type).toBe('/problems/rate-limited');

    ctx.clock.advance(60_000);
    expect(await statuses(2, () => create(editor))).toEqual([201, 429]);
    await flush();
    expect(
      expectDecision(lines, 'rate_limit.refused', { outcome: 'refused', reason: 'per_user' }),
    ).toMatchObject({ bucket: 'item_create_hour', actorId: editor.id, deckId: deck.id });
  });

  it('gives a maintainer of a communal deck the admin limit', async () => {
    expect(await statuses(5, () => create(maintainer))).toEqual([201, 201, 201, 201, 429]);
  });

  it('counts failed creates as general writes, not as cards', async () => {
    const schemaError = () => create(editor, { body: 'x'.repeat(2001) });
    const ruleError = () => create(editor, { categoryIds: [crypto.randomUUID()] });
    const failed = [...(await statuses(2, schemaError)), ...(await statuses(2, ruleError))];
    expect(failed.every((s) => s === 400 || s === 422)).toBe(true);
    // Neither card slot is used up, and created cards leave the general limit alone.
    expect(await statuses(2, () => create(editor))).toEqual([201, 201]);

    expect((await schemaError()).status).not.toBe(429);
    await flush();
    lines.length = 0;
    expect((await schemaError()).status).toBe(429);
    await flush();
    expect(
      expectDecision(lines, 'rate_limit.refused', { outcome: 'refused', reason: 'per_user' }),
    ).toMatchObject({ bucket: 'user_write', actorId: editor.id });
  });

  it('limits a parallel flood of failing creates', async () => {
    const all = await Promise.all(
      Array.from({ length: 12 }, () => create(editor, { body: 'x'.repeat(2001) })),
    );
    expect(all.filter((r) => r.status === 429)).toHaveLength(7);
  });

  it('limits reads per person, apart from writes', async () => {
    const read = (user: UserRow) => send(user, 'GET', `/decks/${deck.id}`);
    expect(await statuses(5, () => read(editor))).toEqual([200, 200, 200, 200, 429]);
    await flush();
    expect(
      expectDecision(lines, 'rate_limit.refused', { outcome: 'refused', reason: 'per_user' }),
    ).toMatchObject({ bucket: 'user_read', actorId: editor.id });
    expect((await read(maintainer)).status).toBe(200);
    expect((await create(editor)).status).toBe(201);
    ctx.clock.advance(60_000);
    expect((await read(editor)).status).toBe(200);
  });

  it('counts other writes apart from creates, and never blocks reads or sign-out', async () => {
    expect(await statuses(2, () => create(editor))).toEqual([201, 201]);
    const favorite = `/items/${(await json(await send(editor, 'GET', `/decks/${deck.id}/items`))).data[0].id}/favorite`;
    const answers = await statuses(6, () => send(editor, 'PUT', favorite));
    expect(answers.slice(0, 5)).not.toContain(429);
    expect(answers[5]).toBe(429);
    await flush();
    expect(
      expectDecision(lines, 'rate_limit.refused', { outcome: 'refused', reason: 'per_user' }),
    ).toMatchObject({ bucket: 'user_write', actorId: editor.id, path: favorite });

    expect((await send(editor, 'GET', `/decks/${deck.id}`)).status).toBe(200);
    expect(
      (await send(editor, 'POST', '/me/username/check', { username: 'free-name' })).status,
    ).toBe(200);
    expect((await send(editor, 'POST', '/auth/logout')).status).toBe(204);
  });
});
