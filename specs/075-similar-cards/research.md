# Research: Similar cards

Decisions continue the `D` series. D776–D787 and ADR-107 are reserved in `specs/README.md`.

## Choosing suggestions

**D776: nearest stored meaning vectors, no model call.**
Every published card already has a vector of its title, body and payload text, kept fresh by the embed job. The suggestions for a card are the cards of the same deck nearest to its own vector. Categories are not part of that text, so sharing one can't make two cards similar (FR-002). Nothing leaves the service when a card is viewed (FR-008), there is nothing to store, and no migration.
_Rejected_: asking a model to pick (cost, delay and an outside call per card viewed); a stored table of neighbours (must be rebuilt on every edit, role change and reveal); text search on the title (misses "attorney" for "lawyer", and English for Hebrew).

**D777: one distance cut-off, measured, and a gate that fails instead of skipping.**
`SIMILAR_MAX_DISTANCE` sits beside `VECTOR_MAX_DISTANCE`. Search's 0.55 is for a short query against a card and can't be reused: two full cards of one community are often that close whatever their subject. No value is known yet. It is set by running the labelled set through the real service. The existing search evaluation skips its vector part when vectors are missing; this one fails, because a skipped gate would let an unmeasured value ship.
The risk is real: cards of the form "recommended professional, area, phone" share most of their words, so a lawyer may sit nearly as close to a locksmith as to an accountant. If no single value meets SC-002, that is a spec issue for the maintainer, with the distances attached.
_Rejected_: a looser cut-off within a shared category (all four professionals share one, so it can't separate them); a cut-off relative to the best match (it always passes something, against FR-003); planning a second mechanism now, before knowing that one is needed.

**D778: every exclusion is in the query.**
The neighbour query reuses search's base filter (deck, published, not deleted, visible category, revealed) with the reader's role, then leaves out the card itself and the types in `Similar.excludedTypes`. A card that is filtered out takes no slot, so a short answer says nothing about hidden cards. The starting card is loaded with the existing item read, which answers 404 for a card the reader can't open.

**D779: its own request, made when a card settles.**
`GET /items/{id}/similar`. Putting suggestions or a flag in the list answers would run up to a page of neighbour searches for cards nobody stops at. Browse already knows when a card has settled (300 ms); only then does it ask.

**D780: a record without the reader.**
`items.similar` records the outcome and reason with the request and deck ids. It leaves out the actor id that constitution VIII asks for "when there is one", and the card id. Browse asks for every card a person rests on, so a line with the actor would be a per-person reading history, also for people who refused usage statistics. The path in the request log carries the card but no person. See Complexity Tracking in the plan.

## Browse

**D781: a pill in the strip between the action bar and the end of the card.**
Each Browse card keeps free space at its end for the floating action bar. A 36 px pill directly above the bar fits in that strip, so at the end of a tall card it covers no text, and a centred short card doesn't move. Its tap area is 44 px, extended without changing the drawing. Over the middle of a tall card it floats as the bar does. It has the `layers` icon and always keeps its word: the phone rule that hides the label of icon buttons is overridden for it, as it is for the consent prompt, because an icon alone would not say what it does.
_Rejected_: a button inside the action bar (five controls already; the longest Hebrew case is full at 320 px, and the others would shift when it appears); the top bar (out of thumb reach); more space at the end of each card (moves centred cards).

**D782: the similar view is a Browse layer that reuses the card stack.**
Browse layers (category list, full view) are already pushed history entries over a stack that stays mounted. A `similar` layer therefore returns to the exact card, neighbours and scroll position by construction, for the on-screen button, the device's Back and Escape alike. A `similar-full` layer above it is the full view of a suggestion. The view shows the existing stack, dock and full view with the suggestions as its cards. The stack gets one new possibility, `end: null`: no end page, and no return entry written (FR-014). The starting card is fixed when the view opens, so a background refresh of the deck can't swap it.
_Rejected_: a pseudo-category in the category track (sideways swipes would leave it, and the address would change); a route of its own (Browse would unmount and its place be rebuilt); scrolling the deck's stack to the similar card (loses the starting place).

**D783: no chain.** The similar view has no Similar button. Each further jump would add a step back and break "one Back returns to the start".

## Web data

**D784: suggestions are one more card list in the cache.**
The query key is an `ItemFilter` of kind `similar`, and the cached value has the shape of the other card lists with a single page. Favourites, reactions, archive, delete and deck-wide refresh already act on every cached card list, so they work on suggestions without new code. It isn't written to the device: nothing promises suggestions offline, and it would grow with every card seen.
_Rejected_: a separate key and shape (each of those hooks would need a second path).

**D785: every kind of nothing is the same.**
Loading, paused offline, failed and empty all render nothing. No retry and no error. If the open similar view has nothing to show once the lookup has finished (after a reload, or after the last suggestion was archived), it closes itself through history.

## Card page

**D786: a list after the link to the deck.**
Rendered only with data and last on the page, so nothing above it moves. Rows copy the Saved rows: title and type. Links carry the checked `back` value of the current page, so the page's back link keeps its meaning while the device's Back goes one card back.
_Rejected_: full cards (a second page under the first), a sideways carousel (a new pattern).

## Measuring

**D787: one event with the place only.**
`similar-opened` with channel `browse` or `card-page`. The event cleaner drops every other field for this event; a shared invite keeps its deck, this one does not. The envelope is that of every event: member id, route pattern (never an address with a card in it) and host name, which on a deck's own domain is the deck's. Content events so far were sent only after a successful change; this is the first for an action that changes nothing, so the rule in the docs is amended. The permission text already says "the screens you open", which covers opening the similar view and a card page; no new wording or new consent is needed (FR-024).
_Rejected_: a screen name for the similar view (the card-page half would have no counterpart); card and deck ids, as other events have (not needed to judge the feature).

ADR-107 records D776, D777 and D780, which outlive the feature.
