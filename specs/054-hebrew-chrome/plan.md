# Implementation Plan: Hebrew chrome, part 1 — the way in

**Branch**: `054-hebrew-chrome` | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md) | **Roadmap**: `PLAN.md` § first communal deck, stage 4 (`community-go-list.md` E2b part 1)

**Input**: Feature specification from `/specs/054-hebrew-chrome/spec.md`

This is the project's override of the core template. It is written for outside readers, because the repository is public.

## Summary

The plan adds one deck column, typed copy objects for each surface, and a frame (`lang`, `dir`) driven by that column.

- **Deck language** (D490, D491): `decks.language`, `'en' | 'he'`, not null, default `'en'`. A CHECK keeps personal decks `'en'`. Owners change it through the existing `PATCH /decks/{id}`. It appears on the deck DTO and in deck settings as a native `<select>`, labelled in English.
- **Copy** (D492, D493): every surface in FR-008 gets an `{ en, he }` object. Hebrew is typed as the English shape, so a missing string fails `pnpm typecheck` (FR-012). Entries are whole sentences: functions with named parameters, never joined fragments. Shared English constants (`ROLE_LABELS`, `ROLE_WELCOME`, `ANALYTICS_PROMPT`, `ANALYTICS_BANNER`) stay as they are and gain Hebrew siblings. No i18n library.
- **Language on each surface**:
  - **Public pages** (D494) take it from the deck already in hand. An English deck keeps today's content-based frame.
  - **Invite page and Join** (D495) take it from the invite preview, which gains `language`.
  - **Sign-in mail** (D496) resolves the invite token to its deck.
  - **Invite mails** (D497) use the deck row.
  - **Welcome** (D498) uses the deck DTO.
  - **Consent question** (D499) reads the deck in view from the route: `/d/$slug` → cached deck, `/join` → cached preview.
- **Event dates** (D500): the shared formatter gains a `locale` option, used only by public pages. The consent script's date follows the page language when the page says so.
- **Accountability** (D501): `decks.service.update` gains one `deck.update` decision event covering every changed field. This brings the older `isPublic` / `autoPublishShares` changes into line (constitution VIII).
- **Privacy narrowing** (D494): a Hebrew "not found" or "bad request" is shown only after a deck is known to be public. Unknown and private addresses, and every "too many requests", keep today's English answer, so the language never reveals a private deck. `spec.md` FR-005/FR-008 are amended to match (see Settle before starting).

## Starting point

- `origin/main @ e507df4` (#196, 053 first-run welcome, merged). This branch carries only 054 docs and is merged up to that commit.
- The latest migration is `0031_membership_welcome`, so this feature adds `0032_deck_language`.
- It builds on:
  - public pages and their frame from content (`text-script.ts`, D174–D181);
  - landing copy shape (D230);
  - analytics consent wall and banner (D259–D266, D281);
  - invite links (052, D466–D477, ADR-085);
  - the first-run welcome (053, D478–D489, ADR-086);
  - event time formatting (D367).
- E2a (content direction) is tracked separately. Nothing here depends on it, but the walkthrough (SC-004) is best run after it.
- Next free ids: D490 and ADR-087. Not deployed.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), React + Vite + TanStack Router/Query (web). Nothing new: `Intl` covers Hebrew dates, and typed objects cover copy (research D492).

**Storage**: PostgreSQL 17. One not-null column with a default on `decks`, plus two CHECKs (`data-model.md`).

**Testing**: Vitest (unit, integration with Testcontainers), Playwright `@full`

**E2E tier**: full. Hebrew labels don't decide whether a person can get in. Joining by link is already a `@smoke` journey, and it stays unchanged for English decks. One `@full` journey walks a Hebrew deck from invite link to welcome and opens its public page (D502).

**UI reference**:

- **Deck language setting** → the role `<select>` in `deck-admin/InviteLinkForm.tsx` (`label htmlFor` + native `select` in a `.field`). It is placed in `deck-admin/DeckSection.tsx` after the Public switch, and shown only to owners of non-personal decks (`deck.kind !== 'personal'`, the same test as the DB CHECK; not `isDefault`), with the same "Only co-owners…" note for others.
- **Hebrew surfaces** (Join, embedded sign-in form, consent dialog, welcome sheet): no new layout. Each existing component renders the same markup with `lang`/`dir` on its container, and mirrored where it uses logical properties. Physical properties found on the way (`ui/sheet/sheet.css` close button and insets, `padding-left` in touched rules) become logical. Phone and desktop screenshots, light and dark, in English and Hebrew, compared against today's English.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome (iOS where stated)

