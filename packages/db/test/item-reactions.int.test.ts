import { describe, it, expect } from 'vitest';
import { runMigrations, rollbackLatest, getLatestMigrationTag } from '../src/migrations';
import { withTestDb } from './db-fixture';

const TAG = '0044_item_reactions';
const LATEST = '0048_second_step';

describe('0044_item_reactions (066)', () => {
  const t = withTestDb({ template: false });
  const q = (sql: string, args: unknown[] = []) => t.pool.query(sql, args);

  it('applies, enforces constraints, cascades, and rolls back', async () => {
    await runMigrations(t.pool);
    expect(await getLatestMigrationTag(t.pool)).toBe(LATEST);

    const mkAccount = async (): Promise<string> =>
      (await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`)).rows[0].id;
    const mkUser = async (email: string): Promise<string> =>
      (
        await q(
          `INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, 'P') RETURNING id`,
          [await mkAccount(), email],
        )
      ).rows[0].id;
    const deckId = (
      await q(
        `INSERT INTO decks (owner_account_id, kind, name, slug) VALUES ($1, 'shared', 'D', 'ir') RETURNING id`,
        [await mkAccount()],
      )
    ).rows[0].id;
    const mkItem = async (): Promise<string> =>
      (
        await q(
          `INSERT INTO items (deck_id, type, status, title) VALUES ($1, 'text', 'proposed', 'C') RETURNING id`,
          [deckId],
        )
      ).rows[0].id;
    const react = (itemId: string, userId: string, kind: string) =>
      q(`INSERT INTO item_reactions (item_id, user_id, kind) VALUES ($1, $2, $3)`, [
        itemId,
        userId,
        kind,
      ]);
    const count = async () =>
      Number((await q(`SELECT count(*) AS n FROM item_reactions`)).rows[0].n);

    const itemId = await mkItem();
    const other = await mkItem();
    const member = await mkUser('ir1@example.test');
    const second = await mkUser('ir2@example.test');

    await react(itemId, member, 'like');
    await expect(react(itemId, member, 'like')).rejects.toThrow(
      /item_reactions_item_id_user_id_kind_pk/,
    );
    await react(itemId, member, 'useful');
    await expect(react(itemId, member, 'love')).rejects.toThrow(/reaction_kind/);

    // deleting the card, or the member, removes only their rows
    await react(other, member, 'like');
    await react(other, second, 'like');
    await q(`DELETE FROM items WHERE id = $1`, [itemId]);
    expect(await count()).toBe(2);
    await q(`DELETE FROM users WHERE id = $1`, [member]);
    expect(await count()).toBe(1);

    // round trip
    expect(await rollbackLatest(t.pool)).toBe(LATEST);
    expect(await rollbackLatest(t.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(t.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(t.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(t.pool)).toBe(TAG);
    const gone = await q(
      `SELECT to_regclass('item_reactions') AS a, to_regtype('reaction_kind') AS b`,
    );
    expect(gone.rows[0]).toEqual({ a: null, b: null });
    await runMigrations(t.pool);
    expect(await getLatestMigrationTag(t.pool)).toBe(LATEST);
    expect(await count()).toBe(0);
  });
});
