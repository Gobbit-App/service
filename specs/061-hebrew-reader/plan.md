# Implementation Plan: Hebrew chrome, part 2 — the rest of the reader

**Branch**: `061-hebrew-reader` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Stage 5, `community-go-list.md` E2b

**Input**: Feature specification from `/specs/061-hebrew-reader/spec.md`

## Summary

Each person gets a reader language (English or Hebrew), stored on `users`, read through `GET /me` and changed in Settings (`PUT /me/reader-language`). A person who has never set one gets Hebrew when they join a Hebrew deck through an invite, with a decision event. The web app resolves one language per screen by route: the reading screens and Settings take the reader language; the editor, sharing and curator/owner tools stay English; 054's way-in surfaces keep their deck frame. The result is set as `lang`/`dir` on the app root. The reading screens' roughly 500 strings move into per-surface `Record<Language, T>` copy modules (054's pattern, no library), dates take the frame's locale, server problems are worded by the web, and Browse's gestures follow the direction. Copy PRs land first with the language pinned to English; one switch PR turns the feature on.

## Starting point

- main @ `5b10f2b` when planned; amended 2026-12-29 against `516b67cb` (latest migration `0046_item_last_checked`), see [Amendment](#amendment-2026-12-29).
- Builds on 054-hebrew-chrome: `decks.language`, `@gobbit/shared/i18n` (`frameOf`), per-surface copy modules, D498 frames on surface roots, `useDeckLanguage()` (D499), `FormatOptions.locale` (D500). Design detail is in `docs/design/i18n.md`; ADR-087 is the deck-language rule.
- Per-person setting siblings: `PUT /me/analytics-consent` (D260) and `PUT /me/own-deck-note` (057). Device setting sibling: Settings → Appearance (`theme.ts`, D383).
- Deployed. 054's T063–T065 (Hebrew walkthrough, curator review) should close before this feature's walkthrough.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), React + Vite + TanStack Router/Query (web). Nothing new.

**Storage**: PostgreSQL 17. One nullable column, `users.reader_language` ([data-model.md](data-model.md)).

**Testing**: Vitest (unit, integration with Testcontainers), Playwright `@full`

**E2E tier**: full. One `@full` journey (D596): join a Hebrew deck by link, then read, search and open the personal deck in Hebrew; switch to English in Settings; plus the negatives (an English member in a Hebrew deck, the editor stays English). The language is a variant of the reading and search journeys `@smoke` already covers, English output is unchanged (FR-011), and nothing crosses a deployment boundary.

**UI reference**: the Settings language control copies AppearanceSection's Theme fieldset (`.segmented` radio group inside `SettingsSection`, D594). Every other change re-words and mirrors existing screens in place, with no new layout. Right-to-left screenshots are compared against the same screen in English and against 054's Hebrew Join and welcome.

**Target Platform**: PWA on Android Chrome (iOS Safari where stated); Docker Compose on Dokploy

**Project Type**: pnpm monorepo — API, PWA, shared packages

**Performance Goals**: a language switch repaints within a second (SC-005), with no request needed to repaint.

**Constraints**: initial JS ≤ 150 KB gzip (129.0 KB today; Hebrew copy is estimated at a few KB, much of it in route chunks); same origin; English output byte-for-byte unchanged (FR-011); `<html lang="en">` stays.

**Scale/Scope**: about 110 web files, 1 migration, 1 route, 5 door call sites.

## Constitution Check

*GATE: passed before Phase 0; re-checked after Phase 1 (no change).*

| Principle | How this plan complies (or "N/A") |
|-----------|-----------------------------------|
| I. Layered API | Route `PUT /me/reader-language` parses; `users.service` holds the set and adoption rules; `users.repo` holds the conditional update. Adoption is a service call at each door (D587), not a trigger. |
| II. One source of truth for contracts | `readerLanguageSchema`, `setReaderLanguageSchema` and `meSchema.readerLanguage` in `@gobbit/shared`; `pnpm api:openapi`. |
| III. Invariants live in the database | CHECK `reader_language IN ('en','he')`; migration `<next>_reader_language` plus a down file, round-trip tested. The adoption rule is a decision, not an invariant (it needs a decision event), so it lives in the service (D587). |
| IV. Private by default | The setting is the caller's own; nothing new is visible to others; no language in any public DTO or page. |
| V. Tests at the right tier | Unit tests for copy completeness, route classification, the copy ratchet, direction maths and date labels. Integration tests for the route, the CHECK and each of the five doors. One `@full` journey (D596). |
| VI. Lean, offline-first web | No library; copy lives in route chunks where the surface does; the reader language comes from the persisted `me` cache plus the device value (works offline); bundle checked with `pnpm budget` per PR. |
| VII. Simple, optional, deployable | No env var; no flag (the copy-first slicing replaces one, D595); no new dependency. |
| VIII. Accountable by default | `users.reader_language_adopted` (service decision) and `me.reader_language` (own change); see Accountability. |
| IX. Reuse before writing | Reuses 054's copy shape, `frameOf`, the `FormatOptions.locale`/`labels` pattern, the analytics-consent route and cache-write pattern, AppearanceSection's segmented control, the icon mirroring rule and the `ui-system.test.ts` ratchet style. New code: route classification (no existing per-route language), the device value (the theme's storage pattern for a person setting), the adoption helper, and the direction reads in four Browse files. |
| X. One UI system | UI reference filled; tokens only; physical CSS in the rules used by the components a task changes becomes logical; phone and desktop screenshots, light and dark, in English and Hebrew, per UI task (in PRs 1–5 the Hebrew ones come from an uncommitted local override of `useReaderLanguage`, since the language is pinned to `en`). |

## Decisions this plan pins down

Full reasoning in [research.md](research.md).

| ID | Decision | ADR? |
|----|----------|------|
| D585 | `users.reader_language text NULL`, CHECK in (`en`,`he`); null = never set = English; no backfill; `<next>_reader_language` | yes → ADR-094 |
| D586 | `GET /me` → `readerLanguage` (effective); `PUT /me/reader-language {language}` → `200 {language}`; event `me.reader_language` | no |
| D587 | At the five invite doors, when the deck they hold is Hebrew, `usersService.adoptInviteLanguage` sets null → `he` in the transaction; `users.reader_language_adopted` is recorded after commit | yes → ADR-094 |
| D588 | One frame per screen by route (`reader-frame.ts`: reader vs english lists, every route classified, tested); `lang`/`dir` on `.app`; 054 frames nest inside | yes → ADR-094 |
| D589 | Device value `gobbit:reader-language` `{userId, language, pending}` read synchronously for the first render, re-sent when pending only for the same user, removed on sign-out; a new device waits for `me` and falls back to English if it fails; no pre-paint script | no |
| D590 | Per-surface `Record<Language,T>` modules; shared primitives read the frame language; `ANALYTICS_SETTINGS_COPY`; `reader-copy.test.ts` ratchet to 0 | no |
| D591 | Dates use the browser's locale only (relative time, events and reminders move off their fixed English locale); event status and card-age words to copy; `card-age` returns a kind | no |
| D592 | The web words problems on reader screens; server `detail` shown only in the English frame | no |
| D593 | Browse follows the frame: no forced `ltr`, direction-aware keys, swipe and scroll offsets | no |
| D594 | Settings `LanguageSection` (segmented radio, AppearanceSection sibling), choices named in their own language | no |
| D595 | Copy PRs first (language pinned to `en`), switch PR last | no |
| D596 | One `@full` `hebrew-reader.spec.ts`; smoke unchanged | no |

ADR-094 ("A person's reader language for the signed-in app", D585, D587, D588) amends ADR-087 for signed-in surfaces. The `CLAUDE.md` "Language" ground rule gains: "signed-in reading screens and Settings follow the person's `users.reader_language`; the deck's language decides only the way in and public pages".

## Project Structure

### Documentation (this feature)

```text
specs/061-hebrew-reader/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── me-reader-language.md
│   └── reader-frame.md
├── tasks.md                 # /speckit-tasks
└── implementation-notes.md  # /speckit-implement (includes the curator string list)
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/users.ts                     # readerLanguage + CHECK
└── migrations/<next>_reader_language.sql (+ down/)
packages/shared/src/
├── schemas/auth.ts                         # meSchema.readerLanguage
├── schemas/reader-language.ts              # new: readerLanguageSchema, setReaderLanguageSchema
├── analytics/privacy.ts                    # ANALYTICS_SETTINGS_COPY
└── event-time/format.ts                    # status labels via options.labels
apps/api/src/
├── routes/me.ts                            # GET /me field, PUT /me/reader-language
├── services/users.service.ts               # setReaderLanguage, adoptInviteLanguage
├── repositories/users.repo.ts              # setReaderLanguage, adoptIfUnset
├── services/auth.service.ts                # 4 doors call adoptInviteLanguage
└── services/invite-links.service.ts        # 5th door
apps/web/src/
├── i18n/reader-frame.ts (+ test)           # new: route classification, useFrameLanguage
├── i18n/reader-language.ts (+ test)        # new: useReaderLanguage, device value, save
├── routes/__root.tsx                       # lang/dir on .app; Page not found copy
├── api/session.ts                          # sign-out removes the device value
├── api/problem-messages.ts                 # frame-language wording
├── settings/LanguageSection.tsx (+ test)   # new
├── reader-copy.test.ts                     # new: ratchet
├── app/ ui/ lib/ browse/ cards/ items/ event-cards/ reminders/ surveys/
│   search/ notifications/ decks/ deck-header/ settings/ profile/   # <surface>-copy.ts beside each surface
└── browse/{browse-keys,use-end-pull,motion,use-category-track,CategoryTrack}.ts(x)  # direction
e2e/tests/full/hebrew-reader.spec.ts        # new
docs/adr.md, docs/architecture.md, docs/design/i18n.md, CLAUDE.md
```

**Structure Decision**: One new column and route on the API side. On the web, two small `i18n/` modules decide language and frame; every other change re-words existing files beside their components.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-004 language is `en`/`he`, per person | DB CHECK, shared schema | `users.reader-language.int.test.ts` (CHECK rejects `fr`; PUT 400), int |
| FR-004/D586 change and read back on any device | route + service | `me.int.test.ts` (PUT then GET /me with a second session), int |
| FR-006 never set → English | service (null → `en`) | `me.int.test.ts`, int |
| FR-006/D587 Hebrew on joining a Hebrew deck by invite, each door | `adoptInviteLanguage` | `reader-language-adopt.int.test.ts` (one case per door: membership invite, deck invite, waitlist ride-along, link signed out, link via Join, Google with an invite link; a rolled-back sign-in logs nothing), int |
| FR-006 a chosen English is kept; English deck changes nothing | conditional update | same file, int |
| FR-012 a deck's language change does not touch members | no code path (only the doors write) | same file (PATCH deck → `he`, member unchanged), int |
| FR-005/D588 reader routes follow the person, others stay English | `reader-frame.ts` | `reader-frame.test.ts` (every route classified; personal deck, `/i/$itemId`, deckless screens → reader language; editor → `en`), unit |
| FR-005 the way in still follows the deck | 054 surfaces own frames | existing `JoinScreen`/`DeckWelcome`/`ConsentPrompt` tests + one case with a Hebrew reader on an English invite, unit |
| FR-007 first render in the person's language, offline; pending change re-sent only for the same user; failed `me` falls back to English; sign-out clears | `reader-language.ts`, `session.ts` | `reader-language.test.ts`, `session.test.ts`, unit |
| FR-001/FR-002 every reader string comes from copy | copy modules, primitives | `reader-copy.test.ts` ratchet (0 at the switch), unit |
| FR-013 Hebrew covers every English key | typecheck + per-module check | `*-copy.test.ts` (non-empty, Hebrew letters), unit |
| FR-014 later reader surfaces ship both languages | ratchet + route classification | `reader-copy.test.ts`, `reader-frame.test.ts`, unit |
| FR-003 dates in the browser's locale, words in the reader language | browser locale in every caller; words via copy and `labels` | `format.test.ts`, `relative-time.test.ts`, `card-age.test.ts`, unit |
| FR-002/D592 server problems worded by the web | `problem-messages.ts` | `problem-messages.test.ts` (Hebrew never shows `detail`), unit |
| US1-7/D593 swipe and keys follow RTL | Browse direction reads | `browse-keys.test.ts`, `use-end-pull.test.ts`, unit; e2e journey |
| FR-011 English unchanged | copy `en` = today's strings | existing component tests pass unchanged; `@smoke` |
| FR-015 accessibility | copy for every accessible name; RTL keyboard and focus | ratchet covers `aria-label`; e2e checks names by role, Browse arrow keys and a dialog's focus trap in Hebrew |
| Accountability events | service | `users.service.test.ts`, unit |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------|---------------------------|------|
| Set a person's reader language to Hebrew on joining a Hebrew deck (FR-006) | `users.reader_language_adopted` log | `set` · `membership_invite`, `deck_invite`, `waitlist_invite`, `link_invite`; `kept` · `already_set` | requestId, userId, deckId | info | aggregate by outcome per day | none: no harm path; a spike only mirrors invites | `users.service.test.ts`, unit; door cases in `reader-language-adopt.int.test.ts` |
| A person changes their own reader language | `me.reader_language` log | `changed` · `own_choice`; `unchanged` | requestId, userId, language | info | aggregate | none | `users.service.test.ts`, unit |
| A refused value (not `en`/`he`) | the central 400 (schema) | existing `request.invalid` path | requestId | existing | existing | existing | `me.int.test.ts` |

No analytics events (spec). No new limits, so no operator controls.

## Rollout

- **Migrations**: `<next>_reader_language` (the next free number when the switch PR is built (`0047` on 2026-12-29)) adds a nullable column with a CHECK. It's reversible (the down file drops it), with no backfill. It ships in the switch PR.
- **Env / config**: none.
- **API client**: `pnpm api:openapi` in the switch PR.
- **Deploy order / flags**: copy PRs (behaviour-neutral, frame pinned to `en`) in any order, then the switch PR. No flag. The docs (ADR-094, architecture row, `i18n.md`, the `CLAUDE.md` rule) ship with the switch PR.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| A copy PR changes English wording by accident | M / M | `en` entries are today's literals moved verbatim; existing component tests assert visible text unchanged; `@smoke` runs per PR |
| An invite door misses adoption | L / M | one int case per door; a new door has to accept a membership through the same repos, and a reviewer sees the missing call next to `accept` |
| RTL Browse maths differ across browsers (`scrollLeft` sign) | M / M | signed offsets passed through plus `direction` read; e2e swipe in Chromium; manual check on iOS Safari in the walkthrough |
| A Hebrew reader opens an English-only screen (mixed frame) | expected / L | whole screen English by route (D588); edge case in the spec |
| Bundle growth | L / L | `pnpm budget` per PR; 21 KB of headroom |
| Hebrew wording quality | M / M | curator review per copy PR batch, the string list in `implementation-notes.md`; 054's terms (`docs/design/i18n.md`) |

## Settle before starting

- [ ] 054's T063–T065 (Hebrew walkthrough, curator review of 054 copy) are scheduled, so one curator pass can follow each copy PR.
- [ ] A curator is available to review Hebrew copy in five batches (D595).

## Complexity Tracking

None.

## Amendment (2026-12-29)

PR A and PRs 1–2 are merged. Main moved on before the rest was built, so these facts replace the original ones; the design (D585–D596) is unchanged.

| Was | Now | Why |
| --- | --- | --- |
| Migration `0040_reader_language` | The next free number when the switch PR is built (`0047` today) | `0040`–`0046` were taken by later features |
| Personal deck routes (`/browse`, `/new`, …) in both route lists | Removed; `/d/$slug/to-check`, `/admin/decks`, `/admin/domains`, `/account/reopen`, `/set-password` added | The contract now lists the ids that exist |
| `/settings_/delete` English | Reader route (T031) | Spec Edge Cases: 060's Settings sections ship in both languages |
| `/saved` English | Reader route (T067) | 067 added a reading screen after this plan; a Hebrew reader would otherwise get an English page from the menu |
| T021 translates the activity log | Dropped, and `events/` leaves the reader ratchet | `EventLog` renders only on `/d/$slug/log`, which FR-010 keeps English; Hebrew there would never show |
| Some reader components had no task | T066 (cards, browse, ui leftovers), T026 and T027 extended | FR-014 cannot reach 0 without an owner for each |
| The ratchet counts text with a regular expression | T033 replaces it with a TypeScript-parser scan asserting 0 | The regex misses single words ("All") and strings in expressions |
