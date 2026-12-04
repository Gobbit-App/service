# Implementation Plan: Invited people learn they are full users

**Branch**: `feat/057-full-user-onboarding` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 16 item 4, go-list H8 (G19)

**Input**: Feature specification from `specs/057-full-user-onboarding/spec.md`

## Summary

People who joined through an invite see a one-time note on the invited deck, from a later day than the one they closed the welcome on. The note says they also have a deck of their own and offers "Open my deck". It shows once per person across every device, and only to invited people who have no card in their personal deck and own no deck. Their empty personal deck now explains itself and offers "Add a card" and "Start a deck to share".

The approach extends 053's welcome:

- The server works out whether the person is due and returns it on the deck detail as `ownDeckNote`.
- The app decides once per deck visit, by local calendar day and after the first-run sheets, and shows an in-flow strip above the deck screen.
- Either action writes `users.own_deck_note_done_at` through `PUT /me/own-deck-note`, with 053's offline pending store and retry.

## Starting point

- **main** is at `15a429c` (055 PR 1, address deck invites register on open). This branch is 3 commits behind main. Rebase or merge before implementing; do not do it as part of the plan.
- **Latest migration on main**: `0034_link_invite_reason`. 056's open branches may add migrations, so take the next free number at implement time.
- **Builds on**:
  - 053 (`specs/053-invited-first-run`, ADR-086): `memberships.welcome_dismissed_at`, `welcome` on the deck detail, `DeckWelcome` with `welcome-store`, and the order of consent wall, then welcome, then "How to browse".
  - 055 (`specs/055-one-registration-flow`, ADR-088): `users.registered_via` for every door, including `link_invite`.
  - 054 (ADR-087): deck-language copy.
  - D268: readers open in Browse.
- **Design docs**: `docs/design/profile.md` § Welcome (053, D478–D489). This feature adds a section after it.
- **Deployed**: yes. Nothing this feature needs is behind a flag.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), React + Vite + TanStack Router/Query (web). Nothing new.

**Storage**: PostgreSQL 17. One new nullable column, `users.own_deck_note_done_at` → [data-model.md](data-model.md)

**Testing**: Vitest (unit; integration with Testcontainers), Playwright `@full`

**E2E tier**: full. The note is a secondary, time-delayed nudge. It blocks no core use and crosses no deployment boundary. The `@smoke` invite journey must still pass unchanged: it never moves the clock, so the note never shows there. The tier is decided by the spec (Assumptions).

**UI reference**:

- **Own-deck note**: content copies `UpdatePrompt` (`ui/StatusViews`): a text span, a primary `Button` and a close `IconButton`. Placement copies `.offline-banner`: a full-width strip in normal flow at the top of the page that pads `--safe-top`.
- **Empty personal deck**: copies `EmptyState` with its `action` slot, as used for an empty deck list. "Start a deck to share" renders `NewDeckForm` in place, as the deck list (`routes/index.tsx`) does.
- No new tokens, breakpoints or colours. Spacing follows the D323 steps.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome and iOS Safari

**Project Type**: pnpm monorepo — API + worker, PWA, shared packages

**Performance Goals**: no extra query for owners, for the personal deck, or for members who have not closed the welcome. Otherwise one query per deck detail read, until the person is done.

**Constraints**:

- Web initial bundle ≤ 150 KB gzip. The note and the copy live in the deck route chunk.
- The note must not cover deck content (FR-004).
- It must work offline from the cache (FR-013).
- It uses the deck's language (FR-007).

