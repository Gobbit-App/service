import { describe, it, expect } from 'vitest';
import type { Pool } from 'pg';
import {
  runMigrations,
  rollbackLatest,
  getLatestMigrationTag,
  readJournal,
} from '../src/migrations';
import { withTestDb } from './db-fixture';

type SchemaSnapshot = {
  tables: Array<{
    table_name: string;
    column_name: string;
    data_type: string;
    is_nullable: string;
    column_default: string | null;
  }>;
  indexes: Array<{
    indexname: string;
    indexdef: string;
  }>;
  constraints: Array<{
    conname: string;
    definition: string;
  }>;
  triggers: Array<{
    tgname: string;
  }>;
  enums: Array<{
    typname: string;
    labels: string[];
  }>;
};

async function snapshot(pool: Pool): Promise<SchemaSnapshot> {
  const [columnsRes, indexesRes, constraintsRes, triggersRes, enumsRes] = await Promise.all([
    pool.query(
      `SELECT table_name, column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public'
         ORDER BY table_name, ordinal_position`,
    ),
    pool.query(
      `SELECT indexname, indexdef
         FROM pg_indexes
         WHERE schemaname = 'public'
         ORDER BY indexname`,
    ),
    pool.query(
      `SELECT c.conname, pg_get_constraintdef(c.oid) as definition
         FROM pg_constraint c
         JOIN pg_namespace n ON c.connamespace = n.oid
         WHERE n.nspname = 'public'
         ORDER BY c.conname`,
    ),
    pool.query(
      `SELECT t.tgname
         FROM pg_trigger t
         JOIN pg_class c ON t.tgrelid = c.oid
         JOIN pg_namespace n ON c.relnamespace = n.oid
         WHERE NOT t.tgisinternal AND n.nspname = 'public'
         ORDER BY t.tgname`,
    ),
    pool.query(
      `SELECT t.typname, array_agg(e.enumlabel ORDER BY e.enumsortorder) as labels
         FROM pg_type t
         JOIN pg_enum e ON t.oid = e.enumtypid
         JOIN pg_namespace n ON t.typnamespace = n.oid
         WHERE n.nspname = 'public' AND t.typtype = 'e'
         GROUP BY t.typname, t.oid
         ORDER BY t.typname`,
    ),
  ]);

  return {
    tables: columnsRes.rows,
    indexes: indexesRes.rows,
    constraints: constraintsRes.rows,
    triggers: triggersRes.rows,
    enums: enumsRes.rows,
  };
}

describe('migrations: reversibility', () => {
  const ctx = withTestDb({ template: false });

  it('should reversibly migrate and rollback with identical schema', async () => {
    // Migrate from empty database
    await runMigrations(ctx.pool);

    // Verify tag matches journal
    const latestTag = await getLatestMigrationTag(ctx.pool);
    const journal = readJournal();
    const lastJournalEntry = journal.entries[journal.entries.length - 1];
    expect(latestTag).toBe(lastJournalEntry?.tag ?? null);

    // Take snapshot after migration
    const snapshotA = await snapshot(ctx.pool);

    // Rollback all migrations
    const rolledBackTags: string[] = [];
    let currentTag: string | null = await getLatestMigrationTag(ctx.pool);
    while (currentTag !== null) {
      const tag = await rollbackLatest(ctx.pool);
      if (tag !== null) {
        rolledBackTags.push(tag);
      }
      currentTag = await getLatestMigrationTag(ctx.pool);
    }

    // Verify rollback tags match journal in reverse
    const journalTags = journal.entries.map((e) => e.tag);
    const reversedJournalTags = [...journalTags].reverse();
    expect(rolledBackTags).toEqual(reversedJournalTags);

    // Verify no public tables or enums after rollback
    const emptySnapshot = await snapshot(ctx.pool);
    expect(emptySnapshot.tables).toHaveLength(0);
    expect(emptySnapshot.enums).toHaveLength(0);

    // Migrate again
    await runMigrations(ctx.pool);

    // Verify snapshot matches original
    const snapshotB = await snapshot(ctx.pool);
    expect(snapshotB).toEqual(snapshotA);

    // Verify migrations table has correct row count
    const countRes = await ctx.pool.query(
      'SELECT COUNT(*) as count FROM drizzle.__drizzle_migrations',
    );
    expect(parseInt(countRes.rows[0].count as string, 10)).toBe(journal.entries.length);

    // Migrate once more (should be no-op)
    await runMigrations(ctx.pool);
    const countRes2 = await ctx.pool.query(
      'SELECT COUNT(*) as count FROM drizzle.__drizzle_migrations',
    );
    expect(parseInt(countRes2.rows[0].count as string, 10)).toBe(journal.entries.length);
  });
});

