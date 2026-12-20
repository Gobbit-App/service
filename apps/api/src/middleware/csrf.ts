import type { MiddlewareHandler } from 'hono';
import { csrf as honoCsrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import type { Logger } from '../lib/logger';
import type { AppEnv } from '../types';
import { csrfRejected } from '../errors/http-errors';
import { decisionLogger } from '../lib/decision-event';

type CsrfDecisions = { 'csrf.refused': { outcome: 'refused'; reason: 'origin' } };

/** Allowed origins: `CORS_ORIGINS` plus the API's own origin (same-origin form posts). */
export function csrfOrigins(corsOrigins: string[], apiUrl: string): string[] {
  return [...new Set([...corsOrigins, new URL(apiUrl).origin])];
}

/**
 * D32: `hono/csrf` over the allowed origins, skipped when an `Authorization` header is
 * present (a bearer carries no ambient credential). Its bare 403 becomes a problem+json.
 * D614: a deck host accepts exactly its own origin, the main host only `origins`; `Sec-Fetch-Site`
 * passes only `same-origin` (hono's default).
 */
export function csrf(origins: string[], parent?: Logger): MiddlewareHandler<AppEnv> {
  const decisions = decisionLogger<CsrfDecisions>('csrf', { parent });
  const inner = honoCsrf({
    origin: (origin, c) => {
      const host = c.get('host');
      return host?.kind === 'deck' ? origin === host.origin : origins.includes(origin);
    },
  });
  const refuse = (c: Parameters<MiddlewareHandler<AppEnv>>[0]) => {
    decisions.record('csrf.refused', {
      outcome: 'refused',
      reason: 'origin',
      hostKind: c.get('host')?.kind ?? 'main',
      requestId: c.get('requestId'),
    });
    return csrfRejected();
  };

  return async (c, next) => {
    if (c.req.header('Authorization') !== undefined) {
      return next();
    }

    let passed = false;
    try {
      await inner(c, async () => {
        passed = true;
      });
    } catch (err) {
      if (err instanceof HTTPException && err.status === 403) {
        throw refuse(c);
      }
      throw err;
    }

    if (passed) {
      return next();
    }
    throw refuse(c);
  };
}
