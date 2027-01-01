import { OpenAPIHono } from '@hono/zod-openapi';
import { cors } from 'hono/cors';
import type pg from 'pg';
import type { Db } from '@gobbit/db';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './types';
import type { Env } from './env';
import type { Mailer } from './mail/mailer';

import { buildServices } from './services';
import { getMetrics } from './metrics/registry';
import { metricsMiddleware } from './metrics/http-middleware';
import { registerManifestRoutes } from './routes/manifest';
import { hostResolve } from './middleware/host-resolve';
import { requestId } from './middleware/request-id';
import { requestLog } from './middleware/request-log';
import { bodyLimits } from './middleware/body-limit';
import { csrf, csrfOrigins } from './middleware/csrf';
import { sessionAuth } from './middleware/session-auth';
import { secondStepGate } from './middleware/second-step-gate';
import { routeScope } from './middleware/route-scope';
import {
  SECOND_STEP_DECISION_LEVELS,
  type SecondStepDecisions,
} from './services/second-step.events';
import { mainDomainRedirect } from './middleware/main-domain-redirect';
import { deckHostScope } from './middleware/deck-host-scope';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { problemFromZodError, problemResponse } from './errors/http-errors';
import { SESSION_COOKIE } from './lib/cookies';
import { registerHealthRoutes } from './routes/health';
import { registerConfigRoutes } from './routes/config';
import { registerAuthRoutes } from './routes/auth';
import { registerAuthReopenRoutes } from './routes/auth-reopen';
import { registerAuthPasswordRoutes } from './routes/auth-password';
import { registerGoogleAuthRoutes } from './routes/auth-google';
import { registerMeRoutes } from './routes/me';
import { registerMeExportRoutes } from './routes/me-export';
import { registerMeDeletionRoutes } from './routes/me-deletion';
import { registerSecondStepRoutes } from './routes/second-step';
import { registerNotificationRoutes } from './routes/notifications';
import { registerDecksRoutes } from './routes/decks';
import { registerMembersRoutes } from './routes/members';
import { registerCategoriesRoutes } from './routes/categories';
import { registerItemsRoutes } from './routes/items';
import { registerFavoritesRoutes } from './routes/favorites';
import { registerReportRoutes } from './routes/reports';
import { registerReactionsRoutes } from './routes/reactions';
import { registerSavedRoutes } from './routes/saved';
import { registerShareRoutes } from './routes/share';
import type { ShareWiring } from './share/wiring';
import type { PushSender } from './push/push-sender';
import type { SearchWiring } from './services/search-wiring';
import { registerSearchRoutes } from './routes/search';
import { registerMediaRoutes } from './routes/media';
import type { IngestWiring } from './services/ingest-wiring';
import { registerIngestRoutes } from './routes/ingest';
import type { MediaWiring } from './services/media-wiring';
import { registerIngestTokensRoutes } from './routes/ingest-tokens';
import { registerReviewRoutes } from './routes/review';
import { registerMySharesRoutes } from './routes/my-shares';
import { registerImportsRoutes } from './routes/imports';
import { registerEventsRoutes } from './routes/events';
import { registerInviteLinksRoutes } from './routes/invite-links';
import { registerWebhookRoutes } from './routes/webhooks';
import { registerPublicRoutes } from './routes/public';
import { rateLimitedHtml, registerPublicPagesRoutes } from './routes/public-pages';
import { publicRateLimit } from './middleware/public-rate-limit';
import { createAnonRateLimiter, type AnonRateLimiter } from './lib/anon-rate-limiter';
import {
  PUBLIC_READ_PER_HOUR,
  PUBLIC_SEARCH_PER_HOUR,
  READ_PER_USER_PER_MINUTE,
} from '@gobbit/shared';
import { REPORT_VISITOR_PER_IP_PER_HOUR } from '@gobbit/shared/reports';
import { registerWaitlistRoutes } from './routes/waitlist';
import { registerLandingRoutes } from './routes/landing';
import { registerPrivacyRoutes } from './routes/privacy';
import { LANDING_DECISION_LEVELS, type LandingDecisions } from './services/landing.events';
import { LANDING_JOINED_PATH, LANDING_PATH, PRIVACY_PATH } from './public/public-url';
import { registerAdminWaitlistRoutes } from './routes/admin-waitlist';
import { registerAdminDeckRoutes } from './routes/admin-decks';
import { registerAdminDomainRoutes } from './routes/admin-domains';
import { registerAdminSecondStepRoutes } from './routes/admin-second-step';
import { rateLimitDecisions, rateLimitRefusal } from './middleware/rate-limit-refused';
import { userRequestLimit } from './middleware/user-request-limit';
import { MINUTE_MS } from './lib/rate-window';
import { decisionLogger } from './lib/decision-event';
import type { SessionScopeDecisions } from './services/domains.events';
import type { GoogleClient } from './google/client';
import type { Logger } from './lib/logger';

