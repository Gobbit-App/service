import { z } from 'zod';
import {
  MAGIC_LINK_TTL_MINUTES_DEFAULT,
  INVITE_TTL_DAYS_DEFAULT,
  MEMBER_INVITE_TTL_DAYS_DEFAULT,
  INVITE_LINKS_WAITING_MAX_DEFAULT,
  RATE_MAGIC_LINK_PER_IP_DEFAULT,
  RATE_CALLBACK_PER_IP_DEFAULT,
  PROFILE_LOOKUP_RATE_PER_HOUR_DEFAULT,
  PROFILE_UPDATE_RATE_PER_HOUR_DEFAULT,
  USERNAME_HOLD_DAYS_DEFAULT,
  SESSION_TTL_DAYS_DEFAULT,
  SENSITIVE_SECOND_CHECK_WINDOW_DEFAULT,
  DEFAULT_EMBEDDING_MODEL,
  INGEST_DAILY_CAP,
  IMPORT_DAILY_CAP_DEFAULT,
  WAITLIST_JOIN_PER_IP_PER_HOUR,
  WAITLIST_JOIN_PER_EMAIL_PER_HOUR,
  ITEM_CREATE_PER_USER_PER_MINUTE,
  ITEM_CREATE_PER_ADMIN_PER_MINUTE,
  ITEM_CREATE_PER_USER_PER_HOUR,
  ITEM_CREATE_PER_ADMIN_PER_HOUR,
  WRITE_PER_USER_PER_MINUTE,
  WAITLIST_INVITE_TTL_DAYS_DEFAULT,
  REMINDER_MAX_DEADLINE_DAYS,
  REMINDER_MAX_SHOW_BEFORE_DAYS,
  REMINDER_RESOLUTION_MAX,
  NOTIFY_MAX_ATTEMPTS,
  NOTIFY_RETRY_BASE_SECONDS,
  REMINDER_SWEEP_BATCH,
  LINK_IMAGE_TRIES,
  LINK_ARTICLE_IMAGE_MIN_PX,
  LINK_LOOKUP_TIMEOUT_MS,
  MEDIA_MAX_BYTES_DEFAULTS,
  MEDIA_SINGLE_UPLOAD_MAX_BYTES,
  MEDIA_VERIFY_BATCH,
  INGEST_BODY_MAX_BYTES,
  INGEST_MAX_BYTES_DEFAULTS,
  type MediaMaxBytes,
} from '@gobbit/shared';
import {
  EVENT_ALLDAY_NOTICE_HOUR,
  EVENT_LOCATION_MAX,
  EVENT_NOTICE_GRACE_MINUTES,
  EVENT_NOTIFY_BEFORE_MAX_DAYS,
  EVENT_NOTIFY_TIMES_MAX,
  EVENT_START_MAX_DAYS,
  INGEST_DEFAULT_TIME_ZONE,
} from '@gobbit/shared/event-constants';
import { isTimeZone } from '@gobbit/shared/reminders';
import { registrationModes } from '@gobbit/shared/auth';
import {
  RESEND_DAILY_LIMIT_DEFAULT,
  RESEND_MONTHLY_LIMIT_DEFAULT,
  CLOUDINARY_CREDITS_LIMIT_DEFAULT,
} from '@gobbit/shared/usage-limits';
import { cloudNameFrom } from './lib/cloudinary-url';
import { DEFAULT_MEDIA_ROOT, MEDIA_ROOT_PATTERN } from './media/root-folder';

const stripTrailingSlash = (url: string): string => url.replace(/\/+$/, '');

const bool = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((v) => v === 'true');

/** D239: development-only fallback; production must set its own LOG_HASH_KEY. */
export const DEV_LOG_HASH_KEY = 'gobbit-development-log-hash-key-not-secret';

/** D723: development-only fallback; production must set its own SECOND_STEP_KEY. */
export const DEV_SECOND_STEP_KEY = 'gobbit-development-second-step-key-not-secret';

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

