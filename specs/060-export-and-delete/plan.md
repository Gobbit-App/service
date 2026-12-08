# Implementation Plan: Self-serve export and delete

**Branch**: `060-export-and-delete` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 11 (community go-list E7b)

**Input**: Feature specification from `/specs/060-export-and-delete/spec.md`

## Summary

A member can download everything Gobbit holds about them as one JSON file, and can delete their account from Settings.

Deleting **closes** the account at once:

- it sets `users.deleted_at`, so every read already treats the person as gone;
- it ends every session;
- it settles the shared and communal decks they own: each is handed to the heir they choose among its members (by default the longest-standing co-owner; a deck with a co-owner must be handed over), or **waits** for a platform admin to assign an owner, or, with no other member, goes offline at once, comes back on undo and is removed at erasure. Closing with a deck that waits or goes offline needs an explicit "I understand" (FR-023).

A mail carries a one-button undo page. After 7 days (`ACCOUNT_UNDO_DAYS`, a code constant) a daily job **erases** the account by deleting its `accounts` row. The existing FKs cascade the person's own records and unlink what stays (cards show "Member"). The job also deletes the images and the rows that carry the address without an FK. During the window a closed address cannot sign in, register, join the waitlist or receive mail.

Owners also get a stand-alone "hand over ownership" action, and platform admins get a small screen to assign an owner to waiting decks.

## Starting point

