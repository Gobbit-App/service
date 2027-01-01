import type { DecisionLevel } from '../lib/decision-event';

/** D241: closed outcome/reason sets of the registration gate's decision events (029 plan). */
export const MAGIC_LINK_OUTCOMES = ['sent', 'waitlisted', 'refused', 'dropped'] as const;
export const MAGIC_LINK_REASONS = ['per_email', 'per_ip', 'account_closed', 'wrong_host'] as const;
export const CALLBACK_OUTCOMES = ['signed_in', 'failed'] as const;
export const CALLBACK_REASONS = [
  'invalid',
  'used',
  'expired',
  'onboarding',
  'closed',
  'invite_gone',
  'replaced',
  'wrong_host',
  'not_member',
] as const;
export const REGISTER_OUTCOMES = ['created', 'existing', 'refused'] as const;

export const GOOGLE_START_OUTCOMES = ['started', 'refused'] as const;
export const GOOGLE_START_REASONS = ['per_ip', 'off', 'provider_error'] as const;
export const GOOGLE_CALLBACK_OUTCOMES = [
  'signed_in',
  'registered',
  'waitlisted',
  'failed',
] as const;
export const GOOGLE_CALLBACK_REASONS = [
  'cancelled',
  'denied',
  'state_mismatch',
  'replayed',
  'provider_error',
  'claims_invalid',
  'unverified',
  'closed',
  'onboarding',
  'identity_conflict',
  'per_ip',
  'off',
  'invalid_query',
] as const;
export const GOOGLE_IDENTITY_RESULTS = ['linked', 'matched', 'mismatch'] as const;

export const PASSWORD_SET_OUTCOMES = ['set', 'failed'] as const;
export const PASSWORD_SET_REASONS = [
  'invalid',
  'wrong_kind',
  'address_mismatch',
  'used',
  'expired',
  'closed',
  'invite_gone',
  'onboarding',
  'per_ip',
] as const;
export const PASSWORD_SIGN_IN_OUTCOMES = ['signed_in', 'refused'] as const;
export const PASSWORD_SIGN_IN_REASONS = [
  'unknown',
  'no_password',
  'wrong_password',
  'closed',
  'changed',
  'per_identifier',
  'per_ip',
] as const;

export type HandoffRefusal =
  'used' | 'expired' | 'invalid' | 'wrong_host' | 'not_member' | 'no_domain';

export type CallbackFailureReason = (typeof CALLBACK_REASONS)[number];

export type AuthDecisions = {
  'auth.magic_link': {
    outcome: (typeof MAGIC_LINK_OUTCOMES)[number];
    reason: (typeof MAGIC_LINK_REASONS)[number];
    via: 'invite_link' | 'deck_invite';
    linkId: string;
    intent: 'password';
  };
  'auth.callback': { outcome: (typeof CALLBACK_OUTCOMES)[number]; reason: CallbackFailureReason };
  'auth.password_set': {
    outcome: (typeof PASSWORD_SET_OUTCOMES)[number];
    reason: (typeof PASSWORD_SET_REASONS)[number];
    ipHash: string;
    userId: string;
    created: boolean;
    replaced: boolean;
    sessionsRevoked: number;
    devicesForgotten: number;
  };
  'auth.password_sign_in': {
    outcome: (typeof PASSWORD_SIGN_IN_OUTCOMES)[number];
    reason: (typeof PASSWORD_SIGN_IN_REASONS)[number];
    ipHash: string;
    identifierHash: string;
    by: 'email' | 'username';
    userId: string;
  };
  'auth.handoff': {
    outcome: 'issued' | 'accepted' | 'refused';
    reason: HandoffRefusal;
    userId: string;
    domainId: string;
  };
  'auth.google_start': {
    outcome: (typeof GOOGLE_START_OUTCOMES)[number];
    reason: (typeof GOOGLE_START_REASONS)[number];
    ipHash: string;
    surface: 'sign_in' | 'invite';
    linkId: string;
  };
  'auth.google_callback': {
    outcome: (typeof GOOGLE_CALLBACK_OUTCOMES)[number];
    reason: (typeof GOOGLE_CALLBACK_REASONS)[number];
    ipHash: string;
    userId: string;
    created: boolean;
    via: string;
    identity: (typeof GOOGLE_IDENTITY_RESULTS)[number];
  };
  'users.register': {
    outcome: (typeof REGISTER_OUTCOMES)[number];
    reason: 'registration_closed' | 'account_closed';
    method?: 'mail' | 'google';
  };
  'waitlist.registered': {
    outcome: 'removed' | 'registered' | 'refused';
    entryId: string;
    userId: string;
    via: string;
    reason: 'expired' | 'removed' | 'inviter_gone';
    method?: 'mail' | 'google';
  };
  'registration.mode': { outcome: 'configured' };
  'auth.prune': { outcome: 'pruned' };
};

export const AUTH_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'auth.magic_link:refused': 'warn',
  'auth.callback:failed': 'warn',
  'auth.handoff:refused': 'warn',
  'auth.password_set:failed': 'warn',
  'auth.password_sign_in:refused': 'warn',
  'auth.google_start:refused': 'warn',
  'auth.google_callback:failed': 'warn',
};
