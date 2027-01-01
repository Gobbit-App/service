import { describe, it, expect } from 'vitest';
import { runMigrations, rollbackLatest, getLatestMigrationTag } from '../src/migrations';
import { withTestDb } from './db-fixture';

// 055 PR 2: 0035_waitlist_invite_deck.
describe('waitlist invite deck constraints (055)', () => {
  const t = withTestDb();
  let seq = 0;

  const entry = async (status: string, over: Record<string, unknown> = {}) => {
    const row: Record<string, unknown> = {
      email: `wl${++seq}@example.test`,
      kind: 'family',
      source: 'landing',
      status,
      confirmed_at: status === 'pending' ? null : new Date(),
      confirm_token_hash: status === 'pending' ? `h-${seq}` : null,
      confirm_expires_at: status === 'pending' ? new Date(Date.now() + 86_400_000) : null,
      invited_at: status === 'invited' ? new Date() : null,
      ...over,
    };
    const cols = Object.keys(row);
    const r = await t.pool.query(
      `INSERT INTO waitlist_entries (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(row),
    );
    return r.rows[0].id as string;
  };

  const link = (purpose: string, waitlistEntryId: string) =>
    t.pool.query(
      `INSERT INTO magic_links (email, token_hash, purpose, waitlist_entry_id, expires_at)
       VALUES ('x@example.test', $1, $2, $3, now() + interval '1 day')`,
      [`h-${++seq}`, purpose, waitlistEntryId],
    );

  it('refuses registered_at on a confirmed entry, allows it on an invited one', async () => {
    await expect(entry('confirmed', { registered_at: new Date() })).rejects.toMatchObject({
      code: '23514',
    });
    await entry('invited', { registered_at: new Date() });
  });

  it('refuses waitlist_entry_id on an invite link, allows it on a sign_in link', async () => {
    const id = await entry('invited');
    await expect(link('invite', id)).rejects.toMatchObject({ code: '23514' });
    await link('sign_in', id);
  });
});

describe('0035 legacy backfill (055)', () => {
  const ctx = withTestDb({ template: false });

  it('round-trips and backfills invite_expires_at and registered_at on invited entries', async () => {
    await runMigrations(ctx.pool);
    expect(await rollbackLatest(ctx.pool)).toBe('0048_second_step');
    expect(await rollbackLatest(ctx.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(ctx.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(ctx.pool)).toBe('0044_item_reactions');
    expect(await rollbackLatest(ctx.pool)).toBe('0043_password_sign_in');
    expect(await rollbackLatest(ctx.pool)).toBe('0042_card_reports');
    expect(await rollbackLatest(ctx.pool)).toBe('0041_custom_deck_domains');
    expect(await rollbackLatest(ctx.pool)).toBe('0040_account_deletion');
    expect(await rollbackLatest(ctx.pool)).toBe('0039_mail_sends');
    expect(await rollbackLatest(ctx.pool)).toBe('0038_google_sign_in');
    expect(await rollbackLatest(ctx.pool)).toBe('0037_own_deck_note');
    expect(await rollbackLatest(ctx.pool)).toBe('0036_surveys');
    expect(await rollbackLatest(ctx.pool)).toBe('0035_waitlist_invite_deck');
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0034_link_invite_reason');
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'waitlist_entries' AND column_name = 'registered_at'`,
    );
    expect(gone.rowCount).toBe(0);

    const ins = (email: string) =>
      ctx.pool.query(
        `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at, invited_at)
         VALUES ($1, 'family', 'landing', 'invited', now(), now())`,
        [email],
      );
    await ins('used@example.test');
    await ins('unused@example.test');
    await ctx.pool.query(
      `INSERT INTO magic_links (email, token_hash, purpose, expires_at, used_at)
       VALUES ('used@example.test', 'used-h', 'sign_in', now() + interval '1 day', now())`,
    );

    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
    const rows = await ctx.pool.query(
      'SELECT email, registered_at, invite_expires_at FROM waitlist_entries',
    );
    const by = new Map(rows.rows.map((r) => [r.email, r]));
    expect(by.get('used@example.test').registered_at).toBeInstanceOf(Date);
    expect(by.get('unused@example.test').registered_at).toBeNull();
    expect(by.get('used@example.test').invite_expires_at).toBeInstanceOf(Date);
    expect(by.get('unused@example.test').invite_expires_at).toBeInstanceOf(Date);
  });
});
