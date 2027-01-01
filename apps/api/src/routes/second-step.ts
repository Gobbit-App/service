import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  passkeyAnswerSchema,
  passkeyCreateSchema,
  passkeyOptionsSchema,
  secondStepAppConfirmSchema,
  secondStepAppSetupSchema,
  secondStepCodeSchema,
  secondStepMethodsSchema,
  secondStepMethodAddedSchema,
  secondStepRecoveryCodesSchema,
  secondStepStatusSchema,
} from '@gobbit/shared';
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { routePath } from 'hono/route';
import type { Env } from '../env';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import type { SecondStepActor } from '../services/second-step.service';
import { cookieSessionRequired, unauthorized } from '../errors/http-errors';
import { problems } from '../lib/openapi';
import { deviceCookie, deviceCookieName } from '../lib/cookies';

/** 072: the settings are for a person at a browser, never a bearer token. */
function cookieActor(c: Context<AppEnv>): SecondStepActor {
  const auth = c.get('auth');
  if (!auth) throw unauthorized('Authentication required');
  if (auth.via !== 'cookie' || auth.session.kind !== 'cookie') throw cookieSessionRequired();
  return {
    userId: auth.user.id,
    sessionId: auth.session.id,
    email: auth.user.email,
    secondStepAt: auth.user.secondStepAt,
    requestId: c.get('requestId'),
    domainId: auth.session.domainId ?? null,
    route: routePath(c),
  };
}

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { 'application/json': { schema } },
  description,
});
const body = <T extends z.ZodType>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

const base = {
  tags: ['auth'],
  security: [{ SessionCookie: [] as string[] }],
};

export function registerSecondStepRoutes(
  app: OpenAPIHono<AppEnv>,
  services: Services,
  env: Pick<Env, 'COOKIE_SECURE'>,
): void {
  const { secondStep } = services;

  const choice = (c: Context<AppEnv>, remember: boolean) => ({
    remember,
    deviceToken: getCookie(c, deviceCookieName(c.get('host').kind === 'deck')),
  });
  /** 204, with the device cookie only when the device was remembered. */
  const passed = (c: Context<AppEnv>, { deviceToken }: { deviceToken: string | null }) => {
    if (deviceToken) {
      const deckHost = c.get('host').kind === 'deck';
      c.header('Set-Cookie', deviceCookie(deviceToken, { secure: env.COOKIE_SECURE, deckHost }));
    }
    return c.body(null, 204);
  };

  app.openapi(
    createRoute({
      ...base,
      method: 'get',
      path: '/auth/second-step',
      responses: {
        200: json(secondStepMethodsSchema, 'Which methods can pass the second step'),
        ...problems('unauthorized', 'forbidden'),
      },
    }),
    async (c) => c.json(await secondStep.methods(cookieActor(c)), 200),
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/auth/second-step',
      request: body(secondStepCodeSchema),
      responses: {
        204: { description: 'Passed; with `remember`, the device cookie is set' },
        ...problems('validation', 'unauthorized', 'forbidden', 'unprocessable', 'rate-limited'),
      },
    }),
    async (c) => {
      const actor = cookieActor(c);
      const { code, remember } = c.req.valid('json');
      return passed(c, await secondStep.verify(actor, code, choice(c, remember)));
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/auth/second-step/passkey-options',
      responses: {
        200: json(passkeyOptionsSchema, "The browser's request options"),
        ...problems('unauthorized', 'forbidden', 'unprocessable'),
      },
    }),
    async (c) => c.json(await secondStep.verifyPasskeyOptions(cookieActor(c)), 200),
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/auth/second-step/passkey',
      request: body(passkeyAnswerSchema),
      responses: {
        204: { description: 'Passed; with `remember`, the device cookie is set' },
        ...problems('validation', 'unauthorized', 'forbidden', 'unprocessable'),
      },
    }),
    async (c) => {
      const actor = cookieActor(c);
      const { credential, remember } = c.req.valid('json');
      return passed(c, await secondStep.verifyPasskey(actor, credential, choice(c, remember)));
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'get',
      path: '/me/second-step',
      responses: {
        200: json(secondStepStatusSchema, 'The methods in place; never a secret'),
        ...problems('unauthorized', 'forbidden'),
      },
    }),
    async (c) => c.json(await secondStep.status(cookieActor(c)), 200),
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/me/second-step/app',
      responses: {
        200: json(secondStepAppSetupSchema, 'The key to add to an authenticator app'),
        ...problems('unauthorized', 'forbidden', 'conflict'),
      },
    }),
    async (c) => {
      const setup = await secondStep.startApp(cookieActor(c));
      c.header('Cache-Control', 'no-store');
      return c.json(setup, 200);
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/me/second-step/app/confirm',
      request: body(secondStepAppConfirmSchema),
      responses: {
        200: json(secondStepMethodAddedSchema, 'Added; recovery codes for the first method only'),
        ...problems(
          'validation',
          'unauthorized',
          'forbidden',
          'conflict',
          'unprocessable',
          'rate-limited',
        ),
      },
    }),
    async (c) => {
      const added = await secondStep.confirmApp(cookieActor(c), c.req.valid('json').code);
      c.header('Cache-Control', 'no-store');
      return c.json(added, 200);
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'delete',
      path: '/me/second-step/app',
      responses: {
        204: { description: 'Removed' },
        ...problems('unauthorized', 'forbidden', 'not-found'),
      },
    }),
    async (c) => {
      await secondStep.removeApp(cookieActor(c));
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/me/second-step/passkeys/options',
      responses: {
        200: json(passkeyOptionsSchema, "The browser's creation options"),
        ...problems('unauthorized', 'forbidden', 'conflict'),
      },
    }),
    async (c) => c.json(await secondStep.passkeyOptions(cookieActor(c)), 200),
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/me/second-step/passkeys',
      request: body(passkeyCreateSchema),
      responses: {
        200: json(secondStepMethodAddedSchema, 'Added; recovery codes for the first method only'),
        ...problems('validation', 'unauthorized', 'forbidden', 'conflict', 'unprocessable'),
      },
    }),
    async (c) => {
      const added = await secondStep.addPasskey(cookieActor(c), c.req.valid('json').credential);
      c.header('Cache-Control', 'no-store');
      return c.json(added, 200);
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'delete',
      path: '/me/second-step/passkeys/{id}',
      request: { params: z.object({ id: z.uuid() }) },
      responses: {
        204: { description: 'Removed' },
        ...problems('validation', 'unauthorized', 'forbidden', 'not-found'),
      },
    }),
    async (c) => {
      await secondStep.removePasskey(cookieActor(c), c.req.valid('param').id);
      return c.body(null, 204);
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'post',
      path: '/me/second-step/recovery-codes',
      responses: {
        200: json(secondStepRecoveryCodesSchema, 'New codes; the old ones stop working'),
        ...problems('unauthorized', 'forbidden', 'conflict'),
      },
    }),
    async (c) => {
      const codes = await secondStep.replaceRecoveryCodes(cookieActor(c));
      c.header('Cache-Control', 'no-store');
      return c.json(codes, 200);
    },
  );

  app.openapi(
    createRoute({
      ...base,
      method: 'delete',
      path: '/me/second-step/devices',
      responses: {
        204: { description: 'Every remembered device is forgotten' },
        ...problems('unauthorized', 'forbidden'),
      },
    }),
    async (c) => {
      await secondStep.forgetDevices(cookieActor(c));
      return c.body(null, 204);
    },
  );
}
