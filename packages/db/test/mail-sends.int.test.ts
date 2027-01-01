import { describe, it, expect } from 'vitest';
import { runMigrations, rollbackLatest } from '../src/migrations';
import { withTestDb } from './db-fixture';

describe('0039_mail_sends: round trip (059)', () => {
  const t = withTestDb({ template: false });
  const exists = async () =>
    (await t.pool.query(`SELECT to_regclass('public.mail_sends') AS r`)).rows[0].r !== null;

  it('rolls back and re-applies', async () => {
    await runMigrations(t.pool);
    expect(await exists()).toBe(true);
    expect(await rollbackLatest(t.pool)).toBe('0048_second_step');
    expect(await rollbackLatest(t.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(t.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(t.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(t.pool)).toBe('0044_item_reactions');
    expect(await rollbackLatest(t.pool)).toBe('0043_password_sign_in');
    expect(await rollbackLatest(t.pool)).toBe('0042_card_reports');
    expect(await rollbackLatest(t.pool)).toBe('0041_custom_deck_domains');
    expect(await rollbackLatest(t.pool)).toBe('0040_account_deletion');
    expect(await rollbackLatest(t.pool)).toBe('0039_mail_sends');
    expect(await exists()).toBe(false);
    await runMigrations(t.pool);
    expect(await exists()).toBe(true);
  });
});

describe('mail_sends table (059)', () => {
  const t = withTestDb();
  const insert = (kind: string, outcome: string) =>
    t.pool.query(`INSERT INTO mail_sends (kind, outcome) VALUES ($1, $2) RETURNING *`, [
      kind,
      outcome,
    ]);

  it('inserts a valid row with defaults', async () => {
    const { rows } = await insert('sign_in', 'sent');
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows[0].created_at).toBeInstanceOf(Date);
  });

  it('refuses a kind or outcome outside the sets', async () => {
    await expect(insert('spam', 'sent')).rejects.toThrow(/mail_sends_kind_check/);
    await expect(insert('sign_in', 'bounced')).rejects.toThrow(/mail_sends_outcome_check/);
  });

  it('holds no address, hash, user id or subject', async () => {
    const { rows } = await t.pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'mail_sends' ORDER BY column_name`,
    );
    expect(rows.map((r) => r.column_name)).toEqual(['created_at', 'id', 'kind', 'outcome']);
  });
});
