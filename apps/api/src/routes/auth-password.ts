import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import {
  passwordSetRequestSchema,
  passwordSetResponseSchema,
  passwordSignInRequestSchema,
} from '@gobbit/shared';
import type { Context } from 'hono';
import type { AppEnv } from '../types';
import type { Env } from '../env';
import type { Services } from '../services';
import { problems } from '../lib/openapi';
import { clientIp } from '../lib/client-ip';
import { sessionCookie } from '../lib/cookies';
import { safeNextPath } from '../lib/next-path';

type PasswordEnv = Pick<
  Env,
  'COOKIE_SECURE' | 'COOKIE_DOMAIN' | 'SESSION_TTL_DAYS' | 'CLIENT_IP_HEADER'
>;

export function registerAuthPasswordRoutes(
  app: OpenAPIHono<AppEnv>,
  services: Services,
  env: PasswordEnv,
): void {
  const setSessionCookie = (c: Context<AppEnv>, token: string) =>
    c.header(
      'Set-Cookie',
      sessionCookie(token, {
        secure: env.COOKIE_SECURE,
        domain: env.COOKIE_DOMAIN,
        maxAgeSeconds: env.SESSION_TTL_DAYS * 86_400,
      }),
    );

  const signInRoute = createRoute({
    method: 'post',
    path: '/auth/password/sign-in',
    tags: ['auth'],
    request: {
      body: {
        content: { 'application/json': { schema: passwordSignInRequestSchema } },
        required: true,
      },
    },
    responses: {
      204: { description: 'Signed in; a session cookie is set (065)' },
      ...problems('validation', 'unauthorized', 'rate-limited'),
    },
  });

  app.openapi(signInRoute, async (c) => {
    const { identifier, password } = c.req.valid('json');
    const session = await services.password.signIn({
      identifier,
      password,
      ip: clientIp(c, env.CLIENT_IP_HEADER),
      userAgent: c.req.header('User-Agent') ?? null,
      requestId: c.get('requestId'),
    });
    setSessionCookie(c, session.token);
    return c.body(null, 204);
  });

  const setRoute = createRoute({
    method: 'post',
    path: '/auth/password',
    tags: ['auth'],
    request: {
      body: {
        content: { 'application/json': { schema: passwordSetRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: passwordSetResponseSchema } },
        description: 'The password is set and a session cookie is set (065)',
      },
      ...problems('validation', 'gone', 'rate-limited'),
    },
  });

  app.openapi(setRoute, async (c) => {
    const { token, email, password } = c.req.valid('json');
    const result = await services.auth.setPassword({
      token,
      email,
      password,
      ip: clientIp(c, env.CLIENT_IP_HEADER),
      userAgent: c.req.header('User-Agent') ?? null,
      requestId: c.get('requestId'),
    });
    setSessionCookie(c, result.token);
    // As the sign-in callback lands: an unsafe or missing `next` is the app's root.
    return c.json({ next: safeNextPath(result.next) ?? '/', created: result.created }, 200);
  });
}
