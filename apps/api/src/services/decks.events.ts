import type { DecisionLevel } from '../lib/decision-event';

/** D480: closed outcome set of the welcome dismissal decision event (plan Accountability table). */
export const DECK_WELCOME_OUTCOMES = ['dismissed', 'already_dismissed', 'no_membership'] as const;

/** D501: settings changes; `changes` lists field names only (a deck name is content). */
export const DECK_UPDATE_REFUSALS = ['not_owner', 'personal_deck'] as const;

/** D576: why a deck's owner changed (the `deck_owner_changes.reason` values except `waiting`). */
export const DECK_OWNER_CHANGE_REASONS = [
  'owner',
  'deletion_default',
  'deletion_choice',
  'admin',
] as const;

/** D576: why `PUT /decks/{id}/owner` refused. */
export const DECK_OWNER_REFUSALS = [
  'not_account_owner',
  'personal_deck',
  'not_member',
  'self',
  'not_waiting',
] as const;

export type DeckDecisions = {
  'deck.create': { outcome: 'refused'; reason: 'not_platform_admin'; actorId: string };
  'deck.owner_change': {
    outcome: 'changed' | 'refused';
    reason: (typeof DECK_OWNER_CHANGE_REASONS)[number] | (typeof DECK_OWNER_REFUSALS)[number];
    deckId: string;
    userId?: string;
    deletionId?: string;
    actorId?: string;
    requestId?: string;
  };
  'admin.deck_delete': {
    outcome: 'deleted' | 'refused';
    reason?: 'not_waiting';
    deckId: string;
    actorId: string;
    requestId?: string;
  };
  'deck.owner_waiting': {
    outcome: 'started' | 'still';
    deckId: string;
    waitingDays?: number;
    jobId?: string;
    requestId?: string;
  };
  'deck.survey_visitors': {
    outcome: 'changed' | 'refused';
    reason?: 'not_owner' | 'not_communal';
    from?: boolean;
    enabled?: boolean;
  };
  'deck.update': {
    outcome: 'updated' | 'refused';
    reason?: (typeof DECK_UPDATE_REFUSALS)[number];
  };
  'deck.welcome_dismiss': { outcome: (typeof DECK_WELCOME_OUTCOMES)[number] };
};

export const DECK_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {};
