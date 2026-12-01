# Research: Survey cards (056)

Decisions continue the project-wide `D` series. This feature reserves **D518–D530** and **ADR-089**
(`specs/README.md`); D530 is held for implementation. Each entry gives the decision, the rationale
and the alternatives considered.

**Starting point.** Two earlier card types are the patterns to follow:

- Events (042) set the pattern for a card type with server-owned state:
  - a flat payload with a strict Zod schema and a DB CHECK backstop;
  - a side table that cascades from `items`;
  - a per-type `checkPayload` called from `items.service`;
  - a batch state callback in `createItemDtoMapper`;
  - an allow-list in `toPublicItem`;
  - an `item_search_text` branch;
  - a `propose_card` type with its own dedup and auto-publish hold.
- Reminders (037) set the pattern for hiding a type from visitors with one predicate:
  `itemRevealedWhere(null)`.

The repo has no poll, vote or tally code. The web has no interactive control inside a card body
today; all card actions sit in `CardActionBar`.

---

## D518 — Payload: flat, answers as plain strings, choices as indexes

**Decision**: `type = 'survey'`, with this strict Zod payload in `@gobbit/shared/surveys`:

```text
{ answers: string[], multi, allowOther, deadline: string | null, noDeadline,
  resultsOpen, anonymous, showToVisitors }
```

- The question is the card title and the description is the card body, so no new text fields are
  needed.
- A response stores the **indexes** of the answers picked.

**Rationale**:

- Once any response exists, the answers are locked (FR-016), so indexes never move under a
  recorded response.
- Plain strings keep the payload small: 10 × 100 code points stay far inside 8192 bytes.
- The editor, search text and dedup read plain strings directly.
- The defaults match the spec:
  - `multi` false;
  - `allowOther` false;
  - `resultsOpen` false;
  - `anonymous` true;
  - `showToVisitors` false.

**Alternatives**: answer objects with stable ids (`{ id, text }`). Ids would only matter if answers
could change after responses, and FR-016 forbids that. They add id generation, a uniqueness rule and
a mapping in every reader.

## D519 — `survey_responses`: one row per member per survey, locked against edits

**Decision**: the side table `survey_responses` has these columns:

- `id`;
- `item_id` → `items`, ON DELETE CASCADE;
- `user_id` → `users`, ON DELETE SET NULL;
- `choices smallint[]`;
- `other text`;
- `created_at`.

It has these constraints:

- **UNIQUE `(item_id, user_id)`**: once per member, safe under concurrency.
- A CHECK that `other` is 1–200 characters or null.
- A CHECK that the row holds at least one choice or an Other.
- A CHECK that every index is between 0 and 9.

The rules that depend on the survey are checked by the service, inside the transaction that inserts
the row:

- exactly one pick for single choice;
- indexes below the number of answers;
- Other only when the survey allows it;
- the deadline, checked against the DB's `now()`;
- the status;
- the username rule.

The **response transaction locks the item row** with `SELECT … FOR SHARE`, so it is checked against
the version of the survey it reads. **Survey edits** take `FOR UPDATE` on the item before counting
responses.

- A response and an edit therefore serialise: either the edit sees the response and applies the
  locks, or the response waits and is checked against the edited survey.

**Rationale**:

- The unique key makes FR-011 a database invariant (constitution III).
- A plain `UPDATE items` does not conflict with the key-share lock that the FK insert takes, so an
  explicit row lock is needed. Without it, FR-016 and the index meaning could be broken between the
  count and the write.
- `user_id` goes to `users` and not to `memberships`, so a member who leaves and rejoins still holds
  their row and can't answer again.
- `SET NULL` keeps the counts if a user row is ever hard-deleted. Account deletion is soft
  (`users.deleted_at`) today.
- Prune deletes the item and the cascade deletes its responses. Undelete keeps them.

**Alternatives considered**:

- A DB trigger that validates choices against the payload. It repeats the Zod rules in SQL and still
  needs the lock.
- Storing responses in the payload. That breaks the payload budget, exposes responses to every item
  read, and lets payload PATCHes rewrite them.

→ **ADR-089** (with D524).

## D520 — `survey.manage`: one permission for every survey write

**Decision**: a new permission, `survey.manage` (owner and maintainer), in `PERMISSION_MATRIX`.

