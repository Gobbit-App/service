# Quickstart: Suggesting on communal decks

How to prove the feature works. Rules are in [`contracts/api.md`](./contracts/api.md) and [`contracts/web-ui.md`](./contracts/web-ui.md); columns in [`data-model.md`](./data-model.md).

## Prerequisites

- `pnpm install`, Docker running, `pnpm db:migrate` (applies `0041_deck_suggestions`).
- `pnpm dev` (API :3000, worker, web :5173). No AI key needed: without one every share is saved as sent.

## Automated

```sh
pnpm typecheck && pnpm lint
pnpm test:unit      # canSuggest, copy completeness, create menu, picker, frame route lists
pnpm test:int       # submit gate (every reason), per-deck cap, deck flag, shares visibility, review events, pending section
pnpm test:e2e -- e2e/tests/full/suggestions.spec.ts
pnpm api:openapi    # no drift after the schema changes
```

## By hand (three browsers or profiles)

1. **Owner** creates a communal deck, opens Settings: "Members can suggest cards" is off. Switch it on.
   → the deck answers `suggestionsOpen: true`; the log shows `deck.suggestions` changed.
2. **Owner** invites a **reader** and a **maintainer**. The maintainer opens Settings: the switch is disabled. A `PATCH` with `suggestionsOpen` → 403 `owner-required`.
3. **Reader** opens the deck: the create menu has "Suggest a card" and "Your suggestions", nothing else. Open it: the intro names the deck and says the name shows once published. Send a link and a line.
   → confirmation; `ingest.suggestion` accepted; the job has `suggestion = true`.
4. **Maintainer** opens Review: the proposal shows the reader and "Suggestion". File it in a public category and publish.
   → `review.suggestion` published and `suggestion.notice` created.
5. **Reader** opens Notifications: one "Your suggestions" entry opens the card, which shows the reader as creator. "Your suggestions" shows it as Published.
6. **Reader** sends a second suggestion; the **maintainer** files it in a category private to maintainers and publishes. The reader's list shows "Published" with the share's own title, no link, and no card title or category anywhere; the notice is plain text.
7. **Maintainer** discards a third: the reader's list shows "Not added"; there is no notice.
8. **Owner** switches suggesting off. The reader's menu loses the actions on next load; a send from an open form → "This deck isn't taking suggestions right now."; waiting suggestions stay in Review.
9. **Limits**: with suggesting on, a sixth suggestion within 24 h → 429 `suggestion-limit` and the "try again tomorrow" message.
10. **Shared deck**: a reader of a shared deck has no create menu; `POST /ingest` to it → 403, `ingest.suggestion` refused · `not_communal`.
11. **Tokens**: the reader creates an unbound ingest token from their personal deck and posts with the communal `deckId` → 403, refused · `token_or_email`.
12. **Android share target**: share a page; the picker lists the communal deck as "Suggest to …"; picking it opens the suggest form with the shared payload.

Hebrew (step 3, 5, 12 screens right to left) can be checked only after 061's reader-language switch (T051). 063 ships without waiting for it; until then, render tests with `he` cover it.
