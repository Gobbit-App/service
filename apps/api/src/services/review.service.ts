import type { IngestJobRow, ItemRow } from '@gobbit/db';
import {
  can,
  displayNameOf,
  IMPORT_DISCARD_MAX,
  REVIEW_LIMIT,
  type BulkPublishResult,
  type Item,
  type MemberRole,
  type PublishRequest,
  type ReviewCount,
  type ReviewEntry,
  type ReviewList,
} from '@gobbit/shared';
import { assertPermission, authorize, type MembershipLookup } from '../access/authorize';
import { badRequest, conflict, HttpError, notFound } from '../errors/http-errors';
import type { EmbedQueue } from '../jobs/embed-queue';
import type { LinkSnapshotQueue } from '../jobs/link-snapshot-queue';
import { resolveDeck } from '../lib/resolve-deck';
import { toCategorySlug, toSlug } from '../lib/slug';
import type { CategoryDecisions } from './categories.events';
import type { ImportDecisions } from '../imports/imports.events';
import type { IngestUploadStore } from '../media/ingest-uploads';
import type { EventNoticeHook } from './event-cards.service';
import type { MediaReferenceCheck } from './media-reference';
import type { DecksRepo } from '../repositories/decks.repo';
import type { IngestJobsRepo } from '../repositories/ingest-jobs.repo';
import type { ItemsRepo } from '../repositories/items.repo';
import type { ReportsRepo } from '../repositories/reports.repo';
import type { UsersRepo } from '../repositories/users.repo';
import {
  bulkSkipReason,
  dedupTargetId,
  mergeProposalPatch,
  sourcePreview,
} from '../review/review-helpers';
import {
  createPublishProposal,
  NOT_PROPOSED,
  type ReviewTransaction,
  type ReviewTxRepos,
} from '../review/publish-proposal';
import type { Actor, CurrentUser } from '../types';
import { diffFields, itemFields } from '../events/diff-fields';
import { eventFrom } from '../events/item-event';
import type { ItemDtoMapper } from './item-dtos';
import type { MemberSummaries } from './member-summaries';
import { childLogger, type Logger } from '../lib/logger';
import { decisionLogger } from '../lib/decision-event';
import { SurveyRefusal, surveyMergeRefusal } from './surveys.service';
import { logSurveyRefusal, SURVEY_DECISION_LEVELS, type SurveyDecisions } from './surveys.events';

const log = childLogger('review');

/** D191 (Accountability, constitution VIII): one event per bulk publish that skipped cards that failed. */
type ReviewDecisions = {
  'review.bulk_publish': { outcome: 'skipped'; reason: 'publish_failed' };
};
const decisions = decisionLogger<ReviewDecisions>('review', {
  levels: { 'review.bulk_publish': 'warn' },
});

const ITEM_NOT_FOUND = 'Item not found';

export type { ReviewTransaction, ReviewTxRepos } from '../review/publish-proposal';