`items.service` asserts it on top of the usual permission whenever the card is a survey. This covers:

- create (any status, proposals included);
- update;
- archive and restore;
- delete and undelete.

The following are refused with their own reasons:

- creating a survey in a personal deck: 422, `survey-personal-deck`;
- changing a card's type to or from survey: the existing type-change refusal;
- a review merge whose proposal or target is a survey: 409, `survey-merge`.

Answering uses the existing `item.read`.

**Rationale**:

- Editors hold `item.create`, `item.update` and `item.archive`, so the existing permissions can't
  express FR-008.
- `item.publish` happens to name the same roles today, but it means "publish proposals". Reusing it
  would tie surveys to a different rule that can change on its own.
- A named permission also gives the web one `can(role, 'survey.manage')` check for the picker
  (FR-009).
- No path moves an item to another deck (checked: no deck-move route or service), so no rule is
  needed for that.

**Alternatives**: reuse `item.publish`; or check the role list inline in `items.service`, which
spreads the rule into services and web copy.

## D521 — Payload rules, edit locks and limits

**Decision**: `surveys.checkPayload(ctx, input, before?)` runs in `items.service` create and update,
like the events and reminders services. It applies the env limits (D529) on top of the shared caps:

- **Answers**: 2–10 answers, each 1–100 code points after trimming, unique ignoring case
  (`toLocaleLowerCase('und')`).
- **Deadline vs No deadline**: a deadline and No deadline are mutually exclusive.
  - A deadline must be in the future and no more than `SURVEY_DEADLINE_MAX_DAYS` ahead. It is
    checked **only when it differs from the stored one**, so editing the description of a running
    survey never fails.
  - A deadline that has passed can be moved later only while the survey is open, so a closed survey
    stays closed.
- **No deadline forces open results**: with `noDeadline`, `resultsOpen` must be true.
- **Locks once a response exists**: `answers`, `multi`, `allowOther`, `anonymous` and `noDeadline`
  must equal the stored values. `resultsOpen` may go false → true only.
- **Visitor flag**: `showToVisitors` is kept as sent, even when the deck setting is off
  (FR-023 keeps the value).

The DB adds backstops:

- `items_survey_payload_chk`, the payload shape:
  - `answers` is an array of 2–10 entries;
  - the booleans are present;
  - `noDeadline` implies `resultsOpen`.
- `items_survey_deadline_chk`:
  `type::text <> 'survey' OR status = 'proposed' OR ((payload->>'deadline') IS NOT NULL) <> (payload->>'noDeadline')::boolean`.
  This makes "published or archived ⇒ exactly one of deadline or No deadline" true on every publish
  path:
  - `review.publish`;
  - `publishMany`;
  - the worker's auto-publish;
  - a proposed → published PATCH.
- `survey` is added to `items_cover_chk` and to `coverItemTypes`.

**Publishing a proposal** goes through `surveys.assertPublishable(payload)`, called by:

- `createPublishProposal` (shared by review publish, publish-many and the worker);
- `items.service.update` when the status moves from proposed to published.

It refuses with 422 `survey-deadline-required` when neither a deadline nor No deadline is set, and
with `survey-deadline-past` when the stored deadline has passed meanwhile. The reviewer then picks a
new deadline.

**Rationale**:

- The service gives the field-level messages (FR-006).
- The CHECKs catch any path the service misses (constitution III).
- Validating the deadline only on change follows "whenever set or changed" (FR-004).

**Alternatives**: validate the deadline on every save. That refuses harmless edits after the
deadline and pushes authors to invent a new deadline.

## D522 — Results visibility and reveal

**Decision**: one pure function, `surveyResultsVisible({ payload, now, canManage })` in
`@gobbit/shared/surveys`. It returns true when:

- `canManage` is true (`can(role, 'survey.manage')`);
- or `resultsOpen` is true;
- or a deadline exists and is at or before `now`.

The creator gets no extra right: FR-019 says a creator who is no longer an admin keeps only their
current role, and a creator who is an admin already passes `canManage`.

- **Reveal**: "Show results now" is a payload PATCH that sets `resultsOpen` from false to true. It
  needs `survey.manage` and is one-way under D521.
- No `revealed_at` column. The time and the person are in the activity log (`item_events`,
  `changes ∋ results`) and in the `survey.reveal` decision event. The spec's Key Entities phrase
  "when it was revealed" is met by the log.
