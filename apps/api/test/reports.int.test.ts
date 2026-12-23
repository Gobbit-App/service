import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { cardReports, items, users, type CategoryRow, type DeckRow } from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
} from '@gobbit/db/test';
import { itemSchema, type Item, type MemberRole } from '@gobbit/shared';
import { REPORTS_LIST_MAX, myReportSchema, reportsListSchema } from '@gobbit/shared/reports';
import type { PushSender } from '../src/push/push-sender';
import { composeInTx, createItemsRepo } from '../src/repositories/items.repo';
import { createRemindersRepo } from '../src/repositories/reminders.repo';
import { createReportsRepo } from '../src/repositories/reports.repo';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const DAY_MS = 86_400_000;
const NOWHERE = '00000000-0000-4000-8000-000000000000';
const NOTE = 'SENTINEL-NOTE';
const ROLES = ['owner', 'maintainer', 'editor', 'reader'] as const;

/** 064 member reports (contracts/member-api.md). */
describe('reports: member (064)', () => {
  const capture = captureLogger();
  const pushed: unknown[] = [];
  const push: PushSender = {
    send: async (...args) => {
      pushed.push(args);
      return { kind: 'sent' };
    },
  };
  const ctx = setupApiTest({ logger: capture.logger, push });
  const decks = {} as Record<'shared' | 'communal', DeckRow>;
  let privateCategory: CategoryRow;
  const emails = {} as Record<MemberRole, string>;

  async function newUser(name: string) {
    const user = await createAccountUser(ctx.t.db, { email: `${name}-rep@example.test` });
    await ctx.sessionFor(user);
    return user;
  }

  beforeAll(async () => {
    emails.owner = ctx.world.owner.email;
    for (const kind of ['shared', 'communal'] as const) {
      decks[kind] = await createDeck(ctx.t.db, ctx.world.owner, { slug: `rep-${kind}`, kind });
    }
    for (const role of ['maintainer', 'editor', 'reader'] as const) {
      const user = await newUser(role);
      emails[role] = user.email;
      for (const deck of Object.values(decks)) await addMember(ctx.t.db, deck, user, role);
    }
    privateCategory = await createCategory(ctx.t.db, decks.shared, {
      slug: 'secret',
      visibility: 'private',
    });
  });

  const request = (method: string, path: string, email: string, body?: unknown) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(email),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const report = (method: string, id: string, email: string, body?: unknown) =>
    request(method, `/items/${id}/report`, email, body);

  async function card(deck: DeckRow, extra: Record<string, unknown> = {}): Promise<Item> {
    const res = await request('POST', `/decks/${deck.slug}/items`, emails.owner, {
      type: 'text',
      title: 'Card',
      body: 'x',
      payload: {},
      ...extra,
    });
    expect(res.status).toBe(201);
    return itemSchema.parse(await json(res));
  }

  it('lets every role report on shared and communal decks', async () => {
    for (const deck of Object.values(decks)) {
      const item = await card(deck);
      for (const role of ROLES) {
        const res = await report('PUT', item.id, emails[role], { reason: 'wrong' });
        expect(res.status, `${deck.kind} ${role}`).toBe(201);
        myReportSchema.parse((await json(res)).report);
      }
    }
  });

  it('answers 404 on a personal deck', async () => {
    const user = await newUser('solo');
    const deck = await createDeck(ctx.t.db, user, { slug: 'rep-solo', kind: 'personal' });
    const res = await request('POST', `/decks/${deck.slug}/items`, user.email, {
      type: 'text',
      title: 'Mine',
      body: 'x',
      payload: {},
    });
    expect(res.status).toBe(201);
    const { id } = await json(res);
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const body = method === 'PUT' ? { reason: 'wrong' } : undefined;
      expect((await report(method, id, user.email, body)).status, method).toBe(404);
    }
  });

  it("answers the card's 404 for every unreadable card", async () => {
    const outsider = (await newUser('outsider')).email;
    const shared = decks.shared;
    const visible = await card(shared);
    const secret = await card(shared, { categoryIds: [privateCategory.id] });
    const proposal = await card(shared);
    await ctx.t.db.update(items).set({ status: 'proposed' }).where(eq(items.id, proposal.id));
    const hidden = await card(shared, {
      type: 'reminder',
      body: undefined,
      payload: {
        deadline: new Date(Date.now() + 30 * DAY_MS).toISOString(),
        showBefore: { amount: 1, unit: 'hours' },
        dismiss: { userIds: [], mode: 'writers' },
        timeZone: 'Europe/London',
      },
    });
    const archived = await card(shared);
    expect((await request('POST', `/items/${archived.id}/archive`, emails.owner)).status).toBe(200);
    const deleted = await card(shared);
    expect((await request('DELETE', `/items/${deleted.id}`, emails.owner)).status).toBe(204);

    const missing = await json(await request('GET', `/items/${NOWHERE}`, emails.reader));
    const cases: [string, string, string][] = [
      ['non-member', visible.id, outsider],
      ['private category', secret.id, emails.reader],
      ['proposal (reader)', proposal.id, emails.reader],
      ['proposal (publisher)', proposal.id, emails.owner],
      ['hidden reminder', hidden.id, emails.reader],
      ['archived', archived.id, emails.owner],
      ['deleted', deleted.id, emails.owner],
      ['missing', NOWHERE, emails.reader],
    ];
    for (const [name, id, email] of cases) {
      for (const method of ['GET', 'PUT', 'DELETE']) {
        const body = method === 'PUT' ? { reason: 'wrong' } : undefined;
        const res = await report(method, id, email, body);
        expect(res.status, `${name} ${method}`).toBe(404);
        expect(await json(res), `${name} ${method}`).toEqual(missing);
      }
    }
    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'refused', reason: 'not_found' });
  });

  it('updates the same row, returns it, withdraws it, and leaves the card alone', async () => {
    const item = await card(decks.shared);
    const email = emails.reader;
    expect(await json(await report('GET', item.id, email))).toEqual({ report: null });
    const first = await report('PUT', item.id, email, { reason: 'other', note: NOTE });
    expect(first.status).toBe(201);
    const created = (await json(first)).report;
    const second = await report('PUT', item.id, email, { reason: 'broken_link', note: '  ' });
    expect(second.status).toBe(200);
    const updated = (await json(second)).report;
    expect(updated).toMatchObject({ id: created.id, reason: 'broken_link', note: null });
    expect((await json(await report('GET', item.id, email))).report).toEqual(updated);
    const rows = await ctx.t.db.select().from(cardReports).where(eq(cardReports.itemId, item.id));
    expect(rows).toHaveLength(1);

    const after = await json(await request('GET', `/items/${item.id}`, email));
    expect(after).toMatchObject({ updatedAt: item.updatedAt, status: item.status });

    expect((await report('DELETE', item.id, email)).status).toBe(204);
    expect(
      await ctx.t.db.select().from(cardReports).where(eq(cardReports.itemId, item.id)),
    ).toHaveLength(0);
    expect((await report('DELETE', item.id, email)).status).toBe(404);

    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'accepted', reason: 'new' });
    expectDecision(capture.lines, 'report.submit', { outcome: 'accepted', reason: 'updated' });
    expectDecision(capture.lines, 'report.withdraw', { outcome: 'accepted' });
    expect(JSON.stringify(capture.lines)).not.toContain(NOTE);
  });

  it('refuses invalid input with 400, never truncating', async () => {
    const item = await card(decks.shared);
    const bad = [
      { reason: 'nope', note: NOTE },
      { reason: 'other' },
      { reason: 'other', note: '   ' },
      { reason: 'wrong', note: '🙂'.repeat(501) },
      {},
    ];
    for (const body of bad) {
      capture.lines.length = 0;
      const res = await report('PUT', item.id, emails.reader, body);
      expect(res.status, JSON.stringify(body).slice(0, 40)).toBe(400);
      expect(res.headers.get('Content-Type')).toContain('application/problem+json');
      await capture.flush();
      expectDecision(capture.lines, 'report.submit', { outcome: 'refused', reason: 'invalid' });
      expect(JSON.stringify(capture.lines)).not.toContain(NOTE);
    }
    const ok = await report('PUT', item.id, emails.reader, {
      reason: 'wrong',
      note: '🙂'.repeat(500),
    });
    expect(ok.status).toBe(201);
  });

  it('writes nothing for a non-JSON or empty body', async () => {
    const item = await card(decks.shared);
    const { Authorization } = ctx.as(emails.reader);
    const put = (headers: Record<string, string>, body?: string) =>
      ctx.app.request(`/items/${item.id}/report`, { method: 'PUT', headers, body });

    // refused ahead of the route
    const text = await put({ Authorization, 'Content-Type': 'text/plain' }, '{"reason":"wrong"}');
    expect(text.status).toBe(415);

    capture.lines.length = 0;
    const empty = await put({ Authorization });
    expect(empty.status).toBe(400);
    expect(empty.headers.get('Content-Type')).toContain('application/problem+json');
    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'refused', reason: 'invalid' });
    expect(
      await ctx.t.db.select().from(cardReports).where(eq(cardReports.itemId, item.id)),
    ).toHaveLength(0);

    const other = await report('PUT', item.id, emails.reader, { reason: 'other' });
    expect((await json(other)).errors[0].path).toBe('note');
  });

  it('caps new reports at 20 per 24 h; updates still pass', async () => {
    const user = await newUser('capped');
    await addMember(ctx.t.db, decks.shared, user, 'reader');
    const open = await card(decks.shared);
    const other = await card(decks.shared);
    expect((await report('PUT', open.id, user.email, { reason: 'wrong' })).status).toBe(201);
    await ctx.t.db.insert(cardReports).values(
      Array.from({ length: 19 }, () => ({
        deckId: decks.shared.id,
        itemId: other.id,
        reporterUserId: user.id,
        reason: 'wrong' as const,
        state: 'dismissed' as const,
        closedAt: new Date(),
      })),
    );

    const res = await report('PUT', other.id, user.email, { reason: 'wrong', note: NOTE });
    expect(res.status).toBe(429);
    expect((await json(res)).type).toBe('/problems/report-limit');
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(DAY_MS / 1000 - 600);
    expect((await report('PUT', open.id, user.email, { reason: 'broken_link' })).status).toBe(200);
    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'refused', reason: 'daily_limit' });
    expect(JSON.stringify(capture.lines)).not.toContain(NOTE);

    ctx.clock.advance(DAY_MS + 60_000);
    expect((await report('PUT', other.id, user.email, { reason: 'wrong' })).status).toBe(201);
    ctx.clock.reset();
  });

  /** 064 curators (contracts/curator-api.md). */
  describe('curator', () => {
    type Row = Partial<typeof cardReports.$inferInsert>;
    const addReport = (item: Item, extra: Row = {}) =>
      ctx.t.db
        .insert(cardReports)
        .values({ deckId: item.deckId, itemId: item.id, reason: 'wrong', ...extra });
    const rowsOf = (itemId: string) =>
      ctx.t.db.select().from(cardReports).where(eq(cardReports.itemId, itemId));
    const list = async (deck: DeckRow, email = emails.owner) => {
      const res = await request('GET', `/decks/${deck.slug}/reports`, email);
      expect(res.status).toBe(200);
      return reportsListSchema.parse(await json(res));
    };
    const close = (id: string, email: string, outcome = 'fixed') =>
      request('POST', `/items/${id}/reports/close`, email, { outcome });
    const userId = async (email: string) => {
      const me = await json(await request('GET', '/me', email));
      return (me.user ?? me).id as string;
    };
    let n = 0;
    async function freshDeck() {
      const deck = await createDeck(ctx.t.db, ctx.world.owner, {
        slug: `rep-cur-${++n}`,
        kind: 'shared',
      });
      for (const role of ['maintainer', 'editor', 'reader'] as const) {
        const [user] = await ctx.t.db.select().from(users).where(eq(users.email, emails[role]));
        await addMember(ctx.t.db, deck, user!, role);
      }
      return deck;
    }

    it('is for owners and maintainers only', async () => {
      const item = await card(decks.shared);
      await addReport(item);
      const outsider = (await newUser('cur-outsider')).email;
      for (const [email, status] of [
        [emails.editor, 403],
        [emails.reader, 403],
        [outsider, 404],
      ] as const) {
        capture.lines.length = 0;
        const listed = await request('GET', `/decks/${decks.shared.slug}/reports`, email);
        expect(listed.status).toBe(status);
        expect((await close(item.id, email)).status).toBe(status);
        if (status === 403) {
          await capture.flush();
          expectDecision(capture.lines, 'report.close', {
            outcome: 'refused',
            reason: 'forbidden',
          });
        }
      }
      expect((await rowsOf(item.id))[0]!.state).toBe('open');
      await list(decks.shared, emails.maintainer);
    });

    it('lists open reports grouped by card, newest first, with no email', async () => {
      const deck = await freshDeck();
      const older = await card(deck);
      const newer = await card(deck);
      const at = (min: number) => new Date(Date.now() - min * 60_000);
      await addReport(older, { createdAt: at(30), reporterUserId: await userId(emails.reader) });
      await addReport(newer, { createdAt: at(20), note: NOTE });
      await addReport(older, { createdAt: at(50), fromVisitor: true });
      await addReport(older, {
        createdAt: at(1),
        state: 'dismissed',
        closedAt: new Date(),
      });

      const res = await request('GET', `/decks/${deck.slug}/reports`, emails.owner);
      const raw = await res.text();
      expect(raw).not.toContain('@example.test');
      const body = reportsListSchema.parse(JSON.parse(raw));
      expect(body.truncated).toBe(false);
      expect(body.data.map((g) => g.item.id)).toEqual([newer.id, older.id]);
      expect(body.data[0]!.reports[0]).toMatchObject({
        note: NOTE,
        reporter: { kind: 'former_member' },
      });
      expect(body.data[1]!.item).toEqual({
        id: older.id,
        title: 'Card',
        type: 'text',
        href: `/i/${older.id}`,
      });
      expect(body.data[1]!.reports.map((r) => r.reporter)).toEqual([
        { kind: 'member', name: expect.any(String) },
        { kind: 'visitor' },
      ]);
      expect(body.data[1]!.latestAt).toBe(body.data[1]!.reports[0]!.createdAt);
    });

    it(`shows at most ${REPORTS_LIST_MAX} cards and says when it cut`, async () => {
      const deck = await freshDeck();
      for (let i = 0; i <= REPORTS_LIST_MAX; i++) {
        const item = await createItem(ctx.t.db, deck, {
          card: { type: 'text', title: `C${i}`, body: 'x' } as never,
        });
        await addReport(item as unknown as Item);
      }
      const body = await list(deck);
      expect(body.data).toHaveLength(REPORTS_LIST_MAX);
      expect(body.truncated).toBe(true);
    });

    it('closes all of a card once; a later report is a new open row; nothing is sent', async () => {
      const item = await card(decks.shared);
      await addReport(item);
      const mails = ctx.mailer.sent.length;
      expect((await report('PUT', item.id, emails.reader, { reason: 'wrong' })).status).toBe(201);

      for (const outcome of ['fixed', 'dismissed'] as const) {
        if (outcome === 'dismissed') await addReport(item);
        capture.lines.length = 0;
        const res = await close(item.id, emails.owner, outcome);
        expect(res.status).toBe(200);
        expect(await json(res)).toEqual({ closed: outcome === 'fixed' ? 2 : 1 });
        await capture.flush();
        expect(expectDecision(capture.lines, 'report.close', { outcome })).toMatchObject({
          itemId: item.id,
          deckId: item.deckId,
          count: outcome === 'fixed' ? 2 : 1,
        });
      }
      const owner = await userId(emails.owner);
      for (const row of await rowsOf(item.id)) {
        expect(row.closedByUserId).toBe(owner);
        expect(row.closedAt).not.toBeNull();
      }
      expect((await rowsOf(item.id)).map((r) => r.state).sort()).toEqual([
        'dismissed',
        'fixed',
        'fixed',
      ]);

      capture.lines.length = 0;
      const again = await close(item.id, emails.maintainer);
      expect(again.status).toBe(409);
      expect((await json(again)).type).toBe('/problems/no-open-reports');
      await capture.flush();
      expectDecision(capture.lines, 'report.close', {
        outcome: 'refused',
        reason: 'no_open_reports',
      });

      expect((await report('PUT', item.id, emails.reader, { reason: 'wrong' })).status).toBe(201);
      expect((await rowsOf(item.id)).filter((r) => r.state === 'open')).toHaveLength(1);
      expect(ctx.mailer.sent).toHaveLength(mails);
      expect(pushed).toHaveLength(0);
    });

    const reminderCard = () =>
      card(decks.shared, {
        type: 'reminder',
        body: undefined,
        payload: {
          deadline: new Date(Date.now() + DAY_MS).toISOString(),
          showBefore: { amount: 7, unit: 'days' },
          dismiss: { userIds: [], mode: 'writers' },
          timeZone: 'Europe/London',
        },
      });

    it.each([
      ['archive', false, 'POST', '/archive', undefined, 200],
      ['PATCH archived', false, 'PATCH', '', { status: 'archived' }, 200],
      ['PATCH proposed', false, 'PATCH', '', { status: 'proposed' }, 200],
      ['delete', false, 'DELETE', '', undefined, 204],
      ['reminder dismiss', true, 'POST', '/dismiss', { done: true }, 200],
    ] as const)('closes open reports as card_removed on %s', async (...args) => {
      const [, isReminder, method, suffix, body, status] = args;
      const item = isReminder ? await reminderCard() : await card(decks.shared);
      await addReport(item);
      await addReport(item);
      capture.lines.length = 0;
      const res = await request(method, `/items/${item.id}${suffix}`, emails.maintainer, body);
      expect(res.status).toBe(status);
      const actorId = await userId(emails.maintainer);
      const rows = await rowsOf(item.id);
      expect(rows.map((r) => [r.state, r.closedByUserId])).toEqual([
        ['card_removed', actorId],
        ['card_removed', actorId],
      ]);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'report.close', { outcome: 'card_removed' }),
      ).toMatchObject({ actorId, itemId: item.id, count: 2 });
    });

    it('does not reopen on restore or undelete, and records nothing without reports', async () => {
      const archived = await card(decks.shared);
      const deleted = await card(decks.shared);
      await addReport(archived);
      await addReport(deleted);
      await request('POST', `/items/${archived.id}/archive`, emails.owner);
      await request('DELETE', `/items/${deleted.id}`, emails.owner);
      await request('POST', `/items/${archived.id}/restore`, emails.owner);
      await request('POST', `/items/${deleted.id}/undelete`, emails.owner);
      for (const { id } of [archived, deleted]) {
        expect((await rowsOf(id))[0]!.state).toBe('card_removed');
      }
      capture.lines.length = 0;
      await request('POST', `/items/${archived.id}/archive`, emails.owner);
      await capture.flush();
      expect(capture.lines.filter((l) => l.event === 'report.close')).toHaveLength(0);
    });

    it('closes in the removal transaction: a rollback leaves card and reports', async () => {
      const item = await card(decks.shared);
      const reminder = await reminderCard();
      await addReport(item);
      await addReport(reminder);
      const itemsRepo = createItemsRepo(ctx.t.db);
      const reportsRepo = createReportsRepo(ctx.t.db);
      const owner = await userId(emails.owner);
      const failing = (id: string) =>
        composeInTx(
          async (tx) => {
            await reportsRepo.closeOpenForItem(tx, id, 'card_removed', owner);
          },
          async () => {
            throw new Error('boom');
          },
        );
      await expect(itemsRepo.softDelete(item.id, new Date(), [], failing(item.id))).rejects.toThrow(
        'boom',
      );
      await expect(
        createRemindersRepo(ctx.t.db).dismiss(
          reminder.id,
          { outcome: 'done', by: owner, resolution: null },
          [],
          failing(reminder.id),
        ),
      ).rejects.toThrow('boom');
      for (const { id } of [item, reminder]) {
        const [row] = await ctx.t.db
          .select()
          .from(items)
          .where(and(eq(items.id, id), eq(items.status, 'published')));
        expect(row?.deletedAt).toBeNull();
        expect((await rowsOf(id))[0]!.state).toBe('open');
      }
    });
  });
});
