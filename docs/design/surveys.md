# Surveys (056)

Plan: [`specs/056-survey-cards`](../../specs/056-survey-cards/plan.md) · Decisions D518–D529 ·
[ADR-089](../adr.md)

A survey is a card type (`type = 'survey'`): the question (`items.title`), an optional description
(`items.body`) and a fixed list of answers. Members answer once; the result is counts per answer
(plus Other texts and, on a named survey, who picked what). Owners can show a survey to visitors of a
public communal deck. Ingestion proposes one when a publisher shares a poll.

## Data model (D518–D521, D525)

- **Payload** (strict Zod, `@gobbit/shared/surveys`, `surveyPayloadSchema`):
  `{ answers[], multi, allowOther, deadline, noDeadline, resultsOpen, anonymous, showToVisitors }`.
  - Answers are plain trimmed strings, unique ignoring case, 2–10 entries of 1–100 code points.
  - `deadline` is an ISO instant with an offset; it is checked (future, within
    `SURVEY_DEADLINE_MAX_DAYS`) only when it is set or changes.
  - `noDeadline` implies `deadline = null` and `resultsOpen = true`.
  - A published or archived survey has exactly one of `deadline` or `noDeadline`; a proposal may
    have neither.
- **Migration `0033_surveys`**: adds `item_type` `survey`; `items_survey_payload_chk` and
  `items_survey_deadline_chk` (shape and the deadline XOR; they use the shared caps, not the env
  values); `survey` in `items_cover_chk`; the `held_survey` value of the `auto_publish` CHECK;
  `decks.surveys_public` (CHECK: communal only); `item_search_text` indexes the answers.
