import type { ItemListQuery, WaitlistKind, WaitlistStatus } from '@gobbit/shared';

/** First segment of every search query key. */
export const SEARCH_KEY = 'search';

/** First segment of every review-queue key (D107: never persisted, like search). */
export const REVIEW_KEY = 'review';

/** First segment of every activity-log key (D188: never persisted). */
export const EVENTS_KEY = 'events';

/** 064: the caller's own report on a card, read only when the sheet opens; never persisted. */
export const REPORT_KEY = 'report';

/** First segment of every platform-admin key (032: never persisted, the data holds emails). */
export const ADMIN_KEY = 'admin';
/** 052: the invite preview holds a deck name for a stranger, so it is never persisted. */
export const INVITE_PREVIEW_KEY = 'invite-preview';

/** Which slice of a deck's items a list shows (D65 routes). */
export type ItemFilter =
  | { kind: 'all' }
  | { kind: 'category'; slug: string }
  | { kind: 'favorites' }
  | { kind: 'archived' }
  /** D165: flagged link cards ("Links to check", `item.update` roles). */
  | { kind: 'links' }
  /** 069: cards not checked for six months, oldest first ("Cards to check", `item.publish`). */
  | { kind: 'to-check' }
  /** D132: Recently deleted (item.delete roles); never shown as a chip. */
  | { kind: 'deleted' }
  /** 037 (D292): reminders not revealed yet, soonest reveal first (from the deck ⋯ menu). */
  | { kind: 'upcoming' };

/** Cards per page for the infinite list (P3.3). */
export const ITEM_PAGE_SIZE = 20;

export const queryKeys = {
  me: ['me'] as const,
  config: ['config'] as const,
  ingestTokens: ['me', 'ingest-tokens'] as const,
  /** 072: the second step methods; no secret in it. */
  secondStep: ['me', 'second-step'] as const,
  /** 072: what `/second-step` can offer; not under `me`, which a pending session is refused. */
  secondStepOffer: ['second-step-offer'] as const,
  /** 037 (D297): the member's reminder email switch. */
  notificationPreferences: ['me', 'notification-preferences'] as const,
  /** 037 (D298): what is waiting on the member across their decks (bell + /notifications). */
  pending: ['me', 'pending'] as const,
  /** 067 (D674): prefix of every Saved filter; persisted like other `me` reads. */
  saved: ['me', 'saved'] as const,
  decks: ['decks'] as const,
  deck: (idOrSlug: string) => ['decks', idOrSlug] as const,
  categories: (idOrSlug: string) => ['decks', idOrSlug, 'categories'] as const,
  /** D184: the deck settings member list. */
  members: (idOrSlug: string) => ['decks', idOrSlug, 'members'] as const,
  /** 052: a stranger's view of an invite; never persisted. */
  invitePreview: (token: string) => [INVITE_PREVIEW_KEY, token] as const,
  inviteLinks: (idOrSlug: string) => ['decks', idOrSlug, 'invite-links'] as const,
  /** Prefix of every item list; favorite toggles update all of them. */
  itemLists: ['items'] as const,
  items: (deckSlug: string, filter: ItemFilter) => ['items', deckSlug, filter] as const,
  /** Every list of one deck (lifecycle actions invalidate them all). */
  deckItemLists: (deckSlug: string) => ['items', deckSlug] as const,
  item: (itemId: string) => ['item', itemId] as const,
  myReport: (itemId: string) => [REPORT_KEY, itemId] as const,
  /** D79: never persisted (see `persist.ts`). */
  search: (deckSlug: string, q: string) => [SEARCH_KEY, deckSlug, q] as const,
  /** D107: never persisted (see `persist.ts`). */
  review: (deckSlug: string) => [REVIEW_KEY, deckSlug] as const,
  reviewCount: (deckSlug: string) => [REVIEW_KEY, deckSlug, 'count'] as const,
  /** 064: the curators' open reports; under the review prefix, so never persisted. */
  reports: (deckSlug: string) => [REVIEW_KEY, deckSlug, 'reports'] as const,
  /** D191: the queue narrowed to one import (`?source=<label>`). */
  reviewSource: (deckSlug: string, source: string) =>
    [REVIEW_KEY, deckSlug, 'source', source] as const,
  /** D198: the caller's shares on a deck ("Your shares"), persisted for offline reading. */
  shares: (deckSlug: string) => ['shares', deckSlug] as const,
  /** D198: one share, polled by the Sent screen. */
  share: (id: string) => ['share', id] as const,
  /** D188: never persisted (see `persist.ts`); `itemId` null = the whole deck. */
  events: (deckSlug: string, itemId: string | null) => [EVENTS_KEY, deckSlug, itemId] as const,
  /** 032: prefix of every admin waitlist view (actions invalidate them all). */
  /** 055: the communal decks an invite can ride along with; never persisted. */
  adminDecks: [ADMIN_KEY, 'decks'] as const,
  adminDomainDecks: [ADMIN_KEY, 'domain-decks'] as const,
  /** 060: decks waiting for an owner; never persisted. */
  adminWaitingDecks: [ADMIN_KEY, 'waiting-decks'] as const,
  /** 062: custom domains; never persisted. */
  adminDomains: [ADMIN_KEY, 'domains'] as const,
  adminWaitlistAll: [ADMIN_KEY, 'waitlist'] as const,
  /** 032: never persisted (see `persist.ts`); `kind` null = every kind. */
  adminWaitlist: (status: WaitlistStatus, kind: WaitlistKind | null) =>
    [ADMIN_KEY, 'waitlist', status, kind] as const,
};

/** Query-string parameters for `GET /decks/{id}/items`. */
export function itemListQuery(
  filter: ItemFilter,
  cursor: string | null,
): Partial<Omit<ItemListQuery, 'limit'>> & { limit: number } {
  const query: Partial<Omit<ItemListQuery, 'limit'>> & { limit: number } = {
    limit: ITEM_PAGE_SIZE,
  };
  if (cursor) query.cursor = cursor;

  switch (filter.kind) {
    case 'category':
      query.category = filter.slug;
      break;
    case 'favorites':
      query.favorite = 'true';
      break;
    case 'archived':
      query.status = 'archived';
      break;
    case 'deleted':
      query.status = 'deleted';
      break;
    case 'upcoming':
      query.status = 'upcoming';
      break;
    case 'links':
      query.flag = 'link';
      break;
    case 'to-check':
      query.flag = 'to-check';
      break;
    case 'all':
      break;
  }
  return query;
}

/** True for list keys whose filter is the favorites view. */
export function isFavoritesListKey(key: readonly unknown[]): boolean {
  const filter = key[2] as ItemFilter | undefined;
  return key[0] === 'items' && filter?.kind === 'favorites';
}
