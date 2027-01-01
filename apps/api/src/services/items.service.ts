import type { DeckRow, ItemRow } from '@gobbit/db';
import { isCheckable, checkCutoff } from '@gobbit/shared/last-checked';
import { isLinkBearing, lockedHostOf } from '@gobbit/shared/links';
import type { CategoriesRepo } from '../repositories/categories.repo';
import type { FavoritesRepo } from '../repositories/favorites.repo';
import { composeInTx, type InTx, type ItemsRepo } from '../repositories/items.repo';
import type { DecksRepo } from '../repositories/decks.repo';
import {
  type MemberRole,
  type Permission,
  ITEM_UNDELETE_DAYS,
  LINK_CHECK_RATE_PER_HOUR,
  decodeCursor,
  encodeCursor,
  type Item,
  type ItemCreate,
  type ItemListQuery,
  type ItemPage,
  type ItemPatch,
  type ItemType,
  type ItemEventField,
  type ItemEventKind,
  type ItemStatus,
  type LinkPayload,
  type DismissReminder,
  can,
  compactEntities,
  normalizeLegacyMediaPayload,
  payloadSchemaFor,
  type ItemTypeInput,
  type ItemCreateResolved,
} from '@gobbit/shared';
import { decisionLogger, type DecisionLogger } from '../lib/decision-event';
import type { ItemDecisions } from './items.events';
import { authorize, type MembershipLookup } from '../access/authorize';
import { canSeePrivate } from '../access/visibility';
import {
  badRequest,
  conflict,
  forbidden,
  gone,
  notFound,
  unprocessable,
  unprocessableField,
} from '../errors/http-errors';
import { resolveDeck } from '../lib/resolve-deck';
import type { EmbedQueue } from '../jobs/embed-queue';
import type { LinkSnapshotQueue } from '../jobs/link-snapshot-queue';
import { rateKeys } from '../lib/rate-window';
import type { LinkChecksRepo } from '../repositories/link-checks.repo';
import { markNotifiedIfPast, reopenReminder } from '../repositories/reminders.repo';
import type { ReportsService } from './reports.service';
import type { RemindersService } from './reminders.service';
import type { EventCardsService } from './event-cards.service';
import type { CoverRefusal, MediaReferenceCheck } from './media-reference';
import { MEDIA_DECISION_LEVELS } from './media.events';
import { supportsCover, type CardCover } from '@gobbit/shared/card-cover';
import type { ReactionsRepo } from '../repositories/reactions.repo';
import { createItemDtoMapper, createSurveyStates } from './item-dtos';
import type { MemberSummaries } from './member-summaries';
import type { LinkChecksService } from './link-checks.service';
import type { LinkPreviewFields } from './link-preview-fields';
import type { RateLimitService } from './rate-limit.service';
import type { ItemCreateLimit } from './item-create-limit';
import type { Actor, CurrentUser } from '../types';
import type { SurveyPayload } from '@gobbit/shared/surveys';
import { assertPublishable, checkPayload as checkSurvey, SurveyRefusal } from './surveys.service';
import { logSurveyRefusal, type SurveyDecisions, type SurveyWriteReason } from './surveys.events';
import type { createSurveysRepo } from '../repositories/surveys.repo';
import { diffFields, itemFields } from '../events/diff-fields';
import type { ReviewTransaction } from '../review/publish-proposal';
import { eventFrom, type ItemEventInput } from '../events/item-event';

const DAY_MS = 86_400_000;

const utcDay = (moment: Date) => moment.toISOString().slice(0, 10);

/** D187: a PATCH that moves the status logs it as this kind (a move to `proposed` is an update). */
const STATUS_MOVE_KINDS: Record<ItemStatus, ItemEventKind | null> = {
  proposed: null,
  published: 'published',
  archived: 'archived',
};

/** D163–D165: link snapshots, check state and the member actions on flags. */
export interface ItemLinkDeps {
  checks: Pick<LinkChecksRepo, 'flagsFor' | 'find' | 'dismiss'>;
  checker: Pick<LinkChecksService, 'checkOne'>;
  previewFields: LinkPreviewFields;
  snapshotQueue: LinkSnapshotQueue;
  rateLimits: Pick<RateLimitService, 'enforce'>;
}

/** A create body after the D387 alias is resolved. */
type CanonicalCreate = ItemCreateResolved;

/** D131/D132 problem types (contracts/items-lifecycle.md). */
export const INVALID_TRANSITION_PROBLEM = '/problems/invalid-transition';
export const USE_RESTORE_PROBLEM = '/problems/use-restore';
export const UNDO_EXPIRED_PROBLEM = '/problems/undo-expired';

/**
 * Item use cases. Every method takes the acting principal first (D130/ADR-050): today always a
 * session user; Phase 6 agent tokens add another `via` without changing these signatures.
 */
