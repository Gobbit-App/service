import { describe, expect, it } from 'vitest';
import { countOverflow, getMetrics, initMetrics } from './registry.js';

describe('metrics registry', () => {
  it('exposes build info with commit and process, unknown when unset', async () => {
    const r = initMetrics({ process: 'worker' });
    expect(getMetrics()?.registry).toBe(r);
    expect(await r.metrics()).toContain('gobbit_build_info{commit="unknown",process="worker"} 1');
    const r2 = initMetrics({ process: 'api', commit: 'abc123' });
    expect(await r2.metrics()).toContain('gobbit_build_info{commit="abc123",process="api"} 1');
  });

  it('counts label overflow', async () => {
    const r = initMetrics({ process: 'api' });
    expect(await r.metrics()).toContain('# TYPE gobbit_label_overflow_total counter');
    countOverflow('gobbit_decisions_total');
    expect(await r.metrics()).toContain(
      'gobbit_label_overflow_total{metric="gobbit_decisions_total"} 1',
    );
  });
});
