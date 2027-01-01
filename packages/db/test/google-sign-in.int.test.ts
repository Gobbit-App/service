import { describe, it, expect } from 'vitest';
import { runMigrations, rollbackLatest, getLatestMigrationTag } from '../src/migrations';
import { withTestDb } from './db-fixture';

const TAG = '0038_google_sign_in';

describe('0038_google_sign_in: round trip (058)', () => {
  const t = withTestDb({ template: false });

  const tables = async () =>
    (
      await t.pool.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name LIKE 'google\\_%' ORDER BY 1`,
      )
    ).rows.map((r) => r.table_name);

  it('rolls back and re-applies', async () => {
    await runMigrations(t.pool);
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
    expect(await getLatestMigrationTag(t.pool)).toBe(TAG);
    expect(await tables()).toEqual(['google_identities', 'google_sign_ins']);
    expect(await rollbackLatest(t.pool)).toBe(TAG);
    expect(await tables()).toEqual([]);
    await runMigrations(t.pool);
    expect(await tables()).toEqual(['google_identities', 'google_sign_ins']);
  });
});

describe('google sign-in tables (058)', () => {
  const t = withTestDb();
  let seq = 0;

  async function mkUser(): Promise<string> {
    const a = await t.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const u = await t.pool.query(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, 'P') RETURNING id`,
      [a.rows[0].id, `g${++seq}@example.test`],
    );
    return u.rows[0].id;
  }
  const identity = (userId: string, subject: string) =>
    t.pool.query(`INSERT INTO google_identities (user_id, subject) VALUES ($1, $2)`, [
      userId,
      subject,
    ]);
  const signIn = (hash: string, createdAt = 'now()', usedAt = 'null') =>
    t.pool.query(
      `INSERT INTO google_sign_ins (state_hash, nonce, code_verifier, expires_at, created_at, used_at)
       VALUES ($1, 'n', 'v', now() + interval '10 minutes', ${createdAt}, ${usedAt})`,
      [hash],
    );

  it('has exactly the documented columns', async () => {
    const cols = async (table: string) =>
      (
        await t.pool.query(
          `SELECT column_name FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = $1 ORDER BY column_name`,
          [table],
        )
      ).rows.map((r) => r.column_name);
    expect(await cols('google_identities')).toEqual(['created_at', 'id', 'subject', 'user_id']);
    expect(await cols('google_sign_ins')).toEqual([
      'code_verifier',
      'created_at',
      'expires_at',
      'id',
      'invite_link_id',
      'next',
      'nonce',
      'state_hash',
      'used_at',
    ]);
  });

  it('refuses a duplicate subject and a second identity for one user', async () => {
    const a = await mkUser();
    const b = await mkUser();
    await identity(a, 'sub-1');
    await expect(identity(b, 'sub-1')).rejects.toMatchObject({
      code: '23505',
      constraint: 'google_identities_subject_uq',
    });
    await expect(identity(a, 'sub-2')).rejects.toMatchObject({
      code: '23505',
      constraint: 'google_identities_user_uq',
    });
  });

  it('refuses a duplicate state_hash', async () => {
    await signIn('h1');
    await expect(signIn('h1')).rejects.toMatchObject({
      code: '23505',
      constraint: 'google_sign_ins_state_hash_uq',
    });
  });

  it('refuses used_at before created_at, allows it after', async () => {
    await expect(signIn('h2', 'now()', `now() - interval '1 minute'`)).rejects.toMatchObject({
      code: '23514',
      constraint: 'google_sign_ins_used_after_created',
    });
    await signIn('h3', `now() - interval '1 minute'`, 'now()');
  });

  it('cascades the identity when the user is hard-deleted', async () => {
    const u = await mkUser();
    await identity(u, 'sub-cascade');
    await t.pool.query('DELETE FROM users WHERE id = $1', [u]);
    const r = await t.pool.query(`SELECT 1 FROM google_identities WHERE subject = 'sub-cascade'`);
    expect(r.rowCount).toBe(0);
  });
});
