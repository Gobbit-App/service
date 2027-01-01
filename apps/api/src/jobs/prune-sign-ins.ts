import { MAGIC_LINK_RETENTION_DAYS, SESSION_RETENTION_DAYS } from '@gobbit/shared';
import type { MagicLinksRepo } from '../repositories/magic-links.repo';
import type { SecondStepRepo } from '../repositories/second-step.repo';
import type { SessionsRepo } from '../repositories/sessions.repo';
import { decisionLogger, type DecisionLogger } from '../lib/decision-event';
import { AUTH_DECISION_LEVELS, type AuthDecisions } from '../services/auth.events';

const DAY_MS = 86_400_000;

/** Daily delete of old sign-in links, ended sessions and expired devices; `auth.prune` counts each. */
export function createPruneSignIns(deps: {
  links: Pick<MagicLinksRepo, 'pruneExpired'>;
  sessions: Pick<SessionsRepo, 'pruneEnded'>;
  devices: Pick<SecondStepRepo, 'pruneExpiredDevices'>;
  now?: () => Date;
  decisions?: DecisionLogger<AuthDecisions>;
}) {
  const { links, sessions, devices, now = () => new Date() } = deps;
  const decisions =
    deps.decisions ?? decisionLogger<AuthDecisions>('worker', { levels: AUTH_DECISION_LEVELS });

  return async function pruneSignIns(
    jobId: string,
  ): Promise<{ linksDeleted: number; sessionsDeleted: number; devicesDeleted: number }> {
    const ago = (days: number) => new Date(now().getTime() - days * DAY_MS);
    const linksDeleted = await links.pruneExpired(ago(MAGIC_LINK_RETENTION_DAYS));
    const sessionsDeleted = await sessions.pruneEnded(ago(SESSION_RETENTION_DAYS));
    const devicesDeleted = await devices.pruneExpiredDevices(now());
    const counts = { linksDeleted, sessionsDeleted, devicesDeleted };
    decisions.record('auth.prune', { outcome: 'pruned', jobId, ...counts });
    return counts;
  };
}