describe('migrations: 0022_events down (042, T008)', () => {
  const ctx = withTestDb({ template: false });

  it('refuses to roll back while an event card exists, then rolls back once it is gone', async () => {
    await runMigrations(ctx.pool);
    // 0026 (card cover) and 0025 (media cards) have nothing to refuse on an empty database; 0024 (body limit, D384) and
    // 0023 (events ingestion, T093) only change CHECKs.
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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');
    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    expect(await rollbackLatest(ctx.pool)).toBe('0027_member_profile');
    expect(await rollbackLatest(ctx.pool)).toBe('0026_card_cover');
    expect(await rollbackLatest(ctx.pool)).toBe('0025_media_cards');
    expect(await rollbackLatest(ctx.pool)).toBe('0024_card_body_2000');
    expect(await rollbackLatest(ctx.pool)).toBe('0023_events_ingest');
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0022_events');
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const deck = await ctx.pool.query(
      `INSERT INTO decks (kind, slug, name, owner_account_id, is_public)
       VALUES ('shared', 'ev-down', 'D', $1, false) RETURNING id`,
      [account.rows[0].id],
    );
    const payload = {
      allDay: true,
      start: '2030-06-01',
      timeZone: 'UTC',
      notify: { before: [], audience: { mode: 'everyone', userIds: [] } },
    };
    await ctx.pool.query(
      `INSERT INTO items (deck_id, type, status, title, payload)
       VALUES ($1, 'event', 'proposed', 'Fair', $2::jsonb)`,
      [deck.rows[0].id, JSON.stringify(payload)],
    );

    await expect(rollbackLatest(ctx.pool)).rejects.toThrow(/still has event cards/);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0022_events');

    await ctx.pool.query(`DELETE FROM items WHERE type::text = 'event'`);
    expect(await rollbackLatest(ctx.pool)).toBe('0022_events');
  });
});

describe('migrations: 0024_card_body_2000 down (D384)', () => {
  const ctx = withTestDb({ template: false });

  it('keeps longer bodies on rollback and checks new writes against 600 again', async () => {
    await runMigrations(ctx.pool);
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const deck = await ctx.pool.query(
      `INSERT INTO decks (kind, slug, name, owner_account_id, is_public)
       VALUES ('shared', 'body-down', 'D', $1, false) RETURNING id`,
      [account.rows[0].id],
    );
    const insertBody = (body: string) =>
      ctx.pool.query(
        `INSERT INTO items (deck_id, type, status, title, body) VALUES ($1, 'text', 'proposed', 't', $2)`,
        [deck.rows[0].id, body],
      );
    await insertBody('a'.repeat(2000));
    await expect(insertBody('a'.repeat(2001))).rejects.toThrow(/items_body_len_chk/);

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

    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');

    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    expect(await rollbackLatest(ctx.pool)).toBe('0027_member_profile');
    expect(await rollbackLatest(ctx.pool)).toBe('0026_card_cover');
    expect(await rollbackLatest(ctx.pool)).toBe('0025_media_cards');
    expect(await rollbackLatest(ctx.pool)).toBe('0024_card_body_2000');
    const kept = await ctx.pool.query(`SELECT char_length(body) AS n FROM items`);
    expect(kept.rows).toEqual([{ n: 2000 }]);
    await expect(insertBody('a'.repeat(601))).rejects.toThrow(/items_body_len_chk/);

    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
  });
});

