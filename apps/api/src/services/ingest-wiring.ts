import type { Db } from '@gobbit/db';
import { INGEST_COMBINED_DAILY_CAP, ingestDailyCaps } from '@gobbit/shared';
import type { Embedder } from '../ai/embedder';
import { runDedup } from '../ingest/run-dedup';
import { createDedupRepo } from '../repositories/dedup.repo';
import { createEmbeddingsRepo } from '../repositories/embeddings.repo';
import { createLlmCallsRepo } from '../repositories/llm-calls.repo';
import { ingestMaxBytes, type Env } from '../env';
import type { MembershipLookup } from '../access/authorize';
import { hasExtractProvider } from '../ai/providers';
import { noopIngestQueue, type IngestQueue } from '../jobs/ingest-queue';
import { createCloudinaryIngestUploads, type IngestUploadStore } from '../media/ingest-uploads';
import type { DecksRepo } from '../repositories/decks.repo';
import { createIngestJobsRepo } from '../repositories/ingest-jobs.repo';
import { createIngestTokensRepo } from '../repositories/ingest-tokens.repo';
import type { ResendInbound } from '../ingest/resend-inbound';
import { createIngestService } from './ingest.service';
import { createIngestTokensService } from './ingest-tokens.service';
import type { Logger } from '../lib/logger';
import { createReviewService } from './review.service';
import { reviewTransaction } from '../review/publish-proposal';
import { createSharesService } from './shares.service';
import { createCapGuard } from '../ingest/caps';
import type { ItemDtoMapper } from './item-dtos';
import type { MemberSummaries } from './member-summaries';
import type { EmbedQueue } from '../jobs/embed-queue';
import type { LinkSnapshotQueue } from '../jobs/link-snapshot-queue';
import { createCategoriesRepo } from '../repositories/categories.repo';
import type { ItemsRepo } from '../repositories/items.repo';
import type { ReportsRepo } from '../repositories/reports.repo';
import type { UsersRepo } from '../repositories/users.repo';
import type { AssetsRepo } from '../repositories/assets.repo';
import type { EventNoticeHook } from './event-cards.service';
import type { MediaReferenceCheck } from './media-reference';

/** Overrides for tests; production builds everything from env (D93). */
export interface IngestWiring {
  /** Defaults to "an extraction provider key is set". */
  enabled?: boolean;
  /** `null` → image shares are refused (503); defaults to Cloudinary when configured. */
  uploads?: IngestUploadStore | null;
  queue?: IngestQueue;
  /** D104: Resend inbound reader for the email-in webhook; defaults to the Resend API. */
  emailInbound?: ResendInbound;
}

export function buildIngestServices(deps: {
  logger?: Logger;
  db: Db;
  env: Pick<
    Env,
    | 'OPENROUTER_API_KEY'
    | 'OPENAI_API_KEY'
    | 'ANTHROPIC_API_KEY'
    | 'CLOUDINARY_URL'
    | 'CLOUDINARY_ROOT_FOLDER'
    | 'INGEST_DAILY_CAP'
    | 'INGEST_IMPORT_DAILY_CAP'
    | 'INGEST_MAX_BYTES_PDF'
    | 'INGEST_MAX_BYTES_AUDIO'
    | 'INGEST_MAX_BYTES_VIDEO'
  >;
  decks: DecksRepo;
  memberships: MembershipLookup;
  items: ItemsRepo;
  reports: Pick<ReportsRepo, 'countOpenCards'>;
  users: Pick<UsersRepo, 'findById'>;
  summaries: MemberSummaries;
  toDtos: ItemDtoMapper;
  embedQueue: EmbedQueue;
  linkSnapshotQueue: LinkSnapshotQueue;
  /** Embeds direct proposals for dedup (D103); null → the keyless signals only. */
  embedder: Embedder | null;
  assets: Pick<AssetsRepo, 'upsert'>;
  mediaReference: MediaReferenceCheck;
  noticeHook?: EventNoticeHook;
  now: () => Date;
  /** D180: published proposals change public pages. */
  purgeDeck?: (deckId: string) => void;
  wiring?: IngestWiring;
}) {
  const { db, env, decks, memberships, now, wiring = {} } = deps;
  const jobs = createIngestJobsRepo(db);
  const uploads =
    wiring.uploads !== undefined
      ? wiring.uploads
      : env.CLOUDINARY_URL
        ? createCloudinaryIngestUploads(env.CLOUDINARY_URL, env.CLOUDINARY_ROOT_FOLDER)
        : null;

  const queue = wiring.queue ?? noopIngestQueue;
  const dailyCaps = {
    ...ingestDailyCaps(env.INGEST_DAILY_CAP),
    import: env.INGEST_IMPORT_DAILY_CAP,
  };

  return {
    ingest: createIngestService({
      enabled: wiring.enabled ?? hasExtractProvider(env),
      maxBytes: ingestMaxBytes(env),
      decks,
      memberships,
      jobs,
      categories: createCategoriesRepo(db),
      items: deps.items,
      uploads,
      assets: deps.assets,
      queue,
      dailyCaps,
      combinedCap: INGEST_COMBINED_DAILY_CAP,
      dedup: (input) =>
        runDedup(
          {
            dedup: createDedupRepo(db),
            embedder: deps.embedder,
            embeddings: createEmbeddingsRepo(db),
            llmCalls: createLlmCallsRepo(db),
          },
          input,
        ),
      embedQueue: deps.embedQueue,
      linkSnapshotQueue: deps.linkSnapshotQueue,
      now,
    }),
    ingestTokens: createIngestTokensService({
      tokens: createIngestTokensRepo(db),
      decks,
      memberships,
      now,
    }),
    shares: createSharesService({
      decks,
      memberships,
      jobs,
      items: deps.items,
      users: deps.users,
      summaries: deps.summaries,
      queue,
      assertWithinCaps: createCapGuard({
        jobs,
        dailyCaps,
        combinedCap: INGEST_COMBINED_DAILY_CAP,
        now,
      }),
      now,
    }),
    review: createReviewService({
      decks,
      memberships,
      users: deps.users,
      summaries: deps.summaries,
      items: deps.items,
      reports: deps.reports,
      jobs,
      toDtos: deps.toDtos,
      transaction: reviewTransaction(db),
      uploads,
      embedQueue: deps.embedQueue,
      linkSnapshotQueue: deps.linkSnapshotQueue,
      mediaReference: deps.mediaReference,
      noticeHook: deps.noticeHook,
      now,
      purgeDeck: deps.purgeDeck,
      logger: deps.logger,
    }),
  };
}
