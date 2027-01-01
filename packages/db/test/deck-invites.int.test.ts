import { describe, it, expect, beforeAll } from 'vitest';
import { runMigrations, rollbackLatest, getLatestMigrationTag } from '../src/migrations';
import { withTestDb } from './db-fixture';

// 055: deck_invites, memberships.expires_at, magic_links.deck_invite_id (0033) and link_invite (0034).
describe('deck_invites constraints (055)', () => {
  const t = withTestDb();
  let seq = 0;
  let deckId: string;
  let accountId: string;

  async function mkUser(): Promise<string> {
    const a = await t.pool.query('INSERT INTO accounts (name) VALUES ($1) RETURNING id', ['T']);
    accountId ??= a.rows[0].id;
    const u = await t.pool.query(
      'INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, $3) RETURNING id',
      [a.rows[0].id, `di${++seq}@example.test`, 'P'],
    );
    return u.rows[0].id;
  }

  async function mkDeck(): Promise<string> {
    const d = await t.pool.query(
      `INSERT INTO decks (kind, slug, name, owner_account_id, is_public)
       VALUES ('shared', $1, 'D', $2, false) RETURNING id`,
      [`di-${++seq}`, accountId],
    );
    return d.rows[0].id;
  }

  beforeAll(async () => {
    await mkUser();
    deckId = await mkDeck();
  });

  async function insertInvite(over: Record<string, unknown> = {}, deck = deckId): Promise<string> {
    const row: Record<string, unknown> = {
      deck_id: deck,
      email: `inv${++seq}@example.test`,
      role: 'reader',
      expires_at: new Date(Date.now() + 86_400_000),
      ...over,
    };
    const cols = Object.keys(row);
    const r = await t.pool.query(
      `INSERT INTO deck_invites (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(row),
    );
    return r.rows[0].id;
  }

  const insertLink = (purpose: string, deckInviteId: string) =>
    t.pool.query(
      `INSERT INTO magic_links (email, token_hash, purpose, deck_invite_id, expires_at)
       VALUES ('x@example.test', $1, $2, $3, now() + interval '1 day')`,
      [`h-${++seq}`, purpose, deckInviteId],
    );

  const expectCode = (p: Promise<unknown>, code: string) =>
    expect(p).rejects.toMatchObject({ code });

  it('refuses an upper-case email', async () => {
    await expectCode(insertInvite({ email: 'Upper@example.test' }), '23514');
  });

  it('refuses a converted and cancelled invite', async () => {
    await expectCode(insertInvite({ converted_at: new Date(), cancelled_at: new Date() }), '23514');
  });

  it('allows one live invite per (deck, email), and a new one once it is closed', async () => {
    const email = 'dupe@example.test';
    const first = await insertInvite({ email });
    await expectCode(insertInvite({ email }), '23505');
    await t.pool.query('UPDATE deck_invites SET converted_at = now() WHERE id = $1', [first]);
    const second = await insertInvite({ email });
    await t.pool.query('UPDATE deck_invites SET cancelled_at = now() WHERE id = $1', [second]);
    await insertInvite({ email });
  });

  it('refuses deck_invite_id on a sign_in link and accepts it on an invite link', async () => {
    const id = await insertInvite();
    await expectCode(insertLink('sign_in', id), '23514');
    await insertLink('invite', id);
  });

  it('cascades the invite and its links when the deck row is deleted', async () => {
    const deck = await mkDeck();
    const id = await insertInvite({}, deck);
    await insertLink('invite', id);
    await t.pool.query('DELETE FROM decks WHERE id = $1', [deck]);
    const inv = await t.pool.query('SELECT 1 FROM deck_invites WHERE id = $1', [id]);
    const links = await t.pool.query('SELECT 1 FROM magic_links WHERE deck_invite_id = $1', [id]);
    expect(inv.rowCount).toBe(0);
    expect(links.rowCount).toBe(0);
  });
});

describe('migrations: 0033_deck_invites and 0034_link_invite_reason (055)', () => {
  const ctx = withTestDb({ template: false });

  it('round-trips down and up, backfilling expires_at on pending live memberships only', async () => {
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
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0032_deck_language');
    const gone = await ctx.pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'memberships' AND column_name = 'expires_at'`,
    );
    expect(gone.rowCount).toBe(0);

    const account = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const deck = await ctx.pool.query(
      `INSERT INTO decks (owner_account_id, kind, name, slug) VALUES ($1, 'shared', 'D', 'd-055') RETURNING id`,
      [account.rows[0].id],
    );
    const ids: string[] = [];
    for (const e of ['a', 'b', 'c']) {
      const acc = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
      const u = await ctx.pool.query(
        `INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, 'U') RETURNING id`,
        [acc.rows[0].id, `${e}@example.test`],
      );
      ids.push(u.rows[0].id);
    }
    const ins = (user: string, accepted: string, deleted: string) =>
      ctx.pool.query(
        `INSERT INTO memberships (deck_id, user_id, role, accepted_at, deleted_at)
         VALUES ($1, $2, 'reader', ${accepted}, ${deleted})`,
        [deck.rows[0].id, user],
      );
    await ins(ids[0]!, 'NULL', 'NULL'); // pending, live
    await ins(ids[1]!, 'now()', 'NULL'); // accepted
    await ins(ids[2]!, 'NULL', 'now()'); // pending, deleted

    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
    const rows = await ctx.pool.query('SELECT user_id, expires_at FROM memberships');
    const exp = new Map(rows.rows.map((r) => [r.user_id, r.expires_at]));
    expect(exp.get(ids[0]!)).toBeInstanceOf(Date);
    expect(exp.get(ids[1]!)).toBeNull();
    expect(exp.get(ids[2]!)).toBeNull();
  });

  it('maps link_invite users to deck_invite on the 0034 down', async () => {
    await runMigrations(ctx.pool);
    const acc = await ctx.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    await ctx.pool.query(
      `INSERT INTO users (account_id, email, display_name, registered_via)
       VALUES ($1, 'li@example.test', 'L', 'link_invite')`,
      [acc.rows[0].id],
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
    const r = await ctx.pool.query(
      `SELECT registered_via::text AS v FROM users WHERE email = 'li@example.test'`,
    );
    expect(r.rows).toEqual([{ v: 'deck_invite' }]);
    await runMigrations(ctx.pool);
    expect(await getLatestMigrationTag(ctx.pool)).toBe('0048_second_step');
  });
});
