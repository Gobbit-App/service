---

description: "Task list for 054 Hebrew chrome, part 1"
---

# Tasks: Hebrew chrome, part 1 — the way in

**Input**: Design documents from `/specs/054-hebrew-chrome/`

**Prerequisites**: plan.md, spec.md, research.md (D490–D502), data-model.md, contracts/deck-language.md, contracts/copy.md, quickstart.md

**Tests**: REQUIRED (constitution V); every row of plan.md "Invariant → test traceability" has a test task below. Existing English tests must pass **unmodified** (FR-009 evidence); never edit them to make Hebrew pass. The one deliberate exception is the call expectation in `auth.service.test.ts` (D496, see T025/T038): English strings and rendering stay untouched.

**Organization**: by user story. US3 (owner setting) is first because US1 and US2 read the language it sets.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: different files, no dependencies on incomplete tasks
- **UI tasks** (`.tsx`/`.css`) end with "screenshots: phone 412 px + desktop 1280 px, light + dark, English and Hebrew, compared with <sibling>"; saved under /tmp/claude-code/spec-preview/spec-0054/

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: column, shared types and copy primitives every story uses

- [X] T001 Gate: confirm with the owner the three spec amendments in plan.md "Settle before starting" (privacy-narrowed Hebrew "not found", English "too many requests", English `/auth/error` and gone invites) and set `.specify/feature.json` to `specs/054-hebrew-chrome`; record the answer in specs/054-hebrew-chrome/implementation-notes.md. Copy tasks list every Hebrew string they add in that file for the curator review (T065)
- [X] T002 Add `language: text().notNull().default('en')` plus checks `decks_language_known` (`language IN ('en','he')`) and `decks_personal_language` (`kind <> 'personal' OR language = 'en'`) in packages/db/src/schema/decks.ts
- [X] T003 `pnpm db:generate` → packages/db/migrations/0032_deck_language.sql (+ meta) and hand-written packages/db/migrations/down/0032_deck_language.down.sql (drops both checks and the column)
- [X] T004 [P] [int] Migration round-trip (up, down, up), default `'en'` on existing rows, both CHECKs reject bad values and a personal `'he'` in packages/db/test/migrations.int.test.ts
- [X] T005 [P] New subpath `"./i18n": "./src/i18n.ts"` in packages/shared/package.json exports; packages/shared/src/i18n.ts with `LANGUAGES`, `Language`, `Frame`, `frameOf` per contracts/copy.md (en → en/ltr/en_US/en-GB; he → he/rtl/he_IL/he-IL)
- [X] T006 [P] [unit] frameOf results for both languages in packages/shared/src/i18n.test.ts
- [X] T007 [P] `deckLanguageSchema = z.enum(LANGUAGES)` on `deckSchema`, `deckDetailSchema` and strict `deckPatchSchema` (optional `language`) in packages/shared/src/schemas/deck.ts; optional `language` on `invitePreviewSchema` (present only when state is waiting) in packages/shared/src/schemas/invite-links.ts
- [X] T008 [P] [unit] Schema tests: language accepted/rejected, patch strict, preview shape in packages/shared/src/schemas/deck.test.ts and invite-links schema test
- [X] T009 [P] `ROLE_COPY: Record<Language, …>` (Hebrew role labels and whole-sentence welcome lines; English constants `ROLE_LABELS`/`ROLE_WELCOME` stay unchanged and are referenced) in packages/shared/src/authz/labels.ts
- [X] T010 [P] [unit] ROLE_COPY completeness (every role, non-empty, Hebrew letter) and English parity with existing constants in packages/shared/src/authz/labels.test.ts
- [X] T011 [P] `ANALYTICS_PROMPT_COPY` and `ANALYTICS_BANNER_COPY` (`Record<Language, …>`, English = existing constants referenced, equal-weight choices) in packages/shared/src/analytics/privacy.ts
- [X] T012 [P] [unit] Consent copy shape and Hebrew-letter check in packages/shared/src/analytics/privacy.test.ts
- [X] T013 [P] `locale` option on `FormatOptions` (default `en-GB`, formatter cache keyed by locale, Hebrew suffix text passed in by the caller) in packages/shared/src/event-time/format.ts
- [X] T014 [P] [unit] he-IL cases incl. all-day ranges and the event's time zone; existing en-GB cases untouched in packages/shared/src/event-time/format.test.ts

**Checkpoint**: column, `@gobbit/shared/i18n`, DTO schemas and shared copy exist; typecheck may fail in API mappers until US3.

---

## Phase 2: User Story 3 - An owner chooses the deck's language (Priority: P1)