**Project Type**: pnpm monorepo — API + worker, PWA, shared packages

**Performance Goals**: no extra request on any page. Public pages and mails read the deck already loaded. The sign-in request already loads the link and its deck for new accounts, and for existing accounts it adds that one indexed lookup when an invite token is sent.

**Constraints**: web initial bundle ≤ 150 KB gzip. Only the consent prompt's Hebrew copy (a few hundred bytes) lands in the initial chunk; Join, sign-in form and welcome copy ride their existing chunks. Same origin.

**Scale/Scope**: two languages; ~110 strings across 9 surfaces (API ~60, web ~40, shared ~25 counting role and consent constants)

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Principle | How this plan complies (or "N/A") |
| --- | --- |
| I. Layered API | `PATCH /decks/{id}` parses only. `decks.service.update` enforces owner-only and refuses personal decks (`deck.kind === 'personal'`). `decks.repo.update` gains the field. Language lookups for mail and preview live in `invite-links.service` / `memberships.service`. No SQL outside repositories. |
| II. One source of truth for contracts | `deckLanguageSchema` in `@gobbit/shared` `schemas/deck.ts` (on `deckSchema`, `deckPatchSchema`), and `language` on `invitePreviewSchema`. `Language`/`frameOf` in the new `@gobbit/shared/i18n` subpath. `pnpm api:openapi`. |
| III. Invariants live in the database | Migration `0032` with the value CHECK and `personal ⇒ 'en'` CHECK, plus a hand-written down file. Round-trip in the migrations integration test. |
| IV. Private by default | The language shows only where the deck is already shown: a member's DTO, a waiting invite's preview, a public deck. Unknown and private public addresses, and every 429, answer as today (D494). Mails and the sign-in response are unchanged in shape (no enumeration). |
| V. Tests at the right tier | Unit (copy completeness via typecheck plus one shape test per copy, frames, formatter), integration (PATCH rules, migration, preview, sign-in mail language) and one `@full` journey. Traceability below. Existing English string tests pass unmodified (FR-009 evidence). |
| VI. Lean, offline-first web | Copy is static in the bundle. The consent wall reads the persisted deck/preview queries, so it works offline. No root `@gobbit/shared` import: `/i18n`, `/authz` and `/analytics` subpaths only. |
| VII. Simple, optional, deployable | No dependency, no env var. Works with analytics off: the consent copy is then unused. |
| VIII. Accountable by default | `deck.update` decision event (changed, refused) with field names and the new language. The older deck setting changes are brought into line in the same place. Surface language is derived from recorded state, not a new decision. Accountability below. |
| IX. Reuse before writing | Reuses `languageOf`/`htmlLang` (`text-script.ts`), the D230 copy shape, `ownerRequired()`, `purgeDeck`, `PageHead.lang/dir`, `Intl.DateTimeFormat` through the existing formatter, the persisted deck and preview queries, and the native `<select>` pattern. New code: one column, the `i18n` subpath (a type plus `frameOf`), copy objects, one hook. Pruned items are below. |
| X. One UI system | UI reference filled. Tokens and `ui/` primitives only; the only CSS changes are physical → logical. Screenshots per UI task (phone 412 px, desktop 1280 px, light and dark, English and Hebrew). |

**Pruned (IX)**:

- An i18n library (i18next, FormatJS): two languages and ~110 static strings; `Intl` already handles dates.
- A per-person language column or a switch: that is part 2.
- Browser `Accept-Language` handling: FR-006 forbids it.
- A `lang`/`dir` on `<html>` in the SPA: the reader around the welcome stays English (spec), so the frame sits on each surface's container.
- Translating `/s/:itemId`, the landing page, `/auth/error` and waitlist mails: out of scope by the spec and clarifications.
- A Hebrew 429 under a deck address: it would need a deck lookup on the limited path and could reveal a private deck (D494).
- An audit table for deck settings: one decision event is enough (`deck.update`). Deck rows already carry `updated_at`.
- A runtime English fallback per string: typecheck forbids a missing Hebrew string, so the fallback can't occur (D492).

