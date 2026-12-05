import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { googleCallbackQuerySchema, googleStartQuerySchema } from '@gobbit/shared';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../types';
import { problems } from '../lib/openapi';
import { clientIp } from '../lib/client-ip';
import {
  clearGoogleAttemptCookie,
  GOOGLE_COOKIE,
  googleAttemptCookie,
  sessionCookie,
} from '../lib/cookies';
import { callbackFailureLocation, callbackSuccessLocation } from '../lib/auth-redirect';
import { magicLinkInvalid, problemFromZodError, problemResponse } from '../errors/http-errors';
import { GoogleSignInFailure } from '../services/auth.service';
import type { Services } from '../services';
import type { AuthRoutesEnv } from './auth';

/** 058: the two browser-navigated legs of Sign in with Google. */
export function registerGoogleAuthRoutes(
  app: OpenAPIHono<AppEnv>,
  services: Services,
  env: AuthRoutesEnv,
): void {
  const startRoute = createRoute({
    method: 'get',
    path: '/auth/google/start',
    tags: ['auth'],
    request: { query: googleStartQuerySchema },
    responses: {
      302: { description: "Redirected to Google's authorize endpoint (sets the attempt cookie)" },
      303: { description: 'Redirected to the web error page (Google off, limited or unreachable)' },
      ...problems('validation'),
    },
  });

  app.openapi(startRoute, async (c) => {
    const { next, invite } = c.req.valid('query');
    try {
      const { url, state } = await services.auth.startGoogle({
        next,
        invite,
        ip: clientIp(c, env.CLIENT_IP_HEADER),
        requestId: c.get('requestId'),
      });
      c.header('Set-Cookie', googleAttemptCookie(state, { secure: env.COOKIE_SECURE }));
      return c.redirect(url, 302);
    } catch (err) {
      if (!(err instanceof GoogleSignInFailure)) throw err;
      const location = callbackFailureLocation(env, err.errorReason);
      if (!location) throw magicLinkInvalid(err.reason);
      return c.redirect(location, 303);
    }
  });

  const callbackRoute = createRoute({
    method: 'get',
    path: '/auth/google/callback',
    tags: ['auth'],
    request: { query: googleCallbackQuerySchema },
    responses: {
      303: { description: 'Signed in (Set-Cookie), or redirected to the web error page' },
      ...problems('validation'),
    },
  });

  app.openapi(
    callbackRoute,
    async (c) => {
      const { code, state, error } = c.req.valid('query');
      const cookieState = getCookie(c, GOOGLE_COOKIE);
      c.header('Set-Cookie', clearGoogleAttemptCookie({ secure: env.COOKIE_SECURE }));
      try {
        const result = await services.auth.finishGoogle({
          code,
          state,
          error,
          cookieState,
          ip: clientIp(c, env.CLIENT_IP_HEADER),
          userAgent: c.req.header('User-Agent') ?? null,
          requestId: c.get('requestId'),
        });
        c.header(
          'Set-Cookie',
          sessionCookie(result.token, {
            secure: env.COOKIE_SECURE,
            domain: env.COOKIE_DOMAIN,
            maxAgeSeconds: env.SESSION_TTL_DAYS * 86_400,
          }),
          { append: true },
        );
        return c.redirect(callbackSuccessLocation(env, result.next), 303);
      } catch (err) {
        if (!(err instanceof GoogleSignInFailure)) throw err;
        const location = callbackFailureLocation(env, err.errorReason);
        if (!location) throw magicLinkInvalid(err.reason);
        return c.redirect(location, 303);
      }
    },
    // A browser navigation: a malformed query ends on the error page, with the attempt cookie cleared.
    (result, c) => {
      if (result.success) return;
      services.auth.recordGoogleInvalidQuery({
        ip: clientIp(c, env.CLIENT_IP_HEADER),
        requestId: c.get('requestId'),
      });
      const location = callbackFailureLocation(env, 'google_failed');
      if (!location) return problemResponse(c, problemFromZodError(result.error));
      c.header('Set-Cookie', clearGoogleAttemptCookie({ secure: env.COOKIE_SECURE }));
      return c.redirect(location, 303);
    },
  );
}