export interface AppDeps {
  db: Db;
  pool: pg.Pool;
  env: Env;
  mailer: Mailer;
  /** Injectable clock; integration tests advance it to expire sessions and links. */
  now?: () => Date;
  /** OG image store/renderer overrides for tests (D60). */
  share?: ShareWiring;
  /** Embedder/asker/embed-queue overrides for tests (Phase 4). */
  search?: SearchWiring;
  /** Ingest uploads/queue/enabled overrides for tests (Phase 5). */
  ingest?: IngestWiring;
  /** Link preview fetcher override for tests (Phase 6). */
  media?: MediaWiring;
  /** D175: anonymous read limiter; tests pass one with a low limit. */
  anonLimiter?: AnonRateLimiter;
  /** Signed-in reads per person per minute; tests pass one with a low or high limit. */
  userReadLimiter?: AnonRateLimiter;
  /** D182: anonymous search request limiter (its own bucket); tests pass one with a low limit. */
  anonSearchLimiter?: AnonRateLimiter;
  /** D219: waitlist join/confirm per-IP limiter (its own bucket); tests pass one with a low limit. */
  waitlistLimiter?: AnonRateLimiter;
  /** Parent logger for decision events (D239); integration tests capture it. */
  logger?: Logger;
  /** 037: push sender override for tests; default comes from the VAPID env (null = off). */
  push?: PushSender | null;
  /** 058: Google client override for tests; default is the real client when GOOGLE_CLIENT_ID/SECRET are set. */
  googleClient?: GoogleClient;
}

