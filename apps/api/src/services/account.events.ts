import type { DecisionLevel } from '../lib/decision-event';

export const ACCOUNT_DELETE_REFUSALS = [
  'platform_admin',
  'changed',
  'not_acknowledged',
  'co_owner_must_inherit',
] as const;

/** 060 (plan Accountability table): an account was closed, or the request was refused. */
export type AccountDecisions = {
  'account.delete': {
    outcome: 'closed' | 'refused';
    reason?: (typeof ACCOUNT_DELETE_REFUSALS)[number];
    userId: string;
    deletionId?: string;
    handedOver?: number;
    waiting?: number;
    removed?: number;
    devicesForgotten?: number;
  };
  /** D571: erasure of a closed account; `overdue` is the alert (a day past `erase_after`). */
  'account.erase': {
    outcome: 'erased' | 'failed' | 'overdue';
    reason?: string;
    deletionId: string;
    jobId?: string;
    decksRemoved?: number;
    decksWaiting?: number;
  };
  'account.reopen': {
    outcome: 'reopened' | 'refused';
    reason?: 'gone' | 'rate_limited';
    userId?: string;
    deletionId?: string;
    requestId: string;
  };
};

export const ACCOUNT_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'account.delete:refused': 'warn',
  'account.reopen:refused': 'warn',
  'account.erase:failed': 'error',
  'account.erase:overdue': 'error',
};
