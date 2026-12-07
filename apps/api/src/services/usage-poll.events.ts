import type { DecisionLevel } from '../lib/decision-event';

/** D566/D567: closed outcome/reason sets of the usage poll decision events (059 plan). */
export type UsagePollDecisions = {
  'usage_poll.vendor': {
    outcome: 'ok' | 'failed' | 'timeout' | 'not_configured';
    reason: `http_${number}` | 'network' | 'parse' | 'db';
  };
  'usage_poll.run': {
    outcome: 'ok' | 'partial' | 'failed';
    reason: 'db';
  };
};

export const USAGE_POLL_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'usage_poll.vendor:failed': 'warn',
  'usage_poll.vendor:timeout': 'warn',
  'usage_poll.run:partial': 'warn',
  'usage_poll.run:failed': 'error',
};
