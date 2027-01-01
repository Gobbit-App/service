import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv, Authenticated } from '../types';
import { clearSessionCookie, deviceCookieName, sessionCookieName } from '../lib/cookies';
import type { DecisionLogger } from '../lib/decision-event';
import type { SecondStepActor } from '../services/second-step.service';
import type { SessionScopeDecisions } from '../services/domains.events';
import { sessionInvalid } from '../errors/http-errors';
import { isIngestToken } from '../ingest/ingest-token';
import { nonSessionPrefixOf } from '../lib/token-prefixes';

/**
 * Paths where a stale cookie is ignored instead of rejected, so a browser holding a dead
 * session can still sign in again (and health/doc probes never fail on cookies).
 */
export const LENIENT_PATHS = [
  '/health',
  '/openapi.json',
  '/config',
  // D606: Caddy's forward_auth forwards every document request's cookie; a 401 here would replace the SPA page.
  '/host',
  '/auth/magic-link',
  '/auth/callback',
  '/auth/password',
  '/auth/password/sign-in',
  '/sitemap.xml',
  '/robots.txt',
  // 030: an expired cookie on the landing page shows the anonymous page, not a 401.
  '/welcome',
  '/welcome/joined',
  '/privacy',
  '/invites/preview',
];

/**
 * Path prefixes that are public (share previews, D174 public reads, D177 public pages) and so
 * are lenient as well. `/p/` still reads a valid session: members are redirected (D178).
 */
export const LENIENT_PREFIXES = ['/s/', '/public/', '/p/'];

/** D174: the anonymous JSON surface never looks at credentials, so any cookie or bearer is ignored. */
export const CREDENTIAL_FREE_PREFIXES = ['/public/', '/invites/preview'];

/** D638: the visitor report form, on the product domain or a deck's host. */
const REPORT_PAGE = /^(\/p\/[^/]+)?\/i\/[^/]+\/report$/;

/** True when a stale cookie must not block this path. */
export function isLenientPath(path: string): boolean {
  return (
    LENIENT_PATHS.includes(path) ||
    LENIENT_PREFIXES.some((p) => path.startsWith(p)) ||
    REPORT_PAGE.test(path)
  );
}

const BEARER_RE = /^Bearer\s+(.+)$/i;

/** D99: the only route an ingest token may call. */
export function isIngestTokenRoute(method: string, path: string): boolean {
  return method === 'POST' && path === '/ingest';
}

export interface SessionAuthOptions {
  authenticate(credentials: { bearer?: string; cookie?: string }): Promise<Authenticated | null>;
  cookie: { secure: boolean; domain?: string };
  /** D733: the time of the pass a remembered device brings, or null when the session stays pending. */
  passRemembered?(
    actor: Pick<SecondStepActor, 'userId' | 'sessionId' | 'email' | 'requestId' | 'domainId'>,
    deviceToken: string,
  ): Promise<Date | null>;
  decisions?: DecisionLogger<SessionScopeDecisions>;
}

/**
 * D29: resolves the caller from `Authorization: Bearer` (wins) or the session cookie.
 * No credential → anonymous (routes that need a user call `getUser`, which 401s).
 * A bad bearer, or a non-session token (prefix registry) off its route → 401; a bad cookie → 401 that also clears the cookie, except on LENIENT_PATHS.
 */
export function sessionAuth(opts: SessionAuthOptions): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (
      CREDENTIAL_FREE_PREFIXES.some((p) => c.req.path.startsWith(p)) ||
      // D638: a visitor report never carries an account.
      (c.req.method === 'POST' && REPORT_PAGE.test(c.req.path))
    ) {
      return next();
    }
    const header = c.req.header('Authorization');
    const host = c.get('host');
    const deckHost = host?.kind === 'deck';
    const cookieOpts = { ...opts.cookie, deckHost };
    const cookie = getCookie(c, sessionCookieName(deckHost));

    // D598: a session works only on the host it was made on.
    const bound = async (credentials: { bearer?: string; cookie?: string }) => {
      const auth = await opts.authenticate(credentials);
      if (!auth) return null;
      const domainId = auth.session.domainId ?? null;
      if (domainId === (host?.kind === 'deck' ? host.domainId : null)) return auth;
      opts.decisions?.record('session.scope', {
        outcome: 'refused',
        reason: 'wrong_host',
        requestId: c.get('requestId'),
        userId: auth.user.id,
        sessionId: auth.session.id,
        domainId,
        route: c.req.path,
      });
      return null;
    };

    if (header !== undefined) {
      const bearer = BEARER_RE.exec(header)?.[1]?.trim();
      if (bearer && isIngestToken(bearer)) {
        // D99: ingest tokens authenticate POST /ingest only; everywhere else they're invalid.
        if (!isIngestTokenRoute(c.req.method, c.req.path)) {
          throw sessionInvalid();
        }
        c.set('ingestBearer', bearer);
        return next();
      }
      // ADR-046: a non-session token (any registered prefix) is never looked up as a session.
      if (bearer && nonSessionPrefixOf(bearer)) {
        throw sessionInvalid();
      }
      const auth = bearer ? await bound({ bearer }) : null;
      if (!auth) {
        throw sessionInvalid();
      }
      c.set('user', auth.user);
      c.set('auth', auth);
      return next();
    }

    if (!cookie) {
      return next();
    }

    const auth = await bound({ cookie });
    if (!auth) {
      if (isLenientPath(c.req.path)) {
        return next();
      }
      throw sessionInvalid({ 'Set-Cookie': clearSessionCookie(cookieOpts) });
    }

    const { user, session } = auth;
    const device = getCookie(c, deviceCookieName(deckHost));
    if (
      session.kind === 'cookie' &&
      !user.stepPassed &&
      user.hasMethod &&
      device &&
      opts.passRemembered
    ) {
      const at = await opts.passRemembered(
        {
          userId: user.id,
          sessionId: session.id,
          email: user.email,
          requestId: c.get('requestId'),
          domainId: session.domainId ?? null,
        },
        device,
      );
      if (at) Object.assign(user, { secondStepAt: at, stepPassed: true });
    }

    c.set('user', auth.user);
    c.set('auth', auth);
    return next();
  };
}