## Decisions this plan pins down

| ID | Decision | ADR? |
| --- | --- | --- |
| D490 | `decks.language` `text not null default 'en'`, CHECK in (`en`, `he`), CHECK `kind <> 'personal' OR language = 'en'`; migration `0032_deck_language` | yes → ADR-087 |
| D491 | Changed through `PATCH /decks/{id}` `language`; owners only (`ownerRequired()`); `kind = 'personal'` → 409 (`PERSONAL_DECK_PROBLEM`), tested by `kind`, not `isDefault`; on every deck DTO; deck settings `<select>` (English labels) | no |
| D492 | Copy = per-surface `Record<Language, T>` with `T` the English object's type; whole-sentence entries (functions with named params); `@gobbit/shared/i18n` exports `Language`, `LANGUAGES`, `frameOf(lang)`; typecheck is the completeness check; no library | yes → ADR-087 |
| D493 | Shared English constants unchanged; Hebrew siblings via `ROLE_COPY[lang]`, `ANALYTICS_PROMPT_COPY[lang]`, `ANALYTICS_BANNER_COPY[lang]` | no |
| D494 | Public pages: `PageContext.language` from the deck; `he` forces `he`/`rtl`/`he_IL`, `en` keeps `languageOf(content)`. Hebrew 404/400 only for an unknown category or bad cursor under a deck known public; unknown/private slugs, missing cards and all 429s stay English (D174) | yes → ADR-087 |
| D495 | Invite preview gains `language` while the link waits (gone → absent → English). `renderSharePage` takes `dir`, `locale` and the open label as parameters, with English defaults, so `/s/:itemId` is unchanged. The OG title and description are the WhatsApp preview. | no |
| D496 | Sign-in mail: `findWaiting` → `{ id, language }`, called whenever a token is sent (existing accounts too); bad or stopped token → `en`; response unchanged | no |
| D497 | Invite mails use `deck.language`; Hebrew names the role with the Hebrew label; English keeps today's text exactly (raw role word) | no |
| D498 | SPA frame on the surface container or dialog (`lang`, `dir`), never `<html>`; `Sheet` takes `lang`/`dir`; physical CSS on touched surfaces → logical | no |
| D499 | `useDeckLanguage()`: `/d/$slug` → `deckQuery(slug)`, `/join` → the preview query, otherwise `en`. The consent prompt waits while that query is pending, so it never flashes English, and it reads the persisted cache offline. | no |
| D500 | `FormatOptions.locale` (default `en-GB`, cache keyed by locale). Public pages pass `he-IL` and Hebrew suffixes from copy. `page.js` formats with `data-lang` when present, otherwise as today. | no |
| D501 | `deck.update` decision event in `decks.service.update`: `updated` (changes = field names, plus `language` when it changed) or `refused` (`not_owner`, `personal_deck`) | no |
| D502 | E2E: one `@full` `hebrew-deck.spec.ts` (link → Join → sign-in mail → consent → welcome, then the public deck page); `@smoke` unchanged | no |

## Project Structure

### Documentation (this feature)

