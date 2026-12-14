# Implementation Plan: Suggesting on communal decks

**Branch**: `063-communal-suggestions` | **Date**: 2026-12-14 | **Spec**: [`spec.md`](./spec.md) | **Roadmap**: `PLAN.md` § Phase 16 item 1, `community-go-list.md` H5 (closes G16)

**Input**: Feature specification from `/specs/063-communal-suggestions/spec.md`

## Summary

Readers of a communal deck can suggest cards once an owner switches "Members can suggest cards" on. A suggestion is an ordinary proposal made through the existing share door (`POST /ingest`), so review, extraction, smart share, dedup, auto-publish holds and "Your shares" all work as they do now. What is new:

- one deck flag (owners only, communal only, DB CHECK);
- one gate in `ingest.service.submit` that lets a reader through when the flag is on, refuses tokens and email-in, applies a per-deck daily cap and records every reader attempt;
- one marker column on the job;
- a "Suggestion" label in review;
- a derived "published" section in `GET /me/pending`;
- two deck-scoped web routes in the reader frame, which reuse the paste-box form and the shares list.

It also fixes "Your shares" so it never shows a card title the caller cannot read. That leak affects every sharer today.

## Starting point

- main @ `6bec4ab` (#239, AI toggle and editable title on the share form). This branch's base `d715a57` is 5 commits behind and is brought up to date before implementation.
- Latest migration `0040_account_deletion`. 062 (custom domains) is specced but not merged, so take the next free migration number at implementation.
- Builds on:
  - the share door and "Your shares" (022, D192–D199);
  - review (Phase 8, D174–D191);
  - smart share (050, D452–D458, ADR-083);
  - deck flags (`surveys_public`, 056, ADR-090);
  - the reader frame (061, D585–D596; `useReaderLanguage()` stays pinned to `en` until 061 T051).
- Facts the decisions rest on: [`research.md` § Starting facts](./research.md#starting-facts-main--6bec4ab).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), pg-boss (worker), React + Vite + TanStack Router/Query (web). Nothing new.

**Storage**: PostgreSQL 17. Two boolean columns (`decks.suggestions_open`, `ingest_jobs.suggestion`) and one CHECK, see [`data-model.md`](./data-model.md).

**Testing**: Vitest (unit, integration with Testcontainers), Playwright `@full`

**E2E tier**: full. Suggesting is a secondary journey on one deck kind behind an off-by-default setting, and it crosses no deployment boundary that the smoke review journey does not already cover (constitution V, D630). Role, setting, cap, token and visibility refusals are tested at the integration tier.

**UI reference**:
- owner switch → copy of `deck-admin/SurveysPublicSwitch.tsx` (D628);
- suggest form → `share/ShareForm.tsx` (paste box, main after #239) with the deck fixed, and `share/ShareSent.tsx` for the confirmation;
- "Your suggestions" → `shares/SharesScreen.tsx` + `ShareRow.tsx`;
- create-menu entries → existing `app/create-actions.ts` items;
- `/share` picker option → `share/DeckPicker.tsx` option;
- Notifications section → the `ComingUp` section of `notifications/NotificationsScreen.tsx`;
- review label → the sender line in the review row.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome (share target), iOS through the form

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**: N/A. One indexed count per reader submit, and one extra query in `GET /me/pending`.

**Constraints**: card and payload limits unchanged; web initial bundle ≤ 150 KB gzip (the new routes are lazy like the other deck routes); AI keys optional; same origin; reader-language copy as whole sentences.

**Scale/Scope**: one community deck at first, tens to hundreds of readers, at most 10 suggestions per reader per deck per day.

## Constitution Check

*Gate before Phase 0: passed. Re-checked after Phase 1 design: passed. The only open item is the env-var approval under VII.*

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | The gate lives in `ingest.service.submit`, the flag rule in `decks.service.update`, the notice decision in `review.service`. SQL lives in the decks, ingest-jobs and shares repositories. Access goes through `authorize()` plus the pure `canSuggest()` (D618). |
| II. One source of truth | `suggestionsOpen`, `suggestion`, `published` and the constants are in `@gobbit/shared`; `pnpm api:openapi` regenerates the client. |
| III. Invariants in the DB | `decks_suggestions_open_chk` (communal only) plus migration and down file. "Never auto-published" already holds through `held_not_publisher`. "Visible only to publishers and creator" already holds through D96 reads. |
| IV. Private by default | Suggestions are proposals: no public, search or Ask exposure. The shares fix (D623) and the derived notice both check visibility (published, visible category, revealed). Tokens and email-in stay closed to suggesters (D619). The notice carries no other member's data. |
| V. Tests at the right tier | Unit for pure helpers and copy; integration for every refusal reason, visibility and notice skip; one `@full` journey (D630). See the traceability table. |
| VI. Lean, offline-first web | Two lazy routes reusing existing components. Subpath imports (`@gobbit/shared/authz`, `/ingest`). Send is disabled offline. The pending query is already cached. |
| VII. Simple, optional, deployable | No dependency. **One new env var needs approval** (`SUGGESTION_DAILY_CAP`, see Needs approval). Until it is approved the code constant is used and implementation of the override waits. With the flag off on every deck, deploying changes nothing for anyone except the shares title fix. |
| VIII. Accountable | Every decision is in the Accountability table and asserted in a test. Events carry ids only. The limit is env-tunable once approved, with its default in `@gobbit/shared`. |
| IX. Reuse before writing | Checked and reused: the ingest door, caps window, worker role scoping, auto-publish hold, H11 skip, shares list, `ShareForm`, `SharesScreen`, `SurveysPublicSwitch`, the `GET /me/pending` sections, the existing sharer-deck index. See "Pruned" below. |
| X. One UI system | UI reference line above; tokens and `ui/` primitives only; no new layout patterns. Each UI task reports phone and desktop screenshots in light and dark against its sibling. |

### Pruned (constitution IX, CLAUDE.md "Prune the plan")

| Removed | Why |
|---------|-----|
| A separate `POST /decks/{id}/suggestions` route | `POST /ingest` already parses multipart, caps and queues; a second door would duplicate it (D619). |
| An `item.suggest` permission in the matrix | The matrix is role-only; a deck-aware helper is one function (D618). |
| A `notices` table, seen marker and dismiss route | Derived from jobs in `GET /me/pending`; one job means one entry, and it ages out (D626). |
| A new partial index for the cap | `ingest_jobs_sharer_deck_idx` already covers `(user_id, deck_id, created_at)`. |
| A new channel value `suggest` | Channel means how a share arrived; the marker column answers "was it a suggestion" (D620). |
| Retry for suggestions | Resending is the fix; keeps one caps path (D624). |
| A photo picker on the suggest form | The paste box takes photos only from the share target; `media/sign` stays untouched. Spec: "as the existing paste box takes". |
| Worker or auto-publish changes | The worker already scopes categories and surveys by the sharer's role, and the hold already refuses non-publishers (D622). Only tests are added. |
| An owner-set daily limit | Not asked for; env-tunable is enough (D621). |
| Push or mail for outcomes | Out of scope by clarification. |

## Decisions this plan pins down

Full reasoning in [`research.md`](./research.md).

| ID | Decision | ADR? |
|----|----------|------|
| D617 | `decks.suggestions_open`: communal only (CHECK), owners only (403 `owner-required`, 422 `suggestions-communal-only`), off by default; event `deck.suggestions` | yes → ADR-096 |
| D618 | `canSuggest(role, deck)` in `@gobbit/shared/authz`, used by the API and the web; no matrix permission | ADR-096 |
| D619 | Suggest gate in `ingest.service.submit` for members without `item.create`: session only, communal, flag on, per-deck cap, then the existing caps; every outcome writes `ingest.suggestion` | ADR-096 |
| D620 | `ingest_jobs.suggestion` marks a suggestion for life | no |
| D621 | 10 suggestions per person per deck per rolling 24 h, own 429 `suggestion-limit`; env override `SUGGESTION_DAILY_CAP` pending approval | no |
| D622 | No worker, auto-publish or smart-share change; reader behaviour pinned by tests | no |
| D623 | "Your shares" attaches a card only when the caller can read it now, otherwise the share's own title (fix for every sharer) | no |
| D624 | `canRetry` false for suggestions the caller cannot create; retry route unchanged | no |
| D625 | Review DTO `suggestion` flag; `review.suggestion` event on publish, merge and discard | no |
| D626 | Publish notice derived in `GET /me/pending` (`published`, 14 days, not counted by the bell); `suggestion.notice` created or skipped at publish | ADR-096 |
| D627 | `/d/$slug/suggest` and `/d/$slug/suggestions` in `READER_ROUTES`, reusing `ShareForm` and `SharesScreen`; `/share` lists suggest decks and hands off with `?pending=` | ADR-096 |
| D628 | Owner switch copies `SurveysPublicSwitch` | no |
| D629 | Suggester copy records in English and Hebrew; Hebrew visible after 061 T051 | no |
| D630 | E2E tier full: one `@full` journey | no |

ADR-096, "Suggesting is a proposal through the share door, gated per deck", records D617–D619, D626 and D627 at close-out.

## Project Structure

### Documentation (this feature)

```text
specs/063-communal-suggestions/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/api.md · contracts/web-ui.md
├── tasks.md                 # /speckit-tasks
└── implementation-notes.md  # during /speckit-implement
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/decks.ts, ingest-jobs.ts          # suggestionsOpen, suggestion
└── migrations/0041_deck_suggestions.sql + down/0041_deck_suggestions.down.sql
packages/shared/src/
├── deck.ts                                       # deckSchema / deckPatchSchema
├── authz/can-suggest.ts (+ test, authz index)    # canSuggest
├── ingest/constants.ts                           # SUGGESTION_DAILY_CAP, SUGGESTION_NOTICE_DAYS
├── ingest/shares.ts (or review DTO file)         # job summary `suggestion`
└── reminders/pending.ts                          # published section
apps/api/src/
├── services/decks.service.ts, decks.events.ts    # flag rule + deck.suggestions
├── services/ingest.service.ts (+ events catalog) # suggest gate + ingest.suggestion
├── repositories/ingest-jobs.repo.ts              # countSuggestionsSince, publishedSuggestionsFor
├── services/shares.service.ts                    # D623 visibility, D624 canRetry
├── repositories/items.repo.ts                    # readable refs for the caller
├── services/review.service.ts (+ events)         # suggestion flag, review.suggestion, suggestion.notice
├── services/pending.service.ts                   # published section, no early return before it
├── errors/http-errors.ts                         # suggestionsClosed, suggestionLimit
└── env.ts                                        # SUGGESTION_DAILY_CAP (only after approval)
apps/api/test/                                    # suggestions.int.test.ts, shares/pending/decks int additions
apps/web/src/
├── routes/d.$slug.suggest.tsx, d.$slug.suggestions.tsx
├── i18n/reader-frame.ts (+ test), reader-copy.test.ts
├── share/suggest-copy.ts, share/share-deck.ts, ShareForm.tsx, DeckPicker.tsx, ShareScreen.tsx
├── shares/suggestions-copy.ts, SharesScreen.tsx
├── app/create-actions.ts
├── notifications/suggestion-copy.ts, NotificationsScreen.tsx
├── review/ (sender line label)
└── deck-admin/SuggestionsSwitch.tsx, DeckSection.tsx
e2e/tests/full/suggestions.spec.ts
docs/design/ingestion.md (suggestions section), docs/adr.md (ADR-096), docs/architecture.md (one line + index row)
```

**Structure Decision**: no new package or folder. API changes stay inside the existing ingest, shares, review, pending and decks modules. Web changes add two route files and three copy records next to the components they reuse.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001 off by default; communal only | DB default + CHECK | `decks.int.test.ts`, int (insert/patch on shared deck refused by CHECK and service) |
| FR-002 owners only | `decks.service.update` | `decks.int.test.ts`, int (maintainer 403, co-owner 200, shared 422) |
| FR-003 off stops new, keeps waiting | gate step 3; no change to jobs | `suggestions.int.test.ts`, int |
| FR-004 form/paste/share target yes; token/email no | `submit` gate step 1 | `suggestions.int.test.ts`, int (session ok; unbound token + communal deckId 403; email-in refused) |
| FR-005 proposal only, reader cannot publish/edit | `held_not_publisher`; `can()` | `suggestions.int.test.ts`, int (job never auto-published on an auto-publish deck; reader publish 403) |
| FR-006 form copy | `suggest-copy.ts` | `SuggestScreen.test.tsx`, unit |
| FR-007 shared / flag-off readers: nothing | gate + `canSuggest` in web | `create-actions.test.ts`, `share-deck.test.ts`, unit; int refusal rows |
| FR-008 no model without smart share | worker (unchanged) | `jobs/ingest.int.test.ts`, int (reader suggestion → `smart_share_off`) |
| FR-009 per-deck cap below editor caps | gate step 4 | `suggestions.int.test.ts`, int (11th refused 429 `suggestion-limit`; other deck still ok) |
| FR-010 never a private category or card | worker role scope (unchanged); D623 | `jobs/ingest.int.test.ts` (reader's extraction categories), `shares.int.test.ts` (private + merged + discarded → no item, raw title), int |
| FR-011 review as any proposal, flagged | review DTO | `review.int.test.ts`, int (flag, single + bulk publish, discard) |
| FR-012 creator shown to members, not public | `createItemDtoMapper` (unchanged) | `suggestions.int.test.ts`, int (member DTO creator = suggester; public DTO none) |
| FR-013 own suggestions only, states | shares list (unchanged scoping) | `shares.int.test.ts`, int |
| FR-013a one notice on publish, none on discard, skips | `pending.service`, `review.service` | `pending.int.test.ts`, `review.int.test.ts`, int |
| FR-014 never public / search / Ask before publish | D96 reads (unchanged) | `suggestions.int.test.ts`, int (other reader's search and public deck exclude it) |
| FR-015 keyboard and screen reader | form/list reuse; labels | component tests (roles, names), unit; e2e uses roles |
| FR-016 reader language on suggester path | `READER_ROUTES`; copy records | `reader-frame.test.ts`, copy render tests with `he`, unit |
| FR-017 nothing else changes | editors skip the gate | `ingest.int.test.ts` existing suite stays green; editor row in `suggestions.int.test.ts` |
| Journey | all | `e2e/tests/full/suggestions.spec.ts`, @full (happy path + flag off + shared deck) |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------|---------------------------|------|
| Suggestion at submission | `ingest.suggestion` log | accepted; refused · `suggestions_closed`, `not_communal`, `token_or_email`, `daily_limit`, `user_cap` | requestId, deckId, userId, jobId (accepted) | info (accepted), warn (refused) | rate by outcome/reason (decision counter, ADR-092) | refused · `daily_limit` > 20/h across decks | `suggestions.int.test.ts`, int (one assertion per reason) |
| Setting changed or refused | `deck.suggestions` log | changed `{from, enabled}`; refused · `not_owner`, `not_communal` | requestId, deckId, actorId | info | instance (each change is rare) | none (low volume; read on demand) | `decks.int.test.ts`, int |
| Suggestion reviewed | `review.suggestion` log (plus existing `item_events` row) | `published`, `merged`, `discarded` | requestId, deckId, itemId, jobId, reviewerId | info | aggregate per deck per week (discard share) | none; watched in the weekly read | `review.int.test.ts`, int |
| Publish notice | `suggestion.notice` log | created; skipped · `not_member`, `account_closed` | requestId, deckId, jobId, userId | info | aggregate | none | `review.int.test.ts`, int |
| Model skipped for a suggester | existing `ingest.extraction_skipped` | `smart_share_off` | unchanged | unchanged | unchanged (H11) | unchanged | `jobs/ingest.int.test.ts`, int (reader case) |
| Shares list hides an unreadable card | none: a read filter like every `visibleCategoriesWhere` read, not a decision about the person | none | none | none | none | none | `shares.int.test.ts`, int |

No analytics events are added. `invite-shared` and the other four content events are untouched; suggestions send nothing to Umami.

**Operator controls**: `SUGGESTION_DAILY_CAP` (default 10 in `@gobbit/shared/ingest`) once approved; until then a code constant. The runbook entry in `docs/design/ingestion.md` says how to raise or lower it, and that switching a deck's flag off is the immediate stop.

## Needs approval

Constitution VII: no new environment variable without the maintainer's approval first. **Not yet approved.** The plan is complete; implementing the env override waits for approval. If it is refused, the constant stays and a Complexity Tracking row records the VIII exception.

| Name | Purpose | Default | Optional / required |
|------|---------|---------|---------------------|
| `SUGGESTION_DAILY_CAP` | Most suggestions one person may send to one deck in a rolling 24 h (D621) | `10` (from `@gobbit/shared`) | optional, positive integer |

No other variable is added: the notice window (`SUGGESTION_NOTICE_DAYS`, 14) is a display window, not a limit, and stays a code constant.

## Rollout

- **Migrations**: `0041_deck_suggestions` (or the next free number). Two `ADD COLUMN … DEFAULT false` and one CHECK. Reversible with the down file; no backfill.
- **Env / config**: `SUGGESTION_DAILY_CAP` after approval → `env.ts`, README env table, Compose `x-api-env`, `CHANGELOG.md` entry (optional, not a deploy blocker).
- **API client**: yes, `pnpm api:openapi` (deck, patch, shares, review, pending schemas).
- **Deploy order / flags**: normal CI → Dokploy. Every deck starts with the flag off, so nothing changes for readers until an owner switches it on. The shares title fix ships to everyone at once.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Hebrew suggester path cannot be seen before 061 T051 | H / M | Render tests with `he`; quickstart notes it; schedule after 061's switch or accept English until then |
| Review list floods on a busy deck | M / M | Per-deck cap; `daily_limit` alert; owner switch is an immediate stop |
| The shares fix hides a title some editors saw before | L / L | Correct by FR-010 and D96; the state still shows published |
| Notice not noticed (the bell does not count it) | M / L | The list shows the state too; revisit with a seen marker if suggesters ask (D626 alternative) |
| Migration number clashes with 062 | M / L | Take the next free number at implementation |
| A reader with only a personal deck and suggest decks finds the `/share` picker English | M / L | Picking a suggest deck switches to the reader-frame form at once (D627) |

## Settle before starting

- [ ] Maintainer approves or refuses `SUGGESTION_DAILY_CAP` (Needs approval).
- [ ] Bring this branch up to date with main (5 commits, including #239's share form and the ledger plugin setting) before implementation.
- [ ] Decide whether 063 waits for 061 T051 (Hebrew visible at launch) or ships first with the copy ready.

## Complexity Tracking

No violations. (If `SUGGESTION_DAILY_CAP` is refused, add a row here: limit not env-tunable, VIII.)