**Goal**: owners set en/he in deck settings; everyone else cannot.

**Independent Test**: owner flips a shared deck en ↔ he; maintainer gets 403; personal deck gets 409; new decks are English.

### Tests for User Story 3

- [X] T015 [P] [US3] [unit] `decks.service.update` language rules: owner/co-owner ok, non-owner → `ownerRequired`, personal → `PERSONAL_DECK_PROBLEM`; `deck.update` event `updated` (changes = field names, plus `language` when changed) and `refused` (`not_owner`, `personal_deck`) in apps/api/src/services/decks.service.test.ts
- [X] T016 [P] [US3] [int] PATCH language: owner, co-owner, maintainer 403, default and non-default personal 409, invalid value 400, default `en` on create, content/search/public addresses untouched, `purgeDeck` called in apps/api/test/decks.int.test.ts
- [X] T017 [P] [US3] [unit] Deck settings language select: shown only to owners of non-personal decks (`deck.kind !== 'personal'`), "Only co-owners…" note for others, PATCH on change in apps/web/src/deck-admin/DeckSection.test.tsx

### Implementation for User Story 3

- [X] T018 [US3] `language` in repo patch type and `toDeckDto` in apps/api/src/repositories/decks.repo.ts and apps/api/src/lib/mappers.ts
- [X] T019 [US3] Owner-only + personal refusal for `language` (reuse `ownerRequired()`), `purgeDeck` after commit, and the `deck.update` decision event (D501; also covers name, slug, isPublic, autoPublishShares) in apps/api/src/services/decks.service.ts and apps/api/src/services/decks.events.ts; route passes it through in apps/api/src/routes/decks.ts
- [X] T020 [US3] `pnpm api:openapi` (regenerate @gobbit/api-client)
- [X] T021 [US3] Language `<select>` (English labels "English" / "עברית") in apps/web/src/deck-admin/DeckSection.tsx after the Public switch; copy the role select pattern from deck-admin/InviteLinkForm.tsx (`label htmlFor` + native select in a `.field`); screenshots: phone 412 px + desktop 1280 px, light + dark, compared with InviteLinkForm role select

**Checkpoint**: US3 works alone; every deck DTO carries `language`.

---

## Phase 3: User Story 1 - An invited Hebrew speaker gets in without meeting English (Priority: P1) 🎯 MVP

**Goal**: invite page, Join, sign-in screen and mail, invite mails, consent question and welcome all in Hebrew for a Hebrew deck.

**Independent Test**: Hebrew deck + invite link; brand-new person follows it to the welcome with no English label except Gobbit and chosen names (quickstart steps 2–5, 7).

### Tests for User Story 1

- [X] T022 [P] [US1] [unit] Hebrew invite-page render: `lang="he" dir="rtl"`, `og:locale he_IL`, Hebrew title/og text/open label, `<bdi>` names; English page byte-identical; `/s/:itemId` unchanged in apps/api/src/share/share.service.test.ts and share-page test
- [X] T023 [P] [US1] [int] Preview and `/s/invite` carry `language` only while waiting (gone → absent → English) in apps/api/test/invite-links.int.test.ts
- [X] T024 [P] [US1] [unit] Mail templates: sign-in and invite (address, username) in Hebrew with `lang`/`dir` on the HTML root, Hebrew role label; English text exactly as today in apps/api/src/mail/templates.test.ts
- [X] T025 [P] [US1] [unit] Sign-in mail language: `findWaiting` → `{ id, language }`, new and existing accounts, bad/stopped token → `en`, response unchanged in apps/api/src/services/auth.service.test.ts. Deliberately change the existing assertion at line ~429 (`findWaiting` not called for an existing account) to expect the call; leave every string and mail-text assertion untouched
- [X] T026 [P] [US1] [int] Sign-in mail in the invite deck's language for new and existing accounts, response identical, in apps/api/test/auth.int.test.ts
- [X] T027 [P] [US1] [unit] Invite mail uses `deck.language` in apps/api/src/services/memberships.service.test.ts
- [X] T028 [P] [US1] [unit] `useDeckLanguage`: `/d/$slug` → deck query, `/join` → preview query, else `en`; pending state; never reads `navigator.language`; offline from persisted cache in apps/web/src/i18n/use-deck-language.test.ts
- [X] T029 [P] [US1] [unit] JoinScreen in Hebrew: labels, `lang`/`dir`, `<bdi>` names, same accessible names; English cases untouched, in apps/web/src/invites/JoinScreen.test.tsx
- [X] T030 [P] [US1] [unit] SignInForm `copy` prop in Hebrew (check-your-mail, errors); plain sign-in unchanged, in apps/web/src/ui/SignInForm.test.tsx
- [X] T031 [P] [US1] [unit] ConsentPrompt in Hebrew: waits while the deck query is pending (no English flash), two equal choices, frame on the dialog, Escape/focus and tab order as in English (FR-013), in apps/web/src/analytics/ConsentPrompt.test.tsx
- [X] T032 [P] [US1] [unit] DeckWelcome in Hebrew: Hebrew role sentence, `<bdi>` names, focus handling as in English (FR-013), in apps/web/src/deck-header/DeckWelcome.test.tsx
- [X] T033 [P] [US1] [unit] Copy shape (non-empty, contains a Hebrew letter, incl. function results with sample names) in apps/api/src/share/share-copy.test.ts and apps/api/src/mail/copy.test.ts
- [X] T034 [P] [US1] [unit] Copy shape as above in apps/web/src/invites/join-copy.test.ts, apps/web/src/ui/sign-in-copy.test.ts and apps/web/src/deck-header/welcome-copy.test.ts
- [X] T035 [P] [US1] [unit] Sheet `lang`/`dir` props and logical insets; English layout unchanged in apps/web/src/ui/sheet/Sheet.test.tsx

