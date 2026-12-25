import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import { problemSchema } from '@gobbit/shared';
import { reactionKindSchema, reactionStateSchema } from '@gobbit/shared/reactions';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getActor } from '../lib/current-user';
import { AUTH_SECURITY } from '../lib/openapi';

const problem = (description: string) => ({
  content: { 'application/problem+json': { schema: problemSchema } },
  description,
});

export function registerReactionsRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  for (const method of ['put', 'delete'] as const) {
    const route = createRoute({
      method,
      path: '/items/{id}/reactions/{kind}',
      tags: ['reactions'],
      request: { params: z.object({ id: z.uuid(), kind: reactionKindSchema }) },
      responses: {
        200: {
          content: { 'application/json': { schema: reactionStateSchema } },
          description: 'The state of that kind on the card',
        },
        400: problem('Unknown kind or malformed id'),
        401: problem('Unauthorized'),
        404: problem('Item not found'),
      },
      security: AUTH_SECURITY,
    });

    app.openapi(route, async (c) => {
      const { id, kind } = c.req.valid('param');
      return c.json(await services.reactions.set(getActor(c), id, kind, method === 'put'), 200);
    });
  }
}