export function createApp(deps: AppDeps): OpenAPIHono<AppEnv> {
  const { env } = deps;
  const services = buildServices(deps);

  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return problemResponse(c, problemFromZodError(result.error));
      }
    },
  });

  // D32: cors → csrf → bodyLimits (D101) → requestId → sessionAuth → secondStepGate → routes (requestLog wraps them all, off in tests)
  app.use('*', hostResolve(env, deps.db));
  const metrics = getMetrics();
  if (metrics) app.use('*', metricsMiddleware(metrics.registry));
  if (env.NODE_ENV !== 'test') {
    app.use('*', requestLog());
  }
  if (env.CORS_ORIGINS.length > 0) {
    app.use('*', cors({ origin: env.CORS_ORIGINS, credentials: true }));
  }
  app.use('*', requestId());
  app.use('*', csrf(csrfOrigins(env.CORS_ORIGINS, env.API_URL), deps.logger));
  app.use('*', bodyLimits());
  const scopeDecisions = decisionLogger<SessionScopeDecisions>('session', { parent: deps.logger });
  app.use(
    '*',
    sessionAuth({
      authenticate: services.auth.authenticate,
      cookie: { secure: env.COOKIE_SECURE, domain: env.COOKIE_DOMAIN },
      decisions: scopeDecisions,
      passRemembered: services.secondStep.passRemembered,
    }),
  );
  app.use(
    '*',
    secondStepGate(
      decisionLogger<SecondStepDecisions>('second-step', {
        parent: deps.logger,
        levels: SECOND_STEP_DECISION_LEVELS,
      }),
    ),
  );
  app.use('*', routeScope(env, scopeDecisions));

  const limitDecisions = rateLimitDecisions(deps.logger);
  app.use(
    '*',
    userRequestLimit({
      reads:
        deps.userReadLimiter ??
        createAnonRateLimiter({ limit: READ_PER_USER_PER_MINUTE, windowMs: MINUTE_MS }),
      writes: createAnonRateLimiter({
        limit: env.WRITE_PER_USER_PER_MINUTE,
        windowMs: MINUTE_MS,
      }),
      now: deps.now ?? (() => new Date()),
      decisions: limitDecisions,
    }),
  );

  // D240: every per-IP refusal records `rate_limit.refused` with its bucket.
  const refusal = (bucket: string) =>
    rateLimitRefusal({
      bucket,
      logHash: services.logHash,
      ipHeader: env.CLIENT_IP_HEADER,
      decisions: limitDecisions,
    });

  // D175: anonymous reads (JSON and pages share one budget) are counted per IP in memory,
  // never in the database.
  const anonLimit = {
    limiter: deps.anonLimiter ?? createAnonRateLimiter({ limit: PUBLIC_READ_PER_HOUR }),
    ipHeader: env.CLIENT_IP_HEADER,
    now: deps.now ?? (() => new Date()),
    onRefused: refusal('public_read'),
  };
  app.use('/public/*', publicRateLimit(anonLimit));
  app.use('/p/*', publicRateLimit({ ...anonLimit, onLimited: rateLimitedHtml }));
  app.use('/s/invite', publicRateLimit({ ...anonLimit, onLimited: rateLimitedHtml }));
  app.use('/invites/preview', publicRateLimit(anonLimit));
  // 062: the deck host's own page paths count in the same budgets as `/p/*` (main-host calls pass).
  const onDeckHost =
    (mw: MiddlewareHandler<AppEnv>): MiddlewareHandler<AppEnv> =>
    (c, next) =>
      c.get('host').kind === 'deck' ? mw(c, next) : next();
  const pageLimit = onDeckHost(publicRateLimit({ ...anonLimit, onLimited: rateLimitedHtml }));
  for (const path of ['/', '/search', '/c/*', '/i/*']) app.use(path, pageLimit);
  // D182: searches also count in their own, lower bucket (each may cost an embedding).
  const searchLimit = {
    ...anonLimit,
    limiter: deps.anonSearchLimiter ?? createAnonRateLimiter({ limit: PUBLIC_SEARCH_PER_HOUR }),
    onRefused: refusal('public_search'),
  };
  app.use('/public/:slug/search', publicRateLimit(searchLimit));
  app.use('/p/:slug/search', publicRateLimit({ ...searchLimit, onLimited: rateLimitedHtml }));
  app.use('/search', onDeckHost(publicRateLimit({ ...searchLimit, onLimited: rateLimitedHtml })));
  app.use('*', deckHostScope(deps.db));
  app.use('*', mainDomainRedirect(env, deps.db));
  // D219: waitlist joins and confirms share their own per-IP bucket; each refusal is recorded
  // (D240). 030's HTML form reuses `waitlistLimit` with its own page as the answer.
  const recordWaitlistRefusal = refusal('waitlist');
  const waitlistLimit = {
    ...anonLimit,
    limiter:
      deps.waitlistLimiter ?? createAnonRateLimiter({ limit: env.WAITLIST_JOIN_PER_IP_PER_HOUR }),
    onRefused: recordWaitlistRefusal,
  };
  const waitlistJsonLimit = publicRateLimit(waitlistLimit);
  // Hono's `/waitlist/*` also matches `/waitlist`; one registration counts each request once.
  app.use('/waitlist/*', waitlistJsonLimit);
  // 030: landing GETs count in the anonymous read budget; its POST counts in the waitlist
  // bucket inside the route, so the 429 page can keep the typed values.
  const landingReadLimit = publicRateLimit({ ...anonLimit, onLimited: rateLimitedHtml });
  const landingReads: MiddlewareHandler<AppEnv> = (c, next) =>
    c.req.method === 'POST' ? next() : landingReadLimit(c, next);
  app.use(LANDING_PATH, landingReads);
  app.use(LANDING_JOINED_PATH, landingReads);
  app.use(PRIVACY_PATH, landingReadLimit);

  registerHealthRoutes(app, { pool: deps.pool, commit: env.GIT_SHA });
  // D606: Caddy's forward_auth target; the host gate has already answered 421/503 by here.
  app.get('/host', (c) => c.body(null, 200, { 'X-Gobbit-Host': c.var.host.kind }));
  registerManifestRoutes(app);
  registerConfigRoutes(app, env);
  registerAuthRoutes(app, services, env);
  registerAuthReopenRoutes(app, services, env);
  registerAuthPasswordRoutes(app, services, env);
  registerGoogleAuthRoutes(app, services, env);
  registerMeRoutes(app, services);
  registerMeExportRoutes(app, services);
  registerMeDeletionRoutes(app, services, env);
  registerSecondStepRoutes(app, services, env);
  registerNotificationRoutes(app, services);
  registerDecksRoutes(app, services);
  registerMembersRoutes(app, services);
  registerCategoriesRoutes(app, services);
  registerItemsRoutes(app, services);
  registerFavoritesRoutes(app, services);
  registerReportRoutes(app, services);
  registerReactionsRoutes(app, services);
  registerSavedRoutes(app, services);
  registerShareRoutes(app, services);
  registerSearchRoutes(app, services);
  registerMediaRoutes(app, services);
  registerIngestRoutes(app, services);
  registerIngestTokensRoutes(app, services);
  registerReviewRoutes(app, services);
  registerMySharesRoutes(app, services);
  registerImportsRoutes(app, services);
  registerEventsRoutes(app, services);
  registerInviteLinksRoutes(app, services);
  registerPublicRoutes(app, services, env);
  // 064: visitor reports count in their own per-IP bucket, on top of the page budget.
  registerPublicPagesRoutes(app, services, env, {
    limiter: createAnonRateLimiter({ limit: REPORT_VISITOR_PER_IP_PER_HOUR }),
    now: anonLimit.now,
    recordIpRefusal: refusal('report'),
  });
  registerWebhookRoutes(app, { env, services, inbound: deps.ingest?.emailInbound });
  registerWaitlistRoutes(app, services, env);
  registerLandingRoutes(app, services, {
    env,
    joinLimiter: waitlistLimit.limiter,
    now: waitlistLimit.now,
    recordIpRefusal: recordWaitlistRefusal,
    decisions: decisionLogger<LandingDecisions>('landing', {
      parent: deps.logger,
      levels: LANDING_DECISION_LEVELS,
    }),
  });
  registerPrivacyRoutes(app, env);
  registerAdminWaitlistRoutes(app, services);
  registerAdminDeckRoutes(app, services);
  registerAdminDomainRoutes(app, services);
  registerAdminSecondStepRoutes(app, services);

  app.openAPIRegistry.registerComponent('securitySchemes', 'SessionCookie', {
    type: 'apiKey',
    in: 'cookie',
    name: SESSION_COOKIE,
  });

  app.openAPIRegistry.registerComponent('securitySchemes', 'BearerToken', {
    type: 'http',
    scheme: 'bearer',
  });

  app.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: {
      title: 'Gobbit API',
      version: '0.2.0',
    },
  });

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}
