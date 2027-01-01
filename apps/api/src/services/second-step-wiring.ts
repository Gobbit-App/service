import type { Db } from '@gobbit/db';
import type { PlatformAdmins } from '../access/platform-admin';
import type { Env } from '../env';
import { decisionLogger } from '../lib/decision-event';
import type { Logger } from '../lib/logger';
import type { Mailer } from '../mail/mailer';
import { createIngestTokensRepo } from '../repositories/ingest-tokens.repo';
import { createMagicLinksRepo } from '../repositories/magic-links.repo';
import { createPushSubscriptionsRepo } from '../repositories/push-subscriptions.repo';
import { createSecondStepRepo } from '../repositories/second-step.repo';
import { createSessionsRepo } from '../repositories/sessions.repo';
import { createUsersRepo, lockAddress } from '../repositories/users.repo';
import { createPasskeys } from '../second-step/passkeys';
import { SECOND_STEP_DECISION_LEVELS, type SecondStepDecisions } from './second-step.events';
import { createSecondStepService } from './second-step.service';
import type { RateLimitService } from './rate-limit.service';

/** 072: the second-step service over the database. */
export function buildSecondStepService(deps: {
  db: Db;
  env: Env;
  mailer: Mailer;
  rateLimits: RateLimitService;
  platformAdmins: PlatformAdmins;
  logger: Logger;
  now: () => Date;
}) {
  const { db, env, mailer, rateLimits, platformAdmins, logger, now } = deps;
  return createSecondStepService({
    env,
    now,
    mailer,
    rateLimits,
    platformAdmins,
    passkeys: createPasskeys({ appUrl: env.APP_URL ?? env.API_URL }),
    usernameOf: (userId) => createSecondStepRepo(db).findUsername(userId),
    transaction: (email, fn) =>
      db.transaction(async (tx) => {
        await lockAddress(tx, email);
        return fn({
          repo: createSecondStepRepo(tx),
          markSessionPassed: (sessionId, at) =>
            createSessionsRepo(tx).markSecondStep(sessionId, at),
          markSessionRemembered: (sessionId, at) =>
            createSessionsRepo(tx).markSecondStepIfNone(sessionId, at),
          sessionPassedAt: async (sessionId) =>
            (await createSessionsRepo(tx).findSecondStepAt(sessionId)) ?? null,
          findUserId: async () => (await createUsersRepo(tx).findByEmail(email))?.id ?? null,
          endSessions: (userId, at) => createSessionsRepo(tx).revokeAllForUser(userId, at),
          deletePushSubscriptions: (userId) =>
            createPushSubscriptionsRepo(tx).removeAllForUser(userId),
          async endConfirmations(userId, at) {
            await createSessionsRepo(tx).clearSecondStep(userId);
            await createIngestTokensRepo(tx).clearSecondStep(userId);
            await createMagicLinksRepo(tx).voidHandoffs(email, at);
          },
        });
      }),
    decisions: decisionLogger<SecondStepDecisions>('second-step', {
      parent: logger,
      levels: SECOND_STEP_DECISION_LEVELS,
    }),
  });
}
