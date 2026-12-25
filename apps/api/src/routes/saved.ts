import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { savedPageSchema, savedQuerySchema } from '@gobbit/shared/saved';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getUser } from '../lib/current-user';
import { AUTH_SECURITY, problems } from '../lib/openapi';

/** 067: the caller's saved cards. */
export function registerSavedRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const listRoute = createRoute({
    method: 'get',
    path: '/me/saved',
    tags: ['saved'],
    security: AUTH_SECURITY,
    request: { query: savedQuerySchema },
    responses: {
      200: {
        content: { 'application/json': { schema: savedPageSchema } },
        description: 'Cards you marked Favorite, Like or Useful, newest mark first',
      },
      ...problems('bad-request', 'unauthorized'),
    },
  });
  app.openapi(listRoute, async (c) => {
    return c.json(await services.saved.list(getUser(c), c.req.valid('query')), 200);
  });
}
