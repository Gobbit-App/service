import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { passwordSignInRequestSchema } from '@gobbit/shared';
import type { AppEnv } from '../types';
import type { Env } from '../env';
import type { Services } from '../services';
import { problems } from '../lib/openapi';
import { clientIp } from '../lib/client-ip';
import { sessionCookie } from '../lib/cookies';

type PasswordEnv = Pick<
  Env,
  'COOKIE_SECURE' | 'COOKIE_DOMAIN' | 'SESSION_TTL_DAYS' | 'CLIENT_IP_HEADER'
>;

export function registerAuthPasswordRoutes(
  app: OpenAPIHono<AppEnv>,
  services: Services,
  env: PasswordEnv,
): void {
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
    c.header(
      'Set-Cookie',
      sessionCookie(session.token, {
        secure: env.COOKIE_SECURE,
        domain: env.COOKIE_DOMAIN,
        maxAgeSeconds: env.SESSION_TTL_DAYS * 86_400,
      }),
    );
    return c.body(null, 204);
  });
}
