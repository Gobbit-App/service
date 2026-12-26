import { describe, expect, it, vi } from 'vitest';
import { ensureQueues } from './ensure-queues';
import { QUEUES } from './queues';
import { scheduleUsagePoll } from './usage-poll';

describe('scheduleUsagePoll (D566)', () => {
  it('schedules hourly and runs the poll once per job', async () => {
    let handler: ((jobs: { id: string }[]) => Promise<void>) | undefined;
    const boss = {
      schedule: vi.fn(async () => undefined),
      work: vi.fn(async (_n: string, _options: object, fn: typeof handler) => {
        handler = fn;
        return 'worker';
      }),
    };
    const poll = { run: vi.fn().mockResolvedValue(undefined) };

    await scheduleUsagePoll(boss as never, poll);

    expect(boss.schedule).toHaveBeenCalledWith('usage-poll', '0 * * * *');
    expect(boss.work).toHaveBeenCalledWith(
      'usage-poll',
      { pollingIntervalSeconds: 30 },
      expect.any(Function),
    );
    await handler?.([{ id: 'j1' }]);
    expect(poll.run).toHaveBeenCalledTimes(1);
    expect(poll.run).toHaveBeenCalledWith('j1');
  });

  it('uses a singleton queue so a restart does not run it twice', async () => {
    const boss = { getQueue: vi.fn(async () => null), createQueue: vi.fn(async () => undefined) };
    await ensureQueues(boss as never);
    expect(boss.createQueue).toHaveBeenCalledWith(QUEUES.usagePoll, { policy: 'singleton' });
  });
});
