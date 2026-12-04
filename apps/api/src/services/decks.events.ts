import type { DecisionLevel } from '../lib/decision-event';

/** D480: closed outcome set of the welcome dismissal decision event (plan Accountability table). */
export const DECK_WELCOME_OUTCOMES = ['dismissed', 'already_dismissed', 'no_membership'] as const;

/** D501: settings changes; `changes` lists field names only (a deck name is content). */
export const DECK_UPDATE_REFUSALS = ['not_owner', 'personal_deck'] as const;

export type DeckDecisions = {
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