/** An https:// URL; the message names the variable so a bad deploy says which one. */
const httpsUrl = (name: string) => z.url().regex(/^https:\/\//, `${name} must be an https:// URL`);

/** D393: a per-kind upload limit, at most the provider's single-request ceiling. */
const mediaLimit = (fallback: number) =>
  z.coerce.number().int().positive().max(MEDIA_SINGLE_UPLOAD_MAX_BYTES).default(fallback);

/** D393: a per-kind ingest limit, at most the share body limit (the file travels in it). */
const ingestLimit = (fallback: number) =>
  z.coerce.number().int().positive().max(INGEST_BODY_MAX_BYTES).default(fallback);

/** D299: an env value that may only lower a shared cap. */
const cappedInt = (cap: number) => z.coerce.number().int().positive().max(cap).default(cap);

/** `a, b,,c` → `['a', 'b', 'c']`. */
const commaList = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
  );

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  API_URL: z.url().optional(),
  APP_URL: z.url().optional(),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECURE: bool('true'),
  CORS_ORIGINS: commaList,
  MAIL_PROVIDER: z.enum(['resend', 'console', 'smtp']).default('console'),
  RESEND_API_KEY: z.string().optional(),
  /** D435: required when MAIL_PROVIDER=smtp, ignored otherwise. */
  SMTP_URL: z.string().optional(),
  /** D544: Google sign-in is on only when both id and secret are set. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_ISSUER_URL: z.url().default('https://accounts.google.com'),
  /** 062: custom deck domains are on only with the token and zone; one pair per environment (D616). */
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  CLOUDFLARE_ZONE_ID: z.string().optional(),
  CLOUDFLARE_API_URL: z.url().default('https://api.cloudflare.com/client/v4'),
  MAGIC_LINK_PER_IP_PER_HOUR: positiveInt(RATE_MAGIC_LINK_PER_IP_DEFAULT),
  CALLBACK_PER_IP_PER_HOUR: positiveInt(RATE_CALLBACK_PER_IP_DEFAULT),
  MAIL_FROM: z.string().optional(),
  ALLOW_CONSOLE_MAIL: bool('false'),
  MAGIC_LINK_TTL_MINUTES: positiveInt(MAGIC_LINK_TTL_MINUTES_DEFAULT),
  INVITE_TTL_DAYS: positiveInt(INVITE_TTL_DAYS_DEFAULT),
  MEMBER_INVITE_TTL_DAYS: positiveInt(MEMBER_INVITE_TTL_DAYS_DEFAULT),
  INVITE_LINKS_WAITING_MAX: positiveInt(INVITE_LINKS_WAITING_MAX_DEFAULT),
  /** 046: days a released username stays reserved for its previous owner. */
  USERNAME_HOLD_DAYS: positiveInt(USERNAME_HOLD_DAYS_DEFAULT),
  /** 046: profile lookups per member per hour. */
  PROFILE_LOOKUP_RATE_PER_HOUR: positiveInt(PROFILE_LOOKUP_RATE_PER_HOUR_DEFAULT),
  /** 046: profile saves per member per hour. */
  PROFILE_UPDATE_RATE_PER_HOUR: positiveInt(PROFILE_UPDATE_RATE_PER_HOUR_DEFAULT),
  SESSION_TTL_DAYS: positiveInt(SESSION_TTL_DAYS_DEFAULT),
  CLIENT_IP_HEADER: z.string().optional(),
  /** Commit the image was built from (Docker build arg); reported by /health so smoke can wait for a deploy. */
  GIT_SHA: z.string().optional(),
  /** Cloudinary credentials URL (key, secret, cloud name) — image delivery and OG cache (D55, D60). */
  CLOUDINARY_URL: z.string().optional(),
  /** Parent folder of every upload; environments sharing one Cloudinary account each need their own. */
  CLOUDINARY_ROOT_FOLDER: z
    .string()
    .regex(MEDIA_ROOT_PATTERN, 'must be folder names separated by "/"')
    .default(DEFAULT_MEDIA_ROOT),
  /** Optional; one key for embeddings and Ask, preferred over the direct keys below. Never logged. */
  OPENROUTER_API_KEY: z.string().optional(),
  /** 059: metrics listener port; none when unset. */
  METRICS_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  RESEND_DAILY_LIMIT: positiveInt(RESEND_DAILY_LIMIT_DEFAULT),
  RESEND_MONTHLY_LIMIT: positiveInt(RESEND_MONTHLY_LIMIT_DEFAULT),
  CLOUDINARY_CREDITS_LIMIT: positiveInt(CLOUDINARY_CREDITS_LIMIT_DEFAULT),
  MODEL_DAILY_BUDGET_USD: z.coerce.number().positive().optional(),
  OPENROUTER_MANAGEMENT_KEY: z.string().optional(),
  /** D73: optional; without an embedding key search is text-only and no embedding jobs run. Never logged. */
  OPENAI_API_KEY: z.string().optional(),
  /** D77: optional; without an Ask key Ask answers 503 and /config hides it. Never logged. */
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Stored model identity (bare OpenAI id); OpenRouter is sent `openai/<id>`. */
  EMBEDDING_MODEL: z.string().default(DEFAULT_EMBEDDING_MODEL),
  /** D385: Ask is off unless `true` (not ready for users); still needs an Ask provider key. */
  ASK_ENABLED: bool('false'),
  /** Provider-specific id; unset → the provider's Haiku default (see ai/providers.ts). */
  ASK_MODEL: z.string().optional(),
  /** D72: concurrent embed-item jobs per worker process. */
  WORKER_CONCURRENCY: positiveInt(2),
  /** D342: dead man's switches (Healthchecks.io ping URLs), one per process. Unset → no pings. */
  HEALTHCHECK_WORKER_URL: httpsUrl('HEALTHCHECK_WORKER_URL').optional(),
  HEALTHCHECK_API_URL: httpsUrl('HEALTHCHECK_API_URL').optional(),
  /** D105: provider-specific extraction model; unset → the provider's Haiku default. */
  EXTRACT_MODEL: z.string().optional(),
  /** D105: the one retry when confidence is low; unset → the provider's Sonnet default. */
  EXTRACT_ESCALATION_MODEL: z.string().optional(),
  /** Cards created per person per minute (in memory) and per hour (`rate_limit_counters`). */
  ITEM_CREATE_PER_USER_PER_MINUTE: positiveInt(ITEM_CREATE_PER_USER_PER_MINUTE),
  ITEM_CREATE_PER_USER_PER_HOUR: positiveInt(ITEM_CREATE_PER_USER_PER_HOUR),
  /** The same for platform admins, and for owners and maintainers of a communal deck. */
  ITEM_CREATE_PER_ADMIN_PER_MINUTE: positiveInt(ITEM_CREATE_PER_ADMIN_PER_MINUTE),
  ITEM_CREATE_PER_ADMIN_PER_HOUR: positiveInt(ITEM_CREATE_PER_ADMIN_PER_HOUR),
  /** Every other signed-in write per person per minute, in memory. */
  WRITE_PER_USER_PER_MINUTE: positiveInt(WRITE_PER_USER_PER_MINUTE),
  /** D101: ingest jobs per user per rolling day. */
  INGEST_DAILY_CAP: positiveInt(INGEST_DAILY_CAP),
  /** D447: import rows per user per rolling day (the `import` channel counts rows, D190). */
  INGEST_IMPORT_DAILY_CAP: positiveInt(IMPORT_DAILY_CAP_DEFAULT),
  /** D104: email-in is on only when the domain, the webhook secret and RESEND_API_KEY are set. */
  INGEST_EMAIL_DOMAIN: z.string().optional(),
  /** D104: Svix signing secret of the Resend inbound webhook. Never logged. */
  RESEND_WEBHOOK_SECRET: z.string().optional(),
  /** iCloud link of the published "Share to Gobbit" Shortcut, shown in settings. */
  SHORTCUT_URL: z.url().optional(),
  /** D239: HMAC key for `emailHash`/`ipHash` in decision events. Required in production. Never logged. */
  LOG_HASH_KEY: z.string().min(32, 'LOG_HASH_KEY must be at least 32 characters').optional(),
  /** D723: seals authenticator app keys in the database. Required in production. Never logged. */
  SECOND_STEP_KEY: z.string().min(32, 'SECOND_STEP_KEY must be at least 32 characters').optional(),
  /** D734: hours a second step stays recent enough for a sensitive change. */
  SENSITIVE_SECOND_CHECK_WINDOW: z.coerce
    .number()
    .int()
    .min(1)
    .max(24)
    .default(SENSITIVE_SECOND_CHECK_WINDOW_DEFAULT),
  /** D219: waitlist joins (and confirms) per IP per hour, in memory. */
  WAITLIST_JOIN_PER_IP_PER_HOUR: positiveInt(WAITLIST_JOIN_PER_IP_PER_HOUR),
  /** D219: waitlist joins per email per hour (`rate_limit_counters`). */
  WAITLIST_JOIN_PER_EMAIL_PER_HOUR: positiveInt(WAITLIST_JOIN_PER_EMAIL_PER_HOUR),
  /** D222: `waitlist` sends unknown emails to the waitlist; `open` lets anyone register. */
  REGISTRATION_MODE: z.enum(registrationModes).default('waitlist'),
  /** D232: Umami website id; when set, the landing page carries the tracker tag. Off when unset. */
  ANALYTICS_SITE_ID: z.uuid('ANALYTICS_SITE_ID must be a UUID').optional(),
  /** 032 (D234): comma-separated emails that may run `/admin/*`; trimmed and lower-cased. */
  PLATFORM_ADMINS: commaList.transform((list) => list.map((email) => email.toLowerCase())),
  /** 032: lifetime of the sign-in link in the "You're in" email. */
  WAITLIST_INVITE_TTL_DAYS: positiveInt(WAITLIST_INVITE_TTL_DAYS_DEFAULT),
  /** D299: furthest reminder deadline from now, in days (may only lower the shared cap). */
  REMINDER_MAX_DEADLINE_DAYS: cappedInt(REMINDER_MAX_DEADLINE_DAYS),
  /** D299: longest reminder show-before period, in days (may only lower the shared cap). */
  REMINDER_MAX_SHOW_BEFORE_DAYS: cappedInt(REMINDER_MAX_SHOW_BEFORE_DAYS),
  /** D299: longest dismiss resolution, in characters (may only lower the shared cap). */
  REMINDER_RESOLUTION_MAX: cappedInt(REMINDER_RESOLUTION_MAX),
  /** D295: send attempts per reminder notification before it is marked failed. */
  NOTIFY_MAX_ATTEMPTS: positiveInt(NOTIFY_MAX_ATTEMPTS),
  /** D295: first retry delay in seconds; doubles with each attempt. */
  NOTIFY_RETRY_BASE_SECONDS: positiveInt(NOTIFY_RETRY_BASE_SECONDS),
  /** D295: due reminders claimed per sweep tick. */
  REMINDER_SWEEP_BATCH: positiveInt(REMINDER_SWEEP_BATCH),
  /** D349: preview image candidates the snapshot job tries per card. */
  LINK_IMAGE_TRIES: positiveInt(LINK_IMAGE_TRIES),
  /** D344: smallest stated width (px) of an in-article image used as a preview. */
  LINK_ARTICLE_IMAGE_MIN_PX: positiveInt(LINK_ARTICLE_IMAGE_MIN_PX),
  /** D345: host lookup (oEmbed) timeout in ms. */
  LINK_LOOKUP_TIMEOUT_MS: positiveInt(LINK_LOOKUP_TIMEOUT_MS),
  /** D393: editor upload limit for a PDF, in bytes (single-request uploads cap it at 100 MB). */
  MEDIA_MAX_BYTES_PDF: mediaLimit(MEDIA_MAX_BYTES_DEFAULTS.pdf),
  /** D393: editor upload limit for an audio file, in bytes. */
  MEDIA_MAX_BYTES_AUDIO: mediaLimit(MEDIA_MAX_BYTES_DEFAULTS.audio),
  /** D393: editor upload limit for a video, in bytes. */
  MEDIA_MAX_BYTES_VIDEO: mediaLimit(MEDIA_MAX_BYTES_DEFAULTS.video),
  /** D390: recorded files the daily sweep checks against the provider per run. */
  MEDIA_VERIFY_BATCH: positiveInt(MEDIA_VERIFY_BATCH),
  /** D393: largest PDF a share may carry, in bytes (within the 25 MB share body). */
  INGEST_MAX_BYTES_PDF: ingestLimit(INGEST_MAX_BYTES_DEFAULTS.pdf),
  /** D393: largest audio file a share may carry, in bytes. */
  INGEST_MAX_BYTES_AUDIO: ingestLimit(INGEST_MAX_BYTES_DEFAULTS.audio),
  /** D393: largest video a share may carry, in bytes. */
  INGEST_MAX_BYTES_VIDEO: ingestLimit(INGEST_MAX_BYTES_DEFAULTS.video),
  /** D371: most notify-before times per event (may only lower the shared cap). */
  EVENT_NOTIFY_TIMES_MAX: cappedInt(EVENT_NOTIFY_TIMES_MAX),
  /** D371: longest notify-before, in days (may only lower the shared cap). */
  EVENT_NOTIFY_BEFORE_MAX_DAYS: cappedInt(EVENT_NOTIFY_BEFORE_MAX_DAYS),
  /** D371: furthest event start from now, in days (may only lower the shared cap). */
  EVENT_START_MAX_DAYS: cappedInt(EVENT_START_MAX_DAYS),
  /** D371: longest event location, in characters (may only lower the shared cap). */
  EVENT_LOCATION_MAX: cappedInt(EVENT_LOCATION_MAX),
  /** D371: hour (0–23, event zone) all-day event notices go out. */
  EVENT_ALLDAY_NOTICE_HOUR: z.coerce
    .number()
    .int()
    .min(0)
    .max(23)
    .default(EVENT_ALLDAY_NOTICE_HOUR),
  /** D360: a notice missed by downtime is still sent up to this many minutes after the start. */
  EVENT_NOTICE_GRACE_MINUTES: z.coerce.number().int().min(0).default(EVENT_NOTICE_GRACE_MINUTES),
  /** D374: zone of shared events whose share carries none (IANA). */
  INGEST_DEFAULT_TIME_ZONE: z
    .string()
    .refine(isTimeZone, 'INGEST_DEFAULT_TIME_ZONE must be an IANA time zone')
    .default(INGEST_DEFAULT_TIME_ZONE),
  /** D296: Web Push (VAPID) keys; all three or none. Without them push is off. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  /** D296: never logged, never sent to the browser. */
  VAPID_PRIVATE_KEY: z.string().optional(),
  /** D296: `mailto:` or `https:` contact the push services may use. */
  VAPID_SUBJECT: z
    .string()
    .regex(/^(mailto:|https:\/\/)/, 'VAPID_SUBJECT must start with mailto: or https://')
    .optional(),
});

