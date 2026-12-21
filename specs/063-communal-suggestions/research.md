# Research: Suggesting on communal decks

Feature: [`spec.md`](./spec.md) · Plan: [`plan.md`](./plan.md) · Decisions D617–D630, ADR-096 (reserved in `specs/README.md`).

## Starting facts (main @ `6bec4ab`)

- **Permissions are role-only.** `PERMISSION_MATRIX` (`packages/shared/src/authz/can.ts`) maps each permission to roles; a reader has `deck.read`, `category.read`, `item.read`, `item.favorite`, `member.list`. `item.create` is owner/maintainer/editor, `item.publish` owner/maintainer. `can()` knows nothing about deck kind or deck flags.
- **One door for shares.** The paste box and the Android share target are the same web form (`apps/web/src/share/ShareForm.tsx`) and both call `POST /ingest` (multipart, photos inline, channel `pwa` or `paste`). `ingest.service.submit` resolves the deck (`caller.tokenDeckId ?? body.deckId ?? 'me'`), checks `item.create`, then the per-person caps (`INGEST_DAILY_CAP` 50 per channel, env-tunable; 200 across channels), then queues an `ingest_jobs` row. A cap refusal is a 429 `/problems/rate-limited` with `Retry-After` and **no decision event**; a role refusal is a 403 with none either.
- **Tokens and email.** `ing_` tokens work only on `POST /ingest` and win over a session. A deck-bound token needs `item.create` when it is created; an unbound token reaches `submit` with whatever `deckId` the body names. Email-in calls `submit({ via: 'email' })`, so access is re-checked at send time.
- **The worker already treats a reader correctly.** `jobs/ingest.ts` reads the sharer's current role (`roleOf`, `sharer_not_member` fails the job), lists categories with `categories.listByDeck(deckId, role)` (role-scoped, so extraction never sees a private category the sharer cannot read) and builds the survey context from `survey.manage` (a reader's poll stays an ordinary proposal). Smart share: `raw.smartShare === false || !canSmartShare(user)` sends the job to `proposeBestEffort` with `ingest.extraction_skipped · smart_share_off` (H11, D452–D458; #239 added the per-share toggle).
- **Auto-publish never fires for a reader.** `ingest/auto-publish.ts` holds `held_not_publisher` before anything else.
- **"Your shares".** `GET /decks/{id}/shares` needs only `deck.read` and lists the caller's own jobs. `toShareSummary` takes the preview title from the result card (`item?.title ?? raw?.title`) and attaches `item` from `items.findRefsByIds` **without a visibility check**, so a sharer whose card was published into a category they cannot read, or merged into a card they cannot read, sees its title. Retry (`POST /shares/{id}/retry`) needs `item.create`; `canRetry` in the DTO is computed from the job alone.
- **Review.** All review routes need `item.publish`. Single and bulk publish go through `review/publish-proposal.ts` (the worker's auto-publish uses it as well), merge and discard through `review.service`. Each writes `reviewed_by`/`reviewed_at` on the job in the same transaction. The review DTO carries `job.sharedBy` and `clientLabel`. The only review decision event is `review.bulk_publish`; single decisions are `item_events` rows (`published`, `discarded`, `merged`).
- **Deck flags.** `decks.surveys_public` (migration 0036) is the sibling: boolean, default false, CHECK `NOT surveys_public OR kind = 'communal'`, owner-only in `decks.service.update` (403 `/problems/owner-required`, 422 `/problems/surveys-public-communal-only`), decision event `deck.survey_visitors` (changed / refused · not_owner, not_communal), switch `apps/web/src/deck-admin/SurveysPublicSwitch.tsx`.
- **Notifications** has no stored notices. `GET /me/pending` (`pending.service`) is computed live from reminders and events: `items` (the bell counts these), `upcoming`, `comingUp` (not counted). `notification_deliveries` is for push and mail only.
- **Creator.** Proposals already set `items.created_by = job.userId`; `createItemDtoMapper` shows it to members, and public DTOs carry no creator.
- **Reader frame (061).** `apps/web/src/i18n/reader-frame.ts` puts every route id in exactly one of `READER_ROUTES` / `ENGLISH_ROUTES` (a test enforces it). `/share` and `/d/$slug/shares` are English routes. `useReaderLanguage()` stays pinned to `en` until 061's switch task (T051).
- **Pending share-target payloads** live in IndexedDB (`share/share-store.ts`, keyed by the `?pending=` id), so they survive navigation between routes.
- Latest migration `0040_account_deletion`.

## D617: a per-deck `suggestions_open` flag, communal only, owners only (ADR-096)

**Decision**: add `decks.suggestions_open boolean NOT NULL DEFAULT false` with CHECK `decks_suggestions_open_chk` = `NOT suggestions_open OR kind = 'communal'`. The deck DTO carries `suggestionsOpen` (members of any role read it; the web needs it to show the action). `deckPatchSchema` accepts it; `decks.service.update` refuses a non-owner with 403 `/problems/owner-required` and a non-communal deck with 422 `/problems/suggestions-communal-only`, as for `surveysPublic`. Every existing deck gets false from the column default (FR-001).

**Rationale**: a direct copy of `surveys_public`, one column, one CHECK, one switch; the DB refuses the flag on a shared or personal deck whatever the code does (constitution III).

**Alternatives**: a deck settings JSON column (no CHECK, no typed patch); a per-member "may suggest" flag (finer than the spec asks, and a membership screen change).

## D618: `canSuggest(role, deck)` in `@gobbit/shared/authz`, not a new permission

**Decision**: one pure helper, `canSuggest(role, { kind, suggestionsOpen })` = `role === 'reader' && kind === 'communal' && suggestionsOpen`, used by `ingest.service` and the web (create menu, share picker, routes). No change to `PERMISSION_MATRIX`.

**Rationale**: the matrix is role-only, and suggesting depends on the deck too. A matrix entry such as `item.suggest` would be true for every reader on every deck and need a second check everywhere it is read. Editors and above never "suggest": they keep `item.create` (the spec leaves them unchanged).

**Alternatives**: `item.suggest` in the matrix plus a deck check at each call site (two checks that must always travel together).

## D619: the suggest gate in `ingest.service.submit`; every reader refusal recorded

**Decision**: `submit` keeps its order. When `authorize(..., 'item.create')` would refuse a **member** of the deck (any role resolved, no `item.create`), it takes the suggest branch instead of throwing at once. The role comes from `authorize(..., 'deck.read')` with the same `notASession` option, so 062's `other_deck` and `deck_on_domain` 404s still come first (D599):

1. caller is an `ing_` token or email-in → refuse 403 `forbidden('item.create', role)` (unchanged answer), reason `token_or_email` (FR-004: no send-in tokens for suggesters);
2. deck is not communal → refuse as today, reason `not_communal`;
3. `suggestionsOpen` is false → refuse 403 `/problems/suggestions-closed` ("This deck isn't taking suggestions right now."), reason `suggestions_closed`;
4. the per-deck suggestion cap (D621) → 429 `/problems/suggestion-limit` with `Retry-After` (its own type so the form can say "try again tomorrow"; `rateLimited()` carries no extension), reason `daily_limit`;
5. the existing per-person caps → 429 as today, reason `user_cap`;
6. otherwise accept, queue the job with `suggestion = true` (D620), outcome `accepted`.

Each outcome writes one `ingest.suggestion` decision event (deck id, user id, job id when accepted, request id). A non-member still gets today's 404 with no event (no enumeration, nothing about the person is decided). Roles that have `item.create` never enter the branch, so editors and above are untouched (FR-017).

**Rationale**: the paste box and share target already reach `submit` with a session; one branch there covers every route (form, paste, share target, unbound token, email) and makes SC-003's "each refusal recorded" true. Today's 403 for a reader on a shared deck also becomes recorded, which is the only change for decks without the flag.

**Alternatives**: a separate `POST /decks/{id}/suggestions` route (a second door with the same multipart parsing, caps and job creation; the web form would need two submit paths); refusing in the route (rules belong in services, constitution I).

## D620: `ingest_jobs.suggestion` marks a suggestion for life

**Decision**: add `ingest_jobs.suggestion boolean NOT NULL DEFAULT false`, set only by D619's accept. It drives the per-deck cap count, the review flag (D625), the publish notice (D626) and `canRetry` (D624). A suggestion stays a suggestion when its sender later becomes an editor (spec edge case: earlier suggestions keep their state).

**Rationale**: deriving "was a suggestion" from the sender's current role is wrong after a role change, and from `channel` impossible (editors use the same channels).

**Alternatives**: a new channel value `suggest` (channel means how a share arrived, and the share target and paste box would need to send a different value per deck); a separate suggestions table (duplicates the job).

## D621: 5 suggestions per person per deck per rolling 24 h, env-tunable

**Decision**: `SUGGESTION_DAILY_CAP` default **5** in `@gobbit/shared` ingest constants, counted as `ingest_jobs` rows with `user_id`, `deck_id`, `suggestion = true` and `created_at` in the last 24 h (the same rolling window as `createCapGuard`); one query returns the count and the oldest counted `created_at`, so `Retry-After` = oldest + 24 h − now (like `oldestCountedAt` in `ingest/caps.ts`), checked before the existing per-person caps, which still apply. Env override `SUGGESTION_DAILY_CAP` (optional, positive integer), approved by the maintainer on 2026-12-15 with the default lowered from the proposed 10 to 5 (constitution VII).

**Rationale**: FR-009 asks for a per-deck limit below an editor's 50; constitution VIII asks limits to be env-tunable. Five a day lets an active reader contribute and keeps one person from flooding the review list; the maintainer chose the lower value, and the env var raises it without a release.

**Alternatives**: reuse `INGEST_DAILY_CAP` (per channel, not per deck, and ten times too high); a per-deck limit set by the owner (a setting nobody asked for).

## D622: nothing new for auto-publish, extraction or smart share

**Decision**: no code change. A suggestion is never auto-published (`held_not_publisher` comes first), extraction lists only categories the suggester's role can read, a poll stays an ordinary proposal without `survey.manage`, and the H11 skip already records `ingest.extraction_skipped · smart_share_off`. A suggester with smart share sees #239's AI toggle like anyone else with it. Integration tests pin each of these for a reader (FR-005, FR-008, FR-010).

**Rationale**: the worker already decides by the sharer's current role; the reader case only needs tests.

**Alternatives**: none worth writing.

## D623: "Your shares" never shows a card the caller cannot read (bug fix for every sharer)

**Decision**: `shares.service` attaches the result card in its shared `summarize()` helper, which serves `list`, `get` (`GET /shares/{id}`) and `retry`, so the rule lives there, with the caller's role passed in (D624's `canRetry` uses the same role). It attaches the card only when the caller can read it now: `status = 'published'`, a category visible to the caller's role (`visibleCategoriesWhere`) and revealed (`itemRevealedWhere`). Otherwise `item` is null and `preview.title` is the title the share came with (`raw.title`), never the card's. The state still says published. The same rule covers the job view `GET /ingest/{id}` (`ingest.service.get`): for a sharer without `item.publish` it returns `dedup: null` (the matched card's id and similarity would show a hidden card exists) and `resultItemId` only when that card passes the same readable check, else null.

**Rationale**: FR-010 and Story 3 #3–#4: a suggester must never learn a private card's title or category, and a duplicate-held suggestion shows only "waiting for review" (the DTO already carries no matched card). The leak exists today for any sharer whose role cannot read the category a publisher chose, so this is a fix with its own regression test, not a suggester special case.

**Alternatives**: hide the card only for suggestions (keeps a known leak for everyone else).

## D624: suggestions cannot be retried

**Decision**: `canRetryJob` returns false for a job with `suggestion = true` whose owner lacks `item.create` on the deck now; the retry route keeps requiring `item.create`. A suggester whose suggestion failed sends it again (the form keeps "paste again", which is client-side).

**Rationale**: the DTO and the route must agree (no retry button that answers 403), and routing retry through the suggest gate would add a second caps path for a rare failure.

**Alternatives**: retry through D619's gate (more code for a failure readers can fix by resending).

## D625: suggestions are flagged in review and their decisions recorded

**Decision**: the review DTO's job summary gains `suggestion: boolean`; the review list shows a "Suggestion" label next to who sent it (English, review stays English). Publish (single and bulk), merge and discard of a suggestion each write a `review.suggestion` decision event (outcome `published` | `merged` | `discarded`; deck id, item id, job id, reviewer id, request id) after commit, alongside the existing `item_events` rows. Nothing else in review changes (FR-011).

**Rationale**: the spec's Accountability list asks for publish and discard "distinguishable as suggestions"; `item_events` already records who did what, and the event adds the suggestion view that can be watched per deck (discard rate).

**Alternatives**: a `suggestion` column on `item_events` (an audit schema change for one feature); no event (no per-deck view of how suggestions fare).

## D626: the publish notice is derived in `GET /me/pending`; the bell does not count it

**Decision**: `GET /me/pending` gains a `published` section: the caller's suggestion jobs with status `published` reviewed in the last **14 days** (`SUGGESTION_NOTICE_DAYS`, a code constant), on decks they are still a member of, newest first, at most `PENDING_LIST_MAX`. Each entry has `kind: 'suggestion'`, `jobId`, `deck { slug, name }`, `reviewedAt`, `itemId` (null unless the caller can read the card now, by the D623 rule) and `title` (the card's when readable, else the share's own title, else null and the copy says "your suggestion"). `pending.service.list` no longer returns early before this section is read. The bell keeps counting `items` only, like `comingUp`. At publish or merge, `review.service` (and only it) records `suggestion.notice` with outcome `created`, or `skipped` with reason `not_member` (no membership now) or `account_closed` (`users.deleted_at` set); the derived list already drops both cases.

**Rationale**: one published job is one entry, so "exactly one notice" holds without storage; it disappears after two weeks and needs no seen marker, no table, no privacy classification and no sweep. Push and mail stay off (clarified). Not counting it on the bell avoids a dot that stays lit for two weeks with no way to clear it.

**Alternatives**: a `notices` table with a seen marker (a new personal-data table and a dismiss route for one notice kind; revisit when a second notice kind appears); counting it on the bell until seen (needs the marker).

## D627: deck-scoped suggest routes in the reader frame; `/share` hands off

**Decision**: two new web routes in `READER_ROUTES`:

- `/d/$slug/suggest` renders the existing `ShareForm` for that deck with suggest copy (FR-006: who reviews it, not published until accepted, name shown once published) and the confirmation; it accepts `?pending=` so a share-target payload can arrive.
- `/d/$slug/suggestions` renders the existing `SharesScreen` list for that deck with suggester copy ("Your suggestions").

Both guard with `canSuggest` (anyone else is sent to the deck). The create menu (`app/create-actions.ts`) gives a suggester one entry, "Suggest a card" → `/d/$slug/suggest`, plus "Your suggestions"; editors and above keep their entries. `/share` stays English: its picker lists suggest decks after the decks the person can add to, labelled "Suggest to {deck}" (D618 via `shareableDecks`), and picking one navigates to `/d/$slug/suggest?pending=<id>` (the payload stays in IndexedDB). `/d/$slug/shares` keeps its `item.create` guard.

**Rationale**: the frame is chosen by route, and `/share` mixes decks a person adds to (their personal deck at least) with decks they suggest to, so a route-level rule cannot say "when used to suggest". Deck-scoped routes put the whole suggester path in the reader frame with no exception in `useFrameLanguage`, and reuse the form and list components as they are. The only English left on the suggest path is the picker label inside `/share`, before the person has chosen to suggest.

**Alternatives**: a role-aware exception in `useFrameLanguage` (a hidden rule that depends on in-screen state; the frame test cannot see it); making `/share` a reader route (changes the screen for editors and publishers, which 061 FR-010 keeps English).

## D628: the owner's switch copies `SurveysPublicSwitch`

**Decision**: `deck-admin/SuggestionsSwitch.tsx`, a copy of `SurveysPublicSwitch` ("Members can suggest cards", with a hint that suggestions go to review), shown on communal decks only, enabled only for owners, online, and while no update is pending; it saves at once through `useUpdateDeck` (`role="switch"`, ui-system: settings that apply at once). Deck settings stay English (061 FR-010).

**Rationale**: same control, same rules, same place as the closest sibling (constitution X).

**Alternatives**: none.

## D629: suggester copy in English and Hebrew; Hebrew shows after 061's switch

**Decision**: new per-surface copy records `Record<Language, …>` with whole sentences: `share/suggest-copy.ts` (the action, form intro, send, confirmation, closed and limit messages), `shares/suggestions-copy.ts` (list title, states, empty state) and `notifications/suggestion-copy.ts` (the published entry). The problem messages for `suggestions-closed` and `suggestion-limit` come from these records, not from the API's English `detail`. The create-menu entry takes its label from the share record. Deck and member names render inside `<bdi>`. The frame is right to left for Hebrew via the routes in D627. Because `useReaderLanguage()` returns `en` until 061 T051, Hebrew can be unit-tested (render with `he`) but not seen in the running app or in e2e until then. 063 does not wait for T051 (maintainer, 2026-12-15).

**Rationale**: the shape 054/061 already use, so typecheck checks completeness (FR-016).

**Alternatives**: translate the API's problem `detail` (deckless English by convention; the screen knows the language).

## D630: E2E tier full

**Decision**: one `@full` spec, `e2e/tests/full/suggestions.spec.ts`: an owner makes a communal deck and switches suggesting on; a reader opens "Suggest a card", sends a link and text, sees the confirmation; a maintainer sees it labelled in review and publishes it; the reader sees it published in "Your suggestions" and in Notifications, and it opens as the card. Negatives: with suggesting off the reader has no action and a direct send is refused; a reader on a shared deck has none. Refusal reasons, caps, tokens, email, visibility and the notice skips are covered by integration tests.

**Rationale**: constitution V: a secondary journey behind an off-by-default setting on one deck kind; nothing crosses a deployment boundary that the smoke review journey does not already cover.

**Alternatives**: smoke (adds a journey to every PR for a feature most decks never switch on).