### Implementation for User Story 1

- [X] T036 [P] [US1] apps/api/src/share/share-copy.ts (en = today's strings exactly, he whole sentences, uses `ROLE_COPY`); `renderSharePage` takes `dir`, `locale`, open label with English defaults in apps/api/src/share/share-page.ts; invite preview returns `language` (D495) in apps/api/src/services/invite-links.service.ts and apps/api/src/share/share.service.ts (list the new Hebrew strings in implementation-notes.md for the curator)
- [X] T037 [P] [US1] apps/api/src/mail/copy.ts (`signIn`, `invite` per language, English exactly as today incl. raw role word) and `lang`/`dir` on HTML root in apps/api/src/mail/templates.ts (D497) (list the new Hebrew strings in implementation-notes.md for the curator)
- [X] T038 [US1] Sign-in mail language: `findWaiting` → `{ id, language }` called whenever an invite token is sent, in apps/api/src/services/invite-links.service.ts and apps/api/src/services/auth.service.ts (D496; request/answer shape unchanged, no enumeration)
- [X] T039 [US1] Invite mails use `deck.language` in apps/api/src/services/memberships.service.ts
- [X] T040 [US1] `pnpm api:openapi` if the preview schema output changed
- [X] T041 [P] [US1] apps/web/src/i18n/use-deck-language.ts (D499) with `/i18n` subpath import only
- [X] T042 [US1] `lang`/`dir` props on apps/web/src/ui/sheet/Sheet.tsx and physical → logical insets and close button in sheet.css (made before any Hebrew sheet or dialog uses it, so T043–T046 depend on it); screenshots of every existing sheet in English (no shift): phone 412 px + desktop 1280 px, light + dark, compared with today's English sheets
- [X] T043 [P] [US1] apps/web/src/invites/join-copy.ts and JoinScreen.tsx: frame (`lang`/`dir`) on the screen container, language from preview, `<bdi>` names, physical CSS → logical in touched rules; screenshots: phone 412 px + desktop 1280 px, light + dark, English and Hebrew, compared with today's English Join (list the new Hebrew strings in implementation-notes.md for the curator)
- [X] T044 [P] [US1] apps/web/src/ui/sign-in-copy.ts and `copy` prop on apps/web/src/ui/SignInForm.tsx (default `en`; plain /sign-in unchanged); Join passes the deck's copy; screenshots as above, compared with plain sign-in (list the new Hebrew strings in implementation-notes.md for the curator)
- [X] T045 [P] [US1] apps/web/src/analytics/ConsentPrompt.tsx: language from `useDeckLanguage()`, waits while pending, frame on the dialog; screenshots as above, compared with today's English prompt
- [X] T046 [P] [US1] apps/web/src/deck-header/welcome-copy.ts and DeckWelcome.tsx (frame on the sheet, `ROLE_COPY` sentence, `<bdi>` names); screenshots as above of the Hebrew welcome, compared with the English welcome (list the new Hebrew strings in implementation-notes.md for the curator)
- [X] T047 [US1] [e2e:full] e2e/tests/full/hebrew-deck.spec.ts — owner sets Hebrew, makes a link, fresh user opens it → Join → sign-in mail → consent → welcome, all Hebrew; then the public deck page (D502); `@smoke` unchanged

**Checkpoint**: US1 end to end; English decks and the plain sign-in unchanged.

---

## Phase 4: User Story 2 - A stranger reads a Hebrew deck's public pages in Hebrew (Priority: P2)

**Goal**: public deck, category and card pages, event dates, consent banner and localized 404/400 in Hebrew for a public Hebrew deck.

**Independent Test**: quickstart step 6 and 7.

### Tests for User Story 2

- [X] T048 [P] [US2] [unit] Frame `lang="he" dir="rtl"`/`he_IL` for Hebrew, `languageOf(content)` kept for English, labels and `<bdi>` names in apps/api/src/public/pages.test.ts
- [X] T049 [P] [US2] [unit] Hebrew item lines, event date line (he-IL, event time zone) and banner with `data-lang` (Hebrew only) in apps/api/src/public/render-item.test.ts, event-summary.test.ts and consent-banner.test.ts
- [X] T050 [P] [US2] [unit] `page.js` formats the date with `data-lang` when present and exactly as today when absent, in apps/web/public/analytics/page.test.ts (add the file beside page.js, matching how the web tests load it)
- [X] T051 [P] [US2] [unit] Hebrew 404/400 only for unknown category or bad cursor under a known-public deck; unknown/private slug (byte-identical 404 for a private Hebrew deck), missing/non-public card and every 429 stay English in apps/api/src/services/public-pages.service.test.ts
- [X] T052 [P] [US2] [int] Public pages of a Hebrew deck over HTTP: frame, labels, dates, localized 404, English deck unchanged in apps/api/test/public-pages.int.test.ts
- [X] T053 [P] [US2] [unit] apps/api/src/public/page-copy.test.ts copy shape (non-empty, Hebrew letter)

### Implementation for User Story 2

- [X] T054 [US2] apps/api/src/public/page-copy.ts (page, item and event sections; English = today's strings exactly) and `PageContext.language` from the deck row in apps/api/src/services/public-pages.service.ts (D494) (list the new Hebrew strings in implementation-notes.md for the curator)
- [X] T055 [US2] Use `frameOf` and copy in apps/api/src/public/pages.ts, render-item.ts, event-summary.ts, consent-banner.ts and responses.ts; localized 404/400 only after the deck is known public; dates via `format` `locale`/he-IL (D500)
- [X] T056 [US2] `data-lang` read for the date format in apps/web/public/analytics/page.js (unchanged when absent); keep `pnpm budget` green

**Checkpoint**: all three stories independent and working.

---

## Phase 5: Close-out

- [X] T057 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int && pnpm budget`
- [X] T058 e2e at the plan's tier: `pnpm test:e2e --grep @full` for hebrew-deck.spec.ts; `@smoke` still green
- [X] T059 [P] docs/design/i18n.md (new area doc: rule, copy shape, surfaces, Deviations from implementation-notes.md)
- [X] T060 [P] docs/adr.md ADR-087 (D490, D491, D494) and one index row plus one line in docs/architecture.md (keep < 250 lines)
- [X] T061 [P] CLAUDE.md short "Language" ground rule
- [X] T062 [P] PLAN.md link under its phase; community-go-list.md tick E2b part 1 on merge; specs/README.md reservations D490–D502 already listed (verify)
- [ ] T063 Hebrew-reader walkthrough (SC-004): a Hebrew speaker follows quickstart steps 2–6 on the running app (best after E2a is merged), notes any line in the wrong direction or order, and the findings are fixed or logged in implementation-notes.md; also check keyboard order and focus on each Hebrew surface (FR-013)
- [ ] T064 Run quickstart.md walkthrough
- [ ] T065 `/speckit-converge` until Converged; Hebrew copy reviewed by a curator before release (plan "Settle before starting")

---

## Dependencies & Execution Order

- Foundational (T002–T014) blocks everything; T002→T003→T004; T005 before T006, T009, T011.
- US3 (T015–T021) next; US1 and US2 need `language` on the deck DTO (T018) but not each other, so they may run in parallel after US3.
- Within a story: tests first and failing, then repo → service → route → `api:openapi` → web.
- The Sheet task (T042) precedes every Hebrew sheet or dialog task (T043–T046).
- Close-out after all stories.

## Parallel example (US1)

T022–T035 together (different test files), then T036, T037, T041 together; T042, then T043–T046 together; T038→T039 sequential (shared services).

## Implementation Strategy

MVP = Foundational + US3 + US1 (Hebrew way in for invited people, stage 4). US2 (public pages) ships after, needed from stage 5.

## Notes

- Log decisions and deviations in specs/054-hebrew-chrome/implementation-notes.md.
- English output must stay byte-identical; English test files are not edited except to add Hebrew cases.
