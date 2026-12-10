import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { accountExportSchema } from '@gobbit/shared/account-export';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getUser } from '../lib/current-user';
import { AUTH_SECURITY, problems } from '../lib/openapi';

export function registerMeExportRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const exportRoute = createRoute({
    method: 'get',
    path: '/me/export',
    tags: ['auth'],
    security: AUTH_SECURITY,
    responses: {
      200: {
        content: { 'application/json': { schema: accountExportSchema } },
        description: "Everything the caller's account holds, as one JSON document (060)",
      },
      ...problems('unauthorized', 'rate-limited'),
    },
  });

  app.openapi(exportRoute, async (c) => {
    const body = await services.export.build(getUser(c), c.get('requestId'));
    return c.body(body, 200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    }) as never;
  });
}
