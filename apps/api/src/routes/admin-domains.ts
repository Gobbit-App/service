import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  adminDomainListSchema,
  adminDomainSchema,
  assignDomainSchema,
  type AdminDomain,
} from '@gobbit/shared/deck-domain';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getUser } from '../lib/current-user';
import { AUTH_SECURITY, problems } from '../lib/openapi';
import { HttpError, notFound, unprocessable } from '../errors/http-errors';

const idParam = z.object({ id: z.string().uuid() });

/** 062: admin custom-domain routes, guarded by the `/admin/*` platform-admin guard. */
export function registerAdminDomainRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const { domains } = services;

  const view = async (id: string): Promise<AdminDomain> => {
    const r = (await domains.list()).find((d) => d.id === id);
    if (!r) throw notFound('Domain not found');
    return {
      id: r.id,
      deck: { id: r.deckId, name: r.deckName, slug: r.deckSlug, visibility: r.deckKind },
      hostname: r.hostname,
      status: r.status,
      checkedAt: r.checkedAt?.toISOString() ?? null,
      statusChangedAt: r.statusChangedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    };
  };

  const listRoute = createRoute({
    method: 'get',
    path: '/admin/domains',
    tags: ['admin'],
    security: AUTH_SECURITY,
    responses: {
      ...problems('unauthorized', 'not-found'),
      200: {
        content: { 'application/json': { schema: adminDomainListSchema } },
        description: 'Custom domains with whether Cloudflare is configured',
      },
    },
  });

  const assignRoute = createRoute({
    method: 'post',
    path: '/admin/domains',
    tags: ['admin'],
    security: AUTH_SECURITY,
    request: {
      body: { content: { 'application/json': { schema: assignDomainSchema } }, required: true },
    },
    responses: {
      ...problems('bad-request', 'unauthorized', 'not-found', 'unprocessable'),
      201: {
        content: { 'application/json': { schema: adminDomainSchema } },
        description: 'Domain assigned, pending',
      },
    },
  });

  const checkRoute = createRoute({
    method: 'post',
    path: '/admin/domains/{id}/check',
    tags: ['admin'],
    security: AUTH_SECURITY,
    request: { params: idParam },
    responses: {
      ...problems('bad-request', 'unauthorized', 'not-found'),
      200: {
        content: { 'application/json': { schema: adminDomainSchema } },
        description: 'The domain after a status check',
      },
    },
  });

  const restoreRoute = createRoute({
    method: 'post',
    path: '/admin/domains/{id}/restore',
    tags: ['admin'],
    security: AUTH_SECURITY,
    request: { params: idParam },
    responses: {
      ...problems('bad-request', 'unauthorized', 'not-found', 'conflict'),
      200: {
        content: { 'application/json': { schema: adminDomainSchema } },
        description: 'The failed domain, active again',
      },
    },
  });

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/admin/domains/{id}',
    tags: ['admin'],
    security: AUTH_SECURITY,
    request: { params: idParam },
    responses: {
      ...problems('bad-request', 'unauthorized', 'not-found'),
      204: { description: 'Domain removed' },
    },
  });

  app.openapi(listRoute, async (c) => {
    const rows = await domains.list();
    const list = await Promise.all(rows.map((r) => view(r.id)));
    return c.json(
      { configured: domains.configured, cnameTarget: await domains.cnameTarget(), domains: list },
      200,
    );
  });

  app.openapi(assignRoute, async (c) => {
    const res = await domains.assign(c.req.valid('json'), getUser(c).id, {
      requestId: c.get('requestId'),
    });
    if (!res.ok) {
      throw unprocessable(`Domain refused: ${res.reason}`, '/problems/domain-refused', res.reason);
    }
    return c.json(await view(res.domain.id), 201);
  });

  app.openapi(checkRoute, async (c) => {
    const { id } = c.req.valid('param');
    if (!(await domains.check(id, { requestId: c.get('requestId') }, getUser(c).id))) {
      throw notFound('Domain not found');
    }
    return c.json(await view(id), 200);
  });

  app.openapi(restoreRoute, async (c) => {
    const { id } = c.req.valid('param');
    const res = await domains.restore(id, getUser(c).id, { requestId: c.get('requestId') });
    if (!res) throw notFound('Domain not found');
    if (!res.ok) {
      throw new HttpError(
        409,
        '/problems/domain-restore',
        'Conflict',
        `Not restored: ${res.reason}`,
        undefined,
        {
          extensions: { reason: res.reason },
        },
      );
    }
    return c.json(await view(id), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    if (
      !(await domains.remove(c.req.valid('param').id, getUser(c).id, {
        requestId: c.get('requestId'),
      }))
    ) {
      throw notFound('Domain not found');
    }
    return c.body(null, 204);
  });
}
