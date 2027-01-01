import { describe, expect, it } from 'vitest';
import { getLatestMigrationTag, rollbackLatest, runMigrations } from '@gobbit/db';
import { withTestDb, type TestDb } from '@gobbit/db/test';
import { createPasswordCredentialsRepo } from '../src/repositories/password-credentials.repo';

const TAG = '0043_password_sign_in';
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2g';

let seq = 0;
async function mkUser(t: TestDb): Promise<string> {
  const a = await t.pool.query(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
  const u = await t.pool.query(
    `INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, 'P') RETURNING id`,
    [a.rows[0].id, `pw${++seq}@example.test`],
  );
  return u.rows[0].id;
}

describe('0043_password_sign_in (065)', () => {
  const t = withTestDb();

  const insert = (userId: string, hash = HASH) =>
    t.pool.query(`INSERT INTO password_credentials (user_id, password_hash) VALUES ($1, $2)`, [
      userId,
      hash,
    ]);

  it('refuses a value that is not an Argon2id string', async () => {
    const user = await mkUser(t);
    for (const value of ['hunter2hunter2', '$2b$12$abcdefgh', '$argon2i$v=19$x']) {
      await expect(insert(user, value)).rejects.toMatchObject({
        code: '23514',
        constraint: 'password_credentials_hash_argon2id',
      });
    }
  });

  it('refuses a second row for a user, and goes with the user', async () => {
    const user = await mkUser(t);
    await insert(user);
    await expect(insert(user)).rejects.toMatchObject({
      code: '23505',
      constraint: 'password_credentials_pkey',
    });
    await t.pool.query(`DELETE FROM users WHERE id = $1`, [user]);
    const left = await t.pool.query(`SELECT 1 FROM password_credentials WHERE user_id = $1`, [
      user,
    ]);
    expect(left.rowCount).toBe(0);
  });

  it('upserts in place: the hash and updated_at move, created_at stays', async () => {
    const user = await mkUser(t);
    const repo = createPasswordCredentialsRepo(t.db);
    expect(await repo.findByUserId(user)).toBeNull();
    await repo.upsert(user, HASH);
    await t.pool.query(
      `UPDATE password_credentials SET created_at = '2020-01-01' WHERE user_id = $1`,
      [user],
    );
    const first = (await repo.findByUserId(user))!;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await repo.upsert(user, `${HASH}x`);
    const second = await t.db.transaction((tx) =>
      createPasswordCredentialsRepo(tx).findForUpdate(user),
    );
    expect(second?.passwordHash).toBe(`${HASH}x`);
    expect(second?.createdAt).toEqual(first.createdAt);
    expect(second!.updatedAt.getTime()).toBeGreaterThan(first.updatedAt.getTime());
  });

  it('allows sets_password on a sign-in link of the main address only', async () => {
    const user = await mkUser(t);
    const deck = await t.pool.query(
      `INSERT INTO decks (kind, slug, name, owner_account_id)
       SELECT 'shared', 'pw-deck', 'D', account_id FROM users WHERE id = $1 RETURNING id`,
      [user],
    );
    const domain = await t.pool.query(
      `INSERT INTO deck_domains (deck_id, hostname, provider_id)
       VALUES ($1, 'cards.example.test', 'p') RETURNING id`,
      [deck.rows[0].id],
    );
    const link = (purpose: string, domainId: string | null, setsPassword: boolean) =>
      t.pool.query(
        `INSERT INTO magic_links (email, token_hash, purpose, domain_id, sets_password, expires_at)
         VALUES ('a@example.test', $1, $2, $3, $4, now())`,
        [`token-${++seq}`, purpose, domainId, setsPassword],
      );
    const refused = { code: '23514', constraint: 'magic_links_sets_password_sign_in' };
    const id = domain.rows[0].id;

    await link('sign_in', null, true);
    for (const [purpose, domainId] of [
      ['invite', null],
      ['handoff', id],
      ['sign_in', id],
    ] as const) {
      await link(purpose, domainId, false);
      await expect(link(purpose, domainId, true)).rejects.toMatchObject(refused);
    }
  });
});

describe('0043_password_sign_in: round trip (065)', () => {
  const t = withTestDb({ template: false });

  const present = async () =>
    (
      await t.pool.query(
        `SELECT table_name || '.' || column_name AS c FROM information_schema.columns
         WHERE table_schema = 'public'
           AND (table_name = 'password_credentials' OR column_name = 'sets_password')
         ORDER BY 1`,
      )
    ).rows.map((r) => r.c);
  const UP = [
    'magic_links.sets_password',
    'password_credentials.created_at',
    'password_credentials.password_hash',
    'password_credentials.updated_at',
    'password_credentials.user_id',
  ];

  it('rolls back and re-applies', async () => {
    await runMigrations(t.pool);
    expect(await getLatestMigrationTag(t.pool)).toBe('0048_second_step');
    expect(await present()).toEqual(UP);
    expect(await rollbackLatest(t.pool)).toBe('0048_second_step');
    expect(await rollbackLatest(t.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(t.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(t.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(t.pool)).toBe('0044_item_reactions');
    expect(await rollbackLatest(t.pool)).toBe(TAG);
    expect(await present()).toEqual([]);
    await runMigrations(t.pool);
    expect(await present()).toEqual(UP);
  });
});