describe('migrations: 0025_media_cards (045, D386, D398)', () => {
  const ctx = withTestDb({ template: false });

  async function deckId(slug: string): Promise<string> {
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const deck = await ctx.pool.query(
      `INSERT INTO decks (kind, slug, name, owner_account_id, is_public)
       VALUES ('shared', $2, 'D', $1, false) RETURNING id`,
      [account.rows[0].id, slug],
    );
    return deck.rows[0].id as string;
  }

  it('reshapes photo cards into one-photo galleries without moving updated_at, and back', async () => {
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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');
    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    expect(await rollbackLatest(ctx.pool)).toBe('0027_member_profile');
    expect(await rollbackLatest(ctx.pool)).toBe('0026_card_cover');
    expect(await rollbackLatest(ctx.pool)).toBe('0025_media_cards');
    const deck = await deckId('media-up');
    const stamp = '2025-01-02T03:04:05.678Z';
    const inserted = await ctx.pool.query(
      `INSERT INTO items (deck_id, type, status, title, payload, created_at, updated_at)
       VALUES ($1, 'image', 'proposed', 'Bread', $2::jsonb, $3, $3) RETURNING id`,
      [deck, JSON.stringify({ publicId: 'p1', alt: 'A loaf', width: 30, height: 40 }), stamp],
    );
    await ctx.pool.query(
      `INSERT INTO items (deck_id, type, status, title, payload) VALUES ($1, 'image', 'proposed', 'Bare', $2::jsonb)`,
      [deck, JSON.stringify({ publicId: 'p2' })],
    );
    const id = inserted.rows[0].id as string;

    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
    const up = await ctx.pool.query(
      `SELECT type::text, payload, updated_at, search_text FROM items WHERE id = $1`,
      [id],
    );
    expect(up.rows[0].type).toBe('media');
    expect(up.rows[0].payload).toEqual({
      kind: 'image',
      images: [{ publicId: 'p1', alt: 'A loaf', width: 30, height: 40 }],
    });
    expect((up.rows[0].updated_at as Date).toISOString()).toBe(stamp);
    // FR-029: every photo's description is searchable, the file id never is.
    expect(up.rows[0].search_text).toContain('loaf');
    expect(up.rows[0].search_text).not.toContain('p1');
    const bare = await ctx.pool.query(`SELECT payload FROM items WHERE title = 'Bare'`);
    expect(bare.rows[0].payload).toEqual({ kind: 'image', images: [{ publicId: 'p2' }] });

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

    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');

    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    expect(await rollbackLatest(ctx.pool)).toBe('0027_member_profile');
    expect(await rollbackLatest(ctx.pool)).toBe('0026_card_cover');
    expect(await rollbackLatest(ctx.pool)).toBe('0025_media_cards');
    const down = await ctx.pool.query(
      `SELECT type::text, payload, updated_at FROM items WHERE id = $1`,
      [id],
    );
    expect(down.rows[0].type).toBe('image');
    expect(down.rows[0].payload).toEqual({ publicId: 'p1', alt: 'A loaf', width: 30, height: 40 });
    expect((down.rows[0].updated_at as Date).toISOString()).toBe(stamp);
    await runMigrations(ctx.pool);
  });

  it('refuses to roll back while a PDF card, a gallery or a video asset exists', async () => {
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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');
    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    expect(await rollbackLatest(ctx.pool)).toBe('0027_member_profile');
    expect(await rollbackLatest(ctx.pool)).toBe('0026_card_cover'); // the refusals below are 0025's
    const deck = await deckId('media-down');
    const pdf = await ctx.pool.query(
      `INSERT INTO items (deck_id, type, status, title, payload) VALUES ($1, 'media', 'proposed', 'Doc', $2::jsonb) RETURNING id`,
      [deck, JSON.stringify({ kind: 'pdf', publicId: 'f1', pages: 3 })],
    );
    await expect(rollbackLatest(ctx.pool)).rejects.toThrow(/PDF, audio or video cards exist/);
    await ctx.pool.query(`DELETE FROM items WHERE id = $1`, [pdf.rows[0].id]);

    const gallery = await ctx.pool.query(
      `INSERT INTO items (deck_id, type, status, title, payload) VALUES ($1, 'media', 'proposed', 'Play', $2::jsonb) RETURNING id`,
      [deck, JSON.stringify({ kind: 'image', images: [{ publicId: 'a' }, { publicId: 'b' }] })],
    );
    await expect(rollbackLatest(ctx.pool)).rejects.toThrow(/several photos/);
    await ctx.pool.query(`DELETE FROM items WHERE id = $1`, [gallery.rows[0].id]);

    await ctx.pool.query(
      `INSERT INTO assets (deck_id, public_id, source, kind, resource_type) VALUES ($1, 'v1', 'editor', 'video', 'video')`,
      [deck],
    );
    await expect(rollbackLatest(ctx.pool)).rejects.toThrow(/files are recorded/);
    await ctx.pool.query(`DELETE FROM assets WHERE public_id = 'v1'`);

    expect(await rollbackLatest(ctx.pool)).toBe('0025_media_cards');
    await runMigrations(ctx.pool);
  });
});

