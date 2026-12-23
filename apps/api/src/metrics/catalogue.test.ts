import { beforeEach, describe, expect, it } from 'vitest';
import { QUEUES } from '../jobs/queues.js';
import {
  LIMITERS,
  MAIL_KINDS,
  QUEUE_NAMES,
  STATUS_CLASSES,
  USAGE_RESOURCES,
  labelOr,
} from './catalogue.js';
import { initMetrics } from './registry.js';

describe('labelOr', () => {
  let registry: ReturnType<typeof initMetrics>;
  beforeEach(() => {
    registry = initMetrics({ process: 'api' });
  });

  it('passes a value in the set without counting', async () => {
    expect(labelOr('limiter', LIMITERS, 'search')).toBe('search');
    expect(await registry.getSingleMetricAsString('gobbit_label_overflow_total')).not.toContain(
      'metric="limiter"',
    );
  });

  it('maps an unknown value to other and counts the overflow per metric', async () => {
    expect(labelOr('limiter', LIMITERS, 'ip-1.2.3.4')).toBe('other');
    expect(labelOr('limiter', LIMITERS, 'x')).toBe('other');
    expect(await registry.getSingleMetricAsString('gobbit_label_overflow_total')).toContain(
      'gobbit_label_overflow_total{metric="limiter"} 2',
    );
  });

  it('exposes the contract sets', () => {
    expect(QUEUE_NAMES).toEqual(Object.values(QUEUES));
    expect(MAIL_KINDS).toEqual(['sign_in', 'invite', 'waitlist', 'reminder', 'other']);
    expect(LIMITERS).toEqual(['public', 'search', 'invite', 'landing', 'waitlist', 'report']);
    expect(STATUS_CLASSES).toEqual(['2xx', '3xx', '4xx', '5xx']);
    expect(USAGE_RESOURCES).toContain('mail_day');
    expect(USAGE_RESOURCES).toHaveLength(8);
  });
});