- main @ `16a821e` (058 Google sign-in merged); latest migration `0038_google_sign_in`; deployed. The branch was merged with main before `/speckit-tasks`, so 058's `google_identities` is classified here.
- `users.deleted_at` exists and every member read filters it (sessions, memberships, notifications, reminders, ingest tokens, invite links, Google sign-in), but **nothing sets it**. There is no export endpoint, no account deletion, no hand-over and no hard delete of users, accounts or decks.
- User FKs already split into cascade (sessions, memberships, favorites, …) and set null (items, item events, search log, survey responses, assets, …); see [research.md D570](research.md).
- Relevant ADRs and decisions: ADR-060 (decision events), D50 (only the account owner deletes a deck), D531 (invites die with their inviter's ownership), D549 (Google waitlist fallback), ADR-054 (media sweep), ADR-084 (profile, username hold).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), pg-boss (worker), React + Vite + TanStack Router/Query (web). Nothing new.

**Storage**: PostgreSQL 17. New tables `account_deletions` and `deck_owner_changes`; `decks.owner_account_id` becomes nullable and gains `owner_waiting_since`; the `username_holds.released_by` FK changes to set null ([data-model.md](data-model.md)).

**Testing**: Vitest (unit, integration with Testcontainers), Playwright `@smoke` / `@full`.

**E2E tier**: smoke for one journey: export, delete, a co-member sees the card as "Member", the old session is signed out, and signing in again sends no mail. Deletion ends sessions and changes what sign-in does, and a regression destroys data (constitution V, critical journey). Full for undo, hand-over, heir choice, admin assignment, the admin refusal and offline (D583). Erasure is integration-tier with an injected clock.

**UI reference**:

- Settings "Your data" section (export and delete links) → `PrivacySection` in `settings/SettingsScreen.tsx` (`SettingsSection` + action row).
- Delete page `/settings/delete` → `settings_.profile.tsx` / `ProfilePage` layout.
- Owned-deck rows → `MembersSection` rows.
- Heir select → the role `<select>` in the invite form.
- Confirm → `DiscardChangesDialog`'s `Sheet` (safe action focused, D582).
- Deck settings "Ownership" section → `MembersSection` + inline confirm then `Sheet`.
- Reopen page `/account/reopen` → `JoinScreen` (one message, one primary button).
- Admin waiting decks `/admin/decks` → `WaitlistScreen` / `WaitlistRow`.

No new tokens, breakpoints or layout patterns. The Ownership section, the hand-over sheet and the "You now own a deck" mail are deck surfaces, so they get `en` and `he` copy as `Record<Language, T>` (ADR-087). Settings, the delete page, the reopen page and the admin screen stay English.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome (iOS where stated)

**Project Type**: pnpm monorepo — API + worker, PWA, shared packages

**Performance Goals**: an export of a few hundred cards answers within 30 s (SC-001) in one request; expected well under 5 s.

**Constraints**:

- web initial bundle ≤ 150 KB gzip: the new screens are route chunks, and the export download uses no library;
- same origin;
- works with no AI keys and no Cloudinary (media deletes are no-ops through the existing store);
- no new env var: both limits are code constants (below).

**Scale/Scope**: family and community accounts; a person owns a handful of decks; a few deletions a month.

## Constitution Check

_GATE: passed before Phase 0; re-checked after Phase 1 design (below the table)._

| Principle | How this plan complies |
| --- | --- |
| I. Layered API | Routes `me-export.ts`, `me-deletion.ts`, `auth-reopen.ts`, deck owner route, admin routes parse only. New `account.service` (close, reopen, erase), `export.service` and `decks.service.handOver` hold the rules. SQL lives in repos (`account-deletions.repo`, `deck-owner-changes.repo`, additions to `users`, `decks` and `memberships` repos). Hand-over uses a resource rule next to D50 (`accountOwnerRequired`), and the admin routes sit behind the existing `/admin/*` guard. |
| II. One source of truth | `@gobbit/shared`: `account-export` (export schema, subpath), `account-deletion` (preview, confirm, reopen DTOs), `deck-owner` DTOs, plus limits. `pnpm api:openapi` regenerates the client. |
| III. Invariants in the database | Migration `0039` + down file. CHECKs: a waiting deck has no owner and personal decks always have one; undo and erasure exclude each other. The owner-change reason/target rule is a trigger, and the username-hold guard is rewritten for `IS DISTINCT FROM`. |
| IV. Private by default | The export reads only the person's own rows, through `visibleCategoriesWhere` and `itemRevealedWhere`, and the response is parsed by an allow-list schema (FR-003). The undo token sits in the query, never the path, and is stored hashed. A closed address gets the same answers as an unknown one. Admins see waiting decks' member names only, no addresses. |
| V. Tests at the right tier | Unit for services and DTO shaping. Integration for close, erase, undo races, hand-over triggers, waiting decks, the classification registry and the SC-004 scan. `@smoke` one journey, `@full` variants (D583). Traceability below. |
| VI. Lean, offline-first web | New routes are lazy chunks. Export and delete buttons are disabled offline (`useOnline`). Deletion results are not cached: the query cache is cleared on sign-out as today. |
| VII. Simple, optional, deployable | No new dependency. No new env var (limits are code constants, below). The daily job is one more pg-boss schedule. No deploy-order constraint: the migration is additive apart from relaxing `NOT NULL`. |
| VIII. Accountable by default | Every decision is listed in the Accountability table: close, refuse, undo, erase, hand-over, waiting, every closed-address drop. `account_deletions` and `deck_owner_changes` are same-transaction audit rows with ids only. |
| IX. Reuse before writing | It reuses: `deleted_at` reads, the FK cascades, `revokeAllForUser`, `media.deleteForDeck`/`deleteByPrefix`, `rateLimits`, `generateToken`/`hashToken`, `openSessionWith`, `Sheet`, the `downloadEventIcs` blob pattern, the `/admin/*` guard, and the username holds and their prune. Pruned list below. |
| X. One UI system | UI reference filled for every screen. Only `ui/` primitives and tokens are used. Each UI task brings phone and desktop screenshots, light and dark. |

**Post-design re-check**: still passes. Two things were added in design, both justified in research.md: nullable `decks.owner_account_id` (D577; a CHECK keeps it honest) and the mailer decorator (D572; one silence point instead of a check per mail path). One Complexity Tracking entry: the two limits are code constants (VIII), at the maintainer's request.

### Pruned (constitution IX)

- **Async export job, stored file and mailed link**: a single request is enough at this size (D579), and it avoids a stored copy of the data.
- **ZIP with embedded images**: the spec links images (Assumptions).
- **`Content-Disposition` on the API**: the web names the file.
- **In-place scrub of the user row (tombstone)**: the account delete plus existing FKs do it (D570).
- **Typed confirmation phrase, and re-authentication by mail**: two deliberate steps are enough (D582).
- **In-app notifications for hand-over and waiting**: mail only. There is no notification inbox to reuse.
- **Hand-over acceptance step**: the spec says none.
- **Env var for the waiting-deck alert**: it is a monitoring threshold (D584).
- **A full back-office screen**: one waiting-decks list (D578); H14 owns the rest.
- **Umami API deletion**: after erasure the id maps to nothing (D581).

## Limits (no env vars)

Both limits are code constants in `@gobbit/shared/limits.ts`, decided by the maintainer on 2026-12-06: `ACCOUNT_UNDO_DAYS = 7` (FR-020) and `EXPORT_PER_HOUR = 2` (FR-004). The feature adds no env var. Changing either limit is a code change, which departs from constitution VIII's "limits are env-tunable" rule at the maintainer's request (recorded in Complexity Tracking).

## Decisions this plan pins down

| ID | Decision | ADR? |
| --- | --- | --- |
| D570 | Close sets `users.deleted_at` + an `account_deletions` row; erasure hard-deletes the `accounts` row and the FKs do the rest | yes → ADR-093 |
| D571 | Daily `erase-accounts` job: claim, remove only the decks this close took offline, delete media first, then one transaction for proposals, address rows, username hold and the account delete; retried; overdue alert | no |
| D572 | A closed address: `register` refuses (`AccountClosed`), magic link and waitlist drop quietly, and a mailer decorator drops every other mail | no |
| D573 | Closing in one transaction: refuse platform admins, settle decks, end sessions, delete push and ingest tokens, cancel invites and magic links | no |
| D574 | `GET /me/deletion` preview; the confirm must match the server's plan, else 409 | no |
| D575 | Undo is an SPA page whose button POSTs `/auth/reopen`; atomic claim against erasure; one "account gone" answer | no |
| D576 | Hand-over moves `decks.owner_account_id`; ordered around the 0005 trigger; `deck_owner_changes` audit; mail to the new owner | yes → ADR-093 |
| D577 | A waiting deck has `owner_account_id` null + `owner_waiting_since`; admins mailed; daily `still` event | yes → ADR-093 |
| D578 | `/admin/decks` waiting list: assign an owner or delete a waiting deck | no |
| D579 | Export is synchronous JSON validated by an allow-list schema; visible live cards only; images as URLs; rate-limited | no |
| D580 | Personal data registry per table + an integration test that fails on any unclassified table; SC-004 scan after erasure | no |
| D581 | Analytics, logs and backups: the id maps to nothing after erasure; rotation periods go to E7a | no |
| D582 | Confirmation is a `Sheet` with the safe action focused | no |
| D583 | E2E: one `@smoke` journey, variants `@full`, erasure at integration tier | no |
| D584 | `ACCOUNT_UNDO_DAYS` = 7 as a code constant; `EXPORT_PER_HOUR` = 2 as a code constant; the waiting alert is a monitoring threshold | no |

## Project Structure

### Documentation (this feature)

```text
specs/060-export-and-delete/
├── spec.md
├── plan.md
├── research.md            # D570–D584
├── data-model.md          # migration 0039, classification
├── quickstart.md
├── contracts/
│   ├── api.md             # routes, problems, mails
│   └── export-format.md   # export document v1
└── tasks.md               # /speckit-tasks
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/account-deletions.ts, deck-owner-changes.ts   # new
├── src/schema/decks.ts, username-holds.ts                    # nullable owner, waiting_since; FK rule
└── migrations/0039_account_deletion.sql + down/              # new

packages/shared/src/
├── account-export.ts       # export schema (subpath)          # new
├── account-deletion.ts     # preview/confirm/reopen DTOs      # new
├── schemas/deck-owner.ts   # hand-over + admin DTOs           # new
└── limits.ts               # ACCOUNT_UNDO_DAYS, EXPORT_PER_HOUR, ACCOUNT_ERASE_CRON

apps/api/src/
├── routes/me-export.ts, me-deletion.ts, auth-reopen.ts        # new
├── routes/decks.ts (PUT /decks/{id}/owner), admin-decks.ts    # changed
├── services/account.service.ts (+ .events.ts)                 # new: close, reopen, erase
├── services/export.service.ts (+ .events.ts)                  # new
├── services/decks.service.ts                                  # handOver, waiting
├── services/users.service.ts, auth.service.ts, waitlist.service.ts  # closed-address guards
├── repositories/account-deletions.repo.ts, deck-owner-changes.repo.ts  # new
├── repositories/users.repo.ts, decks.repo.ts, memberships.repo.ts      # findClosedByEmail, owner moves, waiting list
├── mail/closed-address-mailer.ts, templates.ts, copy.ts        # decorator; closing, hand-over, waiting mails
├── jobs/erase-accounts.ts, queues.ts, ensure-queues.ts; worker.ts  # daily job
├── privacy/personal-data.ts                                    # registry (FR-014)
└── test/account-*.int.test.ts, waiting-deck.int.test.ts, personal-data.int.test.ts

apps/web/src/
├── settings/SettingsScreen.tsx (Your data section)
├── settings/export.ts                                         # blob download
├── routes/settings_.delete.tsx + settings/DeleteAccountPage.tsx  # new
├── routes/account.reopen.tsx + account/ReopenScreen.tsx       # new
├── deck-admin/OwnershipSection.tsx                            # new, in DeckAdminScreen
└── routes/admin.decks.tsx + admin/WaitingDecksScreen.tsx      # new

e2e/tests/smoke/account-delete.spec.ts                         # new
e2e/tests/full/account-undo.spec.ts, deck-handover.spec.ts, waiting-deck-admin.spec.ts, export.spec.ts  # new

docs/design/privacy.md (new), docs/adr.md (ADR-093), docs/architecture.md (one line + ADR row), README.md (Your data, erase job)
```

**Structure Decision**: every package changes: db (migration), shared (DTOs and the export schema), API and worker (services, routes, job), web (four screens) and e2e. Account deletion gets its own service, because it orchestrates decks, users, sessions and mail, and `users.service` stays the creation point. Hand-over lives in `decks.service`, since it is a deck rule that deletion also calls.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
| --- | --- | --- |
| FR-001–FR-004 export: own data only, allow-list, no other person, no secrets | `export.service` + `accountExportSchema.parse` | `export.service.test.ts` unit; `account-export.int.test.ts` int (another member's card, hidden category, deleted card, token secret all absent) |
| FR-004 export rate limit | `rateLimits.enforce` | `account-export.int.test.ts` int |
| FR-005 delete screen: what goes, what stays, export link, deliberate confirm | `DeleteAccountPage` + `Sheet` | `DeleteAccountPage.test.tsx` unit; `account-delete.spec.ts` @smoke |
| FR-006 close ends every session at once | `account.service.close` → `revokeAllForUser` | `account-close.int.test.ts` int; `account-delete.spec.ts` @smoke |
| FR-007, FR-016 co-owner default; any member as heir; co-owner deck never waits | `account.service.close` → `decks.service.handOver` | `account.service.test.ts` unit; `account-close.int.test.ts` int; `waiting-deck-admin.spec.ts` @full |
| FR-008 solo deck offline at close, back on undo, removed at erasure; deck with members never removed (SC-007) | close soft-deletes + `purgeDeck`; reopen restores; erasure hard-deletes only the decks that close took offline | `account-close.int.test.ts`, `account-reopen.int.test.ts`, `account-erasure.int.test.ts` int |
| FR-023 close refused without `acknowledged` when a deck waits or goes offline | `deletionConfirmSchema` + `account.service.close` | `account-deletion.test.ts`, `me-deletion.test.ts` unit; `account-close.int.test.ts` int; `waiting-deck-admin.spec.ts` @full |
| FR-021 undo: co-owner again on handed-over and waiting decks | hidden `owner` membership kept at close | `account-reopen.int.test.ts` int; `account-undo.spec.ts` @full |
| FR-009 cards stay with "Member"; proposals removed | FK set null; erase deletes `proposed` | `account-erasure.int.test.ts` int; @smoke |
| FR-010, SC-004 no trace after erasure | account delete cascade + address rows + media | `account-erasure.int.test.ts` int (full scan) |
| FR-012, FR-022 closed address: no sign-in, no register, no waitlist, no mail | `register`, `requestMagicLink`, `waitlist.join`, mailer decorator | `account-closed-address.int.test.ts` int; @smoke (mailbox empty) |
| FR-013 platform admin refused | `account.service.close` | `account.service.test.ts` unit |
| FR-014 every table classified | registry | `personal-data.int.test.ts` int |
| FR-017 hand-over gives the owner powers; former owner stays co-owner | `handOver` + `resolveRole` | `deck-handover.int.test.ts` int |
| FR-011 analytics id leads nowhere after erasure | user row gone, FKs null | `account-erasure.int.test.ts` int (no row holds the id) |
| FR-015 backups and logs rotate | E7a privacy notice; logs hold ids only (ADR-060) | none: documented in `docs/design/privacy.md` |
| SC-001 export within 30 s | one synchronous request | `account-export.int.test.ts` int (fully populated person, timed) |
| SC-002 every FR-002 record kind; none of a second member's data | allow-list schema | `account-export.int.test.ts` int (fixture fills every kind) |
| SC-003 sign-in, sessions, tokens, push all dead after close | close transaction + closed-address guards | `account-close.int.test.ts` int; @smoke |
| SC-005 cards in shared decks stay, as "Member" (also during the window) | FK set null; `member-summaries` skips deleted users | `account-close.int.test.ts` + `account-erasure.int.test.ts` int; @smoke |
| SC-006 export and delete self-serve in under 2 min | two screens, one sheet each | `account-delete.spec.ts` @smoke (no help path needed) |
| Hand-over target must be a live accepted member; personal deck refused | `handOver` | `deck-handover.int.test.ts` int |
| 0005 trigger order (owner membership after move) | `handOver` order | `deck-handover.int.test.ts` int |
| FR-018 waiting deck keeps working for members; nobody can delete it | `decks_waiting_chk`, `resolveRole` | `waiting-deck.int.test.ts` int (list, read, search, members, reminder) |
| FR-019 admin assigns owner / deletes a waiting deck | `/admin/decks/*` + guard | `admin-decks.int.test.ts` int; `waiting-deck-admin.spec.ts` @full |
| FR-020, FR-021 undo within window restores profile, cards, memberships; no tokens or devices | `account.service.reopen` | `account-reopen.int.test.ts` int; `account-undo.spec.ts` @full |
| Undo and erasure never both happen | atomic claims + `account_deletions_end_chk` | `account-reopen.int.test.ts` int (concurrent claim) |
| Username held after erasure | `username_holds` insert + guard | `account-erasure.int.test.ts` int |
| Waiting deck: `owner_account_id` null ⇔ waiting; personal always owned | CHECKs | `packages/db` migration int test |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Export served or limited | `me.export` | served · limited | requestId, userId, cardCount, bytes | info | rate; limited | limited > 20/h | `account-export.int.test.ts` |
| Account deletion | `account.delete` + `account_deletions` row | closed · refused · platform_admin, changed, not_acknowledged, co_owner_must_inherit | requestId, userId, deletionId, handedOver, waiting, removed | info / warn on refused | instance + rate | closed > 10/day | `account-close.int.test.ts` |
| Undo | `account.reopen` | reopened · refused · gone | requestId, deletionId (on success), tokenHash prefix never | info / warn | rate of refused | refused > 20/h | `account-reopen.int.test.ts` |
| Erasure | `account.erase` + `account_deletions.erased_at` | erased · failed · overdue | jobId, deletionId, decksRemoved, decksWaiting | info / error | every failed or overdue | any instance | `account-erasure.int.test.ts` |
| Owner change | `deck.owner_change` + `deck_owner_changes` row | changed · owner, deletion_default, deletion_choice, admin; refused · not_owner, personal_deck, not_member, self, not_waiting | requestId, deckId, fromUserId, toUserId, actorId | info | instance | refused > 20/h | `deck-handover.int.test.ts`, `admin-decks.int.test.ts` (`not_waiting`) |
| Deck waiting | `deck.owner_waiting` + `deck_owner_changes` (`waiting`) | started · still | jobId/requestId, deckId, waitingDays | warn | daily per deck | `waitingDays > 7` | `waiting-deck.int.test.ts` |
| Admin deletes a waiting deck | `admin.deck_delete` | deleted · refused · not_waiting | requestId, deckId, actorId | warn | instance | any instance | `admin-decks.int.test.ts` |
| Registration of a closed address | `users.register` | refused · account_closed | requestId, emailHash, reason | info | rate | > 20/h | `account-closed-address.int.test.ts` |
| Sign-in link to a closed address | `auth.magic_link` | dropped · account_closed | requestId, emailHash | info | rate | > 20/h | same |
| Waitlist join from a closed address | `waitlist.join` | dropped · account_closed | requestId, emailHash | info | rate | > 20/h | same |
| Mail to a closed address | `mail.send` | dropped · account_closed | requestId/jobId, emailHash, template | info | rate | > 50/h | same |

**Operator controls**: none by env. Both limits are code constants (`ACCOUNT_UNDO_DAYS` = 7, `EXPORT_PER_HOUR` = 2). The alert thresholds above are monitoring rules over the events and are changed without a deploy. Runbook (`docs/design/privacy.md`): how to see waiting decks and overdue erasures, and `pnpm job:run erase-accounts` to run erasure now.

## Rollout

- **Migrations**: `0039_account_deletion` (two tables, `decks` columns and CHECKs, `username_holds` FK and guard). Reversible: the down file refuses while a deck waits. No backfill: existing decks all have owners, so the CHECKs hold.
- **Env / config**: none; no `CHANGELOG.md` entry needed.
- **API client**: yes, `pnpm api:openapi`.
- **Deploy order / flags**: normal CI → Dokploy. The worker starts scheduling `erase-accounts` on deploy. Nothing is due until the first deletion plus the window.

## Risks

| Risk | Likelihood / impact | Mitigation |
| --- | --- | --- |
| An inner join through `decks.owner_account_id` hides waiting decks | M / H | grep every join and `listByAccount(deck.ownerAccountId)`; `waiting-deck.int.test.ts` covers list, read, search, members, reminders |
| A new table later holds personal data and survives erasure | M / H | per-table registry test fails the build (D580) |
| A mail path sends to a closed address | L / M | one decorator wraps the mailer in API and worker; int test sends through each template |
| Erasure half-done (media gone, rows not) | L / M | media first, rows in one transaction, idempotent retry, overdue alert |
| A scanner prefetches the undo link | M / M | undo page with a POST button, no mutating GET (D575) |

## Settle before starting

- [x] `ACCOUNT_UNDO_DAYS`: code constant, 7 (decided 2026-12-06).
- [x] `EXPORT_PER_HOUR`: code constant, 2 (decided 2026-12-06).
- [x] **Access after undo** (decided 2026-12-07, spec Clarifications): at close, keep the person's `owner` membership on each handed-over deck, hidden by `deleted_at`, so undo within the window brings it back; erasure removes it.
- [x] **Proposals during the window** (decided 2026-12-07): they stay until erasure, which deletes them.
- [x] **Waiting decks after undo** (decided 2026-12-07): the same kept `owner` membership.
- [x] **Decks with no co-owner** (decided 2026-12-07, FR-007, FR-008, FR-023): any accepted member can be chosen as heir; without one, a deck with members waits and a deck with no other member is soft-deleted at close with `purgeDeck` and restored on undo. Close requires `acknowledged: true` whenever a deck waits or goes offline.
- [x] **Export** (decided 2026-12-07): event mutes in, invite links out.
- [x] **Rebase onto main** (058 merged) before `/speckit-tasks` (merged, `c8f7d94`).
- [x] E7a (privacy notice) carries the log and backup rotation periods (FR-015, D581). Nothing to build here.

## Complexity Tracking

| Violation | Why needed | Simpler alternative rejected because |
| --- | --- | --- |
| VIII: `ACCOUNT_UNDO_DAYS` and `EXPORT_PER_HOUR` are code constants, not env-tunable limits | The maintainer decided on 2026-12-06 that both stay code constants (one value for every deployment; changing the undo promise is a product decision, not an operator knob) | Env vars with defaults in `@gobbit/shared`: rejected by the maintainer, as two more env vars to approve, document and deploy for values nobody expects to tune |
