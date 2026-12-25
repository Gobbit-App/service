# Research: Saved cards

Decision numbers continue the `D` series (reserved in [`specs/README.md`](../README.md)). None is durable enough for an ADR: the feature adds a read over data that exists and changes no boundary.

## D668: Saved is read from the marks that exist

- **Decision**: No new table, column or migration. The list is the union of the caller's rows in `favorites` and `item_reactions`, grouped by card, worked out on each request.
- **Rationale**: Both tables already hold member, card, label and time, and both have an index that starts from the member. Marks made before this feature are listed with their dates for free, and nothing can drift.
- **Alternatives**: One merged marks table (a data migration and three rewritten features, for one page). A stored list per member (must be kept in step with access, archive, reveal and marks).

## D669: Access is checked in the query, before paging

- **Decision**: The service takes the decks the caller can reach now, limited to the session's deck on a custom domain, and answers an empty page when there are none. The repository keeps only cards that are published, not deleted, revealed, and in a category the caller's role in that deck can see, through the existing `byRole`, `itemHasVisibleCategory` and `itemRevealedWhere` helpers.
- **Rationale**: These are the rules of a deck read, so Saved can't disagree with it. Filtering before paging keeps every page full and leaves no gap that hints at a hidden card. The early return matters: `byRole` with no decks builds no condition at all.
- **Alternatives**: Filter after loading (short pages reveal that something was left out). Drop marks when access is lost (066 keeps them, and access can come back).

## D670: Order and paging

- **Decision**: All is ordered by the latest of the caller's marks on the card, a filter by the date of that label, ties by card id. Paging is by cursor on that pair, using the shared cursor helpers. No total is returned.
- **Rationale**: FR-003 and FR-004. The labels on a row are always complete, also under a filter, so grouping happens before filtering. A total would reveal nothing useful and would invite showing it (FR-012).
- **Alternatives**: Offset paging (skips or repeats rows when marks change). Ordering a filter by the latest mark of any kind (contradicts the spec).

## D671: One route, `GET /me/saved`

- **Decision**: A new `scoped-ok` route with an optional `label`, a cursor and a limit. A row carries the card's id, title, type and labels, and the few deck fields a row needs (Entities: [data-model.md](data-model.md)).
- **Rationale**: It belongs to the member, not to a deck, like `/me/pending`. Carrying the deck fields lets a row show the deck and open its domain without waiting for another request.
- **Alternatives**: Full card DTOs (much larger, and the row shows none of it). Asking each deck's favorites route in turn (ten requests, no common order).

## D672: Coming back from a card

- **Decision**: A row on the same domain opens `/i/{id}` with a `back` search value. The card page accepts only `/saved`, alone or with one of the three labels, and uses it for its back control and for where the member goes after archiving or deleting the card. Without the value, both lead to the deck as today (D146).
- **Rationale**: D200 says back means one level up, never history. The editor already makes this exception with a checked return path (D320), and the same approach survives a reload. An allow-list of four values can't be turned into an open redirect. Archive and delete follow the same value, so someone going through their list keeps their place; the Undo toast lives in the root layout, so it shows on Saved too.
- **Alternatives**: `history.back()` (wrong after a reload or a shared link). Router state (lost on reload). Opening the general return-path rule to `/saved` (widens a check used by sign-in).

## D673: Decks on a custom domain

- **Decision**: On the main domain, a row of a deck with an active domain is a link to the card's address on that domain; a plain click goes through the existing hand-off with the card as the next page. If the hand-off fails, the member lands on the deck's own address, as from the deck list. `/saved` is added to the pages a deck host serves itself.
- **Rationale**: Reuses the hand-off and its failure path. A real link keeps "open in new tab" working.
- **Alternatives**: Copy the Notifications page, whose rows are plain in-app links: those answer "not found" on the main domain for such decks. That is an existing fault, outside this feature.

## D674: Freshness and offline

- **Decision**: Each filter is its own query, kept in the persisted cache like other `/me` reads, with pages of `SavedList.pageSize` cards. It is refetched each time the page opens, whatever its age, and also invalidated when a favorite or reaction change, or an archive, restore, delete or undelete, settles. Offline, a filter shows what it last loaded; one never loaded says it needs a connection.
- **Rationale**: Refetching on show covers a mark made on a deck's own domain, which has a separate cache. Invalidating after the change settles covers going to Saved before the change is written. Archive and delete always do that: the page changes while the request is still running, so the first refetch can still hold the card. Undo changes the list while the member is looking at it. A refetch asks again for every part already loaded, one after the other, so the parts are large; and a return to the browser tab follows the app's usual stale time instead of always asking.
- **Accepted**: the last loaded list shows for a moment before the fresh one replaces it, and stays while offline, like every deck page. It may still hold a card the member has just lost.
- **Alternatives**: A stale time of zero (refetches everything loaded on every tab switch). Patch the lists by hand (order, labels and three filters to keep right). Work out a filter offline from All (only right when All is fully loaded).

## D675: The page and its menu entry

- **Decision**: The page follows the Notifications page (list, rows, offline note) with a row of four toggle chips as in the waitlist screen. The menu gets a "Saved" entry with the star icon after Settings, in the deck's language. The page itself is in English; deck names and titles are isolated so Hebrew reads correctly.
- **Rationale**: Named siblings, no new primitive or icon. Profile and Settings keep their places; the personal list comes before the deck's own entries.
- **Alternatives**: A bar button (no room at 360 px). Tabs (the project draws one-of-many filters as chips). A new bookmark icon (the star already means "kept by me").

## D676: Offline wording

- **Decision**: The offline notice says "showing cards stored on this device" and the Hebrew notice says the same.
- **Rationale**: FR-017. The sentence is one shared copy entry, used by every offline notice.
- **Alternatives**: Rename the page (the offline sentence is the one that can change without cost).
