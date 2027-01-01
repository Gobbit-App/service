import type { Reactions } from '@gobbit/shared/reactions';
import {
  RESERVED_DECK_SLUG,
  type CardCreator,
  type Category,
  type Item,
  type LinkHealth,
  type Deck,
  type MemberRole,
  type ReminderState,
} from '@gobbit/shared';
import type { CategoryRow, ItemRow, DeckRow, DeckDomainRow } from '@gobbit/db';
import type { EventState } from '@gobbit/shared/events-cards';
import type { SurveyState } from '@gobbit/shared/surveys';

/** 062: the url is built from the stored hostname plus APP_URL's scheme and port, never the request host. */
function toDomainDto(d: DeckDomainRow, appOrigin: string): NonNullable<Deck['domain']> {
  const base = { hostname: d.hostname, status: d.status };
  if (d.status !== 'active' || !URL.canParse(appOrigin)) return base;
  const { protocol, port } = new URL(appOrigin);
  return { ...base, url: `${protocol}//${d.hostname}${port ? `:${port}` : ''}` };
}

/** The personal deck is addressed as `me` whatever its stored slug (Phase 3B). */
export function toDeckDto(
  r: DeckRow & { domain?: DeckDomainRow | null },
  role: MemberRole,
  appOrigin = '',
  /** The stored role; sent only when `role` is lowered from it (D721). */
  held: MemberRole = role,
): Deck {
  return {
    id: r.id,
    kind: r.kind,
    slug: r.isDefault ? RESERVED_DECK_SLUG : r.slug,
    name: r.name,
    isPublic: r.isPublic,
    language: r.language as 'en' | 'he',
    surveysPublic: r.surveysPublic,
    isDefault: r.isDefault,
    autoPublishShares: r.autoPublishShares,
    ownerAccountId: r.ownerAccountId,
    domain: r.domain ? toDomainDto(r.domain, appOrigin) : null,
    role,
    ...(held !== role && { heldRole: held as 'owner' | 'maintainer' }),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export function toCategoryDto(r: CategoryRow): Category {
  return {
    id: r.id,
    deckId: r.deckId,
    slug: r.slug,
    name: r.name,
    visibility: r.visibility,
    isDefault: r.isDefault,
    position: r.position,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export function toItemDto(
  r: ItemRow,
  categoryIds: string[],
  isFavorite: boolean,
  linkHealth: LinkHealth | null = null,
  reminder: ReminderState | null = null,
  event: EventState | null = null,
  creator: CardCreator | null = null,
  survey: SurveyState | null = null,
  reactions: Reactions | null = null,
): Item {
  return {
    id: r.id,
    deckId: r.deckId,
    type: r.type,
    status: r.status,
    title: r.title,
    body: r.body,
    payload: r.payload,
    entities: r.entities,
    sourceUrl: r.sourceUrl ?? null,
    cover: r.cover ?? null,
    sourceKind: r.sourceKind,
    verifiedAt: r.verifiedAt?.toISOString() ?? null,
    lastCheckedAt: r.lastCheckedAt?.toISOString() ?? null,
    createdBy: r.createdBy ?? null,
    creator,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    categoryIds,
    isFavorite,
    linkHealth,
    // D132: only deleted rows (the deleted listing / undelete) carry deletedAt
    ...(r.deletedAt ? { deletedAt: r.deletedAt.toISOString() } : {}),
    // D291: server-owned reminder state, only on reminder cards
    ...(reminder ? { reminder } : {}),
    // 042: server-owned event state, only on event cards (never on public paths)
    ...(event ? { event } : {}),
    // 056: server-owned survey state, only on survey cards, member paths only
    ...(survey ? { survey } : {}),
    // D661: only on cards that can be reacted to, member paths only
    ...(reactions ? { reactions } : {}),
  };
}
