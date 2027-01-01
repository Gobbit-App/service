import { describe, expect, it } from 'vitest';
import { getLatestMigrationTag, rollbackLatest, runMigrations } from '../src/migrations';
import { createAccountUser } from './factories';
import { withTestDb } from './db-fixture';

const TAG = '0047_reader_language';

describe('users.reader_language (061, D585)', () => {
  const t = withTestDb({ template: false });

  const column = async () =>
    (
      await t.pool.query(
        `SELECT is_nullable, column_default FROM information_schema.columns
         WHERE table_name = 'users' AND column_name = 'reader_language'`,
      )
    ).rows;
  const set = (id: string, language: string | null) =>
    t.pool.query('UPDATE users SET reader_language = $2 WHERE id = $1 RETURNING reader_language', [
      id,
      language,
    ]);

  it('accepts null, en and he, rejects others, and rolls back', async () => {
    await runMigrations(t.pool);
    expect(await column()).toEqual([{ is_nullable: 'YES', column_default: null }]);

    const user = await createAccountUser(t.db);
    for (const language of ['en', 'he', null]) {
      expect((await set(user.id, language)).rows).toEqual([{ reader_language: language }]);
    }
    await expect(set(user.id, 'fr')).rejects.toThrow(/users_reader_language_known/);

    expect(await rollbackLatest(t.pool)).toBe('0048_second_step');
    expect(await getLatestMigrationTag(t.pool)).toBe(TAG);
    expect(await rollbackLatest(t.pool)).toBe(TAG);
    expect(await column()).toEqual([]);
    await runMigrations(t.pool);
    expect(await column()).toHaveLength(1);
    await expect(set(user.id, 'fr')).rejects.toThrow(/users_reader_language_known/);
  });
});
