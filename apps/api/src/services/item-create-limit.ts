import { can } from '@gobbit/shared/authz';
import type { MemberRole } from '@gobbit/shared';
import type { DeckRow } from '@gobbit/db';
import type { Env } from '../env';
import { rateLimited } from '../errors/http-errors';
import { createAnonRateLimiter } from '../lib/anon-rate-limiter';
import type { DecisionLogger } from '../lib/decision-event';
import { MINUTE_MS, rateKeys } from '../lib/rate-window';
import type { RateLimitDecisions } from '../middleware/rate-limit-refused';
import type { Actor, CurrentUser } from '../types';
import type { RateLimitService } from './rate-limit.service';

/**
 * Cards one person may create per minute (in memory) and per hour (Postgres), across all decks.
 * Platform admins, and owners and maintainers of a communal deck, get the admin limits. There is
 * one count per person: the tier only picks the limit, so the two never add up.
 */
export function createItemCreateLimit(deps: {
  env: Pick<
    Env,
    | 'ITEM_CREATE_PER_USER_PER_MINUTE'
    | 'ITEM_CREATE_PER_ADMIN_PER_MINUTE'
    | 'ITEM_CREATE_PER_USER_PER_HOUR'
    | 'ITEM_CREATE_PER_ADMIN_PER_HOUR'
  >;
  rateLimits: Pick<RateLimitService, 'check'>;
  isPlatformAdmin: (user: CurrentUser) => boolean;
  decisions: DecisionLogger<RateLimitDecisions>;
  now: () => Date;
}) {
  const { env, rateLimits, isPlatformAdmin, decisions, now } = deps;
  const burst = createAnonRateLimiter({
    limit: env.ITEM_CREATE_PER_USER_PER_MINUTE,
    windowMs: MINUTE_MS,
  });

  /** Call right before the insert: counts one card; throws `429` with `Retry-After` over either limit. */
  return async function enforce(
    actor: Actor,
    deck: Pick<DeckRow, 'id' | 'kind'>,
    role: MemberRole,
  ): Promise<void> {
    const admin =
      isPlatformAdmin(actor.user) || (deck.kind === 'communal' && can(role, 'item.publish'));
    const perMinute = admin
      ? env.ITEM_CREATE_PER_ADMIN_PER_MINUTE
      : env.ITEM_CREATE_PER_USER_PER_MINUTE;
    const perHour = admin ? env.ITEM_CREATE_PER_ADMIN_PER_HOUR : env.ITEM_CREATE_PER_USER_PER_HOUR;

    const refuse = (bucket: string, retryAfterSec: number) => {
      decisions.record('rate_limit.refused', {
        outcome: 'refused',
        reason: 'per_user',
        bucket,
        actorId: actor.user.id,
        deckId: deck.id,
        admin,
        retryAfterSec,
        requestId: actor.requestId ?? 'internal',
      });
      return rateLimited(retryAfterSec);
    };

    const minute = burst.hit(actor.user.id, now(), perMinute);
    if (!minute.allowed) throw refuse('item_create_minute', minute.retryAfterSeconds);
    const hour = await rateLimits.check(rateKeys.itemCreateUser(actor.user.id), perHour);
    if (!hour.allowed) throw refuse('item_create_hour', hour.retryAfterSeconds);
  };
}

export type ItemCreateLimit = ReturnType<typeof createItemCreateLimit>;