export function createItemsService(deps: {
  decks: DecksRepo;
  categories: CategoriesRepo;
  items: ItemsRepo;
  /** D690: the mark locks, decides and writes in one transaction. */
  transaction: ReviewTransaction;
  favorites: FavoritesRepo;
  reactions: Pick<ReactionsRepo, 'statesFor'>;
  summaries: MemberSummaries;
  memberships: MembershipLookup;
  /** D72: after each committed write, queue a re-embed when the text changed. */
  embedQueue: EmbedQueue;
  /** D160/045: media cards reference recorded files of their deck; their facts come from them. */
  mediaReference: MediaReferenceCheck;
  /** D408: a card cover is an image recorded for the card's own deck. */
  coverReference: (deckId: string, cover: { publicId: string }) => Promise<CardCover>;
  /** D387: `item.type_alias` (tests inject a capture). */
  decisions?: DecisionLogger<ItemDecisions>;
  links: ItemLinkDeps;
  /** Per-person create limits; throws 429. */
  createLimit: ItemCreateLimit;
  /** 037: reminder payload rules, dismiss and the `reminder` DTO field (D291–D294). */
  reminders: RemindersService;
  /** D636: a card leaving reading closes its open reports in the same transaction. */
  reports: Pick<ReportsService, 'closeForRemoval'>;
  /** 042: event payload rules, notice sync and the `event` DTO field (D356–D363). */
  eventCards: EventCardsService;
  /** 056: survey rules (D519–D521). */
  surveys: {
    repo: Pick<ReturnType<typeof createSurveysRepo>, 'hasResponses' | 'lockItem' | 'statesFor'>;
    decisions: DecisionLogger<SurveyDecisions>;
  };
  /** D132: clock for publish/delete timestamps and the undo window (tests inject one). */
  now?: () => Date;
  undeleteDays?: number;
  /** D180: drop the deck's cached public pages after each committed write. */
  purgeDeck?: (deckId: string) => void;
}) {
  const {
    decks,
    categories,
    items,
    transaction,
    favorites,
    summaries,
    memberships,
    embedQueue,
    mediaReference,
    coverReference,
    links,
    createLimit,
    reminders,
    reports,
    eventCards,
    surveys,
    now = () => new Date(),
    undeleteDays = ITEM_UNDELETE_DAYS,
    purgeDeck = () => {},
    decisions = decisionLogger<ItemDecisions>('items', { levels: MEDIA_DECISION_LEVELS }),
  } = deps;

  function surveyRefused(
    actor: Actor,
    reason: SurveyWriteReason,
    deckId: string,
    itemId?: string,
  ): void {
    logSurveyRefusal(surveys.decisions, reason, {
      requestId: actor.requestId,
      userId: actor.user.id,
      deckId,
      itemId,
    });
  }

  /** FR-008: only owners and maintainers write surveys (403, logged). */
  async function assertSurveyManage(
    actor: Actor,
    role: MemberRole,
    deck: DeckRow,
    itemId?: string,
  ) {
    if (can(role, 'survey.manage')) return;
    surveyRefused(actor, 'role', deck.id, itemId);
    // D721: answers `not_set_up` when only the second step is missing.
    await authorize(actor.user, deck, 'survey.manage', memberships);
    throw forbidden('survey.manage', role);
  }

  /** D521: the survey payload to store; refusals the rules own are logged here. */
  async function surveyPayload(
    actor: Actor,
    deckId: string,
    itemId: string | undefined,
    input: { title: string | null | undefined; payload: unknown; status: ItemStatus },
    before: SurveyPayload | null,
    hasResponses: boolean,
  ): Promise<SurveyPayload> {
    try {
      return checkSurvey(input, { before, now: now(), hasResponses });
    } catch (err) {
      if (err instanceof SurveyRefusal) surveyRefused(actor, err.reason, deckId, itemId);
      throw err;
    }
  }

  /** D387: records an old client's use of the `image` name; the alias is retired once silent. */
  function recordAlias(actor: Actor, deckId: string | null, route: 'create' | 'update' | 'list') {
    decisions.record('item.type_alias', {
      outcome: 'accepted',
      reason: 'image',
      requestId: actor.requestId ?? 'internal',
      actorId: actor.user.id,
      deckId,
      route,
    });
  }

  /**
   * D407/D408: the cover to write (`undefined` keeps the stored one). A cover on a type without
   * one is refused, never dropped (FR-009); refusals are logged, the member sees one message.
   */
  async function resolveCover(
    actor: Actor,
    ctx: { deckId: string; itemId?: string; type: ItemType; stored: CardCover | null },
    given: { publicId: string } | null | undefined,
  ): Promise<CardCover | null | undefined> {
    if (!given) return given;
    const refuse = (reason: CoverRefusal['coverReason']) =>
      decisions.record('item.cover', {
        outcome: 'refused',
        reason,
        requestId: actor.requestId ?? 'internal',
        actorId: actor.user.id,
        deckId: ctx.deckId,
        itemId: ctx.itemId,
      });
    if (!supportsCover(ctx.type)) {
      refuse('unsupported_type');
      throw unprocessableField('cover', 'This card type has no cover image');
    }
    if (ctx.stored?.publicId === given.publicId) return undefined;
    try {
      return await coverReference(ctx.deckId, given);
    } catch (err) {
      const reason = (err as Partial<CoverRefusal>).coverReason;
      if (reason) refuse(reason);
      throw err;
    }
  }

  /** D387: `image` → `media`, a flat photo payload → a one-photo gallery. */
  function normalizeCreate(actor: Actor, deckId: string, input: ItemCreate): CanonicalCreate {
    if (input.type !== 'image') return input;
    recordAlias(actor, deckId, 'create');
    return {
      ...input,
      type: 'media',
      payload: normalizeLegacyMediaPayload(input.payload) as CanonicalCreate['payload'],
    } as CanonicalCreate;
  }

  function canonicalType(type: ItemTypeInput): ItemType {
    return type === 'image' ? 'media' : type;
  }
  const toDtos = createItemDtoMapper({
    items,
    favorites,
    linkChecks: links.checks,
    reactions: deps.reactions,
    decks,
    summaries,
    reminderStates: reminders.states,
    eventStates: eventCards.states,
    surveyStates: createSurveyStates({ repo: surveys.repo, now }),
  });
  const ITEM_NOT_FOUND = 'Item not found';

  // Private helpers

  /** D96: a proposal is visible to deck publishers and to the user who created it. */
  function canSeeProposal(
    item: { status: string; createdBy: string | null },
    user: CurrentUser,
    role: MemberRole,
  ): boolean {
    return item.status !== 'proposed' || can(role, 'item.publish') || item.createdBy === user.id;
  }

  /**
   * § 4 permission on the item's deck; a card hidden by visibility is a 404 (D38).
   * `includeDeleted` (D132, undelete only) also loads soft-deleted rows.
   */
  async function loadItem(
    user: CurrentUser,
    itemId: string,
    permission: Permission,
    opts: { includeDeleted?: boolean } = {},
  ) {
    const item = opts.includeDeleted
      ? await items.findByIdIncludingDeleted(itemId)
      : await items.findById(itemId);
    if (!item) throw notFound(ITEM_NOT_FOUND);

    const deck = await decks.findById(item.deckId);
    if (!deck) throw notFound(ITEM_NOT_FOUND);

    const role = await authorize(user, deck, permission, memberships, ITEM_NOT_FOUND);
    if (!canSeeProposal(item, user, role)) throw notFound(ITEM_NOT_FOUND);
    if (!(await items.isVisibleTo(item.id, role))) throw notFound(ITEM_NOT_FOUND);
    if (!canSeeHidden(item, user, role)) throw notFound(ITEM_NOT_FOUND);
    return { item, role, deck };
  }

  /** D292: before its reveal time a reminder opens only for its creator and private-access roles. */
  function canSeeHidden(item: ItemRow, user: CurrentUser, role: MemberRole): boolean {
    if (!item.revealAt || item.revealAt.getTime() <= now().getTime()) return true;
    return item.createdBy === user.id || canSeePrivate(role);
  }

  /** D294: a reminder brought back after its deadline never sends a late email or push. */
  function reminderHook(item: ItemRow, hook: typeof markNotifiedIfPast): InTx | undefined {
    return item.type === 'reminder' ? (tx) => hook(tx, item.id) : undefined;
  }

  /**
   * D163 for an event's optional link: only `url`/`preview` go through the link rules; an event
   * without a url keeps no preview.
   */
  async function eventLinkFields(
    deckId: string,
    payload: Record<string, unknown>,
    stored: Record<string, unknown> | null,
  ): Promise<Record<string, unknown>> {
    const { url, preview, ...rest } = payload;
    if (typeof url !== 'string') return rest;
    const link = await links.previewFields(
      deckId,
      { url, ...(preview ? { preview } : {}) } as LinkPayload,
      typeof stored?.url === 'string'
        ? ({
            url: stored.url,
            ...(stored.preview ? { preview: stored.preview } : {}),
          } as LinkPayload)
        : null,
    );
    return { ...rest, ...link };
  }

  /** Category ids of the item that `role` can't see; kept when that role rewrites the list. */
  async function hiddenCategoryIds(itemId: string, role: MemberRole): Promise<string[]> {
    if (canSeePrivate(role)) return [];
    const all = (await items.categoryIdsFor([itemId], 'owner')).get(itemId) ?? [];
    const visible = new Set((await items.categoryIdsFor([itemId], role)).get(itemId) ?? []);
    return all.filter((id) => !visible.has(id));
  }

  async function validateCategoryIds(
    deckId: string,
    ids: string[],
    role: MemberRole,
  ): Promise<string[]> {
    const unique = [...new Set(ids)];
    const existing = await categories.findExistingIds(deckId, unique, role);
    const existingSet = new Set(existing);
    const missing = unique.filter((id) => !existingSet.has(id));

    if (missing.length > 0) {
      throw badRequest(
        'Unknown categories for this deck',
        missing.map((id) => ({ path: 'categoryIds', message: id })),
      );
    }

    return unique;
  }

  async function categoryIdForSlug(
    deckId: string,
    slug: string | undefined,
    role: MemberRole,
  ): Promise<string | undefined> {
    if (!slug) return undefined;
    const cat = await categories.findBySlug(deckId, slug, role);
    if (!cat) throw notFound('Category not found');
    return cat.id;
  }

  /** Splits a `limit + 1` fetch into the page and its next cursor. */
  function paginate(
    rows: ItemRow[],
    limit: number,
    cursorOf: (last: ItemRow) => { createdAt: Date | string; id: string },
  ): { rows: ItemRow[]; nextCursor: string | null } {
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const nextCursor = rows.length > limit && last ? encodeCursor(cursorOf(last)) : null;
    return { rows: page, nextCursor };
  }

  async function toDto(user: CurrentUser, row: ItemRow, role: MemberRole): Promise<Item> {
    const [dto] = await toDtos(user, [row], role);
    return dto;
  }

  /** D160 image references, D163 server-owned link preview fields. */
  async function referencedPayload(
    deckId: string,
    type: ItemType,
    payload: Record<string, unknown>,
    stored: Record<string, unknown> | null,
  ): Promise<Record<string, unknown>> {
    if (type === 'event') return eventLinkFields(deckId, payload, stored);
    if (type !== 'link') return mediaReference(deckId, type, payload);
    return links.previewFields(deckId, payload as LinkPayload, stored as LinkPayload | null);
  }

  /** After each committed write: re-embed when the text changed (D72), snapshot links (D163). */
  async function afterWrite(row: ItemRow): Promise<void> {
    purgeDeck(row.deckId);
    await embedQueue.enqueueIfStale(row.id);
    await links.snapshotQueue.enqueueIfNeeded(row);
  }

  /** D165: a member action on a live link card. */
  async function loadLink(user: CurrentUser, itemId: string) {
    const loaded = await loadItem(user, itemId, 'item.update');
    const { item } = loaded;
    const hasUrl = typeof (item.payload as { url?: unknown }).url === 'string';
    if (!isLinkBearing(item.type) || !hasUrl || item.status === 'archived') {
      throw unprocessableField('type', 'Only link cards can be checked');
    }
    return loaded;
  }

  /** D131: archive/restore move published ⇄ archived only; proposals belong to the review queue. */
  function assertNotProposal(item: ItemRow, action: 'archived' | 'restored'): void {
    if (item.status === 'proposed') {
      throw conflict(
        `A proposal can't be ${action}; publish or discard it from the review queue`,
        INVALID_TRANSITION_PROBLEM,
      );
    }
  }

  /**
   * D187: the lines a PATCH logs. A status move is its own kind (`published`, `archived`); other
   * field changes are one `updated` line before it. Nothing for a no-op save.
   */
  function patchEvents(
    actor: Actor,
    from: ItemStatus,
    to: ItemStatus,
    changes: ItemEventField[],
  ): ItemEventInput[] {
    const statusKind = from === to ? null : STATUS_MOVE_KINDS[to];
    // The status line says it all; publishing also sets verifiedAt.
    const fieldChanges = statusKind
      ? changes.filter((f) => f !== 'status' && f !== 'verifiedAt')
      : changes;
    const events: ItemEventInput[] = [];
    if (fieldChanges.length > 0) events.push(eventFrom(actor, 'updated', fieldChanges));
    if (statusKind) events.push(eventFrom(actor, statusKind));
    return events;
  }

  // Service methods

  const service = {
    async list(actor: Actor, idOrSlug: string, query: ItemListQuery): Promise<ItemPage> {
      if (query.type === 'image') recordAlias(actor, null, 'list');
      const q = { ...query, type: query.type && canonicalType(query.type) };
      // first: the status branches below would answer before its 400
      if (q.flag === 'to-check') return service.listToCheck(actor, idOrSlug, q);
      if (q.status === 'deleted') return service.listDeleted(actor, idOrSlug, q);
      if (q.status === 'upcoming') return service.listUpcoming(actor, idOrSlug, q);
      if (q.flag === 'link') return service.listLinkFlagged(actor, idOrSlug, q);

      const { user } = actor;
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'item.read', memberships);

      // D96: listing proposals is a reviewer action
      if (q.status === 'proposed') await authorize(user, deck, 'item.publish', memberships);

      // Fetch limit+1 to check if there are more
      const rows = await items.list({
        role,
        deckId: deck.id,
        status: q.status,
        type: q.type && canonicalType(q.type),
        categoryId: await categoryIdForSlug(deck.id, q.category, role),
        favoriteOf: q.favorite === 'true' ? user.id : undefined,
        cursor: q.cursor ? decodeCursor(q.cursor) : undefined,
        limit: q.limit + 1,
      });

      const page = paginate(rows, q.limit, (last) => last);
      return { data: await toDtos(user, page.rows, role), nextCursor: page.nextCursor };
    },

    /**
     * D132: the deck's deleted cards inside the undo window, newest deleted first. Owners and
     * maintainers only (item.delete); proposals removed by the review queue are not listed.
     */
    async listDeleted(actor: Actor, idOrSlug: string, q: ItemListQuery): Promise<ItemPage> {
      const { user } = actor;
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'item.delete', memberships);

      // The shared cursor format carries the sort timestamp in `createdAt`.
      const cursor = q.cursor ? decodeCursor(q.cursor) : undefined;
      const rows = await items.listDeleted({
        role,
        deckId: deck.id,
        type: q.type && canonicalType(q.type),
        categoryId: await categoryIdForSlug(deck.id, q.category, role),
        favoriteOf: q.favorite === 'true' ? user.id : undefined,
        deletedSince: new Date(now().getTime() - undeleteDays * DAY_MS),
        after: cursor ? { deletedAt: cursor.createdAt, id: cursor.id } : undefined,
        limit: q.limit + 1,
      });

      const page = paginate(rows, q.limit, (last) => ({
        createdAt: last.deletedAt ?? last.createdAt,
        id: last.id,
      }));
      return { data: await toDtos(user, page.rows, role), nextCursor: page.nextCursor };
    },

    /**
     * D292: reminders not revealed yet, soonest reveal first. Owners and maintainers see all of
     * them; everyone else only their own.
     */
    async listUpcoming(actor: Actor, idOrSlug: string, q: ItemListQuery): Promise<ItemPage> {
      const { user } = actor;
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'item.read', memberships);
      const all = canSeePrivate(role);

      // The shared cursor format carries the sort timestamp in `createdAt`.
      const cursor = q.cursor ? decodeCursor(q.cursor) : undefined;
      const rows = await items.listUpcoming({
        role,
        deckId: deck.id,
        categoryId: await categoryIdForSlug(deck.id, q.category, role),
        favoriteOf: q.favorite === 'true' ? user.id : undefined,
        createdBy: all ? undefined : user.id,
        proposalsOf: can(role, 'item.publish') ? 'all' : user.id,
        after: cursor ? { revealAt: cursor.createdAt, id: cursor.id } : undefined,
        limit: q.limit + 1,
      });

      const page = paginate(rows, q.limit, (last) => ({
        createdAt: last.revealAt ?? last.createdAt,
        id: last.id,
      }));
      return { data: await toDtos(user, page.rows, role), nextCursor: page.nextCursor };
    },

    /** D165: flagged, not dismissed published link cards, newest flag first (`item.update`). */
    async listLinkFlagged(actor: Actor, idOrSlug: string, q: ItemListQuery): Promise<ItemPage> {
      if (q.status !== 'published') {
        throw badRequest('flag=link lists published cards only', [
          { path: 'status', message: 'must be published' },
        ]);
      }
      if (q.type && !isLinkBearing(q.type)) {
        throw badRequest('flag=link lists link and event cards only', [
          { path: 'type', message: 'must be link or event' },
        ]);
      }

      const { user } = actor;
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'item.update', memberships);

      // The shared cursor format carries the sort timestamp in `createdAt`.
      const cursor = q.cursor ? decodeCursor(q.cursor) : undefined;
      const rows = await items.listLinkFlagged({
        role,
        deckId: deck.id,
        categoryId: await categoryIdForSlug(deck.id, q.category, role),
        favoriteOf: q.favorite === 'true' ? user.id : undefined,
        after: cursor ? { flaggedAt: cursor.createdAt, id: cursor.id } : undefined,
        limit: q.limit + 1,
      });

      const page = paginate(rows, q.limit, (last) => ({
        createdAt: (last as (typeof rows)[number]).flaggedAt,
        id: last.id,
      }));
      return { data: await toDtos(user, page.rows, role), nextCursor: page.nextCursor };
    },

    /** 069: cards due for a check, longest unchecked first (`item.publish`). */
    async listToCheck(actor: Actor, idOrSlug: string, q: ItemListQuery): Promise<ItemPage> {
      if (q.status !== 'published') {
        throw badRequest('flag=to-check lists published cards only', [
          { path: 'status', message: 'must be published' },
        ]);
      }

      const { user } = actor;
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'item.publish', memberships);

      // The shared cursor format carries the sort timestamp in `createdAt`.
      const cursor = q.cursor ? decodeCursor(q.cursor) : undefined;
      const rows = await items.listToCheck({
        role,
        deckId: deck.id,
        type: q.type && canonicalType(q.type),
        categoryId: await categoryIdForSlug(deck.id, q.category, role),
        favoriteOf: q.favorite === 'true' ? user.id : undefined,
        cutoff: checkCutoff(now()),
        after: cursor ? { since: cursor.createdAt, id: cursor.id } : undefined,
        limit: q.limit + 1,
      });

      const page = paginate(rows, q.limit, (last) => ({
        createdAt: last.lastCheckedAt ?? last.verifiedAt!,
        id: last.id,
      }));
      return { data: await toDtos(user, page.rows, role), nextCursor: page.nextCursor };
    },

    async create(actor: Actor, idOrSlug: string, body: ItemCreate): Promise<Item> {
      const { user } = actor;
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'item.create', memberships);
      const input = normalizeCreate(actor, deck.id, body);

      // Determine category IDs (D6)
      let categoryIds = input.categoryIds ?? [];
      if (categoryIds.length === 0) {
        const defaultCat = await categories.findDefault(deck.id);
        if (defaultCat) {
          categoryIds = [defaultCat.id];
        }
      } else {
        categoryIds = await validateCategoryIds(deck.id, categoryIds, role);
      }

      // Status default (D13)
      const status = input.status ?? 'published';
      const verifiedAt = status === 'published' ? now() : null;
      const sourceKind = input.type === 'link' || input.sourceUrl ? 'link' : 'manual';
      let payload: Record<string, unknown>;
      if (input.type === 'survey') {
        await assertSurveyManage(actor, role, deck);
        if (deck.kind === 'personal') {
          surveyRefused(actor, 'personal_deck', deck.id);
          throw unprocessable(
            'Surveys need a shared or communal deck',
            '/problems/survey-personal-deck',
          );
        }
        payload = await surveyPayload(actor, deck.id, undefined, { ...input, status }, null, false);
      } else if (input.type === 'reminder') {
        payload = await reminders.checkPayload({ actor, role, deck }, input.payload);
      } else if (input.type === 'event') {
        const checked = await eventCards.checkPayload({ actor, role, deck }, input.payload);
        payload = await referencedPayload(deck.id, 'event', checked.payload, null);
      } else {
        payload = await referencedPayload(deck.id, input.type, input.payload, null);
      }

      const cover = await resolveCover(
        actor,
        { deckId: deck.id, type: input.type, stored: null },
        input.cover,
      );

      // Last, so an attempt that fails validation is not counted as a card.
      await createLimit(actor, deck, role);
      const createdItem = await items.create(
        {
          deckId: deck.id,
          type: input.type,
          status,
          title: input.title,
          body: input.body,
          payload,
          entities: compactEntities(input.entities ?? {}),
          sourceUrl: input.sourceUrl ?? null,
          cover: cover ?? null,
          sourceKind,
          verifiedAt,
          createdBy: user.id,
        },
        categoryIds,
        [eventFrom(actor, 'created')],
        // D359: a new event's notices, the moments already past skipped.
        (tx, item) =>
          eventCards.noticeHook(item, payload, 'past_at_save')?.(tx) ?? Promise.resolve(),
      );
      await afterWrite(createdItem);

      return toDto(user, createdItem, role);
    },

    async get(actor: Actor, itemId: string): Promise<Item> {
      const { user } = actor;
      const { item, role } = await loadItem(user, itemId, 'item.read');
      return toDto(user, item, role);
    },

    async update(actor: Actor, itemId: string, patch: ItemPatch): Promise<Item> {
      const { user } = actor;
      const { item, role, deck } = await loadItem(user, itemId, 'item.update');

      // D131: archived → published only through restore (keeps the first publish date)
      if (item.status === 'archived' && patch.status === 'published') {
        throw conflict(
          'An archived card is published again with POST /items/{id}/restore',
          USE_RESTORE_PROBLEM,
        );
      }

      // D131: moving to 'archived' follows the archive rules (permission, no proposals)
      if (patch.status === 'archived' && item.status !== 'archived') {
        assertNotProposal(item, 'archived');
        await authorize(user, deck, 'item.archive', memberships);
      }

      // § 4: publishing a proposal is a reviewer action
      if (item.status === 'proposed' && patch.status === 'published') {
        await authorize(user, deck, 'item.publish', memberships);
        try {
          assertPublishable({ type: item.type, payload: patch.payload ?? item.payload }, now());
        } catch (err) {
          if (err instanceof SurveyRefusal) surveyRefused(actor, err.reason, item.deckId, item.id);
          throw err;
        }
      }

      // D387: an old client names `image` or sends a flat photo payload for a media card.
      const legacyPayload =
        item.type === 'media' &&
        patch.payload !== undefined &&
        patch.payload['kind'] === undefined &&
        typeof patch.payload['publicId'] === 'string';
      if (patch.type === 'image' || legacyPayload) recordAlias(actor, item.deckId, 'update');
      if (legacyPayload) {
        patch = {
          ...patch,
          payload: normalizeLegacyMediaPayload(patch.payload) as Record<string, unknown>,
        };
      }
      const patchType = patch.type && canonicalType(patch.type);
      if (item.type === 'survey') await assertSurveyManage(actor, role, deck, item.id);

      // D12: the type never changes; naming the same type is harmless
      if (patchType !== undefined && patchType !== item.type) {
        eventCards.refuseTypeChange({ actor, role, deck }, item, patchType);
      }

      // Validate payload if provided; D160 for media cards
      if (patch.payload !== undefined) {
        payloadSchemaFor(item.type).parse(patch.payload);
      }
      let payload: Record<string, unknown> | undefined;
      let notifyChanged = false;
      let surveyRecheck: InTx | undefined;
      if (patch.payload === undefined) payload = undefined;
      else if (item.type === 'survey') {
        const before = item.payload as SurveyPayload;
        const input = {
          title: patch.title ?? item.title,
          payload: patch.payload,
          status: patch.status ?? item.status,
        };
        payload = await surveyPayload(
          actor,
          item.deckId,
          item.id,
          input,
          before,
          await surveys.repo.hasResponses(item.id),
        );
        // D519: under the row lock, so an answer can't slip in between check and write
        surveyRecheck = async (tx) => {
          await surveys.repo.lockItem(tx, item.id, 'update');
          await surveyPayload(
            actor,
            item.deckId,
            item.id,
            input,
            before,
            await surveys.repo.hasResponses(item.id),
          );
        };
      } else if (item.type === 'reminder') {
        payload = await reminders.checkPayload({ actor, role, deck }, patch.payload, { item });
      } else if (item.type === 'event') {
        const checked = await eventCards.checkPayload({ actor, role, deck }, patch.payload, {
          item,
        });
        notifyChanged = checked.notifyChanged;
        payload = await referencedPayload(item.deckId, 'event', checked.payload, item.payload);
      } else {
        payload = await referencedPayload(item.deckId, item.type, patch.payload, item.payload);
      }

      // Compute resulting status and categories before writing
      const resultingStatus = patch.status ?? item.status;

      const categoryIdsMap = await items.categoryIdsFor([item.id], 'owner');
      const currentCategoryIds = categoryIdsMap.get(item.id) ?? [];
      const resultingCategoryIds =
        patch.categoryIds !== undefined
          ? [
              ...(await validateCategoryIds(item.deckId, patch.categoryIds, role)),
              ...(await hiddenCategoryIds(item.id, role)),
            ]
          : currentCategoryIds;

      // D6: published item needs at least one category
      if (resultingStatus === 'published' && resultingCategoryIds.length === 0) {
        throw unprocessable(
          'A published item needs at least one category',
          '/problems/item-needs-category',
        );
      }

      // Build update patch
      const updatePatch: Parameters<ItemsRepo['update']>[1] = {};
      if (patch.title !== undefined) updatePatch.title = patch.title;
      if (patch.body !== undefined) updatePatch.body = patch.body;
      if (payload !== undefined) updatePatch.payload = payload;
      if (patch.entities !== undefined) updatePatch.entities = compactEntities(patch.entities);
      if (patch.sourceUrl !== undefined) updatePatch.sourceUrl = patch.sourceUrl;
      if (patch.status !== undefined) updatePatch.status = patch.status;
      const cover = await resolveCover(
        actor,
        { deckId: item.deckId, itemId: item.id, type: item.type, stored: item.cover ?? null },
        patch.cover,
      );
      if (cover !== undefined) updatePatch.cover = cover;

      // D131: verifiedAt is the first publication date; never re-set
      if (patch.status === 'published' && item.status !== 'published' && !item.verifiedAt) {
        updatePatch.verifiedAt = now();
      }

      // D187: compare the card as it will be written; a no-op save logs nothing.
      const before = itemFields(item, currentCategoryIds);
      const changes = diffFields(before, {
        ...before,
        ...updatePatch,
        categoryIds: resultingCategoryIds,
      });

      const publishing = item.status === 'proposed' && resultingStatus === 'published';
      const updatedItem = await items.update(
        item.id,
        updatePatch,
        patch.categoryIds !== undefined ? resultingCategoryIds : undefined,
        patchEvents(actor, item.status, resultingStatus, changes),
        composeInTx(
          surveyRecheck,
          publishing ? reminderHook(item, markNotifiedIfPast) : undefined,
          // D359: notices follow the saved payload; a publish skips the moments already past.
          payload !== undefined || publishing
            ? eventCards.noticeHook(
                item,
                payload ?? item.payload,
                publishing ? 'past_at_publish' : 'past_at_save',
              )
            : undefined,
          // D636: 'archived' or back to 'proposed', either way the card leaves reading.
          item.status === 'published' && resultingStatus !== 'published'
            ? (tx) => reports.closeForRemoval(tx, item.id, actor)
            : undefined,
        ),
      );
      if (notifyChanged) eventCards.notifyChanged({ actor, role, deck }, item.id);
      if (
        item.type === 'survey' &&
        payload &&
        !(item.payload as SurveyPayload).resultsOpen &&
        (payload as SurveyPayload).resultsOpen
      ) {
        surveys.decisions.record('survey.reveal', {
          outcome: 'accepted',
          requestId: actor.requestId ?? 'internal',
          actorId: actor.user.id,
          itemId: item.id,
          deckId: item.deckId,
        } as never);
      }
      await afterWrite(updatedItem);

      return toDto(user, updatedItem, role);
    },

    /**
     * Soft delete (ADR-005); the status is kept so undelete returns the card as it was (D132).
     * D293: editors may also delete reminders they created.
     */
    async remove(actor: Actor, itemId: string): Promise<void> {
      const { user } = actor;
      const { item, role, deck } = await loadItem(user, itemId, 'item.read');
      if (item.type === 'survey') await assertSurveyManage(actor, role, deck, item.id);
      try {
        reminders.assertCanDelete(actor, item, role);
      } catch (err) {
        await authorize(user, deck, 'item.delete', memberships);
        throw err;
      }
      await items.softDelete(item.id, now(), [eventFrom(actor, 'deleted')], (tx) =>
        reports.closeForRemoval(tx, item.id, actor),
      );
      purgeDeck(item.deckId);
    },

    /** D131: published → archived; idempotent; 409 on a proposal. */
    async archive(actor: Actor, itemId: string): Promise<Item> {
      const { user } = actor;
      const { item, role, deck } = await loadItem(user, itemId, 'item.archive');
      if (item.type === 'survey') await assertSurveyManage(actor, role, deck, item.id);
      assertNotProposal(item, 'archived');

      if (item.status === 'archived') return toDto(user, item, role);

      const archived = await items.update(
        item.id,
        { status: 'archived' },
        undefined,
        [eventFrom(actor, 'archived')],
        (tx) => reports.closeForRemoval(tx, item.id, actor),
      );
      purgeDeck(archived.deckId);
      return toDto(user, archived, role);
    },

    /** D131: archived → published keeping `verifiedAt`; idempotent; 409 on a proposal. */
    async restore(actor: Actor, itemId: string): Promise<Item> {
      const { user } = actor;
      const { item, role, deck } = await loadItem(user, itemId, 'item.archive');
      if (item.type === 'survey') await assertSurveyManage(actor, role, deck, item.id);
      assertNotProposal(item, 'restored');

      if (item.status === 'published') return toDto(user, item, role);

      // D294: a restored reminder is pending again (and overdue in the app only when past due).
      const restored = await items.update(
        item.id,
        { status: 'published' },
        undefined,
        [eventFrom(actor, 'restored')],
        composeInTx(
          reminderHook(item, reopenReminder),
          eventCards.noticeHook(item, item.payload, 'past_at_restore'),
        ),
      );
      await afterWrite(restored);
      return toDto(user, restored, role);
    },

    /**
     * D132: clears `deleted_at` inside the undo window (else 410 undo-expired). A live card is a
     * no-op 200; a deleted proposal belongs to the review queue and is a 404.
     */
    async undelete(actor: Actor, itemId: string): Promise<Item> {
      const { user } = actor;
      const { item, role, deck } = await loadItem(user, itemId, 'item.read', {
        includeDeleted: true,
      });

      if (item.type === 'survey') await assertSurveyManage(actor, role, deck, item.id);
      else if (!can(role, 'item.delete')) await authorize(user, deck, 'item.delete', memberships);
      if (!item.deletedAt) return toDto(user, item, role);
      if (item.status === 'proposed') throw notFound(ITEM_NOT_FOUND);

      const windowStart = now().getTime() - undeleteDays * DAY_MS;
      if (item.deletedAt.getTime() < windowStart) {
        throw gone(
          `Deleted cards can be brought back for ${undeleteDays} days`,
          UNDO_EXPIRED_PROBLEM,
        );
      }

      const restored = await items.undelete(
        item.id,
        [eventFrom(actor, 'undeleted')],
        composeInTx(
          reminderHook(item, markNotifiedIfPast),
          eventCards.noticeHook(item, item.payload, 'past_at_restore'),
        ),
      );
      await afterWrite(restored);
      return toDto(user, restored, role);
    },

    /** D294: an eligible member closes a pending reminder (done or dismissed); it is archived. */
    async dismiss(actor: Actor, itemId: string, input: DismissReminder): Promise<Item> {
      const { user } = actor;
      const { item, role } = await loadItem(user, itemId, 'item.read');
      const dismissed = await reminders.dismiss(actor, item, input);
      purgeDeck(dismissed.deckId);
      return toDto(user, dismissed, role);
    },

    /**
     * D165: check one link now (10 per user per hour). A manual definite failure counts as a
     * strike but never makes a link dead; it can confirm `ok` and clear a flag.
     */
    async checkLink(actor: Actor, itemId: string): Promise<Item> {
      const { user } = actor;
      const { item, role } = await loadLink(user, itemId);
      const payload = item.payload as LinkPayload;
      const locked = lockedHostOf(payload.url);
      if (locked) {
        // D168: no probe and no rate-limit use for hosts that only show a login wall.
        throw unprocessableField('url', `Links to ${locked.label} can't be checked automatically`);
      }
      await links.rateLimits.enforce(rateKeys.linkCheckUser(user.id), LINK_CHECK_RATE_PER_HOUR);
      await links.checker.checkOne(
        {
          itemId: item.id,
          url: payload.url,
          previewTitle: payload.preview?.title ?? null,
          check: await links.checks.find(item.id),
        },
        { manual: true },
      );
      return toDto(user, item, role);
    },

    /**
     * D690: "Still correct". State and the once-a-UTC-day rule are decided on the locked row;
     * only the date changes, so nothing is re-embedded, snapshotted or notified.
     */
    async markStillCorrect(actor: Actor, itemId: string): Promise<Item> {
      const { user } = actor;
      const { item, role } = await loadItem(user, itemId, 'item.publish');
      if (!isCheckable(item.type)) {
        throw unprocessable("This card type doesn't have a last checked date");
      }

      const { row, written } = await transaction(async ({ items: tx }) => {
        const locked = await tx.lock(item.id);
        if (!locked || locked.deletedAt) throw notFound(ITEM_NOT_FOUND);
        if (locked.status !== 'published') {
          throw conflict('Only a published card can be marked', INVALID_TRANSITION_PROBLEM);
        }
        const at = now();
        if (locked.lastCheckedAt && utcDay(locked.lastCheckedAt) === utcDay(at)) {
          return { row: locked, written: false };
        }
        const events = [eventFrom(actor, 'updated', ['lastCheckedAt'])];
        const row = await tx.update(locked.id, { lastCheckedAt: at }, undefined, events);
        return { row, written: true };
      });
      if (written) purgeDeck(row.deckId);
      return toDto(user, row, role);
    },

    /** D364: mute (or unmute) an event's notifications for the caller; 404 when unreadable. */
    async setMute(actor: Actor, itemId: string, muted: boolean): Promise<void> {
      const { item } = await loadItem(actor.user, itemId, 'item.read');
      await eventCards.mute(actor, item, muted);
    },

    /** D165: hide the active flag for everyone until the status changes; 404 without one. */
    async dismissLinkFlag(actor: Actor, itemId: string): Promise<void> {
      const { item } = await loadLink(actor.user, itemId);
      if (!(await links.checks.dismiss(item.id, now()))) throw notFound('No link flag to dismiss');
    },
  };

  return service;
}

export type ItemsService = ReturnType<typeof createItemsService>;
