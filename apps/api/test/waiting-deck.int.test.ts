import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { DeckRow, UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import { can } from '@gobbit/shared';
import { resolveRole } from '../src/access/authorize';
import { decisionLogger } from '../src/lib/decision-event';
import { createDecksRepo } from '../src/repositories/decks.repo';
import { createMembershipsRepo } from '../src/repositories/memberships.repo';
import { createEraseAccounts } from '../src/jobs/erase-accounts';
import { buildNotifyService } from '../src/push/push-wiring';
import { DECK_DECISION_LEVELS, type DeckDecisions } from '../src/services/decks.events';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const DAY_MS = 86_400_000;
const ADMINS = ['wd-admin1@example.test', 'wd-admin2@example.test'];
let seq = 0;

/** 060 US3: a deck waiting for an owner keeps working for its members (FR-018, D577). */
describe('waiting deck (060)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { PLATFORM_ADMINS: ADMINS.join(',') },
    logger: capture.logger,
  });
  let owner: UserRow;
  let editor: UserRow;
  let reader: UserRow;
  let deck: DeckRow;
  let publicDeck: DeckRow;

  const as = (u: UserRow, path: string, init: RequestInit = {}) =>
    ctx.app.request(path, { ...init, headers: ctx.as(u.email) });
  const person = async () => {
    const u = await createAccountUser(ctx.t.db, { email: `wd-${++seq}@example.test` });
    await ctx.sessionFor(u);
    return u;
  };

  beforeAll(async () => {
    owner = await person();
    editor = await person();
    reader = await person();
    deck = await createDeck(ctx.t.db, owner, {
      slug: 'wd-shared',
      kind: 'shared',
      name: 'Wait Deck',
    });
    publicDeck = await createDeck(ctx.t.db, owner, {
      slug: 'wd-public',
      kind: 'communal',
      isPublic: true,
    });
    for (const d of [deck, publicDeck]) {
      await addMember(ctx.t.db, d, editor, 'editor');
      await addMember(ctx.t.db, d, reader, 'reader');
    }
    for (const admin of ADMINS)
      await ctx.sessionFor(await createAccountUser(ctx.t.db, { email: admin }));
    ctx.mailer.clear();
    const res = await ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(owner.email),
      body: JSON.stringify({
        confirm: true,
        acknowledged: true,
        decks: [
          { deckId: deck.id, outcome: 'waiting' },
          { deckId: publicDeck.id, outcome: 'waiting' },
        ],
      }),
    });
    expect(res.status).toBe(204);
  });

  it('starting to wait mails every platform admin and records started', async () => {
    const mails = ctx.mailer.sent.filter((m) => m.subject === 'A deck needs an owner: Wait Deck');
    expect(mails.map((m) => m.to).sort()).toEqual([...ADMINS].sort());
    await capture.flush();
    expect(
      expectDecision(capture.lines, 'deck.owner_waiting', { outcome: 'started' }),
    ).toMatchObject({ deckId: expect.any(String) });
  });

  it('still lists, reads, searches and shows its members', async () => {
    const created = await as(editor, `/decks/${deck.slug}/items`, {
      method: 'POST',
      body: JSON.stringify({ type: 'text', title: 'Zebrafinch notes', body: 'x' }),
    });
    expect(created.status).toBe(201);

    const list = await json(await as(reader, '/decks'));
    expect(list.data.map((d: { id: string }) => d.id)).toContain(deck.id);

    const items = await as(reader, `/decks/${deck.slug}/items?status=published&limit=50`);
    expect(items.status).toBe(200);
    expect((await json(items)).data.map((i: { title: string }) => i.title)).toContain(
      'Zebrafinch notes',
    );

    const found = await as(reader, `/decks/${deck.slug}/search?q=Zebrafinch`);
    expect(found.status).toBe(200);
    expect((await json(found)).data).not.toHaveLength(0);

    const members = await json(await as(reader, `/decks/${deck.id}/members`));
    const ids = members.data.map((m: { userId: string | null }) => m.userId);
    expect(ids).toEqual(expect.arrayContaining([editor.id, reader.id]));
    expect(ids).not.toContain(owner.id);
  });

  it('sends a due reminder to its writers', async () => {
    const res = await as(editor, `/decks/${deck.slug}/items`, {
      method: 'POST',
      body: JSON.stringify({
        type: 'reminder',
        title: 'Waiting bin day',
        payload: {
          deadline: new Date(Date.now() + DAY_MS).toISOString(),
          showBefore: { amount: 1, unit: 'hours' },
          dismiss: { userIds: [], mode: 'writers' },
          timeZone: 'Europe/London',
        },
      }),
    });
    expect(res.status).toBe(201);
    const { id } = await json(res);
    await ctx.t.db.execute(
      sql`update items set payload = jsonb_set(payload, '{deadline}', to_jsonb(to_char((now() - interval '5 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) where id = ${id}`,
    );
    await ctx.t.db.execute(
      sql`update reminders set deadline = date_trunc('milliseconds', now() - interval '5 minutes') where item_id = ${id}`,
    );
    ctx.mailer.clear();
    await buildNotifyService({
      db: ctx.t.db,
      env: ctx.env,
      mailer: ctx.mailer,
      push: { send: async () => ({ kind: 'sent' }) },
      logger: capture.logger,
    }).tick('wd-job');
    const to = ctx.mailer.sent
      .filter((m) => m.subject === 'Reminder: Waiting bin day')
      .map((m) => m.to);
    expect(to).toContain(editor.email);
  });

  it('nobody passes deck.delete or deck.handover', async () => {
    const [row] = await ctx.t.db
      .execute(sql`select * from decks where id = ${deck.id}`)
      .then((r) => r.rows);
    expect(row.owner_account_id).toBeNull();
    // The closed former owner is skipped: they keep a hidden owner membership but cannot sign in.
    for (const u of [editor, reader]) {
      const m = await createMembershipsRepo(ctx.t.db).findActive(deck.id, u.id);
      const role = resolveRole(u, { ...deck, ownerAccountId: null }, m);
      if (role) expect(can(role, 'deck.delete')).toBe(false);
    }
    expect((await as(editor, `/decks/${deck.id}`, { method: 'DELETE' })).status).toBe(403);
    expect(
      (
        await as(editor, `/decks/${deck.id}/owner`, {
          method: 'PUT',
          body: JSON.stringify({ userId: reader.id }),
        })
      ).status,
    ).toBe(403);
  });

  it('a public waiting deck stays public', async () => {
    expect((await ctx.app.request(`/p/${publicDeck.slug}`)).status).toBe(200);
  });

  it('the daily run records still with waitingDays', async () => {
    capture.lines.length = 0;
    await ctx.t.pool.query(
      "UPDATE decks SET owner_waiting_since = now() - interval '9 days' WHERE id = $1",
      [deck.id],
    );
    await createEraseAccounts({
      deletions: { listDue: async () => [] },
      account: { erase: async () => false },
      decisions: decisionLogger('account', { parent: capture.logger, levels: {} as never }),
      waiting: {
        decks: createDecksRepo(ctx.t.db),
        decisions: decisionLogger<DeckDecisions>('deck', {
          parent: capture.logger,
          levels: DECK_DECISION_LEVELS,
        }),
      },
    })('job-run');
    await capture.flush();
    const line = capture.lines.filter(
      (l) => l.event === 'deck.owner_waiting' && l.outcome === 'still' && l.deckId === deck.id,
    );
    expect(line).toHaveLength(1);
    expect(line[0]).toMatchObject({ waitingDays: 9, jobId: 'job-run' });
  });
});

describe('waiting deck without platform admins (060)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ env: { PLATFORM_ADMINS: '' }, logger: capture.logger });

  it('sends no mail and still records started', async () => {
    const a = await createAccountUser(ctx.t.db, { email: 'wd-solo-a@example.test' });
    const b = await createAccountUser(ctx.t.db, { email: 'wd-solo-b@example.test' });
    await ctx.sessionFor(a);
    const deck = await createDeck(ctx.t.db, a, { kind: 'shared' });
    await addMember(ctx.t.db, deck, b, 'reader');
    ctx.mailer.clear();
    const res = await ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(a.email),
      body: JSON.stringify({
        confirm: true,
        acknowledged: true,
        decks: [{ deckId: deck.id, outcome: 'waiting' }],
      }),
    });
    expect(res.status).toBe(204);
    expect(ctx.mailer.sent.some((m) => m.subject.startsWith('A deck needs an owner'))).toBe(false);
    await capture.flush();
    expectDecision(capture.lines, 'deck.owner_waiting', { outcome: 'started' });
  });
});
