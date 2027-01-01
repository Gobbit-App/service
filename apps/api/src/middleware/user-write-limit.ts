import type { MiddlewareHandler } from 'hono';
import { rateLimited } from '../errors/http-errors';
import type { AnonRateLimiter } from '../lib/anon-rate-limiter';
import type { DecisionLogger } from '../lib/decision-event';
import type { AppEnv } from '../types';
import type { RateLimitDecisions } from './rate-limit-refused';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Not counted: card creates (their own limit), sign-in and sign-out, and the two lookups sent
 * while typing (their own hourly limits), which would otherwise use up the budget of a Save.
 */
const EXEMPT = /^\/(auth\/.*|decks\/[^/]+\/items|me\/username\/check|members\/lookup)$/;

/** Writes per signed-in person per minute, in memory; runs before any route touches the database. */
export function userWriteLimit(opts: {
  limiter: AnonRateLimiter;
  now: () => Date;
  decisions: DecisionLogger<RateLimitDecisions>;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (user && WRITE_METHODS.has(c.req.method) && !EXEMPT.test(c.req.path)) {
      const { allowed, retryAfterSeconds } = opts.limiter.hit(user.id, opts.now());
      if (!allowed) {
        opts.decisions.record('rate_limit.refused', {
          outcome: 'refused',
          reason: 'per_user',
          bucket: 'user_write',
          path: c.req.path,
          actorId: user.id,
          retryAfterSec: retryAfterSeconds,
          requestId: c.get('requestId'),
        });
        throw rateLimited(retryAfterSeconds);
      }
    }
    await next();
  };
}
