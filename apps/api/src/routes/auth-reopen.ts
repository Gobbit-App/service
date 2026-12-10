import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '../types';
import type { Env } from '../env';
import type { Services } from '../services';
import { problems } from '../lib/openapi';
import { clientIp } from '../lib/client-ip';
import { sessionCookie } from '../lib/cookies';

type ReopenEnv = Pick<
  Env,
  'COOKIE_SECURE' | 'COOKIE_DOMAIN' | 'SESSION_TTL_DAYS' | 'CLIENT_IP_HEADER'
>;

const reopenRequestSchema = z.object({ token: z.string().min(1).max(200) });

export function registerAuthReopenRoutes(
  app: OpenAPIHono<AppEnv>,
  services: Services,
  env: ReopenEnv,
): void {
  const route = createRoute({
    method: 'post',
    path: '/auth/reopen',
    tags: ['auth'],
    request: {
      body: { content: { 'application/json': { schema: reopenRequestSchema } }, required: true },
    },
    responses: {
      204: { description: 'The account is reopened and a session cookie is set (060)' },
      ...problems('validation', 'gone', 'rate-limited'),
    },
  });

  app.openapi(route, async (c) => {
    const { token } = c.req.valid('json');
    const session = await services.account.reopen(
      token,
      clientIp(c, env.CLIENT_IP_HEADER),
      c.get('requestId'),
      c.req.header('User-Agent') ?? null,
    );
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
