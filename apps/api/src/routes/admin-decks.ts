import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import { adminDeckListSchema, deckOwnerChangeSchema, waitingDeckListSchema } from '@gobbit/shared';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getActor } from '../lib/current-user';
import { AUTH_SECURITY, problems } from '../lib/openapi';

const idParam = z.object({ id: z.string().uuid() });

/** 055/060: admin deck routes (communal picker, waiting decks), guarded by the `/admin/*` platform-admin guard. */
export function registerAdminDeckRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const listRoute = createRoute({
    method: 'get',
    path: '/admin/decks',
    tags: ['admin'],
    security: AUTH_SECURITY,
    request: { query: z.object({ for: z.enum(['domain']).optional() }) },
    responses: {
      ...problems('bad-request', 'unauthorized', 'not-found'),
      200: {
        content: { 'application/json': { schema: adminDeckListSchema } },
        description:
          'Live communal decks sorted by name (at most 200); `for=domain` adds shared decks (062)',
      },
    },
  });

  const waitingRoute = createRoute({
    method: 'get',
    path: '/admin/decks/waiting',
    tags: ['admin'],
    security: AUTH_SECURITY,
    responses: {
      ...problems('unauthorized', 'not-found'),
      200: {
        content: { 'application/json': { schema: waitingDeckListSchema } },
        description: 'Decks waiting for an owner with their live accepted members',
      },
    },
  });

  const ownerRoute = createRoute({
    method: 'put',
    path: '/admin/decks/{id}/owner',
    tags: ['admin'],
    security: AUTH_SECURITY,
    request: {
      params: idParam,
      body: { content: { 'application/json': { schema: deckOwnerChangeSchema } }, required: true },
    },
    responses: {
      ...problems('bad-request', 'unauthorized', 'not-found', 'unprocessable'),
      204: { description: 'Owner assigned' },
    },
  });

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/admin/decks/{id}',
    tags: ['admin'],
    security: AUTH_SECURITY,
    request: { params: idParam },
    responses: {
      ...problems('bad-request', 'unauthorized', 'not-found', 'unprocessable'),
      204: { description: 'Waiting deck deleted' },
    },
  });

  app.openapi(listRoute, async (c) =>
    c.json(
      {
        data: await services.adminDecks.listLiveCommunal(
          c.req.valid('query').for === 'domain' ? ['communal', 'shared'] : undefined,
        ),
      },
      200,
    ),
  );

  app.openapi(waitingRoute, async (c) => {
    const decks = await services.adminDecks.listWaiting();
    return c.json(
      {
        decks: decks.map((d) => ({
          ...d,
          waitingSince: d.waitingSince.toISOString(),
          members: d.members.map((m) => ({ ...m, joinedAt: m.joinedAt.toISOString() })),
        })),
      },
      200,
    );
  });

  app.openapi(ownerRoute, async (c) => {
    await services.adminDecks.assignOwner(
      getActor(c),
      c.req.valid('param').id,
      c.req.valid('json').userId,
    );
    return c.body(null, 204);
  });

  app.openapi(deleteRoute, async (c) => {
    await services.adminDecks.deleteWaiting(getActor(c), c.req.valid('param').id);
    return c.body(null, 204);
  });
}
