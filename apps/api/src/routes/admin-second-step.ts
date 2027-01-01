import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { secondStepResetSchema } from '@gobbit/shared';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { AUTH_SECURITY, problems } from '../lib/openapi';
import { getAdmin } from './admin-waitlist';

/** 072 D730: registered after the `/admin/*` platform-admin guard (`admin-waitlist.ts`). */
export function registerAdminSecondStepRoutes(app: OpenAPIHono<AppEnv>, services: Services): void {
  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/second-step-reset',
      tags: ['admin'],
      security: AUTH_SECURITY,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: secondStepResetSchema } },
        },
      },
      responses: {
        204: { description: 'Reset: no method, no session, no remembered device; mailed' },
        ...problems('validation', 'unauthorized', 'forbidden', 'not-found'),
      },
    }),
    async (c) => {
      const admin = getAdmin(c);
      await services.secondStep.reset(
        { userId: admin.id, secondStepAt: admin.secondStepAt, requestId: c.get('requestId') },
        c.req.valid('json').email,
      );
      return c.body(null, 204);
    },
  );
}
