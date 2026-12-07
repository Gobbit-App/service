import { describe, expect, it, vi } from 'vitest';
import type { Db } from '@gobbit/db';
import { createUsageRepo } from './usage.repo.js';

function fakeDb(rows: unknown[][]) {
  const execute = vi.fn();
  for (const r of rows) execute.mockResolvedValueOnce({ rows: r });
  return { db: { execute } as unknown as Db, execute };
}

describe('usage repo queueStats', () => {
  it('maps rows and reports age only for created jobs', async () => {
    const { db } = fakeDb([
      [
        { name: 'a', state: 'created', count: 3, oldest_age: 12.5 },
        { name: 'a', state: 'active', count: 1, oldest_age: 40 },
      ],
    ]);
    const stats = await createUsageRepo(db).queueStats();
    expect(stats.depth).toEqual([
      { queue: 'a', state: 'created', count: 3 },
      { queue: 'a', state: 'active', count: 1 },
    ]);
    expect(stats.oldestAgeSeconds).toEqual([{ queue: 'a', seconds: 12.5 }]);
  });

  it('caches for 10 s, then queries again', async () => {
    const { db, execute } = fakeDb([[], []]);
    let t = 1000;
    const repo = createUsageRepo(db, () => t);
    await repo.queueStats();
    t += 9_999;
    await repo.queueStats();
    expect(execute).toHaveBeenCalledTimes(1);
    t += 1;
    await repo.queueStats();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failure', async () => {
    const execute = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ rows: [] });
    const repo = createUsageRepo({ execute } as unknown as Db, () => 0);
    await expect(repo.queueStats()).rejects.toThrow('down');
    await expect(repo.queueStats()).resolves.toEqual({ depth: [], oldestAgeSeconds: [] });
  });
});
