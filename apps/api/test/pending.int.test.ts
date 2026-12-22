import { beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { cardReports, itemCategories, memberships, type DeckRow, type UserRow } from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
} from '@gobbit/db/test';
import { itemSchema, pendingListSchema, type Item, type PendingList } from '@gobbit/shared';
import { PENDING_LIST_MAX } from '@gobbit/shared/reminders';
import { REPORT_NOTICE_DAYS } from '@gobbit/shared/reports';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const HOUR_MS = 3_600_000;
type Role = 'owner' | 'maintainer' | 'editor' | 'reader';

/** 037 pending list (T028–T029, D298): what the bell and /notifications show each member. */
describe('GET /me/pending (037)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  let deck: DeckRow;
  const emails = {} as Record<Role | 'stranger', string>;
  const titles = (list: PendingList['items']) => list.map((p) => p.title);

  const request = (method: string, path: string, email: string, body?: unknown) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(email),
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  async function createReminder(
    deckSlug: string,
    email: string,
    title: string,
    o: { dueInHours: number; showBeforeHours: number; mode?: 'me' | 'writers' },
  ): Promise<Item> {
    const res = await request('POST', `/decks/${deckSlug}/items`, email, {
      type: 'reminder',
      title,
      payload: {
        deadline: new Date(Date.now() + o.dueInHours * HOUR_MS).toISOString(),
        showBefore: { amount: o.showBeforeHours, unit: 'hours' },
        dismiss: { mode: o.mode ?? 'writers', userIds: [] },
        timeZone: 'Europe/London',
      },
    });
    expect(res.status).toBe(201);
    return itemSchema.parse(await json(res));
  }

  /** The server-owned deadline passes (the list reads `reminders.deadline`). */
  async function makeOverdue(itemId: string): Promise<void> {
    await ctx.t.db.execute(sql`
      update reminders set deadline = now() - interval '5 minutes' where item_id = ${itemId}
    `);
  }

  async function pendingFor(email: string): Promise<PendingList> {
    const res = await request('GET', '/me/pending', email);
    expect(res.status).toBe(200);
    return pendingListSchema.parse(await json(res));
  }

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'pending', kind: 'shared' });
    emails.owner = ctx.world.owner.email;
    for (const role of ['maintainer', 'editor', 'reader'] as const) {
      const user: UserRow = await createAccountUser(ctx.t.db, {
        email: `${role}-pending@example.test`,
      });
      await addMember(ctx.t.db, deck, user, role);
      await ctx.sessionFor(user);
      emails[role] = user.email;
    }
    emails.stranger = ctx.world.other.email;

    // Due later, already shown: waiting on every writer.
    await createReminder(deck.slug, emails.editor, 'Soon for all', {
      dueInHours: 1,
      showBeforeHours: 2,
    });
    // Overdue: listed first.
    const overdue = await createReminder(deck.slug, emails.editor, 'Late for all', {
      dueInHours: 3,
      showBeforeHours: 4,
    });
    await makeOverdue(overdue.id);
    // Only the editor may dismiss it.
    await createReminder(deck.slug, emails.editor, 'Editor only', {
      dueInHours: 2,
      showBeforeHours: 3,
      mode: 'me',
    });
    // Not shown yet: Upcoming for its creator only.
    await createReminder(deck.slug, emails.editor, 'Hidden by editor', {
      dueInHours: 72,
      showBeforeHours: 1,
    });
    // Dismissed: gone everywhere.
    const done = await createReminder(deck.slug, emails.editor, 'Already done', {
      dueInHours: 1,
      showBeforeHours: 2,
    });
    const dismissed = await request('POST', `/items/${done.id}/dismiss`, emails.owner, {
      done: true,
    });
    expect(dismissed.status).toBe(200);

    // Another account's deck: none of the people above are members.
    const other = await createDeck(ctx.t.db, ctx.world.other, {
      slug: 'pending-other',
      kind: 'shared',
    });
    await createReminder(other.slug, emails.stranger, 'Elsewhere', {
      dueInHours: 1,
      showBeforeHours: 2,
    });
  });

  it('lists what the editor may dismiss, overdue first, and their hidden ones as Upcoming', async () => {
    const list = await pendingFor(emails.editor);
    expect(titles(list.items)).toEqual(['Late for all', 'Soon for all', 'Editor only']);
    expect(list.items.map((p) => p.overdue)).toEqual([true, false, false]);
    expect(list.items[0]).toMatchObject({ kind: 'reminder', deck: { slug: 'pending' } });
    expect(titles(list.upcoming)).toEqual(['Hidden by editor']);
  });

  it('leaves out reminders someone else is meant to dismiss and hidden ones they did not create', async () => {
    const list = await pendingFor(emails.maintainer);
    expect(titles(list.items)).toEqual(['Late for all', 'Soon for all']);
    expect(list.upcoming).toEqual([]);
  });

  it('gives a reader nothing to act on', async () => {
    expect(await pendingFor(emails.reader)).toEqual({
      items: [],
      upcoming: [],
      comingUp: [],
      reportsFixed: [],
    });
  });

  it('stays within the member’s own decks', async () => {
    expect(titles((await pendingFor(emails.stranger)).items)).toEqual(['Elsewhere']);
    expect(titles((await pendingFor(emails.owner)).items)).not.toContain('Elsewhere');
  });

  it('drops a reminder once it is dismissed', async () => {
    const r = await createReminder(deck.slug, emails.editor, 'Dismiss me', {
      dueInHours: 1,
      showBeforeHours: 2,
    });
    expect(titles((await pendingFor(emails.owner)).items)).toContain('Dismiss me');
    const res = await request('POST', `/items/${r.id}/dismiss`, emails.owner, { done: false });
    expect(res.status).toBe(200);
    expect(titles((await pendingFor(emails.owner)).items)).not.toContain('Dismiss me');
  });

  it('needs a session', async () => {
    const res = await ctx.app.request('/me/pending');
    expect(res.status).toBe(401);
  });

  /** 064 T032: the reporter's "fixed" notice (contracts/pending-and-export.md). */
  describe('reportsFixed (064)', () => {
    let n = 0;
    /** A shared deck with its own reporter, so no case sees another's rows. */
    async function setup() {
      const slug = `pending-fix-${++n}`;
      const fixDeck = await createDeck(ctx.t.db, ctx.world.owner, { slug, kind: 'shared' });
      const user = await createAccountUser(ctx.t.db, { email: `${slug}@example.test` });
      await addMember(ctx.t.db, fixDeck, user, 'editor');
      await ctx.sessionFor(user);
      return { deck: fixDeck, user };
    }
    const card = (on: DeckRow, title = 'Pharmacy') =>
      createItem(ctx.t.db, on, { card: { type: 'text', title, body: 'x' } as never });
    async function addReport(
      item: { id: string; deckId: string },
      extra: Partial<typeof cardReports.$inferInsert>,
    ): Promise<string> {
      const [row] = await ctx.t.db
        .insert(cardReports)
        .values({ deckId: item.deckId, itemId: item.id, reason: 'wrong', ...extra })
        .returning({ id: cardReports.id });
      return row!.id;
    }
    const fixedAt = (daysAgo: number) => ({
      state: 'fixed' as const,
      closedAt: new Date(Date.now() - daysAgo * 24 * HOUR_MS),
    });
    const fixedOf = async (email: string) => (await pendingFor(email)).reportsFixed;
    const close = async (itemId: string, outcome = 'fixed') => {
      capture.lines.length = 0;
      const res = await request('POST', `/items/${itemId}/reports/close`, emails.owner, {
        outcome,
      });
      expect(res.status).toBe(200);
      await capture.flush();
      return capture.lines.filter((l) => l.event === 'report.notice');
    };
    async function moveToPrivate(on: DeckRow, itemId: string) {
      const secret = await createCategory(ctx.t.db, on, { slug: 'sec', visibility: 'private' });
      await ctx.t.db
        .update(itemCategories)
        .set({ categoryId: secret.id })
        .where(eq(itemCategories.itemId, itemId));
    }

    it('lists a fixed report and records report.notice created', async () => {
      const { deck: d, user } = await setup();
      const item = await card(d);
      const reportId = await addReport(item, { reporterUserId: user.id });
      expect(await fixedOf(user.email)).toEqual([]);

      const [notice, ...more] = await close(item.id);
      expect(more).toEqual([]);
      expect(notice).toMatchObject({ outcome: 'created', reportId, reporterId: user.id });
      expect(notice!.requestId).toEqual(expect.any(String));
      expect(await fixedOf(user.email)).toEqual([
        {
          reportId,
          itemId: item.id,
          deckSlug: d.slug,
          title: 'Pharmacy',
          closedAt: expect.any(String),
        },
      ]);
      expect(await fixedOf(emails.owner)).toEqual([]);
    });

    it('shows nothing and records no notice for dismissed or card_removed', async () => {
      const { deck: d, user } = await setup();
      const dismissed = await card(d);
      await addReport(dismissed, { reporterUserId: user.id });
      expect(await close(dismissed.id, 'dismissed')).toEqual([]);
      const removed = await card(d);
      await addReport(removed, { reporterUserId: user.id });
      capture.lines.length = 0;
      expect((await request('DELETE', `/items/${removed.id}`, emails.owner)).status).toBe(204);
      await capture.flush();
      expect(capture.lines.filter((l) => l.event === 'report.notice')).toEqual([]);
      expect(await fixedOf(user.email)).toEqual([]);
    });

    it('ages out, newest first, and is capped', async () => {
      const { deck: d, user } = await setup();
      const item = await card(d);
      const mine = { reporterUserId: user.id };
      await addReport(item, { ...mine, ...fixedAt(REPORT_NOTICE_DAYS + 0.01) });
      expect(await fixedOf(user.email)).toEqual([]);
      const older = await addReport(item, { ...mine, ...fixedAt(REPORT_NOTICE_DAYS - 0.01) });
      const newer = await addReport(item, { ...mine, ...fixedAt(1) });
      expect((await fixedOf(user.email)).map((r) => r.reportId)).toEqual([newer, older]);
      for (let i = 0; i < PENDING_LIST_MAX; i++) await addReport(item, { ...mine, ...fixedAt(2) });
      expect(await fixedOf(user.email)).toHaveLength(PENDING_LIST_MAX);
    });

    it('goes away when the member leaves the deck or loses sight of the card', async () => {
      const left = await setup();
      const leftCard = await card(left.deck);
      await addReport(leftCard, { reporterUserId: left.user.id, ...fixedAt(1) });
      expect(await fixedOf(left.user.email)).toHaveLength(1);
      await ctx.t.db
        .update(memberships)
        .set({ deletedAt: new Date() })
        .where(eq(memberships.userId, left.user.id));
      expect(await fixedOf(left.user.email)).toEqual([]);

      const hidden = await setup();
      const hiddenCard = await card(hidden.deck);
      await addReport(hiddenCard, { reporterUserId: hidden.user.id, ...fixedAt(1) });
      await moveToPrivate(hidden.deck, hiddenCard.id);
      expect(await fixedOf(hidden.user.email)).toEqual([]);
    });

    it('records why a reporter gets no notice', async () => {
      const { deck: d, user } = await setup();
      const item = await card(d);
      await addReport(item, { fromVisitor: true });
      await addReport(item, {}); // an erased member
      const gone = await createAccountUser(ctx.t.db, { email: `${d.slug}-gone@example.test` });
      const goneId = await addReport(item, { reporterUserId: gone.id });
      const notices = await close(item.id);
      expect(notices.map((l) => l.reason).sort()).toEqual([
        'former_member',
        'no_access',
        'visitor',
      ]);
      expect(notices.every((l) => l.outcome === 'skipped')).toBe(true);
      expect(notices.find((l) => l.reportId === goneId)).toMatchObject({
        reason: 'no_access',
        reporterId: gone.id,
      });

      // the owner closing can read the card; the reporter no longer can
      const hidden = await card(d);
      await addReport(hidden, { reporterUserId: user.id });
      await moveToPrivate(d, hidden.id);
      await close(hidden.id);
      expectDecision(capture.lines, 'report.notice', { outcome: 'skipped', reason: 'no_access' });
    });
  });
});