- Results opening at the deadline is computed at read time. Nothing is written at the deadline, and
  no sweep runs (spec FR-034).

**Rationale**: one rule shared by the API (member and public reads) and the web copy, and no new
state or job.

**Alternatives**:

- A separate `POST /items/{id}/survey-reveal` with a `revealed_at` column. This duplicates the
  PATCH and its access checks for one boolean.
- A sweep that flips `resultsOpen` at the deadline. It is a job that only restates what time
  already says.

## D523 — Member read: counts on the card, texts and names on demand

**Decision**:

- **Counts on every read.** `createItemDtoMapper` gets a `surveyStates(user, rows, role)` batch
  callback, as events have, with one grouped query per page. The member DTO carries
  `Item.survey = { open, total, resultsVisible, results, mine }`:
  - `results` is `{ counts[], other }` when visible and null otherwise;
  - `mine` is `{ choices[], other }` or null.
- **Texts and names on demand.** The Other texts, and on named surveys the usernames per answer,
  are served only by `GET /items/{id}/survey-results`, a single-item read with the same visibility
  rule.
  - Other texts are sorted by text, never by insertion order or time, so their order can't reveal
    who wrote which.
- **Total when results are hidden.** While results are hidden, `total` is also null. Only `mine`
  and `open` are sent.

**Rationale**:

- List, Browse and search pages carry only fixed-size numbers.
- The data that grows with deck size, and the surface where names appear, sits behind one route
  with one test (FR-021, SC-004/SC-005).
- Assumed scale: family and community decks with up to a few hundred respondents per survey. At
  that size the results route answers in one round trip without paging.

**Alternatives**: put all results in the DTO. That widens the FR-021 surface to every list and
persisted cache, and the payload grows with membership.

## D524 — Answering: `POST /items/{id}/survey-response`

**Decision**:

- **Request**: `{ choices: number[], other?: string }`, with `item.read` and category visibility
  through `loadItem`.
- **Success**: 201 with the updated `Item`.
- **Refusals**:
  - 404: hidden or missing card (the normal hidden-card answer).
  - 409:
    - `survey-closed`;
    - `survey-already-answered` (unique violation mapped);
    - `survey-not-published` (proposed, archived or deleted).
  - 422:
    - `survey-username-required`;
    - `survey-invalid-response`, with a field.
- **Web**: the client is not optimistic (as reminder dismiss). It writes the returned item into
  every cached list and the detail. Offline, the submit button is disabled with `OFFLINE_REASON`
  and the picks stay on screen (FR-015).
- **No rate limit**: once per survey per member bounds it already.

→ **ADR-089** (with D519).

**Alternatives**: a generic `PATCH /items/{id}` for responses. It mixes reader writes into an
editor route, and its permission is `item.update`.

## D525 — Visitors: deck flag, one predicate, counts-only public shape

**Decision**:

- **Deck flag**: `decks.surveys_public boolean NOT NULL DEFAULT false`, with the CHECK
  `NOT surveys_public OR kind = 'communal'`. A deck's kind never changes.
  - It goes into `deckPatchSchema` as `surveysPublic` (owner-only, as `isPublic` and
    `autoPublishShares`).
  - A PATCH on a deck that isn't communal answers 422 `surveys-public-communal-only`.
- **One predicate**: `itemRevealedWhere(null)` gains this condition:

  ```sql
  AND (items.type::text <> 'survey' OR (items.payload->>'showToVisitors' = 'true'
       AND EXISTS (SELECT 1 FROM decks d WHERE d.id = items.deck_id
                   AND d.kind = 'communal' AND d.surveys_public)))
  ```

  It covers the public list, `isVisibleTo` (permalinks and the public API), public search,
  sitemap and category counts. All five callers get an int test.
- **Share previews**: `/s/{itemId}` and the OG image path don't read through that predicate. They
  use `shareMode()` (`share/mode.ts`), which keeps reminders out by type. `ShareSubject` gains
  `deckKind`, `surveysPublic` and the survey's `showToVisitors`, and `shareMode()` applies the same
  rule, so a survey that visitors can't see gets the private preview. This gets an int test as a sixth caller.
