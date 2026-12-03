# Research: Invited people learn they are full users (057)

Decisions D534–D543 (reserved in `specs/README.md`). None becomes an ADR: they extend 053's welcome pattern and are recorded in `docs/design/profile.md` at close-out.

## D534 — The note's "done" state is one column on `users`

- **Decision**: `users.own_deck_note_done_at` (timestamptz, null = not done). It is set by `PUT /me/own-deck-note` with `{ action: 'opened' | 'dismissed' }`. The first write wins and the value never resets. There is no backfill, because accounts invited before release are included (clarification Q2).
- **Rationale**: the spec makes "Note done" a fact about the person, not a membership or a device (FR-003, Key Entities). One nullable column is the smallest durable record, and it follows across devices as 053's `welcome_dismissed_at` does. `PUT` with a body copies the sibling `PUT /me/analytics-consent`.
- **Alternatives considered**:
  - A flag per membership: rejected, because a person with several invited decks would see the note once per deck (Story 3 scenario 5).
  - localStorage only: rejected, because the note must stay done on every device (FR-003).
  - `DELETE /me/own-deck-note`: rejected, because it cannot say which action the person took, and that is the feature's success signal (D541).

## D535 — The server works out who is due; the deck detail carries it

- **Decision**: `GET /decks/{id}` gets `ownDeckNote: { welcomeClosedAt: string } | null`. The field is non-null only when all of these hold:
  - The caller is an accepted, active member of the deck, outside the deck's owning account.
  - The deck is not personal.
  - The membership's `welcome_dismissed_at` is set.
  - The person is due (D539).

  `welcomeClosedAt` is that `welcome_dismissed_at`. The person-level check is one SQL query in `users.repo` (`ownDeckNoteDue`). It runs only after the deck-level conditions pass, so owners and people who have not yet closed the welcome pay nothing.
- **Rationale**:
  - The facts are server-held: the registration door, cards in the personal deck, deck ownership, the welcome closing time and the done flag.
  - The deck detail is already where 053's `welcome` lives, and the app already loads it, from the offline cache too, on every deck open.
  - Members from before 053 were stamped `welcome_dismissed_at = accepted_at` by migration 0031, so FR-002's carve-out for them needs no code. Their welcome counts as closed on the day they joined.
- **Alternatives considered**:
  - A flag on `/me`: rejected. The note also depends on the deck (invited, welcome closed), so a `/me` flag would need the deck part anyway, as two fields in two queries.
  - Working it out in the browser: rejected. The browser does not know the registration door or whether the person owns decks.

## D536 — "An earlier day" is the device's local calendar day

- **Decision**: the app shows the note only when the local date of `welcomeClosedAt` is before today's local date.
- **Rationale**: the server has no timezone for a user, and a person's "day" is the one on their clock. The comparison needs no network, which matters offline. e2e moves the browser clock a day ahead with Playwright's `page.clock` (installed `@playwright/test` ^1.63), so the sealed stack never has to backdate a row.
- **Alternatives considered**:
  - A UTC day on the server: rejected, because the note could show at 2am local time on the same evening.
  - A rolling 24 hours: rejected, because it lets the note appear partway through a later visit.

## D537 — Decided once per deck visit, after the first-run sheets

- **Decision**: `DeckLayout` (`routes/d.$slug.tsx`) decides once per visit, on the visit's first fresh answer from the server (`isFetchedAfterMount`). It falls back to the cached deck detail only when the device is offline. A visit is one deck, from opening it until leaving it, including moves between Browse and the card lists. The decision is keyed by the deck's slug, because `DeckLayout` stays mounted when the person moves to another deck. The latch is one-way. Once the visit starts without the note, nothing turns it on: not a refetch, not midnight, not another sheet closing. Once the note is on, a deck detail from the server with `ownDeckNote: null` always turns it off. This covers a done from another device, a first card or a new deck. The note is skipped for that visit when any of these holds:
  - The consent wall is pending, using `DeckHeader`'s own `consentPending` rule.
  - The deck still has a `welcome`, including one dismissed on this device but not yet sent.
  - The visit starts in Browse and "How to browse" is due on this device (`shouldShowHint()`).
  - This device holds a pending done for the signed-in user (D538).
