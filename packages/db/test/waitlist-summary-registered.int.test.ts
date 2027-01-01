import { expect, it } from 'vitest';
import { rollbackLatest, runMigrations } from '../src/migrations';
import { createAccountUser, openSession } from './factories';
import { withTestDb } from './db-fixture';

const t = withTestDb({ template: false });

it('0045 keeps people who already have a session as joined, and rolls back', async () => {
  await runMigrations(t.pool);
  // before rolling back: the factories write every column of the current schema
  const joined = await createAccountUser(t.db);
  const invited = await createAccountUser(t.db);
  const { session } = await openSession(t.db, joined);
  expect(await rollbackLatest(t.pool)).toBe('0048_second_step');
  expect(await rollbackLatest(t.pool)).toBe('0047_reader_language');
  expect(await rollbackLatest(t.pool)).toBe('0046_item_last_checked');
  expect(await rollbackLatest(t.pool)).toBe('0045_waitlist_summary_registered');
  for (const user of [joined, invited]) {
    await t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at, invited_at, user_id)
       VALUES ($1, 'family', 'landing', 'invited', now(), now(), $2)`,
      [user.email, user.id],
    );
  }
  const summary = async () =>
    (await t.pool.query('SELECT status, entries FROM waitlist_summary ORDER BY status')).rows;
  const both = [
    { status: 'invited', entries: 1 },
    { status: 'joined', entries: 1 },
  ];
  expect(await summary()).toEqual(both);

  await runMigrations(t.pool);
  await t.pool.query('DELETE FROM sessions');
  expect(await summary()).toEqual(both);
  const { rows } = await t.pool.query(
    'SELECT user_id, registered_at FROM waitlist_entries WHERE registered_at IS NOT NULL',
  );
  expect(rows).toEqual([{ user_id: joined.id, registered_at: session.createdAt }]);
});
