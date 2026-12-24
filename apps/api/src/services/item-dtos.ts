import type { ItemRow } from '@gobbit/db';
import { can } from '@gobbit/shared';
import type { Reactions } from '@gobbit/shared/reactions';
import type { Item, MemberRole, ReminderState } from '@gobbit/shared';
import { surveyOpen, surveyResultsVisible } from '@gobbit/shared/survey-rules';
import type { SurveyPayload, SurveyState } from '@gobbit/shared/surveys';
import type { ReactionsRepo } from '../repositories/reactions.repo';
import type { SurveysRepo } from '../repositories/surveys.repo';
import type { EventState } from '@gobbit/shared/events-cards';
import { isLinkBearing } from '@gobbit/shared/links';
import type { DecksRepo } from '../repositories/decks.repo';
import type { MemberSummaries } from './member-summaries';
import type { FavoritesRepo } from '../repositories/favorites.repo';
import type { ItemsRepo } from '../repositories/items.repo';
import type { LinkChecksRepo } from '../repositories/link-checks.repo';
import { toItemDto } from '../lib/mappers';
import type { CurrentUser } from '../types';

export type ItemDtoMapper = (
  user: CurrentUser,
  rows: ItemRow[],
  role: MemberRole,
) => Promise<Item[]>;

/** D291: each reminder row's state as the caller sees it. */
export type ReminderStates = (
  user: CurrentUser,
  rows: ItemRow[],
  role: MemberRole,
) => Promise<Map<string, ReminderState>>;

/** 042: each event row's state as the caller sees it (member paths only, never public). */
export type EventStates = (
  user: CurrentUser,
  rows: ItemRow[],
  role: MemberRole,
) => Promise<Map<string, EventState>>;

/** 056: each survey row's state as the caller sees it (member paths only, D523). */
export type SurveyStates = (
  user: CurrentUser,
  rows: ItemRow[],
  role: MemberRole,
) => Promise<Map<string, SurveyState>>;

export function createSurveyStates(deps: {
  repo: Pick<SurveysRepo, 'statesFor'>;
  now: () => Date;
}): SurveyStates {
  return async (user, rows, role) => {
    const out = new Map<string, SurveyState>();
    const surveys = rows.filter((r) => r.type === 'survey');
    if (surveys.length === 0) return out;
    const counts = await deps.repo.statesFor(
      user.id,
      surveys.map((r) => r.id),
    );
    const now = deps.now();
    const canManage = can(role, 'survey.manage');
    for (const row of surveys) {
      const payload = row.payload as SurveyPayload;
      const c = counts.get(row.id);
      const visible = surveyResultsVisible({ payload, now, canManage });
      out.set(row.id, {
        open: surveyOpen({ status: row.status, deletedAt: row.deletedAt, payload, now }),
        resultsVisible: visible,
        total: c?.total ?? 0,
        results: visible
          ? {
              counts: payload.answers.map((_, i) => c?.counts[i] ?? 0),
              other: c?.other ?? 0,
            }
          : null,
        mine: c?.mine ?? null,
      });
    }
    return out;
  };
}

/**
 * Rows → DTOs with the categories `role` can see, the user's favorite flag and the link's active
 * check flag (D165) and reactions on eligible cards (D661); shared by items, review and search.
 */
export function createItemDtoMapper(deps: {
  items: Pick<ItemsRepo, 'categoryIdsFor'>;
  favorites: Pick<FavoritesRepo, 'favoritedAmong'>;
  linkChecks: Pick<LinkChecksRepo, 'flagsFor'>;
  reactions: Pick<ReactionsRepo, 'statesFor'>;
  /** D421: one batched deck-kind lookup per call. */
  decks: Pick<DecksRepo, 'kindsByIds'>;
  summaries: Pick<MemberSummaries, 'summaries' | 'cardCreator'>;
  /** D291: the `reminder` field of reminder cards (omitted in tests that don't need it). */
  reminderStates?: ReminderStates;
  /** 042: the `event` field of event cards (omitted in tests that don't need it). */
  eventStates?: EventStates;
  /** 056: the `survey` field of survey cards (omitted in tests that don't need it). */
  surveyStates?: SurveyStates;
}): ItemDtoMapper {
  const { items, favorites, linkChecks, decks, summaries, reminderStates, eventStates } = deps;
  const { surveyStates } = deps;

  return async (user, rows, role) => {
    if (rows.length === 0) return [];

    const itemIds = rows.map((r) => r.id);
    const categoryIdsMap = await items.categoryIdsFor(itemIds, role);
    const favoriteIds = await favorites.favoritedAmong(user.id, itemIds);
    const linkIds = rows.filter((r) => isLinkBearing(r.type)).map((r) => r.id);
    const flags = await linkChecks.flagsFor(linkIds);
    const reminderRows = rows.filter((r) => r.type === 'reminder');
    const reminders =
      reminderStates && reminderRows.length > 0
        ? await reminderStates(user, reminderRows, role)
        : new Map<string, ReminderState>();
    const eventRows = rows.filter((r) => r.type === 'event');
    const events =
      eventStates && eventRows.length > 0
        ? await eventStates(user, eventRows, role)
        : new Map<string, EventState>();

    const surveyRows = rows.filter((r) => r.type === 'survey');
    const surveys =
      surveyStates && surveyRows.length > 0
        ? await surveyStates(user, surveyRows, role)
        : new Map<string, SurveyState>();

    const [kinds, people] = await Promise.all([
      decks.kindsByIds([...new Set(rows.map((r) => r.deckId))]),
      summaries.summaries(rows.flatMap((r) => r.createdBy ?? [])),
    ]);

    const now = new Date();
    const eligibleIds = rows
      .filter((r) => {
        const kind = kinds.get(r.deckId);
        return (
          kind !== undefined &&
          kind !== 'personal' &&
          r.status === 'published' &&
          !r.deletedAt &&
          (!r.revealAt || r.revealAt <= now)
        );
      })
      .map((r) => r.id);
    const reactions =
      eligibleIds.length > 0
        ? await deps.reactions.statesFor(user.id, eligibleIds)
        : new Map<string, Reactions>();
    const eligible = new Set(eligibleIds);

    return rows.map((row) => {
      const flag = flags.get(row.id);
      return toItemDto(
        row,
        categoryIdsMap.get(row.id) ?? [],
        favoriteIds.has(row.id),
        flag ? { status: flag.status, checkedAt: flag.checkedAt.toISOString() } : null,
        reminders.get(row.id) ?? null,
        events.get(row.id) ?? null,
        // unknown deck: treat as shared so the placeholder shows rather than hiding a creator
        summaries.cardCreator(row.createdBy, kinds.get(row.deckId) ?? 'shared', people),
        surveys.get(row.id) ?? null,
        eligible.has(row.id)
          ? (reactions.get(row.id) ?? {
              like: { count: 0, mine: false },
              useful: { count: 0, mine: false },
            })
          : null,
      );
    });
  };
}