describe('migrations: 0026_card_cover (044, D406)', () => {
  const ctx = withTestDb({ template: false });

  it('drops the cover column and check on rollback and restores them', async () => {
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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');
    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    expect(await rollbackLatest(ctx.pool)).toBe('0027_member_profile');
    expect(await rollbackLatest(ctx.pool)).toBe('0026_card_cover');
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'items' AND column_name = 'cover'`,
    );
    expect(gone.rowCount).toBe(0);
    await runMigrations(ctx.pool);
    const back = await ctx.pool.query(
      `SELECT 1 FROM pg_constraint WHERE conname = 'items_cover_chk'`,
    );
    expect(back.rowCount).toBe(1);
  });
});

describe('migrations: 0027_member_profile (046, D417)', () => {
  const ctx = withTestDb({ template: false });

  it('rolls back and re-applies with a profile asset and a username present', async () => {
    await runMigrations(ctx.pool);
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const user = await ctx.pool.query(
      `INSERT INTO users (account_id, email, display_name, username) VALUES ($1, 'p@example.test', 'P', 'pat') RETURNING id`,
      [account.rows[0].id],
    );
    await ctx.pool.query(
      `INSERT INTO assets (deck_id, scope, owner_user_id, public_id, source, kind, resource_type)
       VALUES (NULL, 'profile', $1, 'gobbit/avatars/p1', 'editor', 'image', 'image')`,
      [user.rows[0].id],
    );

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

    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');

    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    expect(await rollbackLatest(ctx.pool)).toBe('0027_member_profile');
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'username'`,
    );
    expect(gone.rowCount).toBe(0);

    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
    const back = await ctx.pool.query(
      `SELECT 1 FROM pg_constraint WHERE conname = 'assets_scope_chk'`,
    );
    expect(back.rowCount).toBe(1);
  });
});

describe('migrations: 0028_smart_share (050)', () => {
  const ctx = withTestDb({ template: false });

  it('adds smart_share = false for existing users, drops on down, and re-applies', async () => {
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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');
    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    await ctx.pool.query(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, 's@example.test', 'S')`,
      [account.rows[0].id],
    );
    await runMigrations(ctx.pool);
    const up = await ctx.pool.query(`SELECT smart_share FROM users`);
    expect(up.rows).toEqual([{ smart_share: false }]);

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

    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    expect(await rollbackLatest(ctx.pool)).toBe('0030_deck_invite_links');

    expect(await rollbackLatest(ctx.pool)).toBe('0029_invited_by_email');
    expect(await rollbackLatest(ctx.pool)).toBe('0028_smart_share');
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'smart_share'`,
    );
    expect(gone.rowCount).toBe(0);

    await runMigrations(ctx.pool);
    const back = await ctx.pool.query(`SELECT smart_share FROM users`);
    expect(back.rows).toEqual([{ smart_share: false }]);
  });
});

