import { beforeEach, describe, expect, it } from 'vitest';
import { mailSends } from '@gobbit/db';
import { withTestDb } from '@gobbit/db/test';
import {
  createMailSendsRepo,
  startOfUtcDay,
  startOfUtcMonth,
} from '../src/repositories/mail-sends.repo';

const DAY = 86_400_000;

describe('mail sends repository (059)', () => {
  const t = withTestDb();
  beforeEach(async () => {
    await t.db.delete(mailSends);
  });
  const repo = () => createMailSendsRepo(t.db);
  const row = (kind: string, outcome: string, at: string | Date) => ({
    kind,
    outcome,
    createdAt: new Date(at),
  });
  const counts = async (since: Date) =>
    Object.fromEntries((await repo().countSentSince(since)).map((r) => [r.kind, r.count]));

  it('computes UTC day and month starts', () => {
    const edge = new Date('2026-12-31T23:59:59Z');
    expect(startOfUtcDay(edge).toISOString()).toBe('2026-12-31T00:00:00.000Z');
    expect(startOfUtcMonth(edge).toISOString()).toBe('2026-12-01T00:00:00.000Z');
    const next = new Date('2027-01-01T00:00:00Z');
    expect(startOfUtcDay(next).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(startOfUtcMonth(next).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('counts sent rows by kind from the UTC day and month boundaries', async () => {
    await t.db
      .insert(mailSends)
      .values([
        row('sign_in', 'sent', '2026-12-31T23:59:59Z'),
        row('sign_in', 'sent', '2027-01-01T00:00:00Z'),
        row('invite', 'sent', '2027-01-01T00:00:01Z'),
        row('invite', 'sent', '2027-01-01T12:00:00Z'),
        row('reminder', 'sent', '2026-12-15T10:00:00Z'),
        row('waitlist', 'sent', '2026-11-30T23:59:59Z'),
      ]);
    const now = new Date('2027-01-01T13:00:00Z');
    expect(await counts(startOfUtcDay(now))).toEqual({ sign_in: 1, invite: 2 });
    expect(await counts(startOfUtcMonth(now))).toEqual({ sign_in: 1, invite: 2 });
    expect(await counts(startOfUtcMonth(new Date('2026-12-31T23:59:59Z')))).toEqual({
      sign_in: 2,
      invite: 2,
      reminder: 1,
    });
  });

  it('insert records a row and failed or quota rows are not counted as sent', async () => {
    const now = new Date();
    await repo().insert({ kind: 'sign_in', outcome: 'sent' });
    await repo().insert({ kind: 'sign_in', outcome: 'failed' });
    await repo().insert({ kind: 'invite', outcome: 'quota' });
    expect(await counts(new Date(now.getTime() - DAY))).toEqual({ sign_in: 1 });
  });

  it('prunes rows older than the cutoff and returns how many it deleted', async () => {
    const now = new Date('2027-01-01T00:00:00Z');
    await t.db
      .insert(mailSends)
      .values([
        row('sign_in', 'sent', new Date(now.getTime() - 63 * DAY)),
        row('invite', 'failed', new Date(now.getTime() - 100 * DAY)),
        row('sign_in', 'sent', new Date(now.getTime() - 61 * DAY)),
      ]);
    expect(await repo().pruneOlderThan(new Date(now.getTime() - 62 * DAY))).toBe(2);
    expect(await t.db.select().from(mailSends)).toHaveLength(1);
  });
});
