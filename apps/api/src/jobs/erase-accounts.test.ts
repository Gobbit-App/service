import { describe, expect, it, vi } from 'vitest';
import { createEraseAccounts } from './erase-accounts';

const NOW = new Date('2026-12-09T04:30:00Z');

function setup(due: string[], overdue: string[], erase: (id: string) => Promise<boolean>) {
  const decisions = { record: vi.fn() };
  const run = createEraseAccounts({
    deletions: { listDue: async (at) => (at.getTime() === NOW.getTime() ? due : overdue) },
    account: { erase: vi.fn(erase) },
    decisions,
    now: () => NOW,
  });
  return { run, decisions };
}

describe('createEraseAccounts (D571)', () => {
  it('records erased for each, skips a row undo won', async () => {
    const { run, decisions } = setup(['a', 'b'], [], async (id) => id === 'a');
    expect(await run('j1')).toEqual({ erased: 1, failed: 0 });
    expect(decisions.record.mock.calls).toEqual([
      ['account.erase', { outcome: 'erased', deletionId: 'a', jobId: 'j1' }],
    ]);
  });

  it('records failed and carries on with the next row', async () => {
    const { run, decisions } = setup(['a', 'b'], [], async (id) => {
      if (id === 'a') throw new TypeError('boom');
      return true;
    });
    expect(await run('j2')).toEqual({ erased: 1, failed: 1 });
    expect(decisions.record).toHaveBeenCalledWith('account.erase', {
      outcome: 'failed',
      reason: 'TypeError',
      deletionId: 'a',
      jobId: 'j2',
    });
    expect(decisions.record).toHaveBeenCalledWith('account.erase', {
      outcome: 'erased',
      deletionId: 'b',
      jobId: 'j2',
    });
  });

  it('records overdue for a row a day past erase_after', async () => {
    const { run, decisions } = setup([], ['late'], async () => true);
    await run('j3');
    expect(decisions.record).toHaveBeenCalledWith('account.erase', {
      outcome: 'overdue',
      deletionId: 'late',
      jobId: 'j3',
    });
  });
});
