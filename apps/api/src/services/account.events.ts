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
  };
};

export const ACCOUNT_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'account.delete:refused': 'warn',
};
