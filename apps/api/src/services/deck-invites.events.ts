import type { DecisionLevel } from '../lib/decision-event';

/** D503-D533: closed outcome/reason sets of the deck-invite decision events (055 plan). */
export type DeckInviteDecisions = {
  'deck_invite.send': {
    outcome: 'sent' | 'resent' | 'refused';
    reason: 'address' | 'account' | 'already_member' | 'own_address' | 'personal_deck';
  };
  'deck_invite.cancel': { outcome: 'cancelled' };
  'deck_invite.open': {
    outcome: 'accepted' | 'refused';
    reason: 'expired' | 'replaced' | 'cancelled' | 'deck_gone' | 'inviter_gone';
  };
  'deck_invite.convert': {
    outcome: 'converted' | 'skipped';
    reason: 'already_member' | 'deck_gone';
  };
};

export const DECK_INVITE_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'deck_invite.open:refused': 'warn',
};
