import { Registry } from 'prom-client';
import { describe, expect, it, vi } from 'vitest';
import { QUEUES } from '../jobs/queues.js';
import { registerQueueGauges } from './job-metrics.js';

describe('registerQueueGauges', () => {
  it('exposes depth and oldest age, 0 for empty queues, and keeps values when stats fail', async () => {
    const registry = new Registry();
    const queueStats = vi
      .fn()
      .mockResolvedValueOnce({
        depth: [{ queue: QUEUES.ingest, state: 'created', count: 3 }],
        oldestAgeSeconds: [{ queue: QUEUES.ingest, seconds: 12.5 }],
      })
      .mockRejectedValueOnce(new Error('db down'));
    registerQueueGauges(registry, { queueStats });

    const out = await registry.metrics();
    expect(out).toContain(`gobbit_queue_depth{queue="${QUEUES.ingest}",state="created"} 3`);
    expect(out).toContain(`gobbit_queue_oldest_age_seconds{queue="${QUEUES.ingest}"} 12.5`);
    expect(out).toContain(`gobbit_queue_oldest_age_seconds{queue="${QUEUES.embedSweep}"} 0`);
    expect(queueStats).toHaveBeenCalledTimes(1);

    expect(await registry.metrics()).toContain(
      `gobbit_queue_depth{queue="${QUEUES.ingest}",state="created"} 3`,
    );
  });
});
