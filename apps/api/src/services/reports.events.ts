import type { DecisionLevel } from '../lib/decision-event';

/** D642: closed outcome/reason sets of the report decision events (plan Accountability table). */
export type ReportDecisions = {
  /** Visitor submits add `channel: 'visitor'`; the card's report reason goes in `reportReason`. */
  'report.submit':
    | { outcome: 'accepted'; reason?: 'new' | 'updated' }
    | {
        outcome: 'refused';
        reason: 'daily_limit' | 'per_ip' | 'deck_ceiling' | 'not_found' | 'invalid';
      }
    | { outcome: 'dropped'; reason: 'honeypot' };
  'report.withdraw': { outcome: 'accepted'; reason?: never };
  'report.close':
    | { outcome: 'fixed' | 'dismissed' | 'card_removed'; reason?: never }
    | { outcome: 'refused'; reason: 'no_open_reports' | 'forbidden' };
  'report.notice':
    | { outcome: 'created'; reason?: never }
    | { outcome: 'skipped'; reason: 'visitor' | 'former_member' | 'no_access' };
};

export const REPORT_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'report.submit:refused:daily_limit': 'warn',
  'report.submit:refused:per_ip': 'warn',
  'report.submit:refused:deck_ceiling': 'warn',
};
