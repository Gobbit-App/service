import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { MEDIA_MAX_BYTES_DEFAULTS, appConfigSchema, type AppConfig } from '@gobbit/shared';
import type { AppEnv } from '../types';
import { mediaMaxBytes, type Env } from '../env';
import { cloudNameFrom } from '../lib/cloudinary-url';
import { vapidFrom } from '../push/push-sender';
import { analyticsHead } from '../public/analytics';
import {
  askEnabled,
  emailIngestDomain,
  hasEmbeddingProvider,
  hasExtractProvider,
} from '../ai/providers';

type ConfigEnv = Pick<
  Env,
  | 'CLOUDINARY_URL'
  | 'GIT_SHA'
  | 'GOOGLE_CLIENT_ID'
  | 'GOOGLE_CLIENT_SECRET'
  | 'OPENROUTER_API_KEY'
  | 'OPENAI_API_KEY'
  | 'ANTHROPIC_API_KEY'
  | 'INGEST_EMAIL_DOMAIN'
  | 'RESEND_WEBHOOK_SECRET'
  | 'RESEND_API_KEY'
  | 'SHORTCUT_URL'
  | 'ANALYTICS_SITE_ID'
  | 'VAPID_PUBLIC_KEY'
  | 'VAPID_PRIVATE_KEY'
  | 'VAPID_SUBJECT'
> &
  // ASK_ENABLED defaults to false at runtime (env.ts); optional so tests can pass a partial env.
  Partial<Pick<Env, 'ASK_ENABLED'>> &
  // API_URL is always set at runtime (env.ts defaults it); optional so tests can pass a partial env.
  Partial<Pick<Env, 'API_URL' | 'APP_URL'>> &
  // D393: optional so tests can pass a partial env; the shared defaults fill the gaps.
  Partial<Pick<Env, 'MEDIA_MAX_BYTES_PDF' | 'MEDIA_MAX_BYTES_AUDIO' | 'MEDIA_MAX_BYTES_VIDEO'>>;

/** Browsers and the web image may cache the config for five minutes (D55). */
export const CONFIG_CACHE_CONTROL = 'public, max-age=300';

/**
 * D55: the public config is derived from env once; only the cloud name leaves the server.
 * D253: the analytics site id is public already (031's landing tag).
 */
export function buildAppConfig(env: ConfigEnv): AppConfig {
  return appConfigSchema.parse({
    cloudinaryCloudName: cloudNameFrom(env.CLOUDINARY_URL),
    commit: env.GIT_SHA ?? 'dev',
    host: null,
    search: {
      semantic: hasEmbeddingProvider(env),
      ask: askEnabled(env),
    },
    ingest: {
      enabled: hasExtractProvider(env),
      emailDomain: hasExtractProvider(env) ? emailIngestDomain(env) : null,
      shortcutUrl: env.SHORTCUT_URL ?? null,
    },
    // D253: the SPA loads the tracker only when this is set.
    analytics: env.API_URL
      ? (analyticsHead({ ...env, API_URL: env.API_URL, APP_URL: env.APP_URL }) ?? null)
      : null,
    // D296: the browser needs the VAPID public key to subscribe; null = push off.
    push: (() => {
      const vapid = vapidFrom(env);
      return vapid ? { publicKey: vapid.publicKey } : null;
    })(),
    auth: { google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) },
    // D393: the composer shows each kind's limit before asking for a signature.
    media: {
      maxBytes: mediaMaxBytes({
        MEDIA_MAX_BYTES_PDF: env.MEDIA_MAX_BYTES_PDF ?? MEDIA_MAX_BYTES_DEFAULTS.pdf,
        MEDIA_MAX_BYTES_AUDIO: env.MEDIA_MAX_BYTES_AUDIO ?? MEDIA_MAX_BYTES_DEFAULTS.audio,
        MEDIA_MAX_BYTES_VIDEO: env.MEDIA_MAX_BYTES_VIDEO ?? MEDIA_MAX_BYTES_DEFAULTS.video,
      }),
    },
  });
}

/** Registers `GET /config` (public, no auth). */
export function registerConfigRoutes(app: OpenAPIHono<AppEnv>, env: ConfigEnv): void {
  const config = buildAppConfig(env);
  const mainUrl = new URL(env.APP_URL ?? env.API_URL ?? 'http://localhost').origin;

  const route = createRoute({
    method: 'get',
    path: '/config',
    tags: ['config'],
    responses: {
      200: {
        content: { 'application/json': { schema: appConfigSchema } },
        description: 'Public runtime configuration for the web app',
      },
    },
  });

  app.openapi(route, (c) => {
    c.header('Cache-Control', CONFIG_CACHE_CONTROL);
    const h = c.var.host;
    const host =
      h?.kind === 'deck'
        ? {
            deckId: h.deckId,
            slug: h.slug,
            name: h.name,
            language: h.language,
            mainUrl,
          }
        : null;
    return c.json({ ...config, host }, 200);
  });
}