export function createReviewService(deps: {
  decks: DecksRepo;
  memberships: MembershipLookup;
  users: Pick<UsersRepo, 'findById'>;
  summaries: Pick<MemberSummaries, 'summaries'>;
  items: Pick<ItemsRepo, 'list' | 'findById' | 'countByStatus'>;
  reports: Pick<ReportsRepo, 'countOpenCards'>;
  jobs: Pick<IngestJobsRepo, 'findByResultItem' | 'findByResultItems'>;
  toDtos: ItemDtoMapper;
  transaction: ReviewTransaction;
  uploads: IngestUploadStore | null;
  embedQueue: EmbedQueue;
  /** D163: a published link (or a merged target) gets its preview image copied. */
  linkSnapshotQueue?: LinkSnapshotQueue;
  /** D160: a published image card references a recorded asset of its deck. */
  mediaReference: MediaReferenceCheck;
  now: () => Date;
  /** D359: event notices follow a publish or merge. */
  noticeHook?: EventNoticeHook;
  /** D180: a publish changes the deck's public pages; drop them after commit. */
  purgeDeck?: (deckId: string) => void;
  /** Parent for the `categories` decision logger (tests capture it). */
  logger?: Logger;
}) {
  const categoryDecisions = decisionLogger<CategoryDecisions>('categories', {
    parent: deps.logger,
  });
  const importDecisions = decisionLogger<ImportDecisions>('imports', { parent: deps.logger });
  const {
    decks,
    memberships,
    users,
    summaries,
    items,
    jobs,
    toDtos,
    transaction,
    embedQueue,
    now,
  } = deps;
  const publishProposal = createPublishProposal(deps);
  const surveyDecisions = decisionLogger<SurveyDecisions>('surveys', {
    parent: deps.logger,
    levels: SURVEY_DECISION_LEVELS,
  });

  async function reviewerDeck(user: CurrentUser, idOrSlug: string) {
    const deck = await resolveDeck(decks, idOrSlug, user);
    const role = await authorize(user, deck, 'item.publish', memberships);
    return { deck, role };
  }

  /** A live proposal the caller may publish; anything else on a visible deck is a 409. */
  async function loadProposal(user: CurrentUser, itemId: string) {
    const item = await items.findById(itemId);
    if (!item) throw notFound(ITEM_NOT_FOUND);
    const deck = await decks.findById(item.deckId);
    if (!deck) throw notFound(ITEM_NOT_FOUND);
    const role = await authorize(user, deck, 'item.publish', memberships, ITEM_NOT_FOUND);
    if (item.status !== 'proposed') throw conflict(NOT_PROPOSED);
    const job = await jobs.findByResultItem(item.id);
    return { item, deck, role, job };
  }

  /** D419/D421: the sharer's summary plus the computed display name. */
  async function sharers(ids: string[]) {
    const unique = [...new Set(ids)];
    const [found, people] = await Promise.all([
      Promise.all(unique.map((id) => users.findById(id))),
      summaries.summaries(unique),
    ]);
    return new Map(
      found.flatMap((u) => {
        const s = u && people.get(u.id);
        return u && s ? [[u.id, { ...s, displayName: displayNameOf(u) }] as const] : [];
      }),
    );
  }

  /** Targets of possible-duplicate/update verdicts that are still published in the same deck. */
  async function loadTargets(deckId: string, jobRows: IngestJobRow[]): Promise<ItemRow[]> {
    const ids = [...new Set(jobRows.flatMap((j) => dedupTargetId(j.dedup) ?? []))];
    const rows = await Promise.all(ids.map((id) => items.findById(id)));
    return rows.filter(
      (r): r is ItemRow => r !== null && r.deckId === deckId && r.status === 'published',
    );
  }

  /** The job's suggested category, created on demand (or reused when the slug exists). */
  async function ensureNewCategory(
    tx: ReviewTxRepos,
    deckId: string,
    role: MemberRole,
    name: string,
    actor: Actor,
  ): Promise<string> {
    const slug = toCategorySlug(name);
    const existing = await tx.categories.findBySlug(deckId, slug, role);
    if (existing) return existing.id;
    const created = await tx.categories.create({
      deckId,
      slug,
      name,
      visibility: 'shared',
      position: (await tx.categories.maxPosition(deckId)) + 1,
    });
    if (toSlug(name) === '') {
      categoryDecisions.record('categories.slug_derived', {
        outcome: 'derived',
        reason: 'hash_fallback',
        deckId,
        userId: actor.user.id,
        categoryId: created.id,
        requestId: actor.requestId ?? 'internal',
      });
    }
    return created.id;
  }

  /**
   * D106 `update`: copies the proposal onto its dedup target (one `merged` line there) and
   * soft-deletes the proposal; the job is marked published by the reviewer. Returns the target id.
   */
  async function mergeIntoTarget(
    actor: Actor,
    proposal: ItemRow,
    targetId: string,
    jobId: string | null,
    ensureSuggested?: (tx: ReviewTxRepos) => Promise<string[]>,
  ): Promise<string> {
    const payload = await deps.mediaReference(
      proposal.deckId,
      proposal.type,
      proposal.payload as Record<string, unknown>,
    );
    const item = { ...proposal, payload };
    const at = now();
    return transaction(async (tx) => {
      if (!(await tx.items.lockProposal(item.id))) throw conflict(NOT_PROPOSED);
      const extra = ensureSuggested ? await ensureSuggested(tx) : [];
      const own = (await tx.items.categoryIdsFor([item.id], 'owner')).get(item.id) ?? [];
      const categoryIds = [...new Set([...own, ...extra])];

      const target = await tx.items.findById(targetId);
      if (!target || target.deckId !== item.deckId) {
        throw conflict('The card this proposal updates no longer exists');
      }
      if (target.type === 'survey') throw surveyMergeRefusal();
      if (target.status !== 'published') {
        throw conflict('The card this proposal updates is archived or deleted');
      }
      const patch = mergeProposalPatch(item, target, at);
      const targetCategoryIds =
        (await tx.items.categoryIdsFor([target.id], 'owner')).get(target.id) ?? [];
      const before = itemFields(target, targetCategoryIds);
      const changes = diffFields(before, {
        ...before,
        ...patch,
        categoryIds: categoryIds.length > 0 ? categoryIds : targetCategoryIds,
      });
      await tx.items.update(
        target.id,
        patch,
        categoryIds.length > 0 ? categoryIds : undefined,
        [eventFrom(actor, 'merged', changes)],
        // D359: a merged event's notices follow its new payload.
        patch.payload
          ? deps.noticeHook?.(target, patch.payload as Record<string, unknown>, 'past_at_save')
          : undefined,
      );
      await tx.items.softDelete(item.id);
      if (jobId) {
        await tx.jobs.update(jobId, {
          status: 'published',
          reviewedBy: actor.user.id,
          reviewedAt: at,
        });
      }
      return target.id;
    });
  }

  async function toDto(user: CurrentUser, itemId: string, role: MemberRole): Promise<Item> {
    const row = await items.findById(itemId);
    if (!row) throw notFound(ITEM_NOT_FOUND);
    const [dto] = await toDtos(user, [row], role);
    return dto!;
  }

  const service = {
    /**
     * D106: newest proposals first (≤ REVIEW_LIMIT) with their job and dedup target.
     * D191: `source` keeps the proposals of one import (their job's client label).
     */
    async list(user: CurrentUser, idOrSlug: string, source?: string): Promise<ReviewList> {
      const { deck, role } = await reviewerDeck(user, idOrSlug);
      const [rows, count] = await Promise.all([
        items.list({
          role,
          deckId: deck.id,
          status: 'proposed',
          limit: REVIEW_LIMIT,
          ...(source !== undefined ? { clientLabel: source } : {}),
        }),
        items.countByStatus(deck.id, 'proposed'),
      ]);
      const jobRows = await jobs.findByResultItems(rows.map((r) => r.id));
      const jobByItem = new Map(jobRows.map((j) => [j.resultItemId, j]));
      const [names, targets, itemDtos] = await Promise.all([
        sharers(jobRows.flatMap((j) => j.userId ?? [])),
        loadTargets(deck.id, jobRows),
        toDtos(user, rows, role),
      ]);
      const targetDtos = new Map(
        (await toDtos(user, targets, role)).map((t) => [t.id, t] as const),
      );

      const data: ReviewEntry[] = itemDtos.map((item) => {
        const job = jobByItem.get(item.id);
        const targetId = dedupTargetId(job?.dedup);
        return {
          item,
          job: job
            ? {
                id: job.id,
                channel: job.channel,
                sharedBy: (job.userId && names.get(job.userId)) || null,
                clientLabel: job.clientLabel ?? null,
                createdAt: job.createdAt.toISOString(),
                dedup: job.dedup ?? null,
                newCategory: job.extraction?.newCategory ?? null,
                sourcePreview: sourcePreview(job),
                autoPublish: job.autoPublish ?? null,
                extractionFallback: job.extraction?.fallback ?? null,
                extractionBodyCut: job.extraction?.bodyCut === true,
              }
            : null,
          target: (targetId && targetDtos.get(targetId)) || null,
        };
      });
      return { data, count };
    },

    /** D107: the pill on the deck header. */
    async count(user: CurrentUser, idOrSlug: string): Promise<ReviewCount> {
      const { deck } = await reviewerDeck(user, idOrSlug);
      const [count, reports] = await Promise.all([
        items.countByStatus(deck.id, 'proposed'),
        deps.reports.countOpenCards(deck.id),
      ]);
      return { count, reports };
    },

    /**
     * D106: `new` publishes the proposal; `update` copies it onto the dedup target and soft-deletes
     * the proposal. Category, item, job and log changes commit together (D95 is checked at commit).
     * D187: `published` on the new card, or one `merged` line on the target (none for the proposal).
     */
    async publish(actor: Actor, itemId: string, req: PublishRequest): Promise<Item> {
      const { user } = actor;
      const loaded = await loadProposal(user, itemId);
      const { role, job } = loaded;
      const suggested = req.createCategory ? (job?.extraction?.newCategory ?? null) : null;
      if (req.createCategory) {
        if (!suggested) throw badRequest('This proposal has no suggested category');
        assertPermission(role, 'category.create');
      }
      const ensureSuggested = suggested
        ? async (tx: ReviewTxRepos) => [
            await ensureNewCategory(tx, loaded.item.deckId, role, suggested, actor),
          ]
        : undefined;

      let resultId: string;
      try {
        if (req.mode === 'update') {
          const targetId = dedupTargetId(job?.dedup);
          if (!targetId) throw badRequest('This proposal has no card to update');
          if (loaded.item.type === 'survey') throw surveyMergeRefusal();
          resultId = await mergeIntoTarget(
            actor,
            loaded.item,
            targetId,
            job?.id ?? null,
            ensureSuggested,
          );
        } else {
          resultId = await publishProposal({
            item: loaded.item,
            jobId: job?.id ?? null,
            event: eventFrom(actor, 'published'),
            reviewerId: user.id,
            extraCategories: ensureSuggested,
          });
        }
      } catch (err) {
        if (err instanceof SurveyRefusal) {
          logSurveyRefusal(surveyDecisions, err.reason, {
            requestId: actor.requestId,
            userId: user.id,
            deckId: loaded.item.deckId,
            itemId,
          });
        }
        throw err;
      }
      const item = loaded.item;

      deps.purgeDeck?.(item.deckId);
      await embedQueue.enqueueIfStale(resultId);
      if (deps.linkSnapshotQueue) {
        const published = await items.findById(resultId);
        if (published) await deps.linkSnapshotQueue.enqueueIfNeeded(published);
      }
      return toDto(user, resultId, role);
    },

    /**
     * D191: publishes each proposal as is, one transaction per card so one failure keeps the
     * rest. A suggested category is created like the single review's default; flagged
     * duplicates and updates are left for a decision.
     */
    async publishMany(actor: Actor, idOrSlug: string, ids: string[]): Promise<BulkPublishResult> {
      const { deck, role } = await reviewerDeck(actor.user, idOrSlug);
      const result: BulkPublishResult = { published: [], skipped: [] };
      for (const id of ids) {
        const item = await items.findById(id);
        const job = item ? await jobs.findByResultItem(id) : null;
        const reason = bulkSkipReason(item, deck.id, job);
        if (reason) {
          result.skipped.push({ id, reason });
          continue;
        }
        const createCategory =
          Boolean(job?.extraction?.newCategory) && can(role, 'category.create');
        try {
          await service.publish(actor, id, { mode: 'new', createCategory });
          result.published.push(id);
        } catch (err) {
          // Reviewed by someone else in the meantime.
          if (err instanceof HttpError && err.status === 409) {
            result.skipped.push({ id, reason: 'already-handled' });
            continue;
          }
          // One bad card must not stop the rest; the client only learns the reason.
          log.error(
            { err, requestId: actor.requestId, itemId: id },
            'bulk publish of a card failed',
          );
          result.skipped.push({ id, reason: 'publish-failed' });
        }
      }
      const failed = result.skipped.filter((s) => s.reason === 'publish-failed').length;
      if (failed > 0) {
        decisions.record('review.bulk_publish', {
          outcome: 'skipped',
          reason: 'publish_failed',
          requestId: actor.requestId ?? 'internal',
          deckId: deck.id,
          count: failed,
        });
      }
      return result;
    },

    /** D106: soft-deletes the proposal, marks the job discarded and removes its uploads. */
    async discard(actor: Actor, itemId: string): Promise<void> {
      const { user } = actor;
      const { item, job } = await loadProposal(user, itemId);
      const at = now();
      await transaction(async (tx) => {
        if (!(await tx.items.lockProposal(item.id))) throw conflict(NOT_PROPOSED);
        await tx.items.softDelete(item.id, at, [eventFrom(actor, 'discarded')]);
        if (job) {
          await tx.jobs.update(job.id, {
            status: 'discarded',
            reviewedBy: user.id,
            reviewedAt: at,
          });
        }
      });

      if (job && deps.uploads && ((job.raw?.images.length ?? 0) > 0 || job.raw?.file)) {
        await deps.uploads.deleteForJob(job.id).catch((err: unknown) => {
          // The prune job removes leftovers by tag; a failed delete must not undo the discard.
          log.error({ err, jobId: job.id }, 'deleting job uploads failed');
        });
      }
    },

    /**
     * D449: discards every pending card of one import (client label), one `discard` per card so
     * the log entry, upload release and actor path are the single-discard ones. A card handled
     * meanwhile (409) counts as skipped.
     */
    async discardImport(
      actor: Actor,
      idOrSlug: string,
      source: string,
    ): Promise<{ discarded: number; skipped: number }> {
      const base = { requestId: actor.requestId ?? 'internal', actorId: actor.user.id };
      const deck = await resolveDeck(decks, idOrSlug, actor.user);
      let role: MemberRole;
      try {
        role = await authorize(actor.user, deck, 'item.publish', memberships);
      } catch (err) {
        if (err instanceof HttpError && err.status === 403) {
          importDecisions.record('imports.discard_refused', {
            outcome: 'refused',
            reason: 'forbidden',
            ...base,
            deckId: deck.id,
          });
        }
        throw err;
      }
      const pending = await items.list({
        role,
        deckId: deck.id,
        status: 'proposed',
        clientLabel: source,
        limit: IMPORT_DISCARD_MAX,
      });
      if (pending.length === 0) {
        importDecisions.record('imports.discard_refused', {
          outcome: 'refused',
          reason: 'no_pending',
          ...base,
          deckId: deck.id,
        });
        return { discarded: 0, skipped: 0 };
      }
      let discarded = 0;
      let skipped = 0;
      const record = (reason?: 'partial') =>
        importDecisions.record('imports.discarded', {
          outcome: 'accepted',
          ...(reason ? { reason } : {}),
          discarded,
          skipped,
          ...base,
          deckId: deck.id,
        });
      for (const { id } of pending) {
        try {
          await service.discard(actor, id);
          discarded++;
        } catch (err) {
          if (!(err instanceof HttpError && err.status === 409)) {
            // Cards already discarded stay discarded: log them before the error goes out.
            if (discarded > 0) record('partial');
            throw err;
          }
          skipped++;
        }
      }
      record();
      return { discarded, skipped };
    },
  };
  return service;
}

export type ReviewService = ReturnType<typeof createReviewService>;
