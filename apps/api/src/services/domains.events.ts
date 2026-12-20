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
};