- **Counts-only public shape**: `toPublicItem` gets `survey: { open, deadline, results }`, where
  `results` is `{ counts, other, total }` only when results are visible to every member
  (`surveyResultsVisible` with `canManage = false`). It never carries Other texts, usernames or
  `mine`. `surveyPublicPayload` keeps `answers`, `multi`, `allowOther`, `deadline` and `noDeadline`
  and drops the rest.
- **Public HTML**: `render-item.ts` gets a `survey` case that shows:
  - the answers as a list;
  - the absolute deadline, as events do;
  - bars when results are visible;
  - "Join the deck to take part".
- **Page cache**:
  - `purgeDeck(deckId)` runs after a response to a visitor-visible survey, after any survey write
    (already in `afterWrite`) and after the deck flag changes (already in `decks.update`).
  - When the deadline passes, the open/closed line and results visibility can lag by up to the
    5-minute page-cache TTL (`PUBLIC_PAGE_CACHE_TTL_MS`). This is accepted: the page shows the
    absolute deadline, and visitors can't answer, so staleness never accepts or refuses anything.

**Rationale**:

- One SQL predicate is the existing seam that keeps reminders off every public surface (FR-024,
  SC-006).
- The correlated `EXISTS` keeps the deck rule inside it, so no caller can forget the deck check.
- A public shared deck never qualifies, because of `kind = 'communal'`.

**Alternatives**:

- Check the deck flag in `isPublicDeck`. That would hide or show the whole deck, not just surveys.
- Denormalise the flag onto items. That needs a trigger, for a value that is cheap to join.

## D526 — Search text and Ask

**Decision**:

- A new `CREATE OR REPLACE item_search_text`, copied from the latest definition
  (`0025_media_cards.sql`), gets a `WHEN 'survey'` arm: `jsonb_build_object('answers', payload->'answers')`.
  The title and body are already indexed. The settings strings and booleans are left out.
- `payloadText('survey', …)` returns the answers, one per line, for Ask.
- Responses live only in `survey_responses`, so neither search, embeddings nor Ask can read them
  (FR-027).

**Rationale**: FR-026 asks for answers to be searchable. The `ELSE payload` default would also index
`"single"`-like values and the deadline string.

## D527 — Activity log groups and the deck-setting record

**Decision**:

- `diff-fields.ts` gets `SURVEY_FIELD_GROUPS`, and `itemEventFields` gains the same names:

  | Field name | Payload keys |
  |------------|--------------|
  | `answers` | `answers` |
  | `choices` | `multi`, `allowOther` |
  | `anonymous` | `anonymous` |
  | `deadline` | `deadline`, `noDeadline` |
  | `results` | `resultsOpen` (a reveal) |
  | `visitors` | `showToVisitors` |

- Responses write no `item_events` row.
- The deck flag has no item to log against. The deck has no activity log, so its change is the
  `deck.survey_visitors` decision event (actor id, deck id, from and to). Only operators
  see it.

**Note**: FR-033 lists "changing either visitor setting" under the activity log. The survey flag is
logged there; the deck flag is logged as a decision event only. This is recorded as a spec deviation
to confirm in `/speckit-analyze`.

## D528 — Web: picker gate, lazy fields, lazy card, refetch at the deadline

**Decision**:

- **Picker**:
  - `TypeTiles` gets `deckKind` and `role` props.
  - Survey is left out for personal decks.
  - For roles without `survey.manage`, the Survey tile copies the Media tile's `imagesOff`
    treatment: `aria-disabled`, the click ignored, and the hint line replaced (it is the
    `aria-describedby`). It also adds `data-tip` and `data-tip-tap`, so hover, tap and keyboard
    focus show the explanation (FR-009, SC-007).
  - `pick-start-type.ts` and `use-start-screen.ts` send `?type=survey` back to the chooser when the
    type isn't allowed.
- **Lazy editor fields**: `SurveyFields.tsx` (lazy, in `fields/registry.ts`):
  - answer rows copy `CalcFields`: move, remove, "Add answer";
  - the deadline is one `datetime-local`, as `EventFields`;
  - "No deadline", "Allow more than one answer", "Allow Other" and "Anonymous answers" are
    `label.card-editor__choice` checkboxes;
  - "Results" uses radios (Open/Closed) copied from the `ReminderFields` "Who can dismiss" fieldset,
    disabled and set to Open with No deadline;
  - "Show to visitors" is a checkbox shown only when `deck.surveysPublic`;
  - locked fields are disabled with a hint once `survey.total > 0`, or once the server answers
    with a lock refusal.