**Scale/Scope**: one note per invited person, ever.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Principle | How this plan complies (or "N/A") |
| --- | --- |
| I. Layered API | `routes/me.ts` parses the PUT. `users.service.closeOwnDeckNote` holds the rule (first write wins, event). `users.repo` has `ownDeckNoteDue` (one SQL query) and `markOwnDeckNoteDone`. `decks.service.get` adds `ownDeckNote` beside `welcome`. Deck access stays with `authorize()`. |
| II. One source of truth for contracts | `ownDeckNoteSchema` and `ownDeckNoteActionSchema` live in `@gobbit/shared`, followed by `pnpm api:openapi`. |
| III. Invariants live in the database | One column with a migration and a down file. "First write wins" is an `UPDATE … WHERE own_deck_note_done_at IS NULL`. No new invariant needs a CHECK or a trigger. |
| IV. Private by default | The field describes the caller only. It is never on public DTOs and carries no other person's data. The PUT acts only on the signed-in user, and the app sends a pending entry only for its own user. |
| V. Tests at the right tier | Int: eligibility negatives and positives, and the PUT with its events. Unit: the gate (day, sheets, pending), the store and the copy completeness. `@full`: one e2e journey with `page.clock`. Traceability is below. |
| VI. Lean, offline-first web | The note rides on the cached deck detail. Done is kept in a local pending store and retried. No service-worker change. Copy and component sit in the deck route chunk. |
| VII. Simple, optional, deployable | No dependency, no env var, no flag. Normal CI → Dokploy. |
| VIII. Accountable by default | `me.own_deck_note` logs each action. Whether the note is offered is derived from recorded facts (D541). See Accountability. |
| IX. Reuse before writing | Checked and reused: 053's `welcome` path and `welcome-store` pattern, `defaultStore()`, `UpdatePrompt`, `.offline-banner`, `EmptyState`, `NewDeckForm`, `shouldShowHint()`, the consent rule in `DeckHeader`, `decisions.record`, the shape of `PUT /me/analytics-consent`, and Playwright's built-in `page.clock`. New: one column, one route, one repo query, one strip component, one copy file, one small store and one empty-state component. Pruned items are listed below. |
| X. One UI system | The UI reference line is filled in. Only tokens and `ui/` primitives are used. No new breakpoints or colours. The Browse column layout is a modifier on the existing `.browse`. Each UI task takes phone and desktop screenshots in light and dark, compared with `UpdatePrompt`, `.offline-banner` and the deck-list `EmptyState`. |

**Post-design re-check**: passes. No violations, so Complexity Tracking is empty.

**Pruned (constitution IX)**:

- A new route or search parameter for the new-deck form. Rejected: `NewDeckForm` renders in place (D543).
- An ADR. Rejected: this extends ADR-086's pattern and does not change architecture.
- Analytics events for the note. Rejected: the spec does not ask for them, and the decision event gives the signal.
- A per-read "offered" event or a `shown_at` column. Rejected per D541.
- A page in the Browse stack. Rejected per D540.
- A `/me` field. Rejected: the deck detail already carries the per-deck half (D535).
- A server-side timezone. Rejected: the local day is used (D536).

## Decisions this plan pins down

Full reasoning is in [research.md](research.md).

| ID | Decision | ADR? |
| --- | --- | --- |
| D534 | `users.own_deck_note_done_at`, set once by `PUT /me/own-deck-note` `{ action: 'opened' \| 'dismissed' }`. No backfill. | no |
| D535 | `ownDeckNote: { welcomeClosedAt } \| null` on `GET /decks/{id}`. Non-null for an invited deck whose welcome is closed and whose person is due. The person check is one query in `users.repo`. | no |
| D536 | "An earlier day" means the device's local calendar day. e2e uses `page.clock`. | no |
| D537 | Decided once per deck visit, keyed by slug, in `DeckLayout`, on the visit's first fresh server answer (the cache decides only offline). One-way latch: never turned on mid-visit, always turned off by a server `null`. Skipped while the consent wall, the welcome (or a pending dismissal of it), a pending done or, for a visit that starts in Browse, "How to browse" applies. | no |
| D538 | Done hides the note in every cached deck detail, keeps a pending `{ userId, action }` in `gobbit:own-deck-note-done:v1`, and retries on `online` and on the next visit, for the same user only. A 204 or 400 drops the entry; a 401 keeps it. | no |
| D539 | Due means: an invite door (`deck_invite`, `link_invite`, `waitlist_invite`), not done, no non-deleted item in the default deck, and owns no live non-personal deck. | no |
| D540 | An in-flow strip above the deck screen. On card lists it sits under the header. In Browse it sits above the stage (`.browse--note` column, `--browse-top: 60px`) and is passed to the Browse route through a context. | no |
| D541 | Event `me.own_deck_note` (`opened`, `dismissed`, `already_done`). Whether the note is offered is derived, with no per-read event. | no |
| D542 | `OWN_DECK_NOTE_COPY: Record<Language, …>`. The empty personal deck copy is English only. | no |
| D543 | The empty default deck on the All view shows "Your own deck" with "Add a card" (`/d/me/new`) and "Start a deck to share" (`NewDeckForm` in place). Applies to both Browse and the card list. | no |

## Project Structure

### Documentation (this feature)

