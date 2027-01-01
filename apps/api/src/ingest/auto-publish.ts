import type { ItemRow } from '@gobbit/db';
import {
  can,
  shareChannels,
  type AutoPublishOutcome,
  type DedupVerdict,
  type ExtractionSummary,
  type IngestChannel,
  type MemberRole,
} from '@gobbit/shared';
import type { EmbedQueue } from '../jobs/embed-queue';
import type { LinkSnapshotQueue } from '../jobs/link-snapshot-queue';
import type { Logger } from '../lib/logger';
import type { DecksRepo } from '../repositories/decks.repo';
import type { IngestJobsRepo } from '../repositories/ingest-jobs.repo';
import type { PublishProposal } from '../review/publish-proposal';

export interface AutoPublishDeps {
  decks: Pick<DecksRepo, 'findById'>;
  /** D33: the sharer's role now (it may have changed since the share). */
  roleOf: (
    deckId: string,
    userId: string,
    stepPassed?: boolean,
  ) => Promise<{ role: MemberRole | null; heldRole: MemberRole | null }>;
  publishProposal: PublishProposal;
  jobs: Pick<IngestJobsRepo, 'update'>;
  embedQueue: EmbedQueue;
  linkSnapshotQueue?: LinkSnapshotQueue;
  logger: Pick<Logger, 'warn'>;
}

export interface AutoPublishInput {
  job: {
    id: string;
    deckId: string;
    userId: string;
    channel: IngestChannel;
    /** D729: from the stored share. */
    stepPassed?: boolean;
  };
  proposal: ItemRow;
  /** The categories the extraction chose, before the default-category fallback. */
  categoryIds: readonly string[];
  verdict: DedupVerdict | null;
  /** D375: where an event proposal's date and zone came from (`extraction.event`). */
  event?: ExtractionSummary['event'];
}

const SHARE_CHANNELS: readonly IngestChannel[] = shareChannels;

/**
 * D193: why a share stays in review, checked in a reviewer's order (rights, category,
 * duplicate); null when it may be published directly.
 */
export function autoPublishHold(input: {
  role: MemberRole | null;
  /** D729: the stored role, only to say why a lowered publisher is held. */
  heldRole?: MemberRole | null;
  categoryIds: readonly string[];
  verdict: DedupVerdict | null;
  /** Set for an event proposal: its date and zone sources (none → unverified). */
  event?: ExtractionSummary['event'] | null;
  /** D529: a survey proposal always needs a person to set its deadline. */
  survey?: boolean;
}): Exclude<AutoPublishOutcome, 'published' | 'held_publish_failed'> | null {
  if (!input.role || !can(input.role, 'item.publish')) {
    return input.heldRole && can(input.heldRole, 'item.publish')
      ? 'held_second_step'
      : 'held_not_publisher';
  }
  if (input.categoryIds.length === 0) return 'held_needs_category';
  if (!input.verdict) return 'held_duplicate_check_failed';
  if (input.verdict.action !== 'new') return 'held_duplicate';
  if (input.survey) return 'held_survey';
  // D375: only an event read from structured data in the sharer's own zone skips a person's look.
  if (
    input.event !== undefined &&
    (input.event?.dateSource !== 'structured' || input.event.zoneSource !== 'request')
  ) {
    return 'held_event_unverified';
  }
  return null;
}

/**
 * D193: on a deck with `autoPublishShares`, publishes a publisher's share through the same
 * routine as review (FR-012), as the sharer `via: 'ingest'`. Records the outcome on the job;
 * off, or for MCP and import, records nothing (null). Never throws: the proposal already
 * exists, so review is the fallback.
 */
export async function autoPublish(
  deps: AutoPublishDeps,
  input: AutoPublishInput,
): Promise<AutoPublishOutcome | null> {
  const { job, proposal } = input;
  if (!SHARE_CHANNELS.includes(job.channel)) return null;

  try {
    const deck = await deps.decks.findById(job.deckId);
    if (!deck?.autoPublishShares) return null;

    const { role, heldRole } = await deps.roleOf(job.deckId, job.userId, job.stepPassed);
    const hold = autoPublishHold({
      role,
      heldRole,
      categoryIds: input.categoryIds,
      verdict: input.verdict,
      survey: proposal.type === 'survey',
      ...(proposal.type === 'event' ? { event: input.event ?? null } : {}),
    });
    if (hold) {
      await deps.jobs.update(job.id, { autoPublish: hold });
      return hold;
    }

    await deps.publishProposal({
      item: proposal,
      jobId: job.id,
      event: { kind: 'published', via: 'ingest', actorUserId: job.userId },
      reviewerId: job.userId,
      autoPublish: 'published',
    });
  } catch (err) {
    deps.logger.warn(
      {
        jobId: job.id,
        deckId: job.deckId,
        err: err instanceof Error ? err.name : 'unknown',
      },
      'ingest auto-publish failed, left in review',
    );
    await recordFailure(deps, job.id);
    return 'held_publish_failed';
  }

  // After commit, as review does; the public page cache expires on its own (D180).
  try {
    await deps.embedQueue.enqueueIfStale(proposal.id);
    await deps.linkSnapshotQueue?.enqueueIfNeeded({ ...proposal, status: 'published' });
  } catch (err) {
    // The embed and snapshot sweeps heal a missed enqueue (ADR-043, D163).
    deps.logger.warn(
      { jobId: job.id, deckId: job.deckId, err: err instanceof Error ? err.name : 'unknown' },
      'ingest auto-publish follow-up failed',
    );
  }
  return 'published';
}

async function recordFailure(deps: AutoPublishDeps, jobId: string): Promise<void> {
  try {
    await deps.jobs.update(jobId, { autoPublish: 'held_publish_failed' });
  } catch {
    // The job stays proposed either way; the warning above is the record.
  }
}
