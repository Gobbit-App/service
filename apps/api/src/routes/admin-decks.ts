import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { adminDeckListSchema } from '@gobbit/shared';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { AUTH_SECURITY, problems } from '../lib/openapi';

/** 055: the live communal decks a waitlist invite can ride along with; guarded by the `/admin/*` platform-admin guard. */
export function registerAdminDeckRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const listRoute = createRoute({
    method: 'get',
    path: '/admin/decks',
    tags: ['admin'],
    security: AUTH_SECURITY,
    responses: {
      ...problems('unauthorized', 'not-found'),
      200: {
        content: { 'application/json': { schema: adminDeckListSchema } },
        description: 'Live communal decks sorted by name (at most 200)',
      },
    },
  });

  app.openapi(listRoute, async (c) =>
    c.json({ data: await services.adminDecks.listLiveCommunal() }, 200),
  );
}
