import { writeFile } from 'node:fs/promises';
import type { Job } from 'pg-boss';
import { createDb, createPool } from '@gobbit/db';
import { EVENT_ROLL_SWEEP_CRON } from '@gobbit/shared/event-constants';
import {
  ACCOUNT_ERASE_CRON,
  DELETED_ITEM_PRUNE_CRON,
  EMBED_SWEEP_CRON,
  INGEST_PRUNE_CRON,
  INGEST_SWEEP_CRON,
  MEDIA_SWEEP_CRON,
  SEARCH_QUERY_PRUNE_CRON,
  SIGN_IN_PRUNE_CRON,
  WAITLIST_PRUNE_CRON,
} from '@gobbit/shared';
import { mediaMaxBytes, parseEnv } from './env';
import { createEventNoticeHook } from './services/event-cards.service';
import { EVENT_CARD_DECISION_LEVELS, type EventCardDecisions } from './services/event-cards.events';
import { createEventRollSweep } from './jobs/event-roll-sweep';
import { createEventCardsRepo } from './repositories/event-cards.repo';
import { decisionLogger } from './lib/decision-event';
import { createBoss } from './jobs/boss';
import { createEmbedQueue, noopEmbedQueue } from './jobs/embed-queue';
import { createIngestHandler } from './jobs/ingest';
import { createIngestQueue } from './jobs/ingest-queue';
import { createIngestSweep } from './jobs/ingest-sweep';
import { createSafeFetch, createSafeImageFetch, createSafeJsonFetch } from './fetch/safe-fetch';
import { extractPage } from './fetch/extract-page';
import { buildLinkPreview } from './fetch/build-preview';
import { createLinkCheckFetch } from './services/media-wiring';
import { createLinkSnapshotHandler } from './jobs/link-snapshot';
import { createLinkSnapshotQueue, noopLinkSnapshotQueue } from './jobs/link-snapshot-queue';
import { scheduleLinkCheckSweep } from './jobs/link-check-sweep';
import { scheduleReminderSweep } from './jobs/reminder-sweep';
import { buildNotifyService } from './push/push-wiring';
import { createMailer } from './mail/create-mailer';
import { createClosedAddressMailer } from './mail/closed-address-mailer';
import { MAIL_DECISION_LEVELS, type MailDecisions } from './mail/mail.events';
import { createLogHash } from './lib/log-hash';
import { createLinkChecksRepo } from './repositories/link-checks.repo';
import { createLinkChecksService, createLinkProbe } from './services/link-checks.service';
import { createAssetUploader } from './services/media-upload-from-url';
import { normalizeRaw } from './ingest/normalize-raw';
import { createSharerRole } from './ingest/sharer-role';
import { autoPublish } from './ingest/auto-publish';
import { createPublishProposal, reviewTransaction } from './review/publish-proposal';
import { createMediaReferenceCheck } from './services/media-reference';
import { runDedup } from './ingest/run-dedup';
import { createDedupRepo } from './repositories/dedup.repo';
import { createCategoriesRepo } from './repositories/categories.repo';
import { createDecksRepo } from './repositories/decks.repo';
import { createItemsRepo } from './repositories/items.repo';
import { createMembershipsRepo } from './repositories/memberships.repo';
import { createUsersRepo } from './repositories/users.repo';
import { createPlatformAdmins } from './access/platform-admin';
import { createRecentStep } from './access/recent-step';
import { createEmbedItemHandler } from './jobs/embed-item';
import { withEmbedItemLog } from './jobs/embed-item-log';
import { createEmbedSweep } from './jobs/embed-sweep';
import { ensureQueues } from './jobs/ensure-queues';
import { createPruneSearchQueries } from './jobs/prune-search-queries';
import { createPruneIngestJobs } from './jobs/prune-ingest-jobs';
import { createPruneDeletedItems } from './jobs/prune-deleted-items';
import { createProfileRepo } from './repositories/profile.repo';
import { createReportsRepo } from './repositories/reports.repo';
import { createPruneWaitlist } from './jobs/prune-waitlist';
import { createPruneSignIns } from './jobs/prune-sign-ins';
import { createEraseAccounts } from './jobs/erase-accounts';
import { createAccountEraser } from './services/account.service';
import { ACCOUNT_DECISION_LEVELS, type AccountDecisions } from './services/account.events';
import { createDecksService } from './services/decks.service';
import { DECK_DECISION_LEVELS, type DeckDecisions } from './services/decks.events';
import { createAccountDeletionsRepo } from './repositories/account-deletions.repo';
import { profileUploadFolder } from './media/sign-upload';
import { rootsToClean } from './media/root-folder';
import { createWaitlistRepo } from './repositories/waitlist.repo';
import { createIngestJobsRepo } from './repositories/ingest-jobs.repo';
import { createCloudinaryIngestUploads } from './media/ingest-uploads';
import { createCloudinaryMediaStore } from './media/media-store';
import { createMediaSweepJob } from './jobs/media-sweep';
import { createOrphanSweeper } from './services/media-sweep';
import { createAssetsRepo } from './repositories/assets.repo';
import { parseCloudinaryUrl } from './lib/cloudinary-url';
import {
  QUEUES,
  SCHEDULED_WORK_OPTIONS,
  type EmbedItemJob,
  type IngestJobData,
  type LinkSnapshotJob,
} from './jobs/queues';
import { createEmbeddingsRepo } from './repositories/embeddings.repo';
import { createLlmCallsRepo } from './repositories/llm-calls.repo';
import { createSearchQueriesRepo } from './repositories/search-queries.repo';
import { defaultEmbedder, defaultExtractor } from './ai/providers';
import { childLogger, logDbIdleError } from './lib/logger';
import {
  withJobMetrics,
  registerQueueGauges,
  registerJobStatusGauges,
  trackHeartbeat,
} from './metrics/job-metrics';
import { initMetrics, getMetrics } from './metrics/registry';
import { startMetricsServer } from './metrics/server';
import { createUsageRepo } from './repositories/usage.repo';
import { createMagicLinksRepo } from './repositories/magic-links.repo';
import { createSecondStepRepo } from './repositories/second-step.repo';
import { createSessionsRepo } from './repositories/sessions.repo';
import { createMailSendsRepo } from './repositories/mail-sends.repo';
import { createUsagePollService } from './services/usage-poll.service';
import { USAGE_POLL_DECISION_LEVELS, type UsagePollDecisions } from './services/usage-poll.events';
import { scheduleUsagePoll } from './jobs/usage-poll';
import { registerDomainGauges, scheduleDomainChecks } from './jobs/domain-check';
import { createCloudflareClient } from './domains/cloudflare';
import { mainHostOf } from './middleware/host-resolve';
import { createDeckDomainsRepo } from './repositories/deck-domains.repo';
import * as deckDomainChanges from './repositories/deck-domain-changes.repo';
import { createDomainsService, createDomainsTx } from './services/domains.service';
import { DOMAIN_DECISION_LEVELS, type DomainDecisions } from './services/domains.events';
import { deadManPingFor, reportHeartbeat } from './monitoring/heartbeat';

