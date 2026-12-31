# Implementation Plan: Second step at sign-in

**Branch**: `072-second-factor` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md) | **Roadmap**: `PLAN.md` § Phase 18 (part of its open question on administrator sign-in)

**Input**: Feature specification from `/specs/072-second-factor/spec.md`

## Summary

People can add an authenticator app, passkeys and recovery codes. Once they have a method, every new session is pending until the second step is passed or the device is one they had remembered in the last 14 days, and a pending session is refused everywhere by one middleware. In decks that are not personal, a maintainer or owner without a method gets the role `editor` from the one function all access checks use. Platform administration, closing an account that owns a shared deck and direct publishing of shares need it too. An administrator can reset a person.

## Needs approval

> **Both approved by the maintainer (constitution VII).** Task T001 checks the dates below. Remembering a device needs no variable of its own.

| Name | Purpose | Default | Optional / required | Approved on |
|------|---------|---------|---------------------|-------------|
| `SECOND_STEP_KEY` | Seals authenticator app keys in the database, so that a copy of the database cannot make codes (FR-027, D723). ≥ 32 characters, a different one per environment | none in production; a fixed development value elsewhere, like `LOG_HASH_KEY` | **required** in production (staging included) | 2026-12-31 |
| `SENSITIVE_SECOND_CHECK_WINDOW` | How long after a second step a sensitive change can be made without being asked again (FR-035, FR-036, D734). Whole hours, 1 to 24; any other value stops the start | `4` | optional | 2027-01-01 |

## Starting point

`main` @ `5776ee5`, latest migration `0047_reader_language`, latest ADR-103, latest decision D717. Builds on 058 (Google), 062 (deck domains: route classes, hand-off), 065 (passwords: limits, lock order), 060 (closing accounts), 032 (administrators). No code for a second step exists.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: existing stack. New: `@simplewebauthn/server` 14.x (`apps/api`) and `uqr` 0.1.x (`apps/web`, lazy), both MIT (D724, D731)

**Storage**: PostgreSQL 17. Five new tables, two new columns, one CHECK changed ([data-model.md](./data-model.md))

**Testing**: Vitest unit and integration (Testcontainers), Playwright

