import { describe, expect, it, vi } from 'vitest';
import { createEraseAccounts } from './erase-accounts';

const NOW = new Date('2026-12-09T04:30:00Z');
const R = { decksRemoved: 1, decksWaiting: 2 };

function setup(
  due: string[],
  overdue: string[],
  erase: (id: string) => Promise<false | { decksRemoved: number; decksWaiting: number }>,
  waitingDecks: { deckId: string; waitingSince: Date }[] = [],
) {
  const decisions = { record: vi.fn() };
  const deckDecisions = { record: vi.fn() };
  const run = createEraseAccounts({
    deletions: { listDue: async (at) => (at.getTime() === NOW.getTime() ? due : overdue) },
    account: { erase: vi.fn(erase) },
    decisions,
    waiting: {
      decks: { listWaitingWithMembers: async () => waitingDecks },
      decisions: deckDecisions,
    },
    now: () => NOW,
  });
  return { run, decisions, deckDecisions };
}

describe('createEraseAccounts (D571)', () => {
  it('records erased for each, skips a row undo won', async () => {
    const { run, decisions } = setup(['a', 'b'], [], async (id) => (id === 'a' ? R : false));
    expect(await run('j1')).toEqual({ erased: 1, failed: 0 });
    expect(decisions.record.mock.calls).toEqual([
      ['account.erase', { outcome: 'erased', deletionId: 'a', jobId: 'j1', ...R }],
    ]);
  });

  it('records failed and carries on with the next row', async () => {
    const { run, decisions } = setup(['a', 'b'], [], async (id) => {
      if (id === 'a') throw new TypeError('boom');
      return R;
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
      ...R,
    });
  });

  it('records overdue for a row a day past erase_after', async () => {
    const { run, decisions } = setup([], ['late'], async () => R);
    await run('j3');
    expect(decisions.record).toHaveBeenCalledWith('account.erase', {
      outcome: 'overdue',
      deletionId: 'late',
      jobId: 'j3',
    });
  });

  it('records a still event with waitingDays for every waiting deck (D577)', async () => {
    const { run, deckDecisions } = setup([], [], async () => R, [
      { deckId: 'd1', waitingSince: new Date('2026-12-01T04:30:00Z') },
      { deckId: 'd2', waitingSince: new Date('2026-12-09T00:00:00Z') },
    ]);
    await run('j4');
    expect(deckDecisions.record.mock.calls).toEqual([
      ['deck.owner_waiting', { outcome: 'still', deckId: 'd1', waitingDays: 8, jobId: 'j4' }],
      ['deck.owner_waiting', { outcome: 'still', deckId: 'd2', waitingDays: 0, jobId: 'j4' }],
    ]);
  });
});
