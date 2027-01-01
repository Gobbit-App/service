import type { assignRefusals } from '@gobbit/shared/deck-domain';
import type { DecisionLevel } from '../lib/decision-event';

export type DomainDecisions = {
  'domain.assign': {
    outcome: 'assigned' | 'refused';
    reason?: (typeof assignRefusals)[number];
    deckId?: string;
    domainId?: string;
    actorId?: string;
  };
  'domain.check': {
    outcome: 'changed' | 'unchanged' | 'error';
    reason?: 'provider_error' | 'not_found' | 'not_configured';
    domainId: string;
    fromStatus?: string;
    toStatus?: string;
  };
  'domain.restore': {
    outcome: 'accepted' | 'refused';
    reason?: 'not_ready' | 'not_failed' | 'provider_error';
    domainId: string;
    actorId: string;
    fromStatus?: string;
    toStatus?: string;
  };
  'domain.sessions_ended': {
    outcome: 'ended';
    reason: 'failed' | 'removed' | 'deck_deleted';
    domainId: string;
    deckId: string;
    sessionsEnded: number;
    devicesForgotten: number;
    linksExpired: number;
    inviteLinksRevoked: number;
  };
  'domain.sweep': {
    outcome: 'deleted' | 'skipped';
    reason?: 'unknown_provider_id' | 'in_use' | 'provider_error';
    providerId: string;
  };
};

export const DOMAIN_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'domain.check:error': 'warn',
  'domain.check:changed:failed': 'warn',
  'domain.restore:refused': 'warn',
  'domain.sessions_ended': 'warn',
};

/** D598/D599: a session refused for the host or route class it was used on. */
export type SessionScopeDecisions = {
  'session.scope': {
    outcome: 'refused';
    reason: 'account_action' | 'other_deck' | 'wrong_host' | 'deck_on_domain';
    userId?: string;
    sessionId?: string;
    domainId?: string | null;
    route?: string;
  };
};
