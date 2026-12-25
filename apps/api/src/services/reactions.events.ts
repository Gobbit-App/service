import type { ReactionKind } from '@gobbit/shared/reactions';

/** Closed outcome/reason set of the reaction decision event (plan Accountability table). */
export type ReactionDecisions = {
  'reaction.set':
    | { outcome: 'accepted'; reason: 'added' | 'removed' }
    | { outcome: 'refused'; reason: 'not_found' };
};

/** Logged beside `requestId`; `deckId` is added on accepted only. */
export type ReactionSubjects = { actorId: string; itemId: string; kind: ReactionKind };
