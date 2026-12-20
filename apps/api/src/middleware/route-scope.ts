import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types';
import type { Env } from '../env';
import type { DecisionLogger } from '../lib/decision-event';
import type { SessionScopeDecisions } from '../services/domains.events';
import { accountAction, HttpError } from '../errors/http-errors';
import { routeClassOf } from '../access/route-scope';

/**
 * D599: a scoped session may use only `deck`, `scoped-ok`, `anon` and `auth` routes; `account`,
 * `admin` and any route without a class answer 403 `account-action` with the main site's URL.
 * Also records the `other_deck` and `deck_on_domain` refusals that `authorize()` throws.
 */
export function routeScope(
  env: Pick<Env, 'APP_URL' | 'API_URL'>,
  decisions: DecisionLogger<SessionScopeDecisions>,
): MiddlewareHandler<AppEnv> {
  const mainUrl = new URL(env.APP_URL ?? env.API_URL).origin;

  return async (c, next) => {
    const auth = c.get('auth');
    const fields = () => ({
      outcome: 'refused' as const,
      requestId: c.get('requestId'),
      userId: auth?.user.id,
      sessionId: auth?.session.id,
      domainId: auth?.session.domainId ?? null,
      route: c.req.path,
    });

    const scope = auth?.user.scope;
    if (scope) {
      const matched = c.req.matchedRoutes.find((r) => r.method !== 'ALL');
      const cls = matched && routeClassOf(matched.method, matched.path);
      if (matched && (!cls || cls === 'account' || cls === 'admin')) {
        decisions.record('session.scope', { ...fields(), reason: 'account_action' });
        throw accountAction(mainUrl);
      }
    }

    await next();
    const err = c.error;
    if (auth && err instanceof HttpError && err.scopeReason) {
      decisions.record('session.scope', { ...fields(), reason: err.scopeReason });
    }
  };
}
