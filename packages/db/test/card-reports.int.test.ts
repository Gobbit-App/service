import { describe, it, expect } from 'vitest';
import { runMigrations, rollbackLatest, getLatestMigrationTag } from '../src/migrations';
import { withTestDb } from './db-fixture';

const TAG = '0042_card_reports';
const LATEST = '0048_second_step';

describe('0042_card_reports (064)', () => {
  const t = withTestDb({ template: false });
  const q = (sql: string, args: unknown[] = []) => t.pool.query(sql, args);
  let seq = 0;

  async function mkUser(): Promise<string> {
    const a = await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const u = await q(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, 'P') RETURNING id`,
      [a.rows[0].id, `cr${++seq}@example.test`],
    );
    return u.rows[0].id;
  }
  async function mkDeck(): Promise<string> {
    const a = await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const d = await q(
      `INSERT INTO decks (owner_account_id, kind, name, slug) VALUES ($1, 'shared', 'D', $2) RETURNING id`,
      [a.rows[0].id, `cr-${++seq}`],
    );
    return d.rows[0].id;
  }
  const mkItem = async (deckId: string): Promise<string> =>
    (
      await q(
        `INSERT INTO items (deck_id, type, status, title) VALUES ($1, 'text', 'proposed', 'C') RETURNING id`,
        [deckId],
      )
    ).rows[0].id;

  interface Report {
    deckId: string;
    itemId: string;
    reporter?: string | null;
    visitor?: boolean;
    reason?: string;
    note?: string | null;
    state?: string;
    closedBy?: string | null;
    closed?: boolean;
  }
  const report = async (r: Report): Promise<string> =>
    (
      await q(
        `INSERT INTO card_reports
           (deck_id, item_id, reporter_user_id, from_visitor, reason, note, state, closed_by_user_id, closed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $9::boolean THEN now() END)
         RETURNING id`,
        [
          r.deckId,
          r.itemId,
          r.reporter ?? null,
          r.visitor ?? false,
          r.reason ?? 'wrong',
          r.note ?? null,
          r.state ?? 'open',
          r.closedBy ?? null,
          r.closed ?? false,
        ],
      )
    ).rows[0].id;
  const count = async () => Number((await q(`SELECT count(*) AS n FROM card_reports`)).rows[0].n);

  it('applies, enforces constraints, cascades, and rolls back', async () => {
    await runMigrations(t.pool);
    expect(await getLatestMigrationTag(t.pool)).toBe(LATEST);

    const deckId = await mkDeck();
    const itemId = await mkItem(deckId);
    const base = { deckId, itemId };

    await report({ ...base, note: 'x'.repeat(500) });
    await expect(report({ ...base, note: 'x'.repeat(501) })).rejects.toThrow(
      /card_reports_note_len_chk/,
    );
    await expect(report({ ...base, reason: 'other' })).rejects.toThrow(
      /card_reports_other_note_chk/,
    );
    await report({ ...base, reason: 'other', note: 'why' });
    await expect(report({ ...base, visitor: true, reporter: await mkUser() })).rejects.toThrow(
      /card_reports_visitor_chk/,
    );
    await report({ ...base, visitor: true });
    await expect(report({ ...base, closed: true })).rejects.toThrow(/card_reports_closed_chk/);
    await expect(report({ ...base, state: 'fixed' })).rejects.toThrow(/card_reports_closed_chk/);

    // one open report per member and card
    const member = await mkUser();
    const first = await report({ ...base, reporter: member });
    await expect(report({ ...base, reporter: member })).rejects.toThrow(
      /card_reports_open_member_uq/,
    );
    await report({ ...base, reporter: await mkUser() });
    const closer = await mkUser();
    await q(
      `UPDATE card_reports SET state = 'fixed', closed_at = now(), closed_by_user_id = $2,
         updated_at = 'epoch' WHERE id = $1`,
      [first, closer],
    );
    await report({ ...base, reporter: member });
    const row = async () =>
      (
        await q(
          `SELECT reporter_user_id, closed_by_user_id, updated_at FROM card_reports WHERE id = $1`,
          [first],
        )
      ).rows[0];
    // the trigger overrides the written value
    expect((await row()).updated_at.getTime()).toBeGreaterThan(0);

    // erasing a user keeps the report
    await q(`DELETE FROM users WHERE id = ANY($1)`, [[member, closer]]);
    expect(await row()).toMatchObject({ reporter_user_id: null, closed_by_user_id: null });

    // item hard delete and deck delete cascade
    const before = await count();
    const other = await mkItem(deckId);
    await report({ deckId, itemId: other });
    await q(`DELETE FROM items WHERE id = $1`, [other]);
    expect(await count()).toBe(before);
    await q(`DELETE FROM decks WHERE id = $1`, [deckId]);
    expect(await count()).toBe(0);

    // round trip
    expect(await rollbackLatest(t.pool)).toBe(LATEST);
    expect(await rollbackLatest(t.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(t.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(t.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(t.pool)).toBe('0044_item_reactions');
    expect(await rollbackLatest(t.pool)).toBe('0043_password_sign_in');
    expect(await rollbackLatest(t.pool)).toBe(TAG);
    const gone = await q(
      `SELECT to_regclass('card_reports') AS a, to_regtype('card_report_reason') AS b,
         to_regtype('card_report_state') AS c`,
    );
    expect(gone.rows[0]).toEqual({ a: null, b: null, c: null });
    await runMigrations(t.pool);
    expect(await getLatestMigrationTag(t.pool)).toBe(LATEST);
  });
});
