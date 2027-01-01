import type { MiddlewareHandler } from 'hono';
import { SECOND_STEP_REQUIRED_PROBLEM, type SecondStepRequiredReason } from '@gobbit/shared';
import type { AppEnv } from '../types';
import type { DecisionLogger } from '../lib/decision-event';
import type { SecondStepDecisions } from '../services/second-step.events';
import { HttpError, secondStepRequired } from '../errors/http-errors';
import { routeClassOf, type RouteClass } from '../access/route-scope';

/** D720: the only routes a pending session keeps. */
export const PENDING_ROUTES = new Set([
  'POST /auth/logout',
  'GET /auth/second-step',
  'POST /auth/second-step',
  'POST /auth/second-step/passkey-options',
  'POST /auth/second-step/passkey',
]);

const SIGNED_OUT: (RouteClass | undefined)[] = ['anon', 'auth', 'main-only'];

/**
 * D720: a pending session is ignored on sign-in and anonymous routes, kept on `PENDING_ROUTES` and
 * refused everywhere else, unclassified routes included. Also the one place every
 * `second-step-required` refusal is recorded, those thrown further down too.
 */
export function secondStepGate(
  decisions: DecisionLogger<SecondStepDecisions>,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const auth = c.get('auth');
    if (!auth) return next();
    const matched = c.req.matchedRoutes.find((r) => r.method !== 'ALL');
    const record = (reason: SecondStepRequiredReason) =>
      decisions.record('auth.second_step_gate', {
        outcome: 'required',
        reason,
        requestId: c.get('requestId'),
        userId: auth.user.id,
        sessionId: auth.session.id,
        route: matched?.path,
      });

    if (matched && !auth.user.stepPassed && auth.user.hasMethod) {
      const key = `${matched.method} ${matched.path}`;
      // `/auth/reopen` works from the mailed token, so it counts as a sign-in route.
      if (
        SIGNED_OUT.includes(routeClassOf(matched.method, matched.path)) ||
        key === 'POST /auth/reopen'
      ) {
        c.set('user', undefined);
        c.set('auth', undefined);
        return next();
      }
      if (!PENDING_ROUTES.has(key)) {
        record('pending');
        throw secondStepRequired('pending');
      }
    }

    await next();
    const err = c.error;
    if (err instanceof HttpError && err.type === SECOND_STEP_REQUIRED_PROBLEM) {
      record(err.extensions.reason as SecondStepRequiredReason);
    }
  };
}