- **Rationale**:
  - FR-002 says the note never shows on the same visit as the consent question, the welcome or "How to browse".
  - Edge cases say it never appears partway through reading.
  - "How to browse" shows only in Browse and clears only there. Maintainers and co-owners land on the card list (D268, `opensInBrowse`), so a gate on the hint alone could hide the note from them for good. The hint therefore gates the note only when the visit starts in Browse.
  - If the note is showing on a card list and the person moves into Browse while "How to browse" is due, the note turns off for the rest of the visit, and the hint shows as it does today (FR-014). The two never appear together, and the note comes back on a later visit.
  - With a persisted cache, a second device would otherwise keep a note that the server has already closed. The one-way-off rule fixes that on the first refetch (FR-003).
  - The cached deck detail is never the one to decide when online. It was saved on the day the welcome closed, while the welcome was still open, so it holds `ownDeckNote: null`. Closing the welcome clears only `welcome` in the cache (`DeckWelcome`). A decision made from the cache would turn the note off for the first open on a later day, and the one-way latch would keep it off (SC-001). Waiting for the fresh answer shows the note about one round trip after the deck opens, before the person starts reading.
- **Alternatives considered**:
  - A decision in each screen (Browse, card list): rejected. Switching screens would reopen the question partway through a visit.
  - Holding "How to browse" back by one visit when the note showed first: rejected, because it changes "How to browse" (FR-014).

## D538 — Done offline: hide everywhere, keep a pending mark, retry

- **Decision**: either action does three things:
  - It hides the note at once and sets `ownDeckNote` to null in every cached deck detail.
  - It keeps `{ userId, action }` in `gobbit:own-deck-note-done:v1`, using the `welcome-store` pattern on `defaultStore()`.
  - It sends the PUT.

  A failed send retries when the browser comes `online` and on the next deck visit. It is sent only while the pending entry belongs to the signed-in user, because the route acts for whoever is signed in, as 053's D481 guard does. A 204 or 400 drops the entry. A 401 or a network error keeps it, so a session that expired before the send cannot bring the note back. The entry is keyed by user, so it is never sent for anyone else. "Open my deck" navigates whether the send succeeds or not.
- **Rationale**: this meets FR-013 and copies 053's tested pattern (`welcome-store.ts`, `sendDismissal`).
- **Alternatives considered**:
  - A persisted TanStack mutation queue: rejected. The app has none for this kind of write, and 053 chose the store for the same reason.

## D539 — Who counts as needing the note

- **Decision**: a person is due when all of these hold:
  - `users.registered_via` is `deck_invite`, `link_invite` or `waitlist_invite`. A null door does not count (clarification Q2).
  - `own_deck_note_done_at` is null.
  - The account's default deck (`decks.is_default`, served as slug `me`) has no item with `deleted_at` null, in any status. Published, archived and proposed all count: a share into their own deck is use of it.
  - The account owns no live deck with `kind <> 'personal'`.
- **Rationale**:
  - This is FR-001 in concrete terms.
  - "Personal deck" means the default deck, because extra decks of kind `personal` can exist: the API's default `kind` is `personal`, though the app always creates `shared`, as `useCreateDeck` does.
  - Deleted cards are already gone from the person's view. Proposals show the person has found the deck.
- **Alternatives considered**:
  - Counting only published cards: rejected. Someone who shares into their deck every day would still be told about it.

## D540 — The note sits in the page flow above the deck screen and reserves its own space