- **`survey_responses`**: one row per item and user, `UNIQUE (item_id, user_id)`, FK to `users` with
  `SET NULL` (an erased member's answer stays counted), cascade from `items`. `choices` is a sorted
  `smallint[]` of answer indexes (stable because answers lock after the first response); `other` is
  trimmed text. Rows are insert-only: there is no edit or delete route.
- **Search** indexes the answers only; responses are never indexed.

## Answering (D519, D524)

- `POST /items/{id}/survey-response` takes `{ choices[], other? }` and needs `item.read`. A hidden
  card answers 404 like any card.
- Inside one transaction the item row is locked `FOR SHARE`; the deadline is compared with the DB
  clock. Outcomes: 201 with the Item (`survey.mine` set); 409 `survey-closed`,
  `survey-not-published`, `survey-already-answered` (the unique violation, so two concurrent answers
  can't both win); 422 `survey-username-required` (named survey, member has no username) and
  `survey-invalid-response` (shape, index out of range, Other not allowed, one pick only unless
  `multi`).
- A response on a survey shown to visitors purges the deck's public pages (`purgeDeck`).
- **Locks** once any response exists (service, under the item row `FOR UPDATE`): `answers`, `multi`,
  `allowOther`, `anonymous` and `noDeadline` can't change (409 `survey-locked`); `deadline` may only
  move later while still in the future; `resultsOpen` may only go false to true.

## Writing (D520, D521)

- `survey.manage` (owner, maintainer) gates create, update, archive, restore, delete and undelete;
  other roles get 403. Personal decks are refused (422 `survey-personal-deck`), and so are a type
  change and a merge.
- Publishing a proposal needs a deadline that hasn't passed or No deadline: 422
  `survey-deadline-required` / `survey-deadline-past`. A merge of or into a survey is 409
  `survey-merge`.
- Shape errors (answer count, length, duplicates, `noDeadline` combinations) answer 400 through the
  shared validation hook; the env-tunable limits and the rules above answer 422 or 409.

## Who sees results (D522, D523)

- **Rule** (`surveyResultsVisible`): the caller can manage the deck, or `resultsOpen`, or the
  deadline has passed. It is computed at read time; nothing flips at the deadline and there is no
  sweep.
- `Item.survey` carries counts per answer and `survey.mine`; counts are `null` while hidden, but
  the respondent total is always shown to members. Other texts and usernames come only from
  `GET /items/{id}/survey-results` (403 `survey-results-hidden` while hidden; Other texts ordered by
  text, usernames only on a named survey).
- **Reveal**: a PATCH that moves `resultsOpen` false to true; it is logged as `survey.reveal`.
- The web invalidates the card at the deadline so the answer form closes and results appear without
  a reload.

## Visitors (D525)

- Two flags must both hold: `decks.surveys_public` (owner-only through `PATCH /decks/{id}`,
  communal decks only) and the card's `showToVisitors` (kept while the deck flag is off).
- `itemRevealedWhere(null)` and `shareMode()` apply the same rule, so `/public/*`, `/p/*` pages,
  search and share previews agree. Visitors read counts only, never Other texts or names, and only
  once results are visible; they can't answer. Public pages show the deadline in UTC with its zone
  name (a card has no zone) and may be up to 5 minutes stale at the deadline (cache).

## Ingestion (D529)

- **Proposal**: `propose_card` may return `type: 'survey'` (question, answers, optional deadline,
  `multi`, other) only when the sharer has `survey.manage` in a non-personal deck. `ValidateContext.survey`
  carries `{ allowed, personalDeck, deadlineMaxDays, now }`; the ingest handler takes
  `survey: { deadlineMaxDays, isPersonalDeck }`.
- **Fallback**: a share that can't become a survey becomes a text card, logged
  `survey_fallback` with the reason `not_allowed`, `personal_deck`, `answers_count` or
  `answers_invalid`.
- **Deadline**: the source's own wording wins; a stated deadline in the past or beyond
  `SURVEY_DEADLINE_MAX_DAYS` is dropped (never moved), logged `deadline: dropped`. The proposal then
  has no deadline.
- **Auto-publish**: a survey is never auto-published; `ingest_jobs.auto_publish = held_survey`
  (migration widens the CHECK). A person sets the deadline and publishes.
- **Dedup**: surveys are compared only with the deck's other surveys, on the normalized question plus
  the sorted, case-folded answer set (`surveyDedupKey`); a match is `possible_duplicate`. No vector
  arm; non-surveys never match.
- **Publish**: review publish and `publish-many` enforce the deadline rule; a bulk publish skips such
  a survey with the generic `publish-failed` reason (no survey-specific skip reason). Direct
  proposals (MCP, bulk import) stay `text | link | image`.

## Limits and runbook (D529)

The defaults live in `@gobbit/shared/survey-constants`. All five env vars are optional, may only
lower the shared value (the DB CHECKs hold the shared caps), and an out-of-range value stops the API
and worker at boot.

| Env var | Default | Lowering it | Raising it |
| --- | --- | --- | --- |
| `SURVEY_ANSWERS_MAX` | 10 | fewer answers on new and edited surveys | refused at boot (cap) |
| `SURVEY_ANSWERS_MIN` | 2 | not supported below 2: the DB CHECK needs 2 or more, so 1 passes boot but the insert fails | refused at boot (cap) |
| `SURVEY_ANSWER_MAX` | 100 | shorter answers (code points) | refused at boot (cap) |
| `SURVEY_OTHER_MAX` | 200 | shorter Other texts | refused at boot (cap) |
| `SURVEY_DEADLINE_MAX_DAYS` | 365 | nearer furthest deadline; also drops more ingested deadlines | refused at boot (cap) |

Existing surveys are not rewritten; the limits apply when a payload is written or changes (and to
ingested proposals). To go beyond a default you need a code change and a migration of the CHECKs.

- **Fallback share**: `ingest.survey_extract` `survey_fallback` for `not_allowed` above half of a
  deck's survey-looking shares means members who share polls lack `survey.manage`; `answers_*`
  means the model or source gives bad lists.
- **Double submit**: `survey.response` `already_answered` above 20 per hour points to a client
  submitting twice.
- **Role spike**: `survey.write` `role` above 10 per hour means the UI offered the type to the
  wrong role.

## Decision events

Ids only; no choice, Other text or username is ever in an event.

| Event | Outcomes · reasons | Fields |
| --- | --- | --- |
| `survey.response` | `accepted`; `refused` · `closed`, `already_answered`, `not_published`, `username_required`, `invalid` | requestId, actorId, itemId, deckId |
| `survey.write` | `refused` · `role` (warn), `personal_deck`, `locked_field`, `deadline_past`, `deadline_too_far`, `deadline_required`, `merge` | requestId, userId, deckId, itemId |
| `survey.reveal` | `accepted` (resultsOpen false to true) | requestId, actorId, itemId |
| `deck.survey_visitors` | `changed` (`from`, `enabled`); `refused` · `not_owner`, `not_communal` | requestId, deckId, actorId |
| `ingest.survey_extract` | `survey_proposed` (`deadline`: `kept`, `dropped`, `none`); `survey_fallback` · `not_allowed`, `personal_deck`, `answers_count`, `answers_invalid` | jobId, deckId, userId, itemId |

Audit rows: `item_events` (`answers`, `choices`, `anonymous`, `deadline`, `results`, `visitors` in
`changes`; responses are not logged there), `ingest_jobs.auto_publish` (`held_survey`),
`ingest_jobs.extraction` and `ingest_jobs.dedup`. Not decisions, so no event: results opening at the
deadline (a time rule), 403 `survey-results-hidden` (a stale request) and a response to a hidden
card (the shared 404).

## Deviations from the 056 plan

From [`specs/056-survey-cards/implementation-notes.md`](../../specs/056-survey-cards/implementation-notes.md):

- The migration is `0033_surveys` (0032 is `deck_language`).
- Shape rules answer 400 through the shared validation hook, not 422 as T017 says; service rules
  (personal deck, deadline past or too far, locks) are 422 or 409.
- The named-survey API (T052) landed inside T037 and T046.
- Survey cards clamp like any card; in a clamped list card the form is replaced by a "Take survey"
  link to the full card (`/i/:id`), and the form shows in the full view and Browse. Labels stay
  visible on phone inside `.survey-form`, `.survey-notice`, `.survey-results` and `.dismiss-dialog`
  (Button hides labels below 480 px by design). The disabled Survey tile shows its reason in place
  of its description, no tooltip.
- T055 only exercises `pickStartType(surveyOff)`; the role and personal rule lives in
  `d.$slug.new.tsx`.
- `deck.survey_visitors` carries `from` and `enabled`, not `to`: the decision logger forbids a `to`
  key.
- Visitor survey pages show the deadline in UTC with its zone name, and visitors see the respondent
  total only together with results.
- `survey.write` and `survey.response` log the actor as `userId` and `actorId` respectively (the
  existing field names of each logger).
- `ValidateContext.survey` carries `{ allowed, personalDeck, deadlineMaxDays, now }`, and the ingest
  handler's dependency is `survey: { deadlineMaxDays, isPersonalDeck }`.
- Merge and publish refusals use 422 `survey-deadline-required`, 422 `survey-deadline-past` and 409
  `survey-merge`; `publish-many` skips use the generic `publish-failed` reason.
