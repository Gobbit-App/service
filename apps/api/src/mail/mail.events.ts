import type { DecisionLevel } from '../lib/decision-event';
import type { MailKind } from './mailer';

/** D565: closed outcome/reason sets of the `mail.send` decision event (059 plan). */
export type MailDecisions = {
  'mail.send': {
    outcome: 'sent' | 'failed' | 'quota';
    reason: 'provider_error' | 'quota';
    kind: MailKind;
  };
};

export const MAIL_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'mail.send:failed': 'warn',
  'mail.send:quota': 'error',
};
