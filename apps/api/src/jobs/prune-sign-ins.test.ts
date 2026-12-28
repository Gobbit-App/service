import { describe, expect, it, vi } from 'vitest';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import type { AuthDecisions } from '../services/auth.events';
import { createPruneSignIns } from './prune-sign-ins';

const NOW = new Date('2026-12-26T04:15:00.000Z');

describe('createPruneSignIns', () => {
  it('cuts links off at 3 days and sessions at 1, and records both counts', async () => {
    const { logger, lines, flush } = captureLogger();
    const links = { pruneExpired: vi.fn(async (_before: Date) => 2) };
    const sessions = { pruneEnded: vi.fn(async (_before: Date) => 1) };
    const prune = createPruneSignIns({
      links,
      sessions,
      now: () => NOW,
      decisions: decisionLogger<AuthDecisions>('worker', { parent: logger }),
    });

    expect(await prune('job-7')).toEqual({ linksDeleted: 2, sessionsDeleted: 1 });
    expect(links.pruneExpired).toHaveBeenCalledWith(new Date('2026-12-23T04:15:00.000Z'));
    expect(sessions.pruneEnded).toHaveBeenCalledWith(new Date('2026-12-25T04:15:00.000Z'));

    await flush();
    expect(expectDecision(lines, 'auth.prune', { outcome: 'pruned' })).toMatchObject({
      jobId: 'job-7',
      linksDeleted: 2,
      sessionsDeleted: 1,
      level: 'info',
    });
  });
});