```text
specs/057-full-user-onboarding/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/own-deck-note.md
├── tasks.md                  # /speckit-tasks
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/users.ts                         # + ownDeckNoteDoneAt
└── migrations/00NN_own_deck_note.sql (+ down/) # next free number

packages/shared/src/schemas/
├── deck.ts                                     # + ownDeckNote on deckDetailSchema
└── auth.ts (or me schema file)                 # + ownDeckNoteActionSchema

apps/api/src/
├── routes/me.ts                                # + PUT /me/own-deck-note
├── services/users.service.ts                   # + closeOwnDeckNote (event)
├── services/decks.service.ts                   # get(): + ownDeckNote
├── repositories/users.repo.ts                  # + ownDeckNoteDue, markOwnDeckNoteDone
└── services/*.events.ts                        # + me.own_deck_note outcomes
apps/api/test/
├── own-deck-note.int.test.ts                   # eligibility + PUT + events
└── (decks detail int test)                     # field shape for owner / personal / welcome open

apps/web/src/
├── routes/d.$slug.tsx                          # gate once per visit; strip under header; context for Browse
├── routes/d.$slug.browse*.tsx / browse/BrowseScreen.tsx  # render note above stage (.browse--note)
├── deck-header/OwnDeckNote.tsx                 # strip: text + Button + IconButton
├── deck-header/own-deck-note-copy.ts           # Record<Language, …>
├── deck-header/own-deck-note-store.ts          # pending {userId, action}
├── deck-header/own-deck-note-gate.ts           # pure decision (day, sheets, pending) + test
├── items/PersonalDeckEmpty.tsx                 # EmptyState + actions + NewDeckForm in place
├── items/ItemList.tsx, browse/BrowseCards.tsx  # use it for slug 'me', filter 'all', empty
└── browse/browse.css, deck-header/*.css        # .browse--note, .own-deck-note

e2e/tests/full/own-deck-note.spec.ts            # @full journey
docs/design/profile.md                          # § Own-deck note (057)
docs/architecture.md                            # ≤ 1 line
```

**Structure Decision**: the feature touches db, shared, api and web. It sits next to 053's welcome (`deck-header/`) because it is the welcome's follow-up and shares its gate inputs. The empty-state component goes in `items/`, beside `empty-copy.ts`.

## Invariant → test traceability

