import type { DecisionLevel } from '../lib/decision-event';

/** 060 (plan Accountability table): a data export was served or refused by the hourly limit. */
export type ExportDecisions = {
  'me.export': {
    outcome: 'served' | 'limited';
    reason?: never;
    userId: string;
    cardCount?: number;
    bytes?: number;
  };
};

export const EXPORT_DECISION_LEVELS: Partial<Record<string, DecisionLevel>> = {};