**E2E tier**: smoke for one journey (set up an app, deck tools on, sign in with a code), because it can block core use for every owner; full for passkeys (Chrome's virtual authenticator), recovery codes, remembering a device, reset, refusals and deck domains

**UI reference**: one sibling per screen, in [contracts/ui.md](./contracts/ui.md)

**Past bugs**: `2026-12-27-deck-host-404-loses-card` (keep `next`; e2e on both kinds of host), `2026-12-29-menu-links-on-deck-host` (links to the main address; component test), `2026-12-23-sign-in-button-staircase` and `2026-12-29-button-rows-wrap` (one `ButtonRow`; screenshots at 412 px), `2026-12-16-racy-button-assertion` (wait for results in e2e)

**Target Platform**: Docker Compose on Dokploy (staging) and the production server; PWA on Android Chrome and iOS Safari

**Project Type**: pnpm monorepo — API + worker, PWA, shared packages

**Performance Goals**: at most one more indexed subquery in the session lookup; no extra query per request, except for a pending session that brings a device cookie

**Constraints**: initial bundle ≤ 150 KB gzip (both pages and `uqr` are lazy; the notice and the redirect are the only additions to it); same origin

**Scale/Scope**: families and communities; at most ten passkeys per person

## Constitution Check

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | routes parse; `second-step.service` rules; `second-step.repo` SQL; access through `authorize()` |
| II. One source of truth for contracts | `@gobbit/shared` schemas; `pnpm api:openapi` |
| III. Invariants live in the database | CHECKs, unique credential, single-use by conditional update; down file. The limit of ten passkeys is held under the user row lock |
| IV. Private by default | pending sessions refused by default; role lowered on every read, private categories included |
| V. Tests at the right tier | table below; a test walks every classified route with a pending session and every permission with a lowered role |
| VI. Lean, offline-first web | lazy pages; codes and keys never in the saved query cache |
| VII. Simple, optional, deployable | two small dependencies justified; two variables, approved (above), one of them optional |
| VIII. Accountable by default | table below; the window for sensitive changes is a variable, the other limits are constants (Complexity Tracking) |
| IX. Reuse before writing | `ROUTE_CLASSES`, `rateLimits`, address lock, hand-off void, `TokenSecret`, `SettingsSection`, mail kind `other`, native passkey helpers, `node:crypto` |
| X. One UI system | siblings named; no new layout, colour or breakpoint; screenshots per UI task |

Re-checked after design: passes. Checked again after remembering a device was added, and after the recent step for sensitive changes: passes.

## Decisions this plan pins down

| ID | Decision | ADR? |
|----|----------|------|
| D718 | Enforce at use: the role in force is lowered to editor, the stored role never changes | ADR-104 |
| D719 | One timestamp on the session; pending is derived | ADR-104 |
| D720 | A pending session is refused by default, and ignored on anonymous and sign-in routes | ADR-104 |
| D721 | `resolveRole` = in force, `heldRole` = stored, with an allow-listed set of callers | no |
| D722 | App codes with `node:crypto`; a step is used once | no |
| D723 | App keys sealed with `SECOND_STEP_KEY` | ADR-104 |
| D724 | Passkeys with `@simplewebauthn/server`, main address only | no |
| D725 | Ten recovery codes, SHA-256, same field as the app code | no |
| D726 | Ten tries per hour, pause at 50 wrong in a row, constants | no |
| D727 | Changes need a step passed within ten minutes; lock order; mail | no |
| D728 | Bearer and hand-off sessions inherit the timestamp | no |
| D729 | `held_second_step` for shares; a share token remembers whether its session had passed | no |
| D730 | Administrators need it; reset by address; closing an account with a shared deck | ADR-104 |
| D731 | One web redirect; `heldRole` in the deck DTO; QR drawn in the browser | no |
| D732 | No switch and no grace period | no |
| D733 | A device is remembered for 14 days by a stored random token; one check where the session is resolved; the time of the real pass is kept | ADR-104 |
| D734 | Sensitive changes need a recent second step, four hours by default; one variable, one helper, one closed list | ADR-104 |

## Project Structure

### Documentation (this feature)

```text
specs/072-second-factor/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md  tasks.md
├── contracts/api.md  contracts/ui.md
├── checklists/requirements.md  checklists/security.md
├── review-log.md  READY.md
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/shared/src/
├── schemas/second-step.ts            # new: DTOs
├── schemas/deck.ts                   # heldRole
├── schemas/ingest.ts                 # stepPassed in the stored share
├── reminders/dismissers.ts           # owner fallback
├── ingest/constants.ts               # held_second_step
└── limits.ts                         # constants
packages/db/
├── src/schema/second-step.ts         # new: five tables
├── src/schema/{sessions,magic-links,ingest-jobs,ingest-tokens}.ts
└── migrations/0048_second_step.sql + down/
apps/api/src/
├── env.ts                            # SECOND_STEP_KEY, SENSITIVE_SECOND_CHECK_WINDOW
├── second-step/{totp,seal,recovery-codes,passkeys}.ts   # new: pure helpers
├── repositories/second-step.repo.ts  # new
├── services/second-step.service.ts, second-step.events.ts   # new
├── routes/second-step.ts, routes/admin-second-step.ts        # new
├── middleware/second-step-gate.ts    # new, beside route-scope.ts
├── access/{authorize,recent-step,route-scope,platform-admin,inviter}.ts   # recent-step is new
├── repositories/{sessions,decks,account-export,invite-links,magic-links,ingest-tokens,reminders}.repo.ts
├── services/{auth,account,decks,memberships,invite-links,categories,saved,pending,ingest,ingest-tokens,notify,public-pages,export}.service.ts, notify.{outgoing,event-plan}.ts
├── lib/cookies.ts, middleware/session-auth.ts, jobs/prune-sign-ins.ts   # remembered device
├── ingest/{sharer-role,auto-publish}.ts, jobs/ingest.ts, worker.ts, routes/decks.ts
├── mail/{copy,templates}.ts, privacy/personal-data.ts, errors/http-errors.ts, types.ts
apps/web/src/
├── routes/second-step.tsx, settings_.second-step.tsx, admin.second-step.tsx   # new
├── account/SecondStepScreen.tsx, settings/SecondStepPage.tsx, settings/SecondStepSection.tsx,
│   deck-header/SecondStepNote.tsx, admin/SecondStepResetScreen.tsx              # new
├── lib/passkey.ts                    # new: native helpers
├── api/{query-client,session}.ts, i18n/reader-frame.ts, analytics/catalogue.ts
└── review/held-line.ts, shares/share-state.ts, profile/ProfilePage.tsx
infra/                                # Compose env, alerts.yml, README runbook
e2e/tests/smoke/second-step.spec.ts, e2e/tests/full/second-step-*.spec.ts, e2e/fixtures/identity.ts
```

**Structure Decision**: one service and one repository for methods, codes and prompts, since they always change together. The four helpers are pure and have unit tests.

## Invariant → test traceability

| Rule | Enforced in | Test (file, tier) |
|------|-------------|-------------------|
| FR-002, FR-010 code windows, used once, RFC vectors | `second-step/totp.ts`, repo | `totp.test.ts`, unit; `second-step.int.test.ts` |
| FR-003, FR-010 recovery codes once, also in parallel | repo conditional update | `recovery-codes.test.ts`, unit; `second-step.int.test.ts` |
| FR-005 ten minutes | service | `second-step.service.test.ts`, unit |
| FR-006, FR-016 turning off ends confirmation everywhere, hand-off voided | service, locks | `second-step.int.test.ts` |
| FR-007 a mail for each change; a failure does not undo it | service | `second-step.service.test.ts`, unit |
| FR-008 a pending session reaches nothing else | middleware | `second-step-gate.int.test.ts`: every entry of `ROUTE_CLASSES` |
| FR-009, FR-012 one answer for every bad code | service | `second-step.int.test.ts` |
| FR-013 limits and pause; a refusal is still counted | service, repo | `second-step.int.test.ts` |
| FR-014, FR-015, FR-016 every way of signing in | service | `second-step-sign-in.int.test.ts` |
| FR-017 role lowered for every permission and list | `resolveRole` | `authorize.test.ts`: the whole matrix, unit; `second-step-role.int.test.ts`: deck, search, Ask, Saved, pending, job view, export, notices; `packages/shared/src/reminders/dismissers.test.ts`, unit |
| D721 callers of `heldRole` | – | `held-role.test.ts`, unit: allow-list |
| FR-018 roles are still given and kept | – | `second-step-role.int.test.ts` |
| FR-019, FR-020 notice | web | `SecondStepNote.test.tsx`, component |
| FR-021, FR-024 administrators | `platform-admin.ts`, service | `platform-admin.test.ts`, unit; `admin-second-step.int.test.ts` |
| FR-022 closing an account | `account.service` | `account.service.test.ts`, unit |
| FR-035, FR-036 recent step for sensitive changes | `env.ts`, `recent-step.ts`, `platform-admin.ts`, services | `env.test.ts`, `recent-step.test.ts`, unit; `second-step-sensitive.int.test.ts` |
| FR-023 shares | `ingest-tokens` service and repo, `ingest.service`, `sharer-role.ts`, `auto-publish.ts` | `auto-publish.test.ts`, unit; `ingest-auto-publish.int.test.ts` |
| FR-026 deck domains | route classes, hand-off | `second-step-sign-in.int.test.ts`; `second-step-domain.spec.ts`, full |
| FR-027 sealed keys, bound to the person | `seal.ts` | `seal.test.ts`, unit |
| FR-033 remembered for the same person, browser and address, 14 days, not extended | `session-auth`, service, repo | `second-step-remember.int.test.ts`; `cookies.test.ts`, unit; `second-step-methods.spec.ts`, full |
| FR-005, FR-024 a remembered device is not a fresh step | service | `second-step-remember.int.test.ts` |
| FR-034 forgotten by each cause, also in parallel with remembering | `sessions.repo`, service | `second-step-remember.int.test.ts` |
| FR-028 export and erase | `personal-data.ts` | existing classification test; `account-export` int test |
| FR-031 decisions recorded | the events under Accountability | the tests named there |
| FR-032 alerts | `infra/monitoring/alerts.yml` | the tests of the alert rules |
| FR-001, FR-004, FR-011, FR-029, FR-030 screens | web | component tests; `second-step.spec.ts`, smoke; `second-step-*.spec.ts`, full |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|-------------------|-------|---------|---------------------------|------|
| Second step passed or refused | `auth.second_step` | `passed` (method `remembered_device` when the prompt was skipped); `refused` · `wrong_code`, `replayed`, `app_paused`, `recovery_unknown`, `per_person`, `no_prompt`, `bad_passkey`, `no_method`; `unreadable` (stored key cannot be opened) | requestId, userId, sessionId, method, codesLeft, remembered (true when the device was remembered with it) | info; warn on `refused`; error on `unreadable` | refused ÷ all per hour | `refused` > 50/h (existing `RefusalsHigh`); any `unreadable` (new rule) | `second-step.service.test.ts` |
| Method added or removed, codes replaced | `auth.second_step_change` | `app_added`, `app_removed`, `passkey_added`, `passkey_removed`, `codes_replaced`, `turned_off`; `refused` · `wrong_code`, `no_setup`, `per_person`, `no_prompt`, `bad_passkey`, `too_many`, `already_set_up` | requestId, userId, sessionId, devicesForgotten on a removal | info; warn on `refused` | instance on complaint | `refused` > 50/h (existing) | `second-step.service.test.ts` |
| Remembered devices forgotten | `auth.second_step_change` | `devices_forgotten` · `asked`, `signed_out_everywhere`, only when there were any. For the other causes the event of the cause carries the count: a method removed (above), reset (below), and the existing `auth.password_set`, `account.delete` and `domain.sessions_ended`, which gain `devicesForgotten` | requestId, userId, devicesForgotten | info | instance on complaint | none | `second-step-remember.int.test.ts` |
| Request refused because the step is missing or too old | `auth.second_step_gate` | `required` · `pending`, `not_set_up`, `not_fresh`, `admin` | requestId, userId, sessionId, route pattern | info | aggregate by reason | none: normal at every sign-in, and therefore not `refused` | `second-step-gate.int.test.ts` |
| Role lowered when a deck is opened | `auth.second_step_gate` | `lowered` · `not_set_up` | requestId, userId, deckId, heldRole | info | distinct people per week (SC-006) | none | `second-step-role.int.test.ts` |
| Reset by an administrator | `auth.second_step_reset` | `reset`; `refused` · `no_account`, `no_method` (a step that is not fresh is the gate event above) | requestId, actorId, userId when found, sessionsRevoked, devicesForgotten | warn | instance | any `reset` (new rule) | `admin-second-step.int.test.ts` |
| Share held | `ingest_jobs.auto_publish` | `held_second_step` | on the job | – | aggregate by outcome | none | `auto-publish.test.ts` |
| Notice not sent because the role is lowered | existing `reminder.notify`, `event.notice` | `skipped` · `ineligible` for each person the stored role would have included; `dropped` · `stale` for a delivery already planned | itemId, userId | info | aggregate by reason | none: expected until people set up | `second-step-role.int.test.ts` |
| Mail about a change | existing `mail.send` and `mail_sends` | existing | existing | existing | existing | existing | existing |

`lowered` is recorded by `GET /decks/{id}` only, not by every request. Two alert rules are added to `infra/monitoring/alerts.yml`: `SecondStepUnreadable` (page) and `SecondStepReset` (warn).

**Operator controls**: `SENSITIVE_SECOND_CHECK_WINDOW`, read at the start; a new value counts at once for every open session. Runbook "Second step (072)" in `infra/README.md`: what to do about each alert, how to check who is asking before a reset, the SQL for the last administrator (FR-025), what happens when `SECOND_STEP_KEY` changes.

## Rollout

- **Migrations**: `0048_second_step`, additive, reversible, no backfill
- **Env / config**: `SECOND_STEP_KEY` in Compose `x-api-env`, the e2e stack, both README tables, `infra/README.md`; `CHANGELOG.md` entry marked **Action required**. `SENSITIVE_SECOND_CHECK_WINDOW` in the same places except the e2e stack, with an ordinary `CHANGELOG.md` entry: without it the default applies
- **API client**: `pnpm api:openapi`
- **Deploy order**: set `SECOND_STEP_KEY` on staging and production, write to maintainers and owners, deploy. Administrators set up their own second step first
- **Going back**: the previous image ignores the new tables and columns. Rolling back removes the protection and locks nobody out

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| An access check is missed and gives the stored role | L / H | types force every caller; allow-list test; whole-matrix test |
| Owners are surprised on deploy day | M / M | mail beforehand; the notice says what to do; nothing is lost |
| People lose device and codes | M / M | administrator reset with a runbook |
| Someone tricks an administrator into a reset | L / H | reminder in the confirm sheet, mail to the person, alert on every reset |
| Someone with the mailbox, or at an open signed-in device, sets up a second step before the person does | L / H | mail on setup; reset. Stated as accepted in the spec |
| Someone has a remembered device and the mailbox on it | L / H | off by default; 14 days, not extended; the first step is still needed; forgotten from the settings or with a new password; changes to methods still ask. Stated as accepted in the spec |
| Someone uses a session left open | M / H | sensitive changes ask after the window (four hours by default, never more than 24), whatever the session or the remembered device; the ordinary tools stay open, stated in the spec |
| A later settings route is forgotten in the list | M / M | `second-step-sensitive.int.test.ts` fails on a deck settings route that is not in the table of contracts/api.md |
| `SECOND_STEP_KEY` is lost or changed | L / M | passkeys and recovery codes work; alert; set the app up again |
| Passkeys do not work on `http://*.localhost` in e2e | L / L | T003 tries it first; otherwise that spec uses the `localhost` host |

## Settle before starting

- [x] Maintainer approves `SECOND_STEP_KEY` (2026-12-31)
- [x] Maintainer approves `SENSITIVE_SECOND_CHECK_WINDOW` (2027-01-01)
- [ ] Decision, ADR and migration numbers are still free on `origin/main`

## Pruned

| Removed | Why |
|---------|-----|
| A list, names or single removal of remembered devices | one action forgets them all; a list would need to store what browser each one is |
| A separate time for administrators, repeating the refused change | one window serves both groups; the person repeats the change |
| A switch or list per deck, a grace period, a variable to turn it off | not asked for; two states to test |
| Codes by text message or mail | mail is the first step already; text messages need a vendor |
| A passkey instead of the first step | a separate feature |
| Names for passkeys | the dates tell them apart |
| Passkeys on deck domains | the main address does it |
| Two seal keys at once | a recovery code covers the rare change |
| A browser passkey library, an app code library | the platform does both |
| A new mail kind | `other` serves, as for closing an account |
| Variables for the other limits | constants, as 065 |
| A list of members without a second step | not asked for; tells others about a person's security |

## Complexity Tracking

| Exception | Why needed | Simpler alternative rejected because |
|-----------|------------|--------------------------------------|
| Limits other than the window for sensitive changes are constants, not variables (VIII) | the maintainer asked for this one; nobody asked to tune the others per server, and each variable needs approval | precedent 065 |
| `heldRole` beside `resolveRole` | six places ask who a person is, not what they may do | one function would either expose power or break invites |
