import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  deckOwnerChangeSchema,
  deckCreateSchema,
  deckDetailSchema,
  deckListSchema,
  deckPatchSchema,
  deckSchema,
  deckWithCategoriesSchema,
  handoffRequestSchema,
  handoffResponseSchema,
} from '@gobbit/shared';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getActor, getUser } from '../lib/current-user';
import { AUTH_SECURITY as security, problems } from '../lib/openapi';

export function registerDecksRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  // GET /decks
  const listRoute = createRoute({
    method: 'get',
    path: '/decks',
    tags: ['decks'],
    security,
    responses: {
      200: {
        content: { 'application/json': { schema: deckListSchema } },
        description: 'List of decks',
      },
      ...problems('unauthorized'),
    },
  });

  app.openapi(listRoute, async (c) => {
    const user = getUser(c);
    const decks = await services.decks.list(user);
    return c.json({ data: decks }, 200);
  });

  // POST /decks
  const createDeckRoute = createRoute({
    method: 'post',
    path: '/decks',
    tags: ['decks'],
    security,
    request: {
      body: {
        content: { 'application/json': { schema: deckCreateSchema } },
        required: true,
      },
    },
    responses: {
      201: {
        content: { 'application/json': { schema: deckWithCategoriesSchema } },
        description: 'Deck created',
      },
      ...problems('bad-request', 'validation', 'unauthorized', 'forbidden', 'conflict'),
    },
  });

  app.openapi(createDeckRoute, async (c) => {
    const user = getUser(c);
    const input = c.req.valid('json');
    const deck = await services.decks.create(user, input, {
      requestId: c.get('requestId'),
    });
    return c.json(deck, 201);
  });

  // GET /decks/{id}
  const getRoute = createRoute({
    method: 'get',
    path: '/decks/{id}',
    tags: ['decks'],
    security,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      200: {
        content: { 'application/json': { schema: deckDetailSchema } },
        description: 'Deck details',
      },
      ...problems('unauthorized', 'not-found'),
    },
  });

  app.openapi(getRoute, async (c) => {
    const user = getUser(c);
    const { id } = c.req.valid('param');
    const deck = await services.decks.get(user, id, c.get('requestId'));
    return c.json(deck, 200);
  });

  // PATCH /decks/{id}
  const updateRoute = createRoute({
    method: 'patch',
    path: '/decks/{id}',
    tags: ['decks'],
    security,
    request: {
      params: z.object({ id: z.string().min(1) }),
      body: {
        content: { 'application/json': { schema: deckPatchSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: deckSchema } },
        description: 'Deck updated',
      },
      ...problems(
        'bad-request',
        'validation',
        'unauthorized',
        'forbidden',
        'not-found',
        'conflict',
      ),
    },
  });

  app.openapi(updateRoute, async (c) => {
    const user = getUser(c);
    const { id } = c.req.valid('param');
    const patch = c.req.valid('json');
    const deck = await services.decks.update(user, id, patch, {
      requestId: c.get('requestId'),
    });
    return c.json(deck, 200);
  });

  const dismissWelcomeRoute = createRoute({
    method: 'delete',
    path: '/decks/{id}/welcome',
    tags: ['decks'],
    security,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      204: { description: 'Welcome dismissed (or already dismissed)' },
      ...problems('unauthorized', 'not-found'),
    },
  });

  app.openapi(dismissWelcomeRoute, async (c) => {
    const user = getUser(c);
    const { id } = c.req.valid('param');
    await services.decks.dismissWelcome(user, id, { requestId: c.get('requestId') });
    return c.body(null, 204);
  });

  const handoffRoute = createRoute({
    method: 'post',
    path: '/decks/{id}/handoff',
    tags: ['decks'],
    security,
    request: {
      params: z.object({ id: z.string().min(1) }),
      body: { content: { 'application/json': { schema: handoffRequestSchema } }, required: false },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: handoffResponseSchema } },
        description:
          'A single-use link, valid 60 seconds, that signs the member in on the deck host',
      },
      ...problems('unauthorized', 'forbidden', 'not-found'),
    },
  });

  app.openapi(handoffRoute, async (c) => {
    const user = getUser(c);
    const { id } = c.req.valid('param');
    const body = c.req.valid('json');
    return c.json(
      await services.auth.createHandoff({
        user,
        sessionId: c.get('auth')!.session.id,
        deck: id,
        next: body?.next,
        requestId: c.get('requestId'),
      }),
      200,
    );
  });

  const changeOwnerRoute = createRoute({
    method: 'put',
    path: '/decks/{id}/owner',
    tags: ['decks'],
    security,
    request: {
      params: z.object({ id: z.string().min(1) }),
      body: { content: { 'application/json': { schema: deckOwnerChangeSchema } }, required: true },
    },
    responses: {
      204: { description: 'Ownership handed to the member' },
      ...problems(
        'validation',
        'unauthorized',
        'forbidden',
        'not-found',
        'conflict',
        'unprocessable',
      ),
    },
  });

  app.openapi(changeOwnerRoute, async (c) => {
    const { id } = c.req.valid('param');
    await services.decks.changeOwner(getActor(c), id, c.req.valid('json').userId);
    return c.body(null, 204);
  });

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/decks/{id}',
    tags: ['decks'],
    security,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      204: { description: 'Deck deleted (soft)' },
      ...problems('unauthorized', 'forbidden', 'not-found'),
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const user = getUser(c);
    const { id } = c.req.valid('param');
    await services.decks.remove(user, id, c.get('requestId'));
    return c.body(null, 204);
  });
}