- **Decision**: the note is a full-width strip in normal flow, with text, a primary "Open my deck" `Button` and a close `IconButton` ("Got it"). It is placed as follows:
  - **Card lists**: between the deck header and `<main>`.
  - **Browse**: above the stage. `.browse--note` turns `.browse` into a column, the note takes its own height and the stage takes the rest. The note pads for the top safe area. `.browse--note` sets `--browse-top: 60px`, which drops the safe-area part, so the Browse top bar and the pages do not pad twice. The property must be set on `.browse--note`: `--browse-top` is computed on `.browse`, so resetting `--safe-top` on the stage would not change it.

  `DeckLayout` makes the note element and passes it to the Browse route through a small React context, because the layout renders Browse as a bare `<Outlet/>`. The UI siblings are:
  - `UpdatePrompt` for the content: a text span, a primary `Button` and an `IconButton` close.
  - `offline-banner` for the placement: a full-width strip at the top that respects `--safe-top`.
- **Rationale**:
  - FR-004 and Story 1 scenario 6 rule out an overlay or anything that covers the cards or the category list.
  - A strip in the page flow pushes content down instead of covering it.
  - When it closes, the Browse stage grows back and the native scroll snap keeps the current page.
- **Alternatives considered**:
  - A floating pill like `UpdatePrompt`: rejected, because a one- or two-sentence pitch on a phone covers part of a Browse card.
  - A page in the Browse stack before the first card (sibling `EndPage`): rejected. It changes `BrowseStack`'s index, prev/next, keys, focus and keep-place logic, and Browse can resume past it on a remembered card, which would miss SC-001.
  - Browse's end page: rejected, because readers would see it only after the last card (SC-001).
  - A sheet: rejected, because a sheet is an overlay (FR-004).

## D541 — Accountability: the person's action is logged; whether the note is offered is derived

- **Decision**:
  - `PUT /me/own-deck-note` logs `me.own_deck_note` with outcome `opened`, `dismissed` or `already_done`, plus `userId` and `requestId`. The column is the durable record.
  - Whether the note is offered is not logged on each read. It is derived from facts already recorded (the registration door with its registration event, cards with `item_events`, decks, `welcome_dismissed_at` with `deck.welcome_dismiss`, and `own_deck_note_done_at`), as 053 did for whether the welcome shows.
- **Rationale**:
  - `GET /decks/{id}` runs on every refetch, so a per-read event would repeat the same decision many times a day per person.
  - Logging "first shown" would need a new column for a fact the browser decides (D536, D537).
  - The ratio of `opened` to `dismissed` is the signal this feature is watched by.
- **Alternatives considered**:
  - A `shown_at` column with an event: rejected. It adds a write on a read path, for a decision the client makes on its own clock.

## D542 — Copy: whole sentences per language; the personal deck stays English

- **Decision**:
  - The note's copy is `OWN_DECK_NOTE_COPY: Record<Language, …>` in `deck-header/own-deck-note-copy.ts`, the same shape as `welcome-copy.ts`, and is chosen by the language of the deck it shows on. Hebrew uses the plural "you" (as the consent text does) and "דק" for deck (as 054 does). It never names the personal deck (a renamed deck stays correct).
  - The empty personal deck copy is English only (FR-010) and sits beside `emptyListCopy`.
  - Draft copy is in `contracts/own-deck-note.md`. Final wording, especially the Hebrew, is reviewed on the screenshots.
- **Rationale**: this follows 054's rules for language (ADR-087) and the spec's tone rule (FR-005, clarification Q3).

## D543 — The empty personal deck reuses the deck list's new-deck form in place

- **Decision**: on the All view of the default deck (slug `me`), when it is empty, both the card list and Browse show "Your own deck" with body copy and two actions:
  - **"Add a card"** links to `/d/me/new`.
  - **"Start a deck to share"** swaps the actions for `NewDeckForm`, in place, the way the deck list does. Cancel brings the actions back.

  Other views (Favorites and the rest) and other decks keep `emptyListCopy`. The rendering reuses `EmptyState`'s existing `action` slot.
- **Rationale**: Story 2 needs one tap to the editor and one tap to the form (SC-002). The form is a self-contained component with `onClose` that already navigates to the new deck's settings, so no route or search parameter is needed.
- **Alternatives considered**:
  - A `?new=1` search parameter on `/` that opens the form: rejected. It needs a new route parameter, and it moves the person away from the deck just to show a form.
