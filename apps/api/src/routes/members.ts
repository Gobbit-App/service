import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  inviteCreateSchema,
  inviteResponseSchema,
  memberListSchema,
  memberRolePatchSchema,
  memberLookupRequest,
  memberLookupResponse,
  memberSchema,
} from '@gobbit/shared';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { getUser } from '../lib/current-user';
import { AUTH_SECURITY, problems } from '../lib/openapi';

const deckParams = z.object({ id: z.string().min(1) });

export function registerMembersRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  const listRoute = createRoute({
    method: 'get',
    path: '/decks/{id}/members',
    tags: ['members'],
    security: AUTH_SECURITY,
    request: { params: deckParams },
    responses: {
      200: {
        content: { 'application/json': { schema: memberListSchema } },
        description: 'Implicit owners and every live membership (pending or accepted)',
      },
      ...problems('unauthorized', 'forbidden', 'not-found'),
    },
  });

  app.openapi(listRoute, async (c) => {
    const user = getUser(c);
    const { id } = c.req.valid('param');
    const data = await services.members.list(user, id);
    return c.json({ data }, 200);
  });

  const removeRoute = createRoute({
    method: 'delete',
    path: '/decks/{id}/members/{userId}',
    tags: ['members'],
    security: AUTH_SECURITY,
    request: { params: deckParams.extend({ userId: z.uuid() }) },
    responses: {
      204: { description: 'Membership removed (soft)' },
      ...problems('bad-request', 'unauthorized', 'forbidden', 'not-found'),
    },
  });

  app.openapi(removeRoute, async (c) => {
    const user = getUser(c);
    const { id, userId } = c.req.valid('param');
    await services.members.remove(user, id, userId, { requestId: c.get('requestId') });
    return c.body(null, 204);
  });

  const roleRoute = createRoute({
    method: 'patch',
    path: '/decks/{id}/members/{userId}',
    tags: ['members'],
    security: AUTH_SECURITY,
    request: {
      params: deckParams.extend({ userId: z.uuid() }),
      body: { content: { 'application/json': { schema: memberRolePatchSchema } }, required: true },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: memberSchema } },
        description:
          'Role changed (D185; owners only). 409 own-role, implicit-owner, invite-pending or last-owner',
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

  app.openapi(roleRoute, async (c) => {
    const user = getUser(c);
    const { id, userId } = c.req.valid('param');
    const { role } = c.req.valid('json');
    return c.json(await services.members.changeRole(user, id, userId, role), 200);
  });

  const inviteRoute = createRoute({
    method: 'post',
    path: '/decks/{id}/invites',
    tags: ['members'],
    security: AUTH_SECURITY,
    request: {
      params: deckParams,
      body: { content: { 'application/json': { schema: inviteCreateSchema } }, required: true },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: inviteResponseSchema } },
        description: 'Invite resent to a pending member',
      },
      201: {
        content: { 'application/json': { schema: inviteResponseSchema } },
        description: 'Pending membership created and invite sent',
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

  app.openapi(inviteRoute, async (c) => {
    const user = getUser(c);
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const { member, created } = await services.members.invite(user, id, input, {
      requestId: c.get('requestId'),
    });
    return created ? c.json({ member }, 201) : c.json({ member }, 200);
  });

  const cancelInviteRoute = createRoute({
    method: 'delete',
    path: '/decks/{id}/invites/{inviteId}',
    tags: ['members'],
    security: AUTH_SECURITY,
    request: { params: deckParams.extend({ inviteId: z.uuid() }) },
    responses: {
      204: { description: 'Address invite cancelled and its unused links expired' },
      ...problems('bad-request', 'unauthorized', 'forbidden', 'not-found'),
    },
  });

  app.openapi(cancelInviteRoute, async (c) => {
    const { id, inviteId } = c.req.valid('param');
    await services.members.cancelInvite(getUser(c), id, inviteId, {
      requestId: c.get('requestId'),
    });
    return c.body(null, 204);
  });

  const lookupRoute = createRoute({
    method: 'post',
    path: '/members/lookup',
    tags: ['members'],
    security: AUTH_SECURITY,
    request: {
      body: { content: { 'application/json': { schema: memberLookupRequest } }, required: true },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: memberLookupResponse } },
        description:
          'Exact username, or exact email for a member who shares a deck with the caller (D424). A miss is `{ member: null }` whatever the reason; never returns an email',
      },
      ...problems('bad-request', 'validation', 'unauthorized', 'rate-limited'),
    },
  });

  app.openapi(lookupRoute, async (c) => {
    const result = await services.profile.lookup(
      getUser(c),
      c.req.valid('json').query,
      c.get('requestId'),
    );
    return c.json(result, 200);
  });
}
