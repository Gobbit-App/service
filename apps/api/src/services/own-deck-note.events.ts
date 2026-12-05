import type { DecisionLevel } from '../lib/decision-event';

/** D541: closed outcome set of the own-deck note decision event (plan Accountability table). */
export const OWN_DECK_NOTE_OUTCOMES = ['opened', 'dismissed', 'already_done'] as const;

export type OwnDeckNoteDecisions = {
  'me.own_deck_note': { outcome: (typeof OWN_DECK_NOTE_OUTCOMES)[number] };
};

export const OWN_DECK_NOTE_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {};