export const envSchema = baseSchema
  .superRefine((data, ctx) => {
    const require = (key: keyof typeof data, message: string) => {
      if (!data[key]) ctx.addIssue({ code: 'custom', path: [key], message });
    };
    if (data.MAIL_PROVIDER === 'resend') {
      require('RESEND_API_KEY', 'RESEND_API_KEY is required when MAIL_PROVIDER=resend');
      require('MAIL_FROM', 'MAIL_FROM is required when MAIL_PROVIDER=resend');
    }
    if (data.MAIL_PROVIDER === 'smtp')
      require('SMTP_URL', 'SMTP_URL is required when MAIL_PROVIDER=smtp');
    if (!data.GOOGLE_CLIENT_ID !== !data.GOOGLE_CLIENT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_CLIENT_ID'],
        message: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together',
      });
    }
    if (data.COOKIE_SECURE && !data.GOOGLE_ISSUER_URL.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_ISSUER_URL'],
        message: 'GOOGLE_ISSUER_URL must be https unless COOKIE_SECURE=false',
      });
    }
    const vapid = [data.VAPID_PUBLIC_KEY, data.VAPID_PRIVATE_KEY, data.VAPID_SUBJECT];
    if (vapid.some(Boolean) && !vapid.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['VAPID_PUBLIC_KEY'],
        message: 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set together',
      });
    }
    if (data.CLOUDINARY_URL !== undefined && cloudNameFrom(data.CLOUDINARY_URL) === null) {
      // Never echo the value: it carries the API secret.
      ctx.addIssue({ code: 'custom', path: ['CLOUDINARY_URL'], message: 'Invalid CLOUDINARY_URL' });
    }
    if (data.NODE_ENV === 'production') {
      require('API_URL', 'API_URL is required in production');
      require('CLOUDINARY_URL', 'CLOUDINARY_URL is required in production');
      require('LOG_HASH_KEY', 'LOG_HASH_KEY is required in production');
      require('SECOND_STEP_KEY', 'SECOND_STEP_KEY is required in production');
      if (data.MAIL_PROVIDER === 'console' && !data.ALLOW_CONSOLE_MAIL) {
        ctx.addIssue({
          code: 'custom',
          path: ['ALLOW_CONSOLE_MAIL'],
          message: 'MAIL_PROVIDER=console in production requires ALLOW_CONSOLE_MAIL=true',
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    API_URL: stripTrailingSlash(data.API_URL ?? `http://localhost:${data.PORT}`),
    APP_URL: data.APP_URL ? stripTrailingSlash(data.APP_URL) : undefined,
    CLIENT_IP_HEADER: data.CLIENT_IP_HEADER?.toLowerCase(),
    LOG_HASH_KEY: data.LOG_HASH_KEY ?? DEV_LOG_HASH_KEY,
    SECOND_STEP_KEY: data.SECOND_STEP_KEY ?? DEV_SECOND_STEP_KEY,
  }));

export type Env = z.output<typeof envSchema>;

/** D393: the effective ingest limit per media kind (photos stay at D101's 8 MB). */
export function ingestMaxBytes(
  env: Pick<Env, 'INGEST_MAX_BYTES_PDF' | 'INGEST_MAX_BYTES_AUDIO' | 'INGEST_MAX_BYTES_VIDEO'>,
): MediaMaxBytes {
  return {
    image: INGEST_MAX_BYTES_DEFAULTS.image,
    pdf: env.INGEST_MAX_BYTES_PDF,
    audio: env.INGEST_MAX_BYTES_AUDIO,
    video: env.INGEST_MAX_BYTES_VIDEO,
  };
}

/** D393: the effective editor upload limit per media kind (photos stay at the D133 cap). */
export function mediaMaxBytes(
  env: Pick<Env, 'MEDIA_MAX_BYTES_PDF' | 'MEDIA_MAX_BYTES_AUDIO' | 'MEDIA_MAX_BYTES_VIDEO'>,
): MediaMaxBytes {
  return {
    image: MEDIA_MAX_BYTES_DEFAULTS.image,
    pdf: env.MEDIA_MAX_BYTES_PDF,
    audio: env.MEDIA_MAX_BYTES_AUDIO,
    video: env.MEDIA_MAX_BYTES_VIDEO,
  };
}

/** Parses and validates the environment; blank values count as unset (compose passes blanks). */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''),
  );
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const messages = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment: ${messages.join('; ')}`);
  }
  return result.data;
}
