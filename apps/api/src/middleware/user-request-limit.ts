import type { MiddlewareHandler } from 'hono';
import { rateLimited } from '../errors/http-errors';
import type { AnonRateLimiter } from '../lib/anon-rate-limiter';
import type { DecisionLogger } from '../lib/decision-event';
import type { AppEnv } from '../types';
import type { RateLimitDecisions } from './rate-limit-refused';

const READ_METHODS = new Set(['GET', 'HEAD']);
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Not counted: sign-in and sign-out, and the two lookups sent while typing (their own hourly
 * limits), which would otherwise use up the budget of a Save.
 */
const EXEMPT = /^\/(auth\/.*|me\/username\/check|members\/lookup)$/;
const CARD_CREATE = /^\/decks\/[^/]+\/items$/;

/**
 * Requests per signed-in person per minute, reads and writes apart, in memory; runs before the
 * route. A card create that succeeds gives its slot back (it has limits of
 * its own), so only failed attempts count here.
 */
export function userRequestLimit(opts: {
  reads: AnonRateLimiter;
  writes: AnonRateLimiter;
  now: () => Date;
  decisions: DecisionLogger<RateLimitDecisions>;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user');
    const { method, path } = c.req;
    const isRead = READ_METHODS.has(method);
    if (!user || EXEMPT.test(path) || !(isRead || WRITE_METHODS.has(method))) return next();

    const { allowed, retryAfterSeconds, release } = (isRead ? opts.reads : opts.writes).hit(
      user.id,
      opts.now(),
    );
    if (!allowed) {
      opts.decisions.record('rate_limit.refused', {
        outcome: 'refused',
        reason: 'per_user',
        bucket: isRead ? 'user_read' : 'user_write',
        path,
        actorId: user.id,
        retryAfterSec: retryAfterSeconds,
        requestId: c.get('requestId'),
      });
      throw rateLimited(retryAfterSeconds);
    }
    await next();
    if (method === 'POST' && c.res.status === 201 && CARD_CREATE.test(path)) release();
  };
}
