# Research: Like and useful

Decisions D659–D667. Durable ones become ADR-100.

## D659: Members only, shared and communal decks

- **Decision**: any member, in any role, on a published and revealed card of a shared or communal deck. Never personal decks, never visitors, never a public surface.
- **Rationale**: the go-list (stage 5) says any interaction needs a registered user, and it is newer than PLAN.md's "members and visitors". Members-only needs no per-device identity, address limits, bot defence or cache purge. The deck and status rule is the one reports use (D632).
- **Alternatives**: anonymous visitor reactions, one per device (needs storage on a stranger's device and abuse controls for a number of little value); any signed-in person on a public deck (a new way to write to a deck without a membership).

## D660: One table, totals derived

- **Decision**: `item_reactions` with primary key (item, user, kind). Totals are `count(*)` grouped by card and kind, for the page of cards being read.
- **Rationale**: the key makes double counting impossible and counting rows makes a negative total impossible. The key starts with the item, so the grouped read uses it directly. Favorites has the same shape.
- **Alternatives**: counters on `items` (drift, row contention, would move `updated_at`); two boolean columns per member and card (a row that means nothing when both are false); rows in `item_events` (that log is for changes to a card and is readable by curators, which would name people).

## D661: The DTO field is the eligibility rule

- **Decision**: `createItemDtoMapper` adds `reactions` when the deck kind is known and not personal, and the row is published, not deleted, and revealed (`reveal_at` null or past). The write route reads the card with `items.service.get` and answers 404 when the field is missing. The web draws the row when the field is there and the card's status is `published`; the second check covers a card just archived on this device, before the server answers.
- **Rationale**: one rule in one place. The mapper already fetches the deck kinds in one batch and serves items, search and review.
- **Alternatives**: repeating the rule in the service and the web, as reports do (three copies to keep equal).

## D662: Two idempotent routes

- **Decision**: `PUT` and `DELETE /items/{id}/reactions/{kind}`, both answering 200 with `{ count, mine }` for that kind.
- **Rationale**: a retry is safe. Returning only the kind that changed means two answers arriving out of order can't overwrite each other.
- **Alternatives**: one toggle route (a retry would undo the press); 204 as for favorites (the screen would keep a guessed total).

## D663: Totals only

- **Decision**: no answer names or counts people beyond the two totals and the caller's own state. Rows stay when a member leaves and while an account is closed; they cascade when it is erased.
- **Rationale**: a light thank-you should not carry social pressure. Counting only current members would need a join on every read and would change totals when someone leaves.
- **Alternatives**: names for curators (nothing in the plan needs it); deleting on leave (loses honest feedback about the card).

## D664: No limit

- **Decision**: no rate limit. Every real change writes `reaction.set`, and volume per person is watched.
- **Rationale**: a member can hold two rows per card. Repeats neither store nor show more. Favorites, with the same shape, has no limit. A deck's owners can remove a member who misbehaves.
- **Alternatives**: a daily cap (a rule and a message for a harm the data model already prevents).

## D665: A row in the card, labelled

- **Decision**: `CardReactions` renders inside `Card`, after the meta row and before the action bar, on every surface that uses `Card` except the editor preview. It uses `Button` (ghost) with two new optional props: `pressed` (sets `aria-pressed` and fills the icon) and `count` (shown after the label when above zero). Labels stay visible on phones through the existing keep-label rule in `styles.css`. New icons: `thumb-up` and `lightbulb`, both fillable. The accessible name is the visible text ("Like 3") and does not change when pressed.
- **Rationale**: the action bar is documented as full (D213) and is hidden in Browse, where most reading happens. One place covers all five surfaces. A lightbulb alone would not say "useful".
- **Copy**: English "Like", "Useful"; Hebrew "אהבתי", "שימושי". Group name: "Reactions" / "תגובות לכרטיס".
- **Alternatives**: inside the action bar (no room, no labels); inside the meta row (it does not wrap, and chips, age and avatar already share it); a heart (reads as Favorite).

## D666: Cache and offline

- **Decision**: `useSetReaction` patches one kind of one card in every item list, the card query and search results, then replaces it with the server's answer, or with the earlier value on failure. While saving, further presses of that button are ignored rather than disabling it, so keyboard focus stays. The mutation has `scope: { id: 'reaction:<itemId>:<kind>' }`, so presses of the same button on two surfaces are sent in order. Offline, `disabledReason` is the existing offline text.
- **Rationale**: a whole-list snapshot, as favorites keeps, would undo a second reaction that succeeded meanwhile. "Saving" is known per button, and the same card can be on screen twice (search over a list), so without the scope an add and a remove could arrive out of order. The favorites hook does not touch search results; a press there must still show (FR-011).
- **Alternatives**: refetching the lists after each press (slow, moves the page); queueing offline presses (a reaction that lands days later, or fails unseen).

## D667: Where the data goes

- **Decision**: `item_reactions` is classified `export` + `erase`. The account export lists deck, title and kind for cards the member can still read, own cards included. Reactions are not in the deck export, activity log, search index, ranking, metrics labels, analytics or notifications.
- **Rationale**: the export's visibility filter already exists for favorites; own cards are included because a reaction, unlike a favorite, is not repeated elsewhere in the file.
- **Alternatives**: totals in the deck export (nobody asked, and an import could not restore them).