```text
specs/054-hebrew-chrome/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/deck-language.md   # PATCH, DTOs, preview
├── contracts/copy.md            # copy shape, frames, surface list
├── tasks.md                     # /speckit-tasks
└── implementation-notes.md      # /speckit-implement
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/decks.ts                         # + language
└── migrations/0032_deck_language.sql (+ down/)
packages/shared/src/
├── i18n.ts (+ test)                            # Language, LANGUAGES, frameOf  → exports "./i18n"
├── schemas/deck.ts, schemas/invite-links.ts    # language on deck, patch, preview
├── authz/labels.ts                             # + ROLE_COPY (he labels, welcome sentences)
├── analytics/privacy.ts                        # + ANALYTICS_PROMPT_COPY, ANALYTICS_BANNER_COPY
└── event-time/format.ts                        # + locale option
apps/api/src/
├── repositories/decks.repo.ts                  # patch type + language
├── lib/mappers.ts                              # toDeckDto language
├── services/decks.service.ts, decks.events.ts  # owner rule, deck.update event
├── services/invite-links.service.ts            # findWaiting/preview language
├── services/auth.service.ts                    # sign-in mail language
├── services/memberships.service.ts             # invite mail language
├── services/public-pages.service.ts            # language into PageContext; localised 404/400 after public check (category miss, cursor)
├── mail/templates.ts, mail/copy.ts             # signIn/invite per language, lang/dir on HTML
├── public/pages.ts, render-item.ts, event-summary.ts, consent-banner.ts, responses.ts, page-copy.ts
└── share/share.service.ts, share-page.ts, share-copy.ts
packages/api-client/                            # pnpm api:openapi
apps/web/
├── public/analytics/page.js                    # date in data-lang
└── src/
    ├── i18n/use-deck-language.ts (+ test)      # D499
    ├── invites/JoinScreen.tsx, join-copy.ts
    ├── ui/SignInForm.tsx, sign-in-copy.ts      # copy prop; plain sign-in unchanged
    ├── analytics/ConsentPrompt.tsx
    ├── deck-header/DeckWelcome.tsx, welcome-copy.ts
    ├── ui/sheet/Sheet.tsx, sheet.css           # lang/dir props; logical insets
    └── deck-admin/DeckSection.tsx              # language select
e2e/tests/full/hebrew-deck.spec.ts
docs/design/i18n.md                             # new area doc: rule, copy shape, surfaces, Deviations
```

**Structure Decision**: copy lives next to the surface that renders it, as `landing-copy.ts` does. The shared package holds only what two apps use (role and consent copy) and the `Language` type. No central catalogue: part 2 can add one if the reader needs it.

## Invariant → test traceability

| Invariant / rule (spec FR or D-number) | Enforced in (DB / service / route / UI) | Test (file, tier) |
| --- | --- | --- |
| FR-001/011 Hebrew deck → `lang=he dir=rtl`, `og:locale he_IL` on public pages | `pages.ts` via `frameOf` | `pages.test.ts`, unit; `public-pages.int.test.ts`, int |
| FR-002/012 every Hebrew copy has the English shape | TypeScript (`Record<Language, T>`) | `pnpm typecheck`; one `*-copy.test.ts` per copy asserting non-empty Hebrew strings with Hebrew letters, unit |
| FR-002 names keep their own direction | `<bdi>` in web, `<bdi>` in API HTML | `DeckWelcome.test.tsx`, `JoinScreen.test.tsx`, `pages.test.ts`, unit |
| FR-003 Hebrew event dates in the event's zone | `format.ts` `locale` | `format.test.ts` (he-IL cases incl. all-day ranges), unit |
| FR-004 language owner-only; personal refused; default `en` | service + DB CHECK + default | `decks.int.test.ts` (owner, co-owner, maintainer 403, default and non-default personal 409), int; `migrations.int.test.ts`, int |
| FR-005 invite page/Join follow the deck | preview `language` | `invite-links.int.test.ts`, int; `share.service.test.ts`, `JoinScreen.test.tsx`, unit |
| FR-005/007 sign-in mail from an invite in the deck's language (new and existing account) | `auth.service` | `auth.service.test.ts`, unit; `auth.int.test.ts`, int |
| FR-005/007 invite mails in the deck's language | `memberships.service` | `memberships.service.test.ts`, `templates.test.ts`, unit |
| FR-005 consent question on `/d/$slug` and `/join` follows the deck, waits for it | `useDeckLanguage` + `ConsentPrompt` | `use-deck-language.test.ts`, `ConsentPrompt.test.tsx`, unit |
| FR-005 welcome in Hebrew with Hebrew role sentence | `DeckWelcome` | `DeckWelcome.test.tsx`, unit |
| FR-006 deckless surfaces English; browser language never used | defaults to `en`; no `navigator.language` | `use-deck-language.test.ts`; `SignInForm.test.tsx` (plain), unit |
| D494 unknown/private slug and 429 answers identical to today | `responses.ts` default copy | `public-pages.service.test.ts` (byte-identical 404 for private Hebrew deck), unit |
| FR-009 English decks and deckless surfaces unchanged | defaults | existing `pages.test.ts`, `templates.test.ts`, `share-page.test.ts`, `JoinScreen.test.tsx`, `SignInForm.test.tsx`, `ConsentPrompt.test.tsx`, `DeckWelcome.test.tsx`, `format.test.ts` pass **unmodified** |
| FR-010 language change touches no content | service updates one column; `purgeDeck` | `decks.int.test.ts`, int |
| FR-013 accessibility kept | same markup, mirrored | component tests (labels, Escape) in Hebrew, unit; screenshots |
| D501 `deck.update` event | service | `decks.service.test.ts`, unit |
| SC-001 end to end | — | `hebrew-deck.spec.ts`, @full |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| An owner changes deck settings (language, name, slug, visibility, direct publishing) | `deck.update` log; the row's `updated_at` | `updated` · —; `refused` · `not_owner`, `personal_deck` | requestId, userId, deckId, role, `changes` (field names), `language` (new value, when changed) | info | instance for `isPublic` in `changes` (a deck going public or private); aggregate per day; refusal rate | none for `updated`. Investigate `refused` > 20/h (a client offering a control it shouldn't) | `decks.service.test.ts`, unit |
| Which language a surface shows | none new: derived from `decks.language` (recorded above) | — | — | — | — | — | covered by FR-005/006 tests |
| A localised 404 vs the uniform English 404 | none new: the existing uniform rule (D174) is unchanged for every "not public" reason | — | — | — | — | — | `public-pages.service.test.ts` |

