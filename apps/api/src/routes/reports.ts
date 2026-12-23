import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  closeReportsSchema,
  myReportSchema,
  reportInputSchema,
  reportsListSchema,
} from '@gobbit/shared/reports';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getActor } from '../lib/current-user';
import { AUTH_SECURITY, problems } from '../lib/openapi';

export function registerReportRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const params = z.object({ id: z.string().min(1) });
  const saved = { 'application/json': { schema: z.object({ report: myReportSchema }) } };

  const getRoute = createRoute({
    method: 'get',
    path: '/items/{id}/report',
    tags: ['reports'],
    security: AUTH_SECURITY,
    request: { params },
    responses: {
      ...problems('unauthorized', 'not-found'),
      200: {
        content: {
          'application/json': { schema: z.object({ report: myReportSchema.nullable() }) },
        },
        description: "The caller's open report on the card, or null",
      },
    },
  });

  app.openapi(getRoute, async (c) => {
    const { id } = c.req.valid('param');
    return c.json(await services.reports.getMine(getActor(c), id), 200);
  });

  const putRoute = createRoute({
    method: 'put',
    path: '/items/{id}/report',
    tags: ['reports'],
    security: AUTH_SECURITY,
    request: {
      params,
      body: { content: { 'application/json': { schema: reportInputSchema } }, required: true },
    },
    responses: {
      ...problems('validation', 'unauthorized', 'not-found', 'rate-limited'),
      200: { content: saved, description: 'Open report updated' },
      201: { content: saved, description: 'Report created' },
    },
  });

  app.openapi(
    putRoute,
    async (c) => {
      const { id } = c.req.valid('param');
      const res = await services.reports.submit(getActor(c), id, c.req.valid('json'));
      return c.json({ report: res.report }, res.created ? 201 : 200);
    },
    // A refused body still goes through the service, which records it and throws. Pass what was
    // validated: a re-read raw body could pass (a JSON body sent as text/plain).
    (result, c) =>
      result.success
        ? undefined
        : (services.reports.submit(
            getActor(c),
            c.req.param('id')!,
            (result as { data?: unknown }).data,
          ) as Promise<never>),
  );

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/items/{id}/report',
    tags: ['reports'],
    security: AUTH_SECURITY,
    request: { params },
    responses: {
      ...problems('unauthorized', 'not-found'),
      204: { description: 'Report withdrawn' },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await services.reports.withdraw(getActor(c), id);
    return c.body(null, 204);
  });

  const listRoute = createRoute({
    method: 'get',
    path: '/decks/{id}/reports',
    tags: ['reports'],
    security: AUTH_SECURITY,
    request: { params },
    responses: {
      ...problems('unauthorized', 'forbidden', 'not-found'),
      200: {
        content: { 'application/json': { schema: reportsListSchema } },
        description: 'Open reports grouped by card, the latest reported first',
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const { id } = c.req.valid('param');
    return c.json(await services.reports.listForDeck(getActor(c), id), 200);
  });

  const closeRoute = createRoute({
    method: 'post',
    path: '/items/{id}/reports/close',
    tags: ['reports'],
    security: AUTH_SECURITY,
    request: {
      params,
      body: { content: { 'application/json': { schema: closeReportsSchema } }, required: true },
    },
    responses: {
      ...problems('validation', 'unauthorized', 'forbidden', 'not-found', 'conflict'),
      200: {
        content: { 'application/json': { schema: z.object({ closed: z.number().int() }) } },
        description: 'Every open report on the card closed',
      },
    },
  });

  app.openapi(closeRoute, async (c) => {
    const { id } = c.req.valid('param');
    const { outcome } = c.req.valid('json');
    return c.json(await services.reports.close(getActor(c), id, outcome), 200);
  });
}
