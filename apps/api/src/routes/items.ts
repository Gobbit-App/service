import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  itemListQuerySchema,
  itemPageSchema,
  itemCreateSchema,
  itemSchema,
  itemPatchSchema,
  problemSchema,
  dismissReminderSchema,
} from '@gobbit/shared';
import { surveyResponseBodySchema, surveyResultsDetailSchema } from '@gobbit/shared/surveys';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getActor } from '../lib/current-user';
import { AUTH_SECURITY, problems } from '../lib/openapi';

export function registerItemsRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const listRoute = createRoute({
    method: 'get',
    path: '/decks/{id}/items',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
      query: itemListQuerySchema,
    },
    responses: {
      ...problems('forbidden'),
      200: {
        content: {
          'application/json': {
            schema: itemPageSchema,
          },
        },
        description:
          "Items listed successfully; status=deleted lists the undo window's deleted cards (D132)",
      },
      400: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Bad request',
      },
      401: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unauthorized',
      },
      404: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Not found',
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const q = c.req.valid('query');
    const page = await services.items.list(actor, id, q);
    return c.json(page, 200);
  });

  const createItemRoute = createRoute({
    method: 'post',
    path: '/decks/{id}/items',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
      body: {
        content: {
          'application/json': {
            schema: itemCreateSchema,
          },
        },
        required: true,
      },
    },
    responses: {
      ...problems('forbidden', 'rate-limited'),
      201: {
        content: {
          'application/json': {
            schema: itemSchema,
          },
        },
        description: 'Item created successfully',
      },
      400: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Bad request',
      },
      401: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unauthorized',
      },
      404: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Not found',
      },
      409: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Conflict',
      },
      422: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unprocessable content',
      },
    },
  });

  app.openapi(createItemRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const item = await services.items.create(actor, id, input);
    return c.json(item, 201);
  });

  const getRoute = createRoute({
    method: 'get',
    path: '/items/{id}',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('forbidden'),
      200: {
        content: {
          'application/json': {
            schema: itemSchema,
          },
        },
        description: 'Item retrieved successfully',
      },
      401: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unauthorized',
      },
      404: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Not found',
      },
    },
  });

  app.openapi(getRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.items.get(actor, id);
    return c.json(item, 200);
  });

  const updateRoute = createRoute({
    method: 'patch',
    path: '/items/{id}',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
      body: {
        content: {
          'application/json': {
            schema: itemPatchSchema,
          },
        },
        required: true,
      },
    },
    responses: {
      ...problems('forbidden'),
      200: {
        content: {
          'application/json': {
            schema: itemSchema,
          },
        },
        description: 'Item updated successfully',
      },
      400: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Bad request',
      },
      401: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unauthorized',
      },
      404: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Not found',
      },
      409: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Conflict',
      },
      422: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unprocessable content',
      },
    },
  });

  app.openapi(updateRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const patch = c.req.valid('json');
    const item = await services.items.update(actor, id, patch);
    return c.json(item, 200);
  });

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/items/{id}',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('forbidden'),
      204: {
        description: 'Item deleted successfully',
      },
      401: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unauthorized',
      },
      404: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Not found',
      },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    await services.items.remove(actor, id);
    return c.body(null, 204);
  });

  const archiveRoute = createRoute({
    method: 'post',
    path: '/items/{id}/archive',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('forbidden', 'conflict'),
      200: {
        content: {
          'application/json': {
            schema: itemSchema,
          },
        },
        description: 'Item archived (idempotent); 409 invalid-transition on a proposal (D131)',
      },
      401: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Unauthorized',
      },
      404: {
        content: {
          'application/problem+json': {
            schema: problemSchema,
          },
        },
        description: 'Not found',
      },
    },
  });

  app.openapi(archiveRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.items.archive(actor, id);
    return c.json(item, 200);
  });

  const restoreRoute = createRoute({
    method: 'post',
    path: '/items/{id}/restore',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('unauthorized', 'forbidden', 'not-found', 'conflict'),
      200: {
        content: { 'application/json': { schema: itemSchema } },
        description:
          'Archived card published again, verifiedAt kept (idempotent); 409 invalid-transition on a proposal (D131)',
      },
    },
  });

  app.openapi(restoreRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.items.restore(actor, id);
    return c.json(item, 200);
  });

  const dismissRoute = createRoute({
    method: 'post',
    path: '/items/{id}/dismiss',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
      body: { content: { 'application/json': { schema: dismissReminderSchema } }, required: true },
    },
    responses: {
      ...problems(
        'bad-request',
        'unauthorized',
        'forbidden',
        'not-found',
        'conflict',
        'unprocessable',
      ),
      200: {
        content: { 'application/json': { schema: itemSchema } },
        description:
          'Reminder closed as done or dismissed and archived; 403 not-a-dismisser, 409 invalid-transition when not pending (D294)',
      },
    },
  });

  app.openapi(dismissRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.items.dismiss(actor, id, c.req.valid('json'));
    return c.json(item, 200);
  });

  const undeleteRoute = createRoute({
    method: 'post',
    path: '/items/{id}/undelete',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('unauthorized', 'forbidden', 'not-found', 'gone', 'unprocessable'),
      200: {
        content: { 'application/json': { schema: itemSchema } },
        description:
          'Deleted card brought back with its previous status (idempotent); 410 undo-expired after ITEM_UNDELETE_DAYS (D132)',
      },
    },
  });

  app.openapi(undeleteRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.items.undelete(actor, id);
    return c.json(item, 200);
  });

  const linkCheckRoute = createRoute({
    method: 'post',
    path: '/items/{id}/link-check',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('unauthorized', 'forbidden', 'not-found', 'unprocessable', 'rate-limited'),
      200: {
        content: { 'application/json': { schema: itemSchema } },
        description:
          'Link checked now (publishers); the card with its fresh linkHealth. 422 when not a live link card (D164)',
      },
    },
  });

  app.openapi(linkCheckRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.items.checkLink(actor, id);
    return c.json(item, 200);
  });

  const stillCorrectRoute = createRoute({
    method: 'post',
    path: '/items/{id}/still-correct',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('unauthorized', 'forbidden', 'not-found', 'conflict', 'unprocessable'),
      200: {
        content: { 'application/json': { schema: itemSchema } },
        description:
          'Marked as still correct (publishers), at most once a UTC day. 409 on a proposal or archived card, 422 for an event, reminder or survey (D690)',
      },
    },
  });

  app.openapi(stillCorrectRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.items.markStillCorrect(actor, id);
    return c.json(item, 200);
  });

  const surveyResponseRoute = createRoute({
    method: 'post',
    path: '/items/{id}/survey-response',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
      body: {
        content: { 'application/json': { schema: surveyResponseBodySchema } },
        required: true,
      },
    },
    responses: {
      ...problems(
        'unauthorized',
        'forbidden',
        'not-found',
        'conflict',
        'unprocessable',
        'rate-limited',
      ),
      201: {
        content: { 'application/json': { schema: itemSchema } },
        description: 'Answer recorded (D524); the survey with survey.mine set',
      },
    },
  });

  app.openapi(surveyResponseRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    const item = await services.surveys.respond(actor, id, c.req.valid('json'));
    return c.json(item, 201);
  });

  const surveyResultsRoute = createRoute({
    method: 'get',
    path: '/items/{id}/survey-results',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: { params: z.object({ id: z.string().min(1) }) },
    responses: {
      ...problems('unauthorized', 'forbidden', 'not-found'),
      200: {
        content: { 'application/json': { schema: surveyResultsDetailSchema } },
        description: 'Other texts and, for a named survey, who picked what (D523)',
      },
    },
  });

  app.openapi(surveyResultsRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    return c.json(await services.surveys.resultsDetail(actor, id), 200);
  });

  const dismissLinkFlagRoute = createRoute({
    method: 'delete',
    path: '/items/{id}/link-check/flag',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: {
      params: z.object({ id: z.string().min(1) }),
    },
    responses: {
      ...problems('unauthorized', 'forbidden', 'not-found'),
      204: { description: 'Link flag dismissed until the result changes (D164)' },
    },
  });

  app.openapi(dismissLinkFlagRoute, async (c) => {
    const actor = getActor(c);
    const { id } = c.req.valid('param');
    await services.items.dismissLinkFlag(actor, id);
    return c.body(null, 204);
  });

  const muteParams = z.object({ id: z.string().min(1) });
  const muteResponses = {
    ...problems('unauthorized', 'not-found', 'conflict'),
  };

  const muteRoute = createRoute({
    method: 'put',
    path: '/items/{id}/mute',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: { params: muteParams },
    responses: {
      ...muteResponses,
      204: {
        description:
          'Event muted for you (idempotent, D364). 409 `/problems/not-an-event` or `/problems/event-not-in-audience`',
      },
    },
  });

  app.openapi(muteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await services.items.setMute(getActor(c), id, true);
    return c.body(null, 204);
  });

  const unmuteRoute = createRoute({
    method: 'delete',
    path: '/items/{id}/mute',
    tags: ['items'],
    security: AUTH_SECURITY,
    request: { params: muteParams },
    responses: {
      ...muteResponses,
      204: {
        description: 'Event unmuted for you (idempotent, D364). 409 `/problems/not-an-event`',
      },
    },
  });

  app.openapi(unmuteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await services.items.setMute(getActor(c), id, false);
    return c.body(null, 204);
  });
}