describe('migrations: 0031_membership_welcome (053, D478)', () => {
  const ctx = withTestDb({ template: false });

  it('backfills accepted rows, leaves pending null, and round-trips', async () => {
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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'memberships' AND column_name = 'welcome_dismissed_at'`,
    );
    expect(gone.rowCount).toBe(0);

    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const accountId = account.rows[0].id;
    const account2 = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T2') RETURNING id`);
    const u2 = await ctx.pool.query(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, 'b@example.test', 'B') RETURNING id`,
      [account2.rows[0].id],
    );
    const account3 = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T3') RETURNING id`);
    const u3 = await ctx.pool.query(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, 'c@example.test', 'C') RETURNING id`,
      [account3.rows[0].id],
    );
    const deck = await ctx.pool.query(
      `INSERT INTO decks (owner_account_id, kind, name, slug) VALUES ($1, 'shared', 'D', 'd-053') RETURNING id`,
      [accountId],
    );
    await ctx.pool.query(
      `INSERT INTO memberships (deck_id, user_id, role, accepted_at) VALUES ($1, $2, 'owner', '2026-01-02T03:04:05.678Z')`,
      [deck.rows[0].id, u2.rows[0].id],
    );
    await ctx.pool.query(
      `INSERT INTO memberships (deck_id, user_id, role) VALUES ($1, $2, 'reader')`,
      [deck.rows[0].id, u3.rows[0].id],
    );

    await runMigrations(ctx.pool);
    const rows = await ctx.pool.query(
      `SELECT user_id, accepted_at, welcome_dismissed_at FROM memberships`,
    );
    const byUser = new Map(rows.rows.map((r) => [r.user_id, r]));
    const accepted = byUser.get(u2.rows[0].id);
    expect(accepted.accepted_at).not.toBeNull();
    expect(accepted.welcome_dismissed_at).toEqual(accepted.accepted_at);
    expect(byUser.get(u3.rows[0].id).welcome_dismissed_at).toBeNull();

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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0031_membership_welcome');
    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
  });
});

describe('migrations: 0032_deck_language (054, D490)', () => {
  const ctx = withTestDb({ template: false });

  it('defaults existing decks to en, checks both rules, and round-trips', async () => {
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
    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    await runMigrations(ctx.pool);
    await rollbackLatest(ctx.pool); // 0042
    await rollbackLatest(ctx.pool);
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const accountId = account.rows[0].id;
    await ctx.pool.query(
      `INSERT INTO decks (owner_account_id, kind, name, slug) VALUES ($1, 'shared', 'D', 'lang-old')`,
      [accountId],
    );

    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
    const up = await ctx.pool.query(`SELECT language FROM decks WHERE slug = 'lang-old'`);
    expect(up.rows).toEqual([{ language: 'en' }]);

    const insert = (kind: string, slug: string, language: string) =>
      ctx.pool.query(
        `INSERT INTO decks (owner_account_id, kind, name, slug, language) VALUES ($1, $2, 'D', $3, $4)`,
        [accountId, kind, slug, language],
      );
    await insert('shared', 'lang-he', 'he');
    await expect(insert('shared', 'lang-fr', 'fr')).rejects.toThrow(/decks_language_known/);
    await expect(insert('personal', 'lang-personal', 'he')).rejects.toThrow(
      /decks_personal_language/,
    );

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

    expect(await rollbackLatest(ctx.pool)).toBe('0034_link_invite_reason');
    expect(await rollbackLatest(ctx.pool)).toBe('0033_deck_invites');
    expect(await rollbackLatest(ctx.pool)).toBe('0032_deck_language');
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'decks' AND column_name = 'language'`,
    );
    expect(gone.rowCount).toBe(0);
    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
  });
});

