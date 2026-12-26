import { MAGIC_LINK_RETENTION_DAYS, SESSION_RETENTION_DAYS } from '@gobbit/shared';
import type { MagicLinksRepo } from '../repositories/magic-links.repo';
import type { SessionsRepo } from '../repositories/sessions.repo';
import { decisionLogger, type DecisionLogger } from '../lib/decision-event';
import { AUTH_DECISION_LEVELS, type AuthDecisions } from '../services/auth.events';

const DAY_MS = 86_400_000;

/** Daily delete of old sign-in links and ended sessions; records `auth.prune` with both counts. */
export function createPruneSignIns(deps: {
  links: Pick<MagicLinksRepo, 'pruneExpired'>;
  sessions: Pick<SessionsRepo, 'pruneEnded'>;
  now?: () => Date;
  decisions?: DecisionLogger<AuthDecisions>;
}) {
  const { links, sessions, now = () => new Date() } = deps;
  const decisions =
    deps.decisions ?? decisionLogger<AuthDecisions>('worker', { levels: AUTH_DECISION_LEVELS });

  return async function pruneSignIns(
    jobId: string,
  ): Promise<{ linksDeleted: number; sessionsDeleted: number }> {
    const ago = (days: number) => new Date(now().getTime() - days * DAY_MS);
    const linksDeleted = await links.pruneExpired(ago(MAGIC_LINK_RETENTION_DAYS));
    const sessionsDeleted = await sessions.pruneEnded(ago(SESSION_RETENTION_DAYS));
    const counts = { linksDeleted, sessionsDeleted };
    decisions.record('auth.prune', { outcome: 'pruned', jobId, ...counts });
    return counts;
  };
}