**Operator controls**: none. No limit or threshold shapes anyone's experience here.

## Rollout

- **Migrations**: `0032_deck_language` adds a column with a constant default. This is metadata-only on PostgreSQL 17, so there is no table rewrite and no backfill. The down file drops the column and its CHECKs. It is safe before the new API image, because the old code ignores the column.
- **Env / config**: none; no `CHANGELOG.md` env entry.
- **API client**: yes, `pnpm api:openapi` (deck DTO, patch, preview).
- **Deploy order / flags**: the normal CI → Dokploy flow. Every existing deck is English, so nothing visible changes until an owner picks Hebrew.
- **Docs**:
  - `docs/design/i18n.md` (new area doc) with D490–D502 and its Deviations list.
  - `docs/architecture.md`: one line plus the ADR-087 index row.
  - `docs/adr.md`: ADR-087.
  - `CLAUDE.md`: a short "Language" ground rule.
  - `community-go-list.md`: tick E2b part 1 on merge.

## Risks

| Risk | Likelihood / impact | Mitigation |
| --- | --- | --- |
| Hebrew copy reads machine-like or wrongly gendered | M / H | Whole-sentence entries (D492); curator review before release (Settle); SC-004 walkthrough |
| A time range or "18:00 (Asia/Jerusalem)" reorders visually in an RTL frame | M / M | `<bdi>` around the date line on public pages; screenshots reviewed by the Hebrew reader |
| The consent wall flashes English while the deck query loads | M / M | Prompt waits on `useDeckLanguage` pending (D499); unit test |
| Public pages keep the old language up to 5 min in browsers after a change (`max-age=300`) | H / L | `purgeDeck` clears the server cache at once; SC-005 is worded "fresh visit, at most 5 minutes in a cached browser"; noted in quickstart |
| An English card inside a Hebrew deck's public page sits in an RTL frame | M / L | Content direction is E2a's (`dir="auto"` on content); the frame follows the deck by design (spec) |
| `Sheet` logical-inset change shifts an English sheet | L / M | Logical values equal physical ones in LTR; screenshots of every sheet in English |

## Settle before starting

- [ ] **Spec amendments to confirm** (made in this plan's commit; the owner may veto):
  - FR-005: a Hebrew "not found" applies only under a deck already known to be public. Unknown and private addresses keep the uniform English answer (D174).
  - FR-008: "too many requests" stays English everywhere, because the limit runs before any deck lookup. The Hebrew "not found"/"bad request" answers stay under the public deck.
  - `/auth/error` (a failed sign-in link) is deckless and stays English. A gone or expired invite has no deck in its preview, so its Join screen stays English.
- [ ] Hebrew copy written and reviewed by a curator before `/speckit-implement` closes (whole sentences per D492).
- [ ] E2a merged before the SC-004 walkthrough (not before implementation).

## Complexity Tracking

No principle is broken. One scope note: `deck.update` (D501) also records the existing `isPublic`, `autoPublishShares`, name and slug changes. Constitution VIII asks for that when the code is next changed. The change is one `decisions.record` call in the method this feature edits anyway.
