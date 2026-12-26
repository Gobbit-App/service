import type { OpenAPIHono } from '@hono/zod-openapi';
import type { Env } from '../env';
import type { AppEnv } from '../types';
import { privacyPage } from '../public/privacy';
import { PRIVACY_PATH } from '../public/public-url';
import { PAGE_CACHE_CONTROL } from '../public/responses';
import { buildAppConfig } from './config';

/** E7a: the privacy notice, the same HTML with or without a session, outside OpenAPI like `/welcome`. */
export function registerPrivacyRoutes(app: OpenAPIHono<AppEnv>, env: Env): void {
  const page = privacyPage({
    origin: env.APP_URL ?? new URL(env.API_URL).origin,
    config: buildAppConfig(env),
    days: env,
  });
  app.get(PRIVACY_PATH, (c) => c.html(page, 200, { 'Cache-Control': PAGE_CACHE_CONTROL }));
}
