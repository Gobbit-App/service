import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { deletionConfirmSchema, deletionPreviewSchema } from '@gobbit/shared/account-deletion';
import type { AppEnv } from '../types';
import type { Env } from '../env';
import type { Services } from '../services';
import { getUser } from '../lib/current-user';
import { clearSessionCookie } from '../lib/cookies';
import { AUTH_SECURITY, problems } from '../lib/openapi';
import { problemFromZodError, problemResponse } from '../errors/http-errors';

export function registerMeDeletionRoutes(
  app: OpenAPIHono<AppEnv>,
  services: Services,
  env: Env,
): void {
  const previewRoute = createRoute({
    method: 'get',
    path: '/me/deletion',
    tags: ['auth'],
    security: AUTH_SECURITY,
    responses: {
      200: {
        content: { 'application/json': { schema: deletionPreviewSchema } },
        description: 'What closing the account would do to each deck the caller owns (060)',
      },
      ...problems('unauthorized', 'rate-limited'),
    },
  });

  app.openapi(previewRoute, async (c) => c.json(await services.account.preview(getUser(c)), 200));

  const closeRoute = createRoute({
    method: 'post',
    path: '/me/deletion',
    tags: ['auth'],
    security: AUTH_SECURITY,
    request: {
      body: { content: { 'application/json': { schema: deletionConfirmSchema } }, required: true },
    },
    responses: {
      204: { description: 'The account is closed, the session cookie cleared and the mail sent' },
      ...problems('unauthorized', 'forbidden', 'conflict', 'unprocessable', 'unavailable'),
    },
  });

  app.openapi(
    closeRoute,
    async (c) => {
      await services.account.close(getUser(c), c.req.valid('json'), c.get('requestId'));
      c.header(
        'Set-Cookie',
        clearSessionCookie({ secure: env.COOKIE_SECURE, domain: env.COOKIE_DOMAIN }),
      );
      return c.body(null, 204);
    },
    // a malformed body is 422 here, not the app-wide 400
    (result, c) => {
      if (!result.success) {
        return problemResponse(c, { ...problemFromZodError(result.error), status: 422 });
      }
    },
  );
}