| Invariant / rule (spec FR or D-number) | Enforced in (DB / service / route / UI) | Test (file, tier) |
| --- | --- | --- |
| FR-001 / D539 only invited people with no card and no owned deck | repo `ownDeckNoteDue` | `own-deck-note.int.test.ts` (open sign-in, null door, card in personal deck incl. proposed, owns shared deck, deleted card doesn't count, waitlist/link/deck invite all count), int |
| FR-001 not owners, not personal deck, welcome closed | service `decks.get` | `own-deck-note.int.test.ts`, int |
| FR-002 pre-053 members count as welcome closed | migration 0031 backfill (existing) | `own-deck-note.int.test.ts` (membership with `welcome_dismissed_at = accepted_at`), int |
| FR-002 / D536 not on the welcome's day | web gate | `own-deck-note-gate.test.ts` (same day, earlier day, timezone midnight), unit; `own-deck-note.spec.ts`, full |
| FR-002 / D537 not with consent, welcome or How to browse; never turned on mid-visit; server `null` turns it off; list → Browse with hint due turns it off | web gate + `DeckLayout` | `own-deck-note-gate.test.ts` (hint gates only a Browse start), unit; `DeckLayout` component test (a cached `null` followed by a fresh due answer shows it; a later refetch to non-null doesn't show it; a refetch to null hides it; moving to another deck decides again), unit |
| FR-003 / D534 once per person, every device | DB column + service | `own-deck-note.int.test.ts` (second PUT → `already_done`, field null afterwards on any deck), int |
| FR-004 / D540 never covers content | CSS in-flow strip | screenshots (phone + desktop, Browse + list), UI task |
| FR-005 / FR-007 / D542 copy tone and deck language | copy file + `OwnDeckNote` | typecheck (Record completeness); `OwnDeckNote.test.tsx` (Hebrew deck → `lang="he" dir="rtl"`, names in `<bdi>`), unit |
| FR-012 keyboard and screen reader | `OwnDeckNote`, `PersonalDeckEmpty` | `OwnDeckNote.test.tsx` (labelled region, buttons by role and name, focus moves to the content on close), unit; e2e uses role-based locators only, full |
| FR-014 nothing else changes | — | existing `@smoke` invite journey and the 053 `@full` welcome specs pass unchanged, smoke + full |
| FR-006 Open my deck → `/d/me` and done | `OwnDeckNote` | `own-deck-note.spec.ts`, full |
| FR-008–FR-011 / D543 empty personal deck explains itself | `PersonalDeckEmpty` | `PersonalDeckEmpty.test.tsx` (all filter only, other filters unchanged, form in place), unit; `own-deck-note.spec.ts`, full |
| FR-013 / D538 done offline | web store + retry | `own-deck-note-store.test.ts`, `OwnDeckNote.test.tsx` (pending hides, retry on online, other user ignored), unit |
| D541 decision event per action | service | `own-deck-note.int.test.ts` asserts `me.own_deck_note` outcomes, int |
| SC-001 / SC-003 shown from a later day, never on the first day | gate + eligibility | `own-deck-note.spec.ts` (same day: none; +1 day: shown in Browse), full |
| SC-002 one tap to own deck, editor or form | `OwnDeckNote`, `PersonalDeckEmpty` | `own-deck-note.spec.ts`, full |
| SC-004 none outside FR-001 | repo + service | eligibility int tests above, int |
| SC-005 at most once across decks and devices | column + one-way latch | `own-deck-note.int.test.ts` (second deck → null after done), int; latch component test, unit |
| SC-006 testers can say they have their own deck | — | cohort walkthrough (manual, go-list stage 4), not automated |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| The person closes the own-deck note | `me.own_deck_note` log + `users.own_deck_note_done_at` | `opened`, `dismissed`, `already_done` | requestId, userId | info | aggregate: share of `opened` against `dismissed` | none; look into it if `already_done` > 3× the other two combined over a day (a retry loop) | `own-deck-note.int.test.ts`, int |
| Whether the note is offered on a deck read | none, derived | — | — | — | derived from `registered_via` (registration event), `item_events`, decks, `welcome_dismissed_at` (`deck.welcome_dismiss`) and `own_deck_note_done_at` | — | eligibility int tests |
| The app holds the note back for this visit (sheets, same day) | none | — | — | — | device-local experience ordering. No server decision is made, same as 053's ordering. | — | gate unit tests |

**Operator controls**: none. There is no limit or threshold to tune.

## Rollout

- **Migrations**: `00NN_own_deck_note`, using the next free number after 0034 and any 056 migrations. It adds a nullable `timestamptz` and has a hand-written down file. It is reversible and needs no backfill.
- **Env / config**: none, so no CHANGELOG entry.
- **API client**: yes, `pnpm api:openapi`, for the new route and the deck-detail field.
- **Deploy order / flags**: normal CI → Dokploy. An old app on a new API ignores the field. A new app on an old API gets no field and shows no note.

## Risks

| Risk | Likelihood / impact | Mitigation |
| --- | --- | --- |
| A stale cached deck detail shows the note right after the person added their first personal card, or on a second device after done elsewhere | M / L | A server `null` turns the note off mid-visit (D537), so the first refetch clears it. Until then, done is one tap and the copy is an offer, not a reminder (clarification Q3). |
| `page.clock` interacts badly with the service worker or the session expiry in e2e | L / M | Install the clock before the next navigation and move it only one day. Sessions outlive a day. Fall back to `clock.setSystemTime` if `install` disturbs the timers. |
| The Browse column layout breaks scroll-snap or the floating top bar positions | M / M | `--browse-top` is computed on `.browse`, so `.browse--note` sets `--browse-top: 60px` itself. Resetting `--safe-top` on the stage would not reach it. Take phone and desktop screenshots, check keep-place after closing the note, and check RTL. |
| Maintainers and co-owners never open Browse, so "How to browse" stays due for them | M / M | The hint gates the note only for a visit that starts in Browse (D537). |
| 056 lands a migration first and takes the same number | M / L | Number it at implement time. Drizzle's journal conflicts loudly. |
| `ownDeckNoteDue` runs on every deck read for due people | L / L | It runs only past the cheap deck-level checks and stops for good once done. The card check uses `items_list_idx` (leading `deck_id`) and the default deck is found through `decks_default_per_account_uq`. The "owns a deck" check has no index on `decks.owner_account_id` and scans `decks`, which is fine at a few hundred decks. Add an index only if decks grow by orders of magnitude. |

## Settle before starting

- [X] Review the note's copy in both languages, especially the Hebrew, in [contracts/own-deck-note.md](contracts/own-deck-note.md), before the UI task.
- [X] Bring the branch up to date with main (055 PR 1, `15a429c`) before implementing.

## Complexity Tracking

None.