const log = childLogger('worker');

/** Compose healthcheck: the file's mtime must be fresh (D72, see infra/docker-compose.yml). */
export const HEARTBEAT_FILE = process.env.WORKER_HEARTBEAT_FILE ?? '/tmp/worker-heartbeat';
const HEARTBEAT_MS = 30_000;

async function main() {
  const env = parseEnv();
  const pool = createPool(env.DATABASE_URL, { onIdleError: logDbIdleError });
  const db = createDb(pool);
  const boss = createBoss(env.DATABASE_URL, 'worker');

  const registry = initMetrics({ process: 'worker', commit: env.GIT_SHA });
  const metrics = getMetrics();
  if (metrics) {
    // the handler is the last argument of boss.work, with or without options
    const work = boss.work.bind(boss) as (...a: unknown[]) => Promise<string>;
    boss.work = ((queue: string, ...rest: unknown[]) => {
      const handler = rest.pop() as (...a: unknown[]) => Promise<unknown>;
      return work(queue, ...rest, withJobMetrics(metrics.registry, queue, handler));
    }) as typeof boss.work;
    const usageRepo = createUsageRepo(db);
    registerQueueGauges(metrics.registry, usageRepo);
    registerJobStatusGauges(metrics.registry, usageRepo);
  }

  await boss.start();
  await ensureQueues(boss);

  const prune = createPruneSearchQueries({ searchQueries: createSearchQueriesRepo(db) });
  await boss.schedule(QUEUES.pruneSearchQueries, SEARCH_QUERY_PRUNE_CRON);
  await boss.work(QUEUES.pruneSearchQueries, SCHEDULED_WORK_OPTIONS, async () => {
    const removed = await prune();
    log.info({ removed }, 'pruned search_queries rows');
  });

  const ingestUploads = env.CLOUDINARY_URL
    ? createCloudinaryIngestUploads(env.CLOUDINARY_URL, env.CLOUDINARY_ROOT_FOLDER)
    : null;
  const pruneIngest = createPruneIngestJobs({
    jobs: createIngestJobsRepo(db),
    uploads: ingestUploads,
  });
  await boss.schedule(QUEUES.pruneIngestJobs, INGEST_PRUNE_CRON);
  await boss.work(QUEUES.pruneIngestJobs, SCHEDULED_WORK_OPTIONS, async () => {
    const { pruned, uploadsDeleted } = await pruneIngest();
    log.info({ pruned, uploadsDeleted }, 'pruned ingest jobs');
  });

  // D295: reminders past their deadline notify the people who may dismiss them (email, push).
  await scheduleReminderSweep(
    boss,
    buildNotifyService({
      db,
      env,
      mailer: createClosedAddressMailer(createMailer(env, db), {
        isClosed: async (email) => !!(await createUsersRepo(db).findClosedByEmail(email)),
        logHash: createLogHash(env.LOG_HASH_KEY),
        decisions: decisionLogger<MailDecisions>('mail', { levels: MAIL_DECISION_LEVELS }),
      }),
      logger: log,
    }),
  );

  // D132: cards deleted more than ITEM_UNDELETE_DAYS ago are purged weekly
  const pruneDeletedItems = createPruneDeletedItems({
    items: createItemsRepo(db),
    profile: createProfileRepo(db),
    reports: createReportsRepo(db),
  });
  await boss.schedule(QUEUES.pruneDeletedItems, DELETED_ITEM_PRUNE_CRON);
  await boss.work(QUEUES.pruneDeletedItems, SCHEDULED_WORK_OPTIONS, async () => {
    await pruneDeletedItems();
  });

  // D220: expired pending and old removed waitlist entries are deleted weekly
  const pruneWaitlist = createPruneWaitlist({ waitlist: createWaitlistRepo(db) });
  await boss.schedule(QUEUES.pruneWaitlist, WAITLIST_PRUNE_CRON);
  await boss.work(QUEUES.pruneWaitlist, SCHEDULED_WORK_OPTIONS, async ([job]: Job[]) => {
    await pruneWaitlist(job?.id ?? 'unknown');
  });

  // Old sign-in links, ended sessions and expired remembered devices are deleted daily
  const pruneSignIns = createPruneSignIns({
    links: createMagicLinksRepo(db),
    sessions: createSessionsRepo(db),
    devices: createSecondStepRepo(db),
  });
  await boss.schedule(QUEUES.pruneSignIns, SIGN_IN_PRUNE_CRON);
  await boss.work(QUEUES.pruneSignIns, SCHEDULED_WORK_OPTIONS, async ([job]: Job[]) => {
    await pruneSignIns(job?.id ?? 'unknown');
  });

  // D571: closed accounts past their undo window are erased daily; media goes only with Cloudinary.
  const eraseMedia = env.CLOUDINARY_URL
    ? createCloudinaryMediaStore(parseCloudinaryUrl(env.CLOUDINARY_URL), env.CLOUDINARY_ROOT_FOLDER)
    : null;
  const eraseDeletions = createAccountDeletionsRepo(db);
  const eraseAccounts = createEraseAccounts({
    deletions: eraseDeletions,
    account: createAccountEraser({
      deletions: eraseDeletions,
      transaction: (fn) =>
        db.transaction((tx) =>
          fn({
            tx,
            decks: createDecksRepo(tx),
            memberships: createMembershipsRepo(tx),
            deletions: createAccountDeletionsRepo(tx),
          }),
        ),
      deckService: createDecksService({
        // erasure only hands decks over or leaves them waiting, which asks nothing
        recentStep: createRecentStep({
          windowHours: env.SENSITIVE_SECOND_CHECK_WINDOW,
          isAdmin: () => false,
          now: () => new Date(),
        }),
        decks: createDecksRepo(db),
        categories: createCategoriesRepo(db),
        memberships: createMembershipsRepo(db),
        users: createUsersRepo(db),
        decisions: decisionLogger<DeckDecisions>('deck', {
          parent: log,
          levels: DECK_DECISION_LEVELS,
        }),
      }),
      deckDecisions: decisionLogger<DeckDecisions>('deck', {
        parent: log,
        levels: DECK_DECISION_LEVELS,
      }),
      mailer: createMailer(env, db),
      adminEmails: env.PLATFORM_ADMINS,
      origin: env.APP_URL ?? env.API_URL,
      deleteDeckMedia: async (deckId) => {
        if (!eraseMedia) return;
        await createOrphanSweeper({
          assets: createAssetsRepo(db),
          store: eraseMedia,
          log,
          maxBytes: mediaMaxBytes(env),
          verifyBatch: env.MEDIA_VERIFY_BATCH,
        }).deleteForDeck(deckId);
      },
      deleteAvatar: async (userId) => {
        if (!eraseMedia) return;
        for (const root of rootsToClean(eraseMedia.rootFolder)) {
          await eraseMedia.deleteByPrefix(profileUploadFolder(root, userId));
        }
      },
      usernameHoldDays: env.USERNAME_HOLD_DAYS,
      now: () => new Date(),
    }),
    decisions: decisionLogger<AccountDecisions>('account', {
      parent: log,
      levels: ACCOUNT_DECISION_LEVELS,
    }),
    waiting: {
      decks: createDecksRepo(db),
      decisions: decisionLogger<DeckDecisions>('deck', {
        parent: log,
        levels: DECK_DECISION_LEVELS,
      }),
    },
  });
  await boss.schedule(QUEUES.eraseAccounts, ACCOUNT_ERASE_CRON);
  await boss.work(QUEUES.eraseAccounts, SCHEDULED_WORK_OPTIONS, async ([job]: Job[]) => {
    await eraseAccounts(job?.id ?? 'unknown');
  });

  // D403: every 15 minutes, yearly event cards move to their next occurrence (notices included).
  const eventRollSweep = createEventRollSweep({
    events: createEventCardsRepo(db),
    transaction: (fn) => db.transaction(fn),
    noticeHook: createEventNoticeHook({ allDayNoticeHour: env.EVENT_ALLDAY_NOTICE_HOUR }),
    decisions: decisionLogger<EventCardDecisions>('event-cards', {
      parent: log,
      levels: EVENT_CARD_DECISION_LEVELS,
    }),
  });
  await boss.schedule(QUEUES.eventRollSweep, EVENT_ROLL_SWEEP_CRON);
  await boss.work(QUEUES.eventRollSweep, SCHEDULED_WORK_OPTIONS, async ([job]: Job[]) => {
    await eventRollSweep(job?.id);
  });

  // D566: built once (it clears a gauge at creation); with metrics off there is nowhere to write.
  if (metrics) {
    await scheduleUsagePoll(
      boss,
      createUsagePollService({
        env,
        registry: metrics.registry,
        safeFetch: createSafeJsonFetch(),
        mailRepo: createMailSendsRepo(db),
        usageRepo: createUsageRepo(db),
        decisions: decisionLogger<UsagePollDecisions>('usage-poll', {
          parent: log,
          levels: USAGE_POLL_DECISION_LEVELS,
        }),
      }),
    );
  } else {
    await boss.unschedule(QUEUES.usagePoll);
  }

  // D603: without a Cloudflare client there is nothing to check.
  const cloudflare = createCloudflareClient({ env });
  if (cloudflare) {
    await scheduleDomainChecks(
      boss,
      createDomainsService({
        cloudflare,
        domains: createDeckDomainsRepo(db),
        decks: createDecksRepo(db),
        recordedProviderIds: () => deckDomainChanges.recordedProviderIds(db),
        transaction: (fn) => db.transaction((tx) => fn(createDomainsTx(tx))),
        mainHost: mainHostOf(env),
        decisions: decisionLogger<DomainDecisions>('domain', {
          parent: log,
          levels: DOMAIN_DECISION_LEVELS,
        }),
      }),
    );
  } else {
    await boss.unschedule(QUEUES.domainCheckPending);
    await boss.unschedule(QUEUES.domainCheckActive);
    await boss.unschedule(QUEUES.domainSweep);
  }
  if (metrics) registerDomainGauges(metrics.registry, createDeckDomainsRepo(db));

  // D346: one preview builder for ingest and the snapshot job.
  const buildPreview = (url: string, previewLog?: Parameters<typeof buildLinkPreview>[2]) =>
    buildLinkPreview(
      {
        safeFetch: createSafeFetch(),
        fetchJson: createSafeJsonFetch({ timeoutMs: env.LINK_LOOKUP_TIMEOUT_MS }),
        extract: extractPage,
        articleMinPx: env.LINK_ARTICLE_IMAGE_MIN_PX,
      },
      url,
      previewLog,
    );

  const embedder = defaultEmbedder(env);
  const workerEmbedQueue = embedder
    ? createEmbedQueue({
        sender: boss,
        embeddings: createEmbeddingsRepo(db),
        model: embedder.model,
      })
    : noopEmbedQueue;

  // D164: link checks need no image storage; one request per host at a time.
  await scheduleLinkCheckSweep(
    boss,
    createLinkChecksService({
      linkChecks: createLinkChecksRepo(db),
      probe: createLinkProbe({
        safeFetch: createLinkCheckFetch(),
        extract: extractPage,
      }),
    }),
  );

  if (env.CLOUDINARY_URL) {
    const mediaStore = createCloudinaryMediaStore(
      parseCloudinaryUrl(env.CLOUDINARY_URL),
      env.CLOUDINARY_ROOT_FOLDER,
    );
    // D158: the database decides what is an orphan; Cloudinary is only asked to delete by id.
    const mediaSweep = createMediaSweepJob({
      sweeper: createOrphanSweeper({
        assets: createAssetsRepo(db),
        store: mediaStore,
        log,
        maxBytes: mediaMaxBytes(env),
        verifyBatch: env.MEDIA_VERIFY_BATCH,
      }),
    });
    await boss.schedule(QUEUES.mediaSweep, MEDIA_SWEEP_CRON);
    await boss.work(QUEUES.mediaSweep, SCHEDULED_WORK_OPTIONS, async ([job]: Job[]) => {
      await mediaSweep(job?.id);
    });

    // D163: the API enqueues after commit only when CLOUDINARY_URL is set, so the queue is
    // worked under the same condition.
    const linkSnapshot = createLinkSnapshotHandler({
      items: createItemsRepo(db),
      buildPreview,
      uploadFromUrl: createAssetUploader({
        assets: createAssetsRepo(db),
        store: mediaStore,
        imageFetch: createSafeImageFetch(),
        log,
      }).uploadFromUrl,
      sender: boss,
      embedQueue: workerEmbedQueue,
      log,
      imageTries: env.LINK_IMAGE_TRIES,
    });
    await boss.work(
      QUEUES.linkSnapshot,
      { batchSize: 1, localConcurrency: env.WORKER_CONCURRENCY },
      async (jobs: Job<LinkSnapshotJob>[]) => {
        for (const job of jobs) {
          const outcome = await linkSnapshot(job.data, { jobId: job.id });
          log.info({ itemId: job.data.itemId, outcome }, 'link snapshot job');
        }
      },
    );
  } else {
    await boss.unschedule(QUEUES.mediaSweep);
  }

  const extract = defaultExtractor(env);
  if (extract) {
    const ingestJobs = createIngestJobsRepo(db);
    const decks = createDecksRepo(db);
    const usersRepo = createUsersRepo(db);
    const admins = createPlatformAdmins({
      admins: env.PLATFORM_ADMINS,
      windowHours: env.SENSITIVE_SECOND_CHECK_WINDOW,
    });
    const roleOf = createSharerRole({
      users: usersRepo,
      decks,
      memberships: createMembershipsRepo(db),
    });
    const ingestLinkSnapshotQueue = env.CLOUDINARY_URL
      ? createLinkSnapshotQueue({ sender: boss })
      : noopLinkSnapshotQueue;
    const ingest = createIngestHandler({
      jobs: ingestJobs,
      categories: createCategoriesRepo(db),
      items: createItemsRepo(db),
      roleOf,
      normalize: (raw, ctx) =>
        normalizeRaw(
          raw,
          {
            buildPreview,
            imageUrl: ingestUploads ? (id) => ingestUploads.llmUrl(id) : (id) => id,
            log: childLogger('ingest'),
          },
          ctx,
        ),
      extraction: { ...extract, llmCalls: createLlmCallsRepo(db) },
      embedQueue: workerEmbedQueue,
      linkSnapshotQueue: ingestLinkSnapshotQueue,
      assets: createAssetsRepo(db),
      // FR-003: a member's smart-share flag, or a platform admin; a missing user is off.
      smartShare: async (userId) => {
        const u = await usersRepo.smartShareOf(userId);
        return u !== null && (u.smartShare || admins.is({ email: u.email }));
      },
      survey: {
        isPersonalDeck: async (deckId) => (await decks.findById(deckId))?.kind === 'personal',
      },
      // D370/D374: shares recognised as events become event proposals.
      events: {
        defaultTimeZone: env.INGEST_DEFAULT_TIME_ZONE,
        startMaxDays: env.EVENT_START_MAX_DAYS,
        locationMax: env.EVENT_LOCATION_MAX,
        isPersonalDeck: async (deckId) => (await decks.findById(deckId))?.kind === 'personal',
      },
      // D193: publishers' shares on opted-in decks skip review, through review's own routine.
      autoPublish: (input) =>
        autoPublish(
          {
            decks,
            roleOf,
            publishProposal: createPublishProposal({
              transaction: reviewTransaction(db),
              mediaReference: createMediaReferenceCheck(createAssetsRepo(db)),
              now: () => new Date(),
              noticeHook: createEventNoticeHook({
                allDayNoticeHour: env.EVENT_ALLDAY_NOTICE_HOUR,
              }),
            }),
            jobs: ingestJobs,
            embedQueue: workerEmbedQueue,
            linkSnapshotQueue: ingestLinkSnapshotQueue,
            logger: childLogger('ingest'),
          },
          input,
        ),
      dedup: (input) =>
        runDedup(
          {
            dedup: createDedupRepo(db),
            embedder,
            embeddings: createEmbeddingsRepo(db),
            llmCalls: createLlmCallsRepo(db),
          },
          input,
        ),
    });
    const ingestSweep = createIngestSweep({
      jobs: ingestJobs,
      queue: createIngestQueue({ sender: boss }),
    });

    await boss.schedule(QUEUES.ingestSweep, INGEST_SWEEP_CRON);
    await boss.work(QUEUES.ingestSweep, SCHEDULED_WORK_OPTIONS, async () => {
      const { requeued, failed } = await ingestSweep();
      if (requeued + failed > 0) {
        log.info({ requeued, failed }, 'ingest sweep handled stale jobs');
      }
    });
    await boss.work(
      QUEUES.ingest,
      { batchSize: 1, localConcurrency: env.WORKER_CONCURRENCY },
      async (jobs: Job<IngestJobData>[]) => {
        for (const job of jobs) {
          const outcome = await ingest(job.data.jobId, { signal: job.signal });
          log.info({ ingestJobId: job.data.jobId, outcome }, 'ingest job');
        }
      },
    );
    log.info(
      { model: extract.model, escalationModel: extract.escalationModel },
      'ingestion enabled',
    );
  } else {
    // D93: without a chat key POST /ingest is 503, so there is nothing to extract.
    await boss.unschedule(QUEUES.ingestSweep);
    log.warn('OPENROUTER_API_KEY / ANTHROPIC_API_KEY not set; ingestion disabled');
  }

  if (embedder) {
    const embeddings = createEmbeddingsRepo(db);
    const embedItem = withEmbedItemLog(
      createEmbedItemHandler({
        embedder,
        embeddings,
        llmCalls: createLlmCallsRepo(db),
      }),
    );
    const sweep = createEmbedSweep({ sender: boss, embeddings, model: embedder.model });

    await boss.schedule(QUEUES.embedSweep, EMBED_SWEEP_CRON);
    await boss.work(QUEUES.embedSweep, SCHEDULED_WORK_OPTIONS, async () => {
      const queued = await sweep();
      if (queued > 0) log.info({ queued }, 'embed sweep queued stale items');
    });
    await boss.work(
      QUEUES.embedItem,
      { batchSize: 1, localConcurrency: env.WORKER_CONCURRENCY },
      async (jobs: Job<EmbedItemJob>[]) => {
        for (const job of jobs) {
          await embedItem(job.data.itemId, { id: job.id, signal: job.signal });
        }
      },
    );
    log.info({ model: embedder.model, concurrency: env.WORKER_CONCURRENCY }, 'embedding enabled');
  } else {
    // D73: without a key nothing is embedded; drop the sweep so it doesn't spin.
    await boss.unschedule(QUEUES.embedSweep);
    log.warn('OPENROUTER_API_KEY / OPENAI_API_KEY not set; embedding disabled');
  }

  // D342: the file feeds Docker's healthcheck; the ping feeds the alarm outside the host.
  const deadManPing = deadManPingFor(env.HEALTHCHECK_WORKER_URL, log);
  const heartbeat = trackHeartbeat(registry, () =>
    reportHeartbeat(
      async () => {
        await pool.query('select 1');
        await writeFile(HEARTBEAT_FILE, new Date().toISOString());
      },
      deadManPing,
      log,
    ),
  );
  await heartbeat();
  const timer = setInterval(() => void heartbeat(), HEARTBEAT_MS);

  const metricsServer = startMetricsServer(env, registry);

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    log.info('draining');
    void metricsServer?.close().catch((err: unknown) => log.error({ err }, 'metrics close failed'));
    boss
      .stop({ graceful: true, timeout: 20_000 })
      .catch((err: unknown) => log.error({ err }, 'stop failed'))
      .finally(() => pool.end().finally(() => process.exit(0)));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err: unknown) => {
  log.fatal({ err }, 'worker failed to start');
  process.exit(1);
});
