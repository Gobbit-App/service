import type { SecondStepRequiredReason } from '@gobbit/shared';
import type { DecisionLevel } from '../lib/decision-event';

/** 072 plan "Accountability". */
export type SecondStepDecisions = {
  'auth.second_step': {
    outcome: 'passed' | 'refused' | 'unreadable';
    reason?:
      | 'wrong_code'
      | 'replayed'
      | 'app_paused'
      | 'recovery_unknown'
      | 'per_person'
      | 'no_prompt'
      | 'bad_passkey'
      | 'no_method'
      | 'session_ended';
  };
  'auth.second_step_change': {
    outcome:
      | 'app_added'
      | 'app_removed'
      | 'passkey_added'
      | 'passkey_removed'
      | 'codes_replaced'
      | 'turned_off'
      | 'devices_forgotten'
      | 'refused';
    reason?:
      | 'wrong_code'
      | 'no_setup'
      | 'per_person'
      | 'no_prompt'
      | 'bad_passkey'
      | 'too_many'
      | 'already_set_up'
      | 'asked'
      | 'signed_out_everywhere';
  };
  'auth.second_step_reset': { outcome: 'reset' | 'refused'; reason?: 'no_account' | 'no_method' };
  /**
   * `required` is recorded by `second-step-gate`, whoever threw the refusal; `lowered` (D721) by
   * `GET /decks/{id}`.
   */
  'auth.second_step_gate': { outcome: 'required' | 'lowered'; reason: SecondStepRequiredReason };
};

export const SECOND_STEP_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {
  'auth.second_step:refused': 'warn',
  'auth.second_step:unreadable': 'error',
  'auth.second_step_change:refused': 'warn',
  'auth.second_step_reset': 'warn',
};