- **Lazy card**: `SurveyCard.tsx` (lazy behind `Suspense`, as `CalcCard`). It shows:
  - the answers as a form: radios or checkboxes, plus Other;
  - the named-survey notice;
  - the status line ("Closes …" or "Closed");
  - bars when results are visible (the `.browse-top__progress` track and fill pattern, with
    numbers in text);
  - "See Other answers" / "See who answered", which loads `survey-results`.

  It is inert when `preview` is set (`EditorPreview`, `ReviewCard`).
- **Refetch at the deadline**: `useMinuteClock` drives the status line. When the clock crosses the
  deadline, the item query is invalidated once, so results appear without a reload.
- **Reveal**: "Show results now" goes in `CardActionBar` for `survey.manage` on a closed survey,
  with a confirm dialog because it is one-way.
- **Deck setting**: "Surveys can be shown to visitors" is a switch in `DeckSection`, copying
  `AutoPublishSwitch`. It shows on communal decks only and is disabled for non-owners and offline.
- **Username link**: the "no username" message links to `/settings/profile`.

**Rationale**: every piece copies a named sibling (constitution X). The editor fields and the card
are lazy, to hold the 150 KB budget.

## D529 — Ingestion and limits

**Ingestion**:

- `propose_card` gains `survey` (`{ question, answers[], multi?, deadline? }`).
- `ValidateContext.survey = { allowed }` is set where the worker resolves the sharer's role. It is
  true only when the deck isn't personal and `can(role, 'survey.manage')`.
- The context is passed at all three `validateProposal` call sites: `jobs/ingest.ts` (×2) and
  `preview-fallback.ts`.
- Without `allowed`, or when the shape fails FR-001–FR-003, the proposal falls back to text
  (`survey_fallback`). A stated deadline in the past or more than the limit ahead is dropped, never
  moved.
- Best-effort shares (no model, D452) never propose surveys.

**Dedup**:

- Surveys are excluded from generic dedup.
- `surveyDedupVerdict` compares only with surveys in the deck: the same lowercased trimmed question
  and the same set of lowercased trimmed answers. It reads the payload directly, with no side table.

**Hold**: auto-publish always holds a survey with `held_survey`, so
`ingest_jobs_auto_publish_chk` is widened.

**Limits** (env, read in `env.ts`; the env may lower a cap, never raise it):

| Variable | Kind | Default |
|----------|------|---------|
| `SURVEY_ANSWERS_MAX` | `cappedInt` | 10 |
| `SURVEY_ANSWERS_MIN` | `positiveInt` | 2 |
| `SURVEY_ANSWER_MAX` | `cappedInt` | 100 |
| `SURVEY_OTHER_MAX` | `cappedInt` | 200 |
| `SURVEY_DEADLINE_MAX_DAYS` | `positiveInt` | 365 |

The defaults live in `@gobbit/shared/surveys` constants. The DB CHECKs use the caps.

**Rationale**:

- This follows events (D370–D378), consolidated into one decision.
- Gating on the sharer's role keeps ingestion from bypassing FR-008.

## D530 — held for implementation

---

## Pruned in planning (constitution IX)

| Removed | Why |
|---------|-----|
| A `revealed_at` column and a reveal route | A reveal is `resultsOpen` false → true through the existing PATCH. The activity log and the decision event hold who and when (D522) |
| A deadline sweep or job | Results visibility and open/closed are computed from `now` at read time (D522) |
| Answer ids | Answers lock after the first response, so indexes are stable (D518) |
| A `survey_cards` side table synced by trigger (the events pattern) | Nothing server-owned needs indexing. Visibility and dedup read the payload directly (D525, D529) |
| A rate limit on responses | Once per member per survey already bounds them (D524) |
| Notifications, a non-respondents list, exports | Out of scope in the spec |
| A new chart component | Bars reuse the progress track pattern, and the numbers are text (D528) |
| Bulk import support | Out of scope (FR-032) |
| `survey_responses.deck_id` | Every read keys on the item, and the purge takes the deck from the item row it already locks |

**Kept but questioned**: `survey.manage` instead of reusing `item.publish` (D520), and
`GET /items/{id}/survey-results` instead of results in the DTO (D523). Both keep the privacy rules
in one place.