describe('migrations: 0036_surveys (056, D515)', () => {
  const ctx = withTestDb({ template: false });

  it('refuses bad rows, and the down file refuses while a survey exists', async () => {
    await runMigrations(ctx.pool);
    const q = (sql: string, args: unknown[] = []) => ctx.pool.query(sql, args);
    const account = await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const deck = (kind: string, slug: string, pub = false) =>
      q(
        `INSERT INTO decks (owner_account_id, kind, name, slug, surveys_public) VALUES ($1, $2, 'D', $3, $4) RETURNING id`,
        [account.rows[0].id, kind, slug, pub],
      );
    await deck('communal', 'sv-ok', true);
    await expect(deck('shared', 'sv-bad', true)).rejects.toThrow(/decks_surveys_public_chk/);
    const deckId = (await deck('shared', 'sv-deck')).rows[0].id;

    const base = {
      answers: ['a', 'b'],
      multi: false,
      allowOther: false,
      noDeadline: false,
      resultsOpen: false,
      anonymous: false,
      showToVisitors: false,
      deadline: '2030-01-01T00:00:00.000Z',
    };
    const insert = (status: string, over: Record<string, unknown>) =>
      q(
        `INSERT INTO items (deck_id, type, status, title, payload) VALUES ($1, 'survey', $2, 'S', $3::jsonb) RETURNING id`,
        [deckId, status, JSON.stringify({ ...base, ...over })],
      );
    const noDeadline = { deadline: undefined, noDeadline: true };

    await expect(insert('published', { deadline: undefined })).rejects.toThrow(
      /items_survey_deadline_chk/,
    );
    await expect(insert('published', { ...noDeadline, resultsOpen: false })).rejects.toThrow(
      /items_survey_payload_chk/,
    );
    await expect(insert('proposed', { answers: ['a'] })).rejects.toThrow(
      /items_survey_payload_chk/,
    );
    await expect(
      insert('proposed', { answers: Array.from({ length: 11 }, (_, n) => String(n)) }),
    ).rejects.toThrow(/items_survey_payload_chk/);
    const item = (await insert('proposed', {})).rows[0].id;

    const user = await q(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, 'sv@example.com', 'S') RETURNING id`,
      [account.rows[0].id],
    );
    const respond = (choices: string, other: string | null, userId = user.rows[0].id) =>
      q(
        `INSERT INTO survey_responses (item_id, user_id, choices, other) VALUES ($1, $2, $3::smallint[], $4)`,
        [item, userId, choices, other],
      );
    await expect(respond('{0}', 'x'.repeat(201))).rejects.toThrow(/survey_responses_other_chk/);
    await expect(respond('{}', null)).rejects.toThrow(/survey_responses_some_chk/);
    await expect(respond('{10}', null)).rejects.toThrow(/survey_responses_index_chk/);
    await respond('{0,1}', null);
    await expect(respond('{1}', null)).rejects.toThrow(/survey_responses_once_uq/);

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
    await expect(rollbackLatest(ctx.pool)).rejects.toThrow(/still has survey cards/);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0036_surveys');
    await q(`DELETE FROM items WHERE id = $1`, [item]);
    expect(await rollbackLatest(ctx.pool)).toBe('0036_surveys');
    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
  });
});

describe('migrations: 0037_own_deck_note (057, D534)', () => {
  const ctx = withTestDb({ template: false });

  it('leaves existing users with a null flag, and round-trips', async () => {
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
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    await ctx.pool.query(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, 'old@example.com', 'O')`,
      [account.rows[0].id],
    );

    await runMigrations(ctx.pool);
    const row = await ctx.pool.query(`SELECT own_deck_note_done_at FROM users`);
    expect(row.rows).toEqual([{ own_deck_note_done_at: null }]);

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
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'own_deck_note_done_at'`,
    );
    expect(gone.rows).toHaveLength(0);
    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
  });
});

describe('migrations: 0040_account_deletion (060)', () => {
  const ctx = withTestDb({ template: false });
  const q = (sql: string, args: unknown[] = []) => ctx.pool.query(sql, args);

  it('round-trips, and the down file refuses while a deck is waiting', async () => {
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
    const gone = await q(
      `SELECT 1 FROM information_schema.tables WHERE table_name = 'account_deletions'`,
    );
    expect(gone.rowCount).toBe(0);
    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
    expect(await rollbackLatest(ctx.pool)).toBe('0048_second_step');
    expect(await rollbackLatest(ctx.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(ctx.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(ctx.pool)).toBe('0044_item_reactions');
    expect(await rollbackLatest(ctx.pool)).toBe('0043_password_sign_in');
    expect(await rollbackLatest(ctx.pool)).toBe('0042_card_reports');
    expect(await rollbackLatest(ctx.pool)).toBe('0041_custom_deck_domains');

    const deck = await q(
      `INSERT INTO decks (kind, slug, name, owner_account_id, owner_waiting_since)
       VALUES ('shared', 'wait-down', 'D', NULL, now()) RETURNING id`,
    );
    await expect(rollbackLatest(ctx.pool)).rejects.toThrow(/decks without an owner/);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0040_account_deletion');

    await q(`DELETE FROM decks WHERE id = $1`, [deck.rows[0].id]);
    expect(await rollbackLatest(ctx.pool)).toBe('0040_account_deletion');
    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
  });

  it('the down file refuses while a deletion is open and drops erased holds', async () => {
    await runMigrations(ctx.pool);
    expect(await rollbackLatest(ctx.pool)).toBe('0048_second_step');
    expect(await rollbackLatest(ctx.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(ctx.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(ctx.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(ctx.pool)).toBe('0044_item_reactions');
    expect(await rollbackLatest(ctx.pool)).toBe('0043_password_sign_in');
    expect(await rollbackLatest(ctx.pool)).toBe('0042_card_reports');
    expect(await rollbackLatest(ctx.pool)).toBe('0041_custom_deck_domains');
    await q(`INSERT INTO account_deletions (erase_after) VALUES (now() + interval '7 days')`);
    await expect(rollbackLatest(ctx.pool)).rejects.toThrow(/open account deletions/);
    await q(`UPDATE account_deletions SET erased_at = now(), user_id = NULL`);
    await q(
      `INSERT INTO username_holds (username_lower, released_by, hold_until)
       VALUES ('gone-name', NULL, now() + interval '30 days')`,
    );
    expect(await rollbackLatest(ctx.pool)).toBe('0040_account_deletion');
    await runMigrations(ctx.pool);
  });

  it('refuses mismatched waiting rows, ownerless personal decks and bad deletion rows', async () => {
    await runMigrations(ctx.pool);
    const account = (await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`)).rows[0].id;
    const insertDeck = (kind: string, slug: string, owner: string | null, waiting: string | null) =>
      q(
        `INSERT INTO decks (kind, slug, name, owner_account_id, owner_waiting_since)
         VALUES ($1, $2, 'D', $3, $4::timestamptz)`,
        [kind, slug, owner, waiting],
      );
    await insertDeck('shared', 'w-ok', null, '2030-01-01T00:00:00Z');
    await expect(insertDeck('shared', 'w-no-since', null, null)).rejects.toThrow(
      /decks_waiting_chk/,
    );
    await expect(insertDeck('shared', 'w-owned', account, '2030-01-01T00:00:00Z')).rejects.toThrow(
      /decks_waiting_chk/,
    );
    await expect(
      insertDeck('personal', 'w-personal', null, '2030-01-01T00:00:00Z'),
    ).rejects.toThrow(/decks_personal_owned_chk/);

    const del = (undone: string | null, erasing: string | null) =>
      q(
        `INSERT INTO account_deletions (erase_after, undone_at, erasing_at)
         VALUES (now() + interval '7 days', $1::timestamptz, $2::timestamptz)`,
        [undone, erasing],
      );
    await del(null, '2030-01-01T00:00:00Z');
    await del('2030-01-01T00:00:00Z', null);
    await expect(del('2030-01-01T00:00:00Z', '2030-01-02T00:00:00Z')).rejects.toThrow(
      /account_deletions_end_chk/,
    );
  });

  it('guards deck_owner_changes.to_user_id by reason, and a later SET NULL succeeds', async () => {
    await runMigrations(ctx.pool);
    const account = (await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`)).rows[0].id;
    const user = (
      await q(
        `INSERT INTO users (account_id, email, display_name) VALUES ($1, 'h@example.test', 'H') RETURNING id`,
        [account],
      )
    ).rows[0].id;
    const change = (reason: string, to: string | null) =>
      q(`INSERT INTO deck_owner_changes (reason, to_user_id) VALUES ($1, $2)`, [reason, to]);

    await expect(change('waiting', user)).rejects.toThrow(/deck_owner_changes_to_user/);
    await expect(change('deletion_default', null)).rejects.toThrow(/deck_owner_changes_to_user/);
    await change('waiting', null);
    await change('deletion_default', user);

    await q(`DELETE FROM users WHERE id = $1`, [user]);
    const left = await q(
      `SELECT to_user_id FROM deck_owner_changes WHERE reason = 'deletion_default'`,
    );
    expect(left.rows).toEqual([{ to_user_id: null }]);
  });

  it('a hold whose released_by became null refuses every user until hold_until', async () => {
    await runMigrations(ctx.pool);
    const mk = async (email: string) => {
      const account = (await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`)).rows[0].id;
      return (
        await q(
          `INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, 'U') RETURNING id`,
          [account, email],
        )
      ).rows[0].id;
    };
    const releaser = await mk('r@example.test');
    const other = await mk('o@example.test');
    await q(
      `INSERT INTO username_holds (username_lower, released_by, hold_until)
       VALUES ('held-name', $1, now() + interval '30 days')`,
      [releaser],
    );
    await q(`DELETE FROM users WHERE id = $1`, [releaser]);
    const hold = await q(
      `SELECT released_by FROM username_holds WHERE username_lower = 'held-name'`,
    );
    expect(hold.rows).toEqual([{ released_by: null }]);

    await expect(
      q(`UPDATE users SET username = 'Held-Name' WHERE id = $1`, [other]),
    ).rejects.toThrow(/username_held/);
    await q(`UPDATE username_holds SET hold_until = now() - interval '1 day'`);
    await q(`UPDATE users SET username = 'Held-Name' WHERE id = $1`, [other]);
  });
});

describe('migrations: 0048_second_step down (072)', () => {
  const ctx = withTestDb({ template: false });

  it('turns held_second_step jobs into held_not_publisher', async () => {
    await runMigrations(ctx.pool);
    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const deck = await ctx.pool.query(
      `INSERT INTO decks (kind, slug, name, owner_account_id, is_public)
       VALUES ('shared', 'step-down', 'D', $1, false) RETURNING id`,
      [account.rows[0].id],
    );
    await ctx.pool.query(
      `INSERT INTO ingest_jobs (deck_id, channel, auto_publish) VALUES ($1, 'paste', 'held_second_step')`,
      [deck.rows[0].id],
    );

    expect(await rollbackLatest(ctx.pool)).toBe('0048_second_step');

    const jobs = await ctx.pool.query(`SELECT auto_publish FROM ingest_jobs`);
    expect(jobs.rows).toEqual([{ auto_publish: 'held_not_publisher' }]);
  });
});
