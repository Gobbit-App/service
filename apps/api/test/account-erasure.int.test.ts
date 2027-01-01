import { beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ERASE_LEASE_MINUTES, ACCOUNT_UNDO_DAYS } from '@gobbit/shared';
import { cardReports, type UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createAsset, createDeck, createItem } from '@gobbit/db/test';
import { createCategoriesRepo } from '../src/repositories/categories.repo';
import { createDecksRepo } from '../src/repositories/decks.repo';
import { createMembershipsRepo } from '../src/repositories/memberships.repo';
import { createUsersRepo } from '../src/repositories/users.repo';
import { createAccountDeletionsRepo } from '../src/repositories/account-deletions.repo';
import { decisionLogger } from '../src/lib/decision-event';
import { createEraseAccounts } from '../src/jobs/erase-accounts';
import { ACCOUNT_DECISION_LEVELS, type AccountDecisions } from '../src/services/account.events';
import { createAccountEraser } from '../src/services/account.service';
import { createDecksService } from '../src/services/decks.service';
import { DECK_DECISION_LEVELS, type DeckDecisions } from '../src/services/decks.events';
import { captureLogger, expectDecision } from './capture-logger';
import { setupApiTest } from './helpers';

const DAY_MS = 86_400_000;
let seq = 0;

/** 060 US2: erasure after the undo window (FR-008 to FR-011, SC-004, SC-007), on an injected clock. */
describe('account erasure (060)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  const mediaDecks: string[] = [];
  const avatars: string[] = [];
  let failMedia = false;

  const q = async (query: string, args: unknown[] = []) =>
    (await ctx.t.pool.query(query, args)).rows;

  const decisions = decisionLogger<AccountDecisions>('account', {
    parent: capture.logger,
    levels: ACCOUNT_DECISION_LEVELS,
  });
  function runJob() {
    const deletions = createAccountDeletionsRepo(ctx.t.db);
    const account = createAccountEraser({
      deletions,
      transaction: (fn) =>
        ctx.t.db.transaction((tx) =>
          fn({
            tx,
            decks: createDecksRepo(tx),
            memberships: createMembershipsRepo(tx),
            deletions: createAccountDeletionsRepo(tx),
          }),
        ),
      deckService: createDecksService({
        recentStep: { forDeck: () => {}, require: () => {} },
        decks: createDecksRepo(ctx.t.db),
        categories: createCategoriesRepo(ctx.t.db),
        memberships: createMembershipsRepo(ctx.t.db),
        users: createUsersRepo(ctx.t.db),
        decisions: decisionLogger<DeckDecisions>('deck', {
          parent: capture.logger,
          levels: DECK_DECISION_LEVELS,
        }),
        now: ctx.clock.now,
      }),
      deckDecisions: decisionLogger<DeckDecisions>('deck', {
        parent: capture.logger,
        levels: DECK_DECISION_LEVELS,
      }),
      mailer: { send: async () => {} },
      adminEmails: [],
      origin: 'https://g.test',
      deleteDeckMedia: async (id) => {
        if (failMedia) throw new Error('cloudinary down');
        mediaDecks.push(id);
      },
      deleteAvatar: async (id) => {
        avatars.push(id);
      },
      usernameHoldDays: ctx.env.USERNAME_HOLD_DAYS,
      now: ctx.clock.now,
    });
    return createEraseAccounts({
      deletions,
      account,
      decisions,
      waiting: {
        decks: createDecksRepo(ctx.t.db),
        decisions: decisionLogger<DeckDecisions>('deck', {
          parent: capture.logger,
          levels: DECK_DECISION_LEVELS,
        }),
      },
      now: ctx.clock.now,
    })('job-1');
  }

  async function closeAccount(user: UserRow, body: unknown) {
    await ctx.sessionFor(user);
    const res = await ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(204);
  }

  // 066: the Like total as another member reads it on the card
  async function likes(itemId: string, reader: UserRow) {
    await ctx.sessionFor(reader);
    const res = await ctx.app.request(`/items/${itemId}`, { headers: ctx.as(reader.email) });
    expect(res.status).toBe(200);
    return ((await res.json()) as { reactions: { like: { count: number } } }).reactions.like.count;
  }

  const n = () => ++seq;
  const deckIds = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

  describe('a person with every kind of deck', () => {
    let person: UserRow;
    let heir: UserRow;
    let editor: UserRow;
    let host: UserRow;
    let personal: Awaited<ReturnType<typeof createDeck>>;
    let solo: typeof personal;
    let communal: typeof personal;
    let handed: typeof personal;
    let waiting: typeof personal;
    let hosted: typeof personal;
    let keptItem: { id: string };
    let hostedItem: { id: string };
    let eraseAfter: Date;
    const tag = `erz${Date.now().toString(36)}`;

    beforeAll(async () => {
      const db = ctx.t.db;
      person = await createAccountUser(db, {
        email: `${tag}-person@example.test`,
        username: `${tag}user`,
        firstName: `Zelda${tag}`,
        lastName: `Quillfeather${tag}`,
        displayName: `Zelda${tag} Quillfeather${tag}`,
      });
      heir = await createAccountUser(db, { email: `${tag}-heir@example.test` });
      editor = await createAccountUser(db, { email: `${tag}-editor@example.test` });
      host = await createAccountUser(db, { email: `${tag}-host@example.test` });

      personal = await createDeck(db, person, { isDefault: true });
      await createItem(db, personal);
      await createAsset(db, personal);
      solo = await createDeck(db, person, { kind: 'shared' });
      await createItem(db, solo);
      await createAsset(db, solo);
      communal = await createDeck(db, person, { kind: 'communal' });
      await createItem(db, communal);
      handed = await createDeck(db, person, { kind: 'shared' });
      await addMember(db, handed, heir, 'owner');
      keptItem = await createItem(db, handed, { createdBy: person.id });
      await createAsset(db, handed);
      waiting = await createDeck(db, person, { kind: 'shared' });
      await addMember(db, waiting, editor, 'editor');
      await createItem(db, waiting, { createdBy: person.id });
      await createAsset(db, waiting);
      hosted = await createDeck(db, host, { kind: 'shared' });
      await addMember(db, hosted, person, 'editor');
      hostedItem = await createItem(db, hosted, { createdBy: person.id });
      await createItem(db, hosted, { createdBy: person.id, status: 'proposed' });

      // 064: one report the person made, one they closed
      const report = { deckId: hosted.id, itemId: hostedItem.id, reason: 'wrong' as const };
      await db.insert(cardReports).values([
        { ...report, reporterUserId: person.id, note: 'made by them' },
        {
          ...report,
          reporterUserId: host.id,
          note: 'closed by them',
          state: 'fixed',
          closedByUserId: person.id,
          closedAt: new Date(),
        },
      ]);

      // 066: a Like from the person and one from the host
      for (const who of [person, host]) {
        await ctx.sessionFor(who);
        const res = await ctx.app.request(`/items/${hostedItem.id}/reactions/like`, {
          method: 'PUT',
          headers: ctx.as(who.email),
        });
        expect(res.status).toBe(200);
      }

      // rows that carry the address or id without a cascade
      await ctx.app.request('/auth/magic-link', {
        method: 'POST',
        headers: ctx.anon(),
        body: JSON.stringify({ email: person.email }),
      });
      await q(
        `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at)
         VALUES ($1, 'general', 'landing', 'confirmed', now())`,
        [person.email],
      ).catch(async () => {
        await q(
          `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at)
           SELECT $1, e.enumlabel::waitlist_kind, s.enumlabel::waitlist_source, 'confirmed', now()
           FROM (SELECT enumlabel FROM pg_enum WHERE enumtypid = 'waitlist_kind'::regtype LIMIT 1) e,
                (SELECT enumlabel FROM pg_enum WHERE enumtypid = 'waitlist_source'::regtype LIMIT 1) s`,
          [person.email],
        );
      });
      await q(
        `INSERT INTO ingest_jobs (user_id, deck_id, channel, status, raw, normalized)
         VALUES ($1, $2, 'email', 'proposed', $3::jsonb, $3::jsonb)`,
        [person.id, handed.id, JSON.stringify({ from: person.email, text: 'hello' })],
      );
      await q('INSERT INTO rate_limit_counters (key, window_start, count) VALUES ($1, now(), 1)', [
        `ingest:${person.id}`,
      ]);

      for (const t of ['magic_links', 'waitlist_entries']) {
        expect(await q(`SELECT 1 FROM ${t} WHERE email = $1`, [person.email])).not.toEqual([]);
      }

      await closeAccount(person, {
        confirm: true,
        acknowledged: true,
        decks: [
          { deckId: solo.id, outcome: 'removed' },
          { deckId: communal.id, outcome: 'removed' },
          { deckId: handed.id, outcome: 'handover', heirUserId: heir.id },
          { deckId: waiting.id, outcome: 'waiting' },
        ],
      });
      [{ erase_after: eraseAfter }] = await q(
        'SELECT erase_after FROM account_deletions WHERE user_id = $1',
        [person.id],
      );
    });

    it('erases nothing before erase_after', async () => {
      ctx.clock.advance(ACCOUNT_UNDO_DAYS * DAY_MS - 3_600_000);
      expect(eraseAfter.getTime()).toBeGreaterThan(ctx.clock.now().getTime());
      expect(await runJob()).toEqual({ erased: 0, failed: 0 });
      expect(await q('SELECT 1 FROM users WHERE id = $1', [person.id])).toHaveLength(1);
      expect(mediaDecks).toEqual([]);
      // 066 FR-014: still counted while the account is closed
      expect(await likes(hostedItem.id, host)).toBe(2);
    });

    it('erases the person and the decks taken offline at close, and nothing else', async () => {
      ctx.clock.advance(2 * 3_600_000);
      expect(await runJob()).toEqual({ erased: 1, failed: 0 });
      await capture.flush();
      expect(expectDecision(capture.lines, 'account.erase', { outcome: 'erased' })).toMatchObject({
        decksRemoved: 3,
        decksWaiting: 0,
      });

      expect(await q('SELECT 1 FROM users WHERE id = $1', [person.id])).toEqual([]);
      expect(await q('SELECT 1 FROM accounts WHERE id = $1', [person.accountId])).toEqual([]);
      expect(mediaDecks.sort()).toEqual([personal.id, solo.id, communal.id].sort());
      expect(avatars).toEqual([person.id]);
      const gone = [personal.id, solo.id, communal.id];
      expect(await q('SELECT 1 FROM decks WHERE id = ANY($1)', [gone])).toEqual([]);
      expect(await q('SELECT 1 FROM items WHERE deck_id = ANY($1)', [gone])).toEqual([]);
      expect(await q('SELECT 1 FROM assets WHERE deck_id = ANY($1)', [gone])).toEqual([]);

      // handed over and waiting decks, their cards and images stay
      const kept = [handed.id, waiting.id, hosted.id];
      expect(deckIds(await q('SELECT id FROM decks WHERE id = ANY($1)', [kept]))).toEqual(
        kept.sort(),
      );
      expect(await q('SELECT 1 FROM assets WHERE deck_id = $1', [handed.id])).toHaveLength(1);
      expect(await q('SELECT 1 FROM assets WHERE deck_id = $1', [waiting.id])).toHaveLength(1);
      const [h] = await q('SELECT owner_account_id FROM decks WHERE id = $1', [handed.id]);
      expect(h.owner_account_id).toBe(heir.accountId);
      const [w] = await q('SELECT owner_account_id, owner_waiting_since FROM decks WHERE id = $1', [
        waiting.id,
      ]);
      expect(w.owner_account_id).toBeNull();
      expect(w.owner_waiting_since).not.toBeNull();

      // cards in kept decks stay, no longer attributed; the proposal is deleted
      const [k] = await q('SELECT created_by FROM items WHERE id = $1', [keptItem.id]);
      expect(k.created_by).toBeNull();
      const [o] = await q('SELECT created_by FROM items WHERE id = $1', [hostedItem.id]);
      expect(o.created_by).toBeNull();
      expect(
        await q("SELECT 1 FROM items WHERE deck_id = $1 AND status = 'proposed'", [hosted.id]),
      ).toEqual([]);
      expect(
        await q('SELECT 1 FROM items WHERE deck_id = ANY($1) AND created_by IS NOT NULL', [kept]),
      ).toEqual([]);
    });

    it('takes their reactions out of the totals (066, FR-014)', async () => {
      expect(await likes(hostedItem.id, host)).toBe(1);
    });

    it('keeps the reports, unlinked from the person (064, FR-025)', async () => {
      const rows = await q(
        `SELECT note, reporter_user_id, closed_by_user_id FROM card_reports
         WHERE item_id = $1 ORDER BY note`,
        [hostedItem.id],
      );
      expect(rows).toEqual([
        { note: 'closed by them', reporter_user_id: host.id, closed_by_user_id: null },
        { note: 'made by them', reporter_user_id: null, closed_by_user_id: null },
      ]);
      await ctx.sessionFor(host);
      const res = await ctx.app.request(`/decks/${hosted.id}/reports`, {
        headers: ctx.as(host.email),
      });
      expect(await res.json()).toMatchObject({
        data: [{ reports: [{ note: 'made by them', reporter: { kind: 'former_member' } }] }],
      });
    });

    it('holds the username', async () => {
      const [hold] = await q(
        'SELECT hold_until, released_by FROM username_holds WHERE username_lower = $1',
        [person.username!.toLowerCase()],
      );
      expect(hold.released_by).toBeNull();
      expect(hold.hold_until.getTime()).toBeGreaterThan(ctx.clock.now().getTime());
    });

    it('leaves no address, name, username or id in any table', async () => {
      const tables = await q(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
      );
      const needles = [
        person.email,
        person.username!,
        `Zelda${tag}`,
        `Quillfeather${tag}`,
        person.id,
      ];
      const found: string[] = [];
      for (const { table_name } of tables) {
        for (const needle of needles) {
          const rows = await q(
            `SELECT 1 FROM "${table_name}" t WHERE row_to_json(t)::text ILIKE $1 LIMIT 1`,
            [`%${needle}%`],
          );
          if (rows.length) found.push(`${table_name} has ${needle}`);
        }
      }
      // the username is held on purpose (FR-010), by name only
      expect(found).toEqual(['username_holds has ' + person.username]);
    });

    it('does nothing the second time', async () => {
      expect(await runJob()).toEqual({ erased: 0, failed: 0 });
    });
  });

  describe('a failed run', () => {
    it('is finished by the next run, and an overdue row records overdue', async () => {
      const db = ctx.t.db;
      const person = await createAccountUser(db, { email: `erz-fail-${n()}@example.test` });
      const personal = await createDeck(db, person, { isDefault: true });
      await createItem(db, personal);
      await closeAccount(person, { confirm: true, decks: [] });

      ctx.clock.advance((ACCOUNT_UNDO_DAYS + 2) * DAY_MS);
      failMedia = true;
      capture.lines.length = 0;
      expect(await runJob()).toEqual({ erased: 0, failed: 1 });
      await capture.flush();
      expectDecision(capture.lines, 'account.erase', { outcome: 'failed' });
      expectDecision(capture.lines, 'account.erase', { outcome: 'overdue' });
      expect(await q('SELECT 1 FROM users WHERE id = $1', [person.id])).toHaveLength(1);
      expect(await q('SELECT 1 FROM decks WHERE id = $1', [personal.id])).toHaveLength(1);

      failMedia = false;
      expect(await runJob()).toEqual({ erased: 0, failed: 0 });
      ctx.clock.advance((ACCOUNT_ERASE_LEASE_MINUTES + 1) * 60_000);
      expect(await runJob()).toEqual({ erased: 1, failed: 0 });
      expect(await q('SELECT 1 FROM users WHERE id = $1', [person.id])).toEqual([]);
      expect(await q('SELECT 1 FROM decks WHERE id = $1', [personal.id])).toEqual([]);
      const rows = await q(
        'SELECT erased_at, user_id FROM account_deletions WHERE erased_at IS NOT NULL',
      );
      expect(rows.length).toBeGreaterThan(0);
    });
  });
});
