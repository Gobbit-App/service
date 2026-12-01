import type { DecisionLevel, DecisionLogger } from '../lib/decision-event';

/** 056 (plan Accountability table): decisions about survey writes. */
export type SurveyDecisions = {
  /** A survey write refused by a role, a lock, a deadline rule or a merge. */
  'survey.write': {
    outcome: 'refused';
    reason:
      | 'role'
      | 'personal_deck'
      | 'locked_field'
      | 'deadline_past'
      | 'deadline_too_far'
      | 'deadline_required'
      | 'merge';
  };
  /** Results opened to readers before the deadline (resultsOpen false to true). */
  'survey.reveal': { outcome: 'accepted'; reason?: never };
  /** A reader's answer, accepted or refused (the DB clock decides `closed`). */
  'survey.response':
    | { outcome: 'accepted'; reason?: never }
    | {
        outcome: 'refused';
        reason: 'closed' | 'already_answered' | 'not_published' | 'username_required' | 'invalid';
      };
};

export type SurveyWriteReason = SurveyDecisions['survey.write']['reason'];

export const SURVEY_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'survey.write:refused:role': 'warn',
};

/** ADR-060: ids only; internal callers have no request id. */
export function logSurveyRefusal(
  decisions: DecisionLogger<SurveyDecisions>,
  reason: SurveyWriteReason,
  who: { requestId?: string; userId: string; deckId: string; itemId?: string | null },
): void {
  decisions.record('survey.write', {
    outcome: 'refused',
    reason,
    requestId: who.requestId ?? 'internal',
    userId: who.userId,
    deckId: who.deckId,
    itemId: who.itemId ?? null,
  });
}

export type SurveyResponseRefusal = Extract<
  SurveyDecisions['survey.response'],
  { outcome: 'refused' }
>['reason'];
