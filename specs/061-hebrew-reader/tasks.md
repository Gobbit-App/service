---
description: "Tasks for 061-hebrew-reader"
---

# Tasks: Hebrew chrome, part 2 — the rest of the reader

**Input**: Design documents from `/specs/061-hebrew-reader/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**Amended**: 2026-12-29, see [plan.md § Amendment](plan.md#amendment-2026-12-29): T021, T026, T027, T031, T033 and T044 changed, T066 (PR 4), T067 (PR 4) and T068 (PR 5) added.

**Organization**: Shipped as the plan's slices (D595): **PR A** foundation, **PRs 1–5** copy (behaviour-neutral, the reader language is pinned to `en`), **PR 6** the switch. US1 (read in Hebrew) is mostly copy and direction; US2 (choose the language) is the column, API, doors and Settings. Both are P1 and ship together (spec Slicing), so the switch PR carries the last tasks of both.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 / US2
- **[Tier]**: `[unit]`, `[int]`, `[e2e:full]` (E2E tier: full, D596)
- **UI tasks** name their sibling and end with the screenshot clause (constitution X). In PRs 1–5 the language is pinned to `en`, so the English screenshots must match the same screen before the change, and the Hebrew screenshots come from the running app with a local override of `useReaderLanguage` returning `'he'` (never committed; jsdom renders no CSS, so a test render is not a screenshot). Real Hebrew screenshots of every reader screen are T064.

## Copy rules (every copy task)

- Each surface gets one `<surface>-copy.ts` beside it: `export const X_COPY: Record<Language, XCopy>` with `XCopy` taken from the English object (`typeof en`), the D492 shape; existing English-only modules (`items/empty-copy.ts`, `events/event-copy.ts`, `search/ask-copy.ts`, `lib/access-copy.ts`) become keyed the same way if they are not already.
- `en` entries are today's literals moved **verbatim** (FR-011); existing component tests must pass unchanged.
- Components read `X_COPY[useFrameLanguage()]` (from `apps/web/src/i18n/reader-frame.ts`, T003). Sentences are whole entries; names people chose stay inside `<bdi>`.
- Dates: format with the browser's locale, never the frame (D591): leave `toLocale…()` calls without a locale as they are; where a locale must be passed, pass `Intl.DateTimeFormat().resolvedOptions().locale`. Only the words around a date come from copy.
- Physical CSS in the rules used by the components the task changes becomes logical (`margin-inline-start`, `inset-inline-end`, `text-align: start`, …); other rules in the same stylesheet are left alone.
- Each new copy module gets `<surface>-copy.test.ts` [unit]: every Hebrew string is non-empty and contains a Hebrew letter (054's check, FR-013).
- Each PR lowers the `reader-copy.test.ts` baseline (T002) to the new count; never raise it.
- Each PR appends its Hebrew strings to the curator list in `specs/061-hebrew-reader/implementation-notes.md` (a table: file, key, English, Hebrew) for the curator batch review.
- Gendered forms follow 054's choices in `docs/design/i18n.md` (plural or slash forms).

---

## Phase 1: Foundation (PR A, blocks every later phase)

**Purpose**: the frame hook every copy module reads, the route classification, and the ratchet. No visible change.

- [X] T001 [P] [unit] Write `apps/web/src/i18n/reader-frame.test.ts` first (failing): every route id in `apps/web/src/routeTree.gen.ts` is in exactly one of `READER_ROUTES` / `ENGLISH_ROUTES`, with the exact ids listed in contracts/reader-frame.md (including the personal deck's top-level `/browse`, `/new`, … and the generated `/settings_/profile`, `/i/$itemId_/edit`); no match (not found) → reader language. Mock `useReaderLanguage` to `'he'` for the reader cases (contracts/reader-frame.md)
- [X] T002 [P] [unit] Copy ratchet `apps/web/src/reader-copy.test.ts`, styled after `apps/web/src/ui-system.test.ts`: scan non-test `.ts`/`.tsx` under `app/ ui/ lib/ api/ browse/ cards/ items/ events/ event-cards/ reminders/ surveys/ search/ notifications/ decks/ deck-header/ settings/ profile/` and the reader route files of T003's list (excluding files that belong only to English-frame routes, e.g. `editor/`, `share/`, `shares/`, `review/`, `import/`, `deck-admin/`, `admin/`, and the sign-in form) for JSX text containing Latin letters, literal `aria-label` / `label` / `placeholder` / `title` / `alt` props containing Latin letters, and (in `.ts` files) sentence literals: strings with Latin letters and a space (e.g. in `deck-menu-actions.ts`, `OFFLINE_REASON`, `problem-messages.ts`), so keys and identifiers like `'gobbit:reader-language'` never count; ignore `Gobbit` and `*-copy.ts` `en` entries. Baseline per folder = today's count; the test fails when a count rises; a comment says the baselines only go down and end at 0 (D590, FR-014)
- [X] T003 Create `apps/web/src/i18n/reader-frame.ts`: `READER_ROUTES`, `ENGLISH_ROUTES` (exact ids copied from `routeTree.gen.ts`) and `useFrameLanguage(): Language` (deepest match from `useMatches()`; reader → `useReaderLanguage()`, English → `'en'`, no match → `useReaderLanguage()`), so T001 passes (D588)
- [X] T004 Create `apps/web/src/i18n/reader-language.ts` with `useReaderLanguage(): Language` returning `'en'` and the comment `shortcut: pinned to 'en' until the switch PR (T051), so copy PRs are behaviour-neutral (D595)`
- [X] T005 Create `specs/061-hebrew-reader/implementation-notes.md` with the curator string table header and a "Deviations" heading

**Checkpoint**: every later copy task can read `useFrameLanguage()`; the app is unchanged.

---

## Phase 2: User Story 1 — copy (PRs 1–5, language pinned to `en`) (Priority: P1) 🎯 MVP part 1

**Goal**: every string on the reading screens and Settings comes from keyed copy with Hebrew, dates follow the browser's locale and problems are worded by the web, with English byte-for-byte unchanged.

**Independent test (per PR)**: existing component tests pass unchanged; the new `*-copy.test.ts` pass; with `useFrameLanguage` mocked to `'he'`, the touched components' tests render Hebrew text and accessible names; `reader-copy.test.ts` baseline lowered; `pnpm budget` passes.

### PR 1 — app shell, ui primitives, problem messages, dates, root

- [X] T006 [P] [US1] [unit] `apps/web/src/lib/card-age.test.ts`: `cardAge` returns `{ kind: 'added' | 'edited', … }` instead of a sentence; the English sentence built from copy equals today's text (D591)
- [X] T007 [P] [US1] [unit] `apps/web/src/lib/relative-time.test.ts`: with no locale argument, `relativeTime` uses the browser's locale (stub `Intl.DateTimeFormat().resolvedOptions().locale` to `he-IL` → Hebrew words, to `en-US` → today's English words) (D591)
- [X] T008 [P] [US1] [unit] `apps/web/src/api/problem-messages.test.ts`: every problem type / status has Hebrew copy; in the Hebrew frame the server `detail` / `title` never shows (a generic per-surface sentence instead); English output unchanged (D592)
- [X] T009 [US1] `apps/web/src/lib/card-age.ts` returns the kind; `apps/web/src/browse/sections/CardSource.tsx` uses the kind instead of `label.startsWith('Edited')` and builds the sentence from copy; `apps/web/src/lib/relative-time.ts` defaults to the browser's locale instead of `'en'` (D591)
- [X] T010 [US1] `apps/web/src/api/problem-messages.ts` maps problem type / status to `PROBLEM_COPY[language]`; `apps/web/src/api/api-error.ts` uses it so server `detail` shows only in the English frame (D592)
- [X] T011 [US1] Shared primitives use the frame language (D590): `apps/web/src/ui/StatusViews.tsx` (EmptyState, OfflineBanner, error views), `apps/web/src/ui/MoreMenu.tsx`, `apps/web/src/ui/FavoriteButton.tsx`, `apps/web/src/ui/ShareButton.tsx`, `apps/web/src/ui/UndoToast.tsx` (ToastHost), `apps/web/src/cards/CardActionBar.tsx` (`OFFLINE_REASON`), `apps/web/src/app/ServiceWorkerUpdate.tsx`, with copy in `apps/web/src/ui/ui-copy.ts` (+ `ui-copy.test.ts`); sibling: the same components today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T012 [US1] App shell: `apps/web/src/app/AppHeader.tsx`, `apps/web/src/app/BottomBar.tsx`, the labels in `apps/web/src/app/deck-menu-actions.ts`, `create-actions.ts` and `list-tools.ts`, and the "Page not found" / "Go home" in `apps/web/src/routes/__root.tsx`, with copy in `apps/web/src/app/app-copy.ts` (+ `app-copy.test.ts`); sibling: the same screens today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T013 [US1] Lower the `reader-copy.test.ts` baselines for `app/ ui/ lib/ api/`; add the PR 1 strings to the curator table in implementation-notes.md

### PR 2 — browse, cards, items

- [X] T014 [P] [US1] Browse copy: `apps/web/src/browse/{TopBar,BrowseStack,BrowseDock,FullView,FirstRunHint,BrowseCards,EndPage,CategoryTrack}.tsx` and `apps/web/src/browse/sections/{CardSource,CardDetails}.tsx` with copy in `apps/web/src/browse/browse-copy.ts` (+ test); dates keep the browser's locale; sibling: the same screens today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T015 [P] [US1] Card copy: `apps/web/src/cards/{EntityChips,ImageCard,Card,EditLink,CardBar,TableCard,CardBody,LinkCard,EventCard,LinkHealthBadge}.tsx` and `apps/web/src/cards/media/{PageViewer,GalleryCard,MediaFacade}.tsx` with copy in `apps/web/src/cards/card-copy.ts` (+ test); `Card.tsx` and `LinkHealthBadge.tsx` keep the browser's locale for dates, only the words around them move to copy (D591); sibling: the same cards today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same cards before the change
- [X] T016 [P] [US1] Item list copy: `apps/web/src/items/{BrowseButton,DeletedSection,ItemList,PersonalDeckEmpty}.tsx`; key `apps/web/src/items/empty-copy.ts` by language (+ `empty-copy.test.ts`); sibling: the same screens today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T017 [US1] Lower the baselines for `browse/ cards/ items/`; add the PR 2 strings to the curator table

### PR 3 — events, reminders, surveys (reader)

- [X] T018 [P] [US1] [unit] `packages/shared/src/event-time/format.test.ts`: `formatEventStatus` takes its words ("Ended", "Happening now", "Today", "Tomorrow", "In N days") from `options.labels` (D500 pattern); English default unchanged; Hebrew labels give Hebrew words around a date formatted in the given locale
- [X] T019 [US1] `packages/shared/src/event-time/format.ts`: status words via `options.labels` with today's English as the default, so T018 passes
- [X] T020 [P] [US1] [unit] `apps/web/src/reminders/reminder-status.test.ts`: dates use the browser's locale (no hard-coded `en-GB`; stubbed `en-US` and `he-IL` cases), the words come from copy (D591)
- [X] T021 [US1] Event reader copy: `apps/web/src/event-cards/event-card-copy.ts` (+ test), used in `apps/web/src/cards/EventCard.tsx` and the reader strings in `apps/web/src/event-cards/{use-event-mute-toggle,add-to-calendar}.ts`; the activity log (`events/`) stays English (FR-010) and leaves the reader ratchet; passing `labels` and the browser's locale (`Intl.DateTimeFormat().resolvedOptions().locale`) to `formatEventWhen` / `formatEventStatus`; sibling: the same views today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same views before the change
- [X] T022 [US1] Reminder reader copy: `apps/web/src/reminders/reminder-status.ts` uses the browser's locale; `apps/web/src/reminders/DismissDialog.tsx` and `apps/web/src/reminders/use-dismiss.ts` (problem wording via `problem-messages`, D592) with copy in `apps/web/src/reminders/reminder-copy.ts` (+ test); sibling: the dialog today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the dialog before the change
- [X] T023 [US1] Survey reader copy: `apps/web/src/surveys/{SurveyCard,RevealDialog}.tsx` and `apps/web/src/surveys/use-survey-response.ts` (problem wording via `problem-messages`, D592; `SurveyCard` keeps the browser's locale) with copy in `apps/web/src/surveys/survey-copy.ts` (+ test); the survey editor stays English (FR-010); sibling: the survey card today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the card before the change
- [X] T024 [US1] Lower the baselines for `event-cards/ reminders/ surveys/`; correct the "Events and reminders still show `en-GB`" sentence in `docs/design/i18n.md`; add the PR 3 strings to the curator table

### PR 4 — search, Ask, notifications, deck list, deck header and menus

- [X] T025 [P] [US1] Search and Ask copy: `apps/web/src/search/{SearchResults,AskView,RecentSearches,ModeToggle}.tsx`, `apps/web/src/routes/d.$slug.search.tsx`; key `apps/web/src/search/ask-copy.ts` (+ test) and add `apps/web/src/search/search-copy.ts` (+ test); the answer's words stay the model's; sibling: the same screens today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T026 [P] [US1] Notifications copy: `apps/web/src/notifications/{ComingUp,NotificationsScreen,NotificationsBell,ReportsFixed}.tsx`, `apps/web/src/notifications/pending-entry.ts`, the pending label in `apps/web/src/api/pending.ts` (`ComingUp` passes `labels` and the browser's locale to `formatEventStatus`, as T021), `apps/web/src/routes/notifications.tsx` with copy in `apps/web/src/notifications/notifications-copy.ts` (+ test); sibling: the same screens today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T027 [P] [US1] Deck list, deck header and menus: `apps/web/src/routes/index.tsx`, `apps/web/src/routes/d.$slug.tsx`, `apps/web/src/routes/i.$itemId.tsx` (incl. its "More from {deck}" link), `apps/web/src/deck-header/{DeckHeader,SearchSheet}.tsx`, `apps/web/src/decks/NewDeckForm.tsx`, `apps/web/src/lib/access-copy.ts` (keyed, + test; its English-route callers stay English), `apps/web/src/ui/{deck-views,deck-views-copy}.ts` and `apps/web/src/deck-header/switcher-actions.ts` (view labels by language) with copy in `apps/web/src/deck-header/deck-header-copy.ts` (+ test); 054's welcome and own-deck note keep their deck frame; sibling: the same screens today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T066 [P] [US1] Leftover reader strings with no owner: `apps/web/src/ui/Avatar.tsx`, `apps/web/src/browse/{CategoryBanner,CategoryList}.tsx`, `apps/web/src/browse/detect/Detected.tsx`, `apps/web/src/cards/{CardClamp,CardSourceLink,CoverBar,CreatorAvatar}.tsx`, `apps/web/src/cards/media/{AudioPlayer,VideoPlayer,MediaUnavailable}.tsx`, and the English link status inside the Hebrew `stillFlagged` (`apps/web/src/cards/LinkHealthBadge.tsx`, `apps/web/src/items/use-link-check-run.ts`), with copy in the existing `ui-copy.ts`, `browse-copy.ts`, `card-copy.ts` and `items-copy.ts`; the character counter `apps/web/src/editor/fields/LimitMeter.tsx` where a reader sees it (survey "Other", profile; the editor stays English); delete `cardAgeLabel` from `apps/web/src/lib/card-age.ts` if nothing but its test calls it; sibling: the same views today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same views before the change
- [X] T067 [P] [US1] Saved screen copy (067, added after this plan): `apps/web/src/saved/{SavedScreen.tsx,saved-search.ts}`, `apps/web/src/routes/saved.tsx` with copy in `apps/web/src/saved/saved-copy.ts` (+ test); in the same commit move `/saved` to the Reader list in `apps/web/src/i18n/reader-frame.ts` and add `saved/` and the route to `reader-copy.test.ts` at their real count; sibling: the same screen today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screen before the change
- [X] T028 [US1] Lower the baselines for `search/ notifications/ decks/ deck-header/` and the reader route files; add the PR 4 strings to the curator table

### PR 5 — settings, profile, analytics privacy

- [X] T029 [P] [US1] [unit] `packages/shared/src/analytics/privacy.test.ts`: `ANALYTICS_SETTINGS_COPY` is a `Record<Language, …>` whose `en` equals today's `ANALYTICS_SETTINGS`, Hebrew complete (D493 pattern)
- [X] T030 [US1] `packages/shared/src/analytics/privacy.ts`: add `ANALYTICS_SETTINGS_COPY` (keep `ANALYTICS_SETTINGS` as its `en` if other callers use it); `apps/web/src/analytics/ConsentPrompt.tsx` is unchanged (054 deck frame)
- [X] T031 [US1] Settings copy: `apps/web/src/settings/{SettingsScreen,TokenList,SendInSection,TokenSecret,NewTokenForm,CopyButton,TokensSection,NotificationsSection,AppearanceSection,PrivacySection,DeleteAccountPage}.tsx`, `apps/web/src/settings/export.ts`, `apps/web/src/routes/settings_.delete.tsx` (moved to the Reader list in the same commit), `apps/web/src/settings/ingest-token-view.ts` (words only; the date keeps the browser's locale), `apps/web/src/routes/settings.tsx` with copy in `apps/web/src/settings/settings-copy.ts` (+ test); `PrivacySection` reads `ANALYTICS_SETTINGS_COPY`, its date keeps the browser's locale; sibling: the same screens today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screens before the change
- [X] T032 [P] [US1] Profile copy: `apps/web/src/profile/{ProfilePage,PhotoField,AvatarCropper,ProfileForm}.tsx`, `apps/web/src/routes/settings_.profile.tsx` with copy in `apps/web/src/profile/profile-copy.ts` (+ test); username and validation messages worded by the web (D592); sibling: the same screen today; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the same screen before the change
- [X] T033 [US1] Lower the baselines for `settings/ profile/` to the final state; every reader folder in `reader-copy.test.ts` is now clean, so replace the regular expression with a TypeScript-parser scan (JSX text, spoken attributes, and strings with a word in them, single words included) that asserts 0, with a short allow list for strings nobody reads such as log messages (FR-014); add the PR 5 strings to the curator table
- [X] T068 [US1] Found by T033's scan, no owner until then (FR-008 bottom bar and app menus, SC-001): the About sheet `apps/web/src/about/{AboutSheet.tsx,about-info.ts}` with copy in `apps/web/src/about/about-copy.ts` (+ test), and the Review button's name `apps/web/src/review/ReviewPill.tsx` in `app/app-copy.ts`; both join `reader-copy.test.ts`; screenshots as in T032

**Checkpoint**: every reading screen and Settings has Hebrew copy; English unchanged; the language is still pinned to `en`.

---

## Phase 3: The switch (PR 6) — User Story 2 then the rest of User Story 1 (Priority: P1)

**Goal**: a person has a reader language, gets Hebrew on joining a Hebrew deck by invite, changes it in Settings, and every reader screen follows it in the right direction.

**Independent test**: quickstart.md, the automated block and the manual walkthrough.

### Tests for the switch (write first, failing)

- [ ] T034 [P] [US2] [int] `packages/db/test/users.reader-language.int.test.ts`: `users.reader_language` accepts `NULL`, `'en'`, `'he'`; the CHECK `users_reader_language_known` rejects `'fr'`; the migration round-trip (up, down, up) leaves no column behind on down (data-model.md)
- [ ] T035 [P] [US2] [int] `apps/api/test/me.int.test.ts`: `GET /me` returns `readerLanguage: 'en'` when the column is null; `PUT /me/reader-language {language:'he'}` → `200 {language:'he'}`, then `GET /me` with a second session of the same user returns `'he'`; repeating the PUT returns the same answer; `{language:'fr'}` and an extra key → 400; no session → 401 (contracts/me-reader-language.md, FR-004, FR-006)
- [ ] T036 [P] [US2] [int] `apps/api/test/reader-language-adopt.int.test.ts`, one case per door: membership invite (`inviteUser`), deck invite to a new address (`deckInviteUser`), waitlist invite with a ride-along deck (`waitlistUser`), invite link signed out (`inviteLinkUser`), invite link via Join (`invite-links.service.accept`): a never-set person joining a Hebrew deck ends with `'he'`; a person who chose `'en'` keeps `'en'`; joining an English deck leaves null; Google sign-in carrying an invite link goes through `inviteLinkUser` and adopts `'he'` like the `link_invite` door; plain sign-in and Google sign-in without an invite never set it; a sign-in that fails after adoption (transaction rolled back) leaves the column null and records no `users.reader_language_adopted`; changing the deck's language to `he` afterwards does not change an existing member (FR-006, FR-012)
- [ ] T037 [P] [US2] [unit] `apps/api/src/services/users.service.test.ts`: `setReaderLanguage` records `me.reader_language` `changed` · `own_choice` or `unchanged`; `adoptInviteLanguage` returns `'set'` or `'kept'` and records nothing; `recordLanguageAdopted` records `users.reader_language_adopted` `set` · the door (`membership_invite`, `deck_invite`, `waitlist_invite`, `link_invite`) or `kept` · `already_set`; fields are ids only (Accountability)
- [ ] T038 [P] [US2] [unit] `apps/web/src/i18n/reader-language.test.ts`: `useReaderLanguage` returns `me.readerLanguage`, else the device value `localStorage['gobbit:reader-language']` (`{ userId, language, pending }`), else `'en'`, synchronously on the first render with no network; `useSetReaderLanguage` writes the `me` cache and the device value with `pending: true` at once, clears `pending` on success, keeps it on failure; when `me` arrives a pending value with the same `userId` is re-sent, a value with another `userId` is dropped without a request, otherwise the server value is stored; `useReaderLanguageReady` is false only while neither `me` nor the device value holds a language and the `me` request is still pending, and a failed `me` gives ready with `'en'` (D589, FR-007, SC-004)
- [ ] T039 [P] [US2] [unit] `apps/web/src/api/session.test.ts`: `signOut` removes `gobbit:reader-language` with the other local data
- [ ] T040 [P] [US2] [unit] `apps/web/src/settings/LanguageSection.test.tsx`: a radio group named by copy with "English" (`lang="en"`) and "עברית" (`lang="he"`); the checked option follows `useReaderLanguage`; choosing one calls the save, and the frame language changes before the PUT resolves (D594, US2-1, SC-005)
- [ ] T041 [P] [US1] [unit] `apps/web/src/browse/browse-keys.test.ts` and a new `apps/web/src/browse/use-end-pull.test.ts`: with `direction: rtl`, ArrowRight is previous and ArrowLeft is next, a right swipe is next, and negative RTL `scrollLeft` is handled as an absolute offset; LTR unchanged (D593, US1-7)
- [ ] T042 [P] [US1] [unit] new `apps/web/src/routes/-__root.test.tsx` (the `-*.test.tsx` route test convention): `.app` gets `lang`/`dir` from `frameOf(useFrameLanguage())`; `<html lang>` untouched; a Hebrew reader on an English deck's `/join` still sees 054's deck frame; a Hebrew reader shown an English deck's welcome gets `lang="en"` `dir="ltr"` on the welcome; reader routes render `LoadingState` while `useReaderLanguageReady` is false (FR-005, SC-004)
- [ ] T043 [US1] [e2e:full] `e2e/tests/full/hebrew-reader.spec.ts` (D596): an owner makes a deck, sets its language to Hebrew and creates an invite link; a fresh person joins through it and reads the deck home, a card and a search in Hebrew (`.app` has `lang="he"` and `dir="rtl"`, controls found by Hebrew accessible names; no `.app[dir="ltr"]` is seen between the welcome and the deck home), and opens their personal deck, still Hebrew; Browse's next-category key follows RTL; a dialog opened from the card menu keeps focus inside and returns it on close; the editor opened from there is English (`dir="ltr"`), and going back returns the deck to `dir="rtl"`; in Settings they switch to English and the frame becomes English, left to right. Negative: an English member of the same deck reads it in English

### Implementation for User Story 2 (the reader language)

- [ ] T044 [US2] `packages/db/src/schema/users.ts`: `readerLanguage` text column, nullable, with the CHECK `reader_language IN ('en','he')` named `users_reader_language_known` ("Null = never set, read as `en`", D585); `pnpm db:generate` → `packages/db/migrations/<next>_reader_language.sql` (the next free number when the switch PR is built (`0047` on 2026-12-29)) and a hand-written `packages/db/migrations/down/<next>_reader_language.down.sql` dropping the constraint and the column; no backfill
- [ ] T045 [P] [US2] `packages/shared/src/schemas/reader-language.ts`: `readerLanguageSchema` `{ language: 'en' | 'he' }` (from `LANGUAGES`) and `setReaderLanguageSchema` (strict); `packages/shared/src/schemas/auth.ts`: `meSchema.readerLanguage` `'en' | 'he'`; export like the analytics-consent schemas
- [ ] T046 [US2] `apps/api/src/repositories/users.repo.ts`: `setReaderLanguage(userId, language)` returning whether it changed; `adoptIfUnset(userId)` running `UPDATE users SET reader_language = 'he' WHERE id = $user AND reader_language IS NULL` and returning whether a row changed; the `me` read selects the column; `apps/api/src/repositories/invite-links.repo.ts` `accept` adds `language` to the returned `deck` (D587)
- [ ] T047 [US2] `apps/api/src/services/users.service.ts`: `setReaderLanguage` (records `me.reader_language`), `adoptInviteLanguage(r, userId)` returning `'set' | 'kept'`, and `recordLanguageAdopted(outcome, { userId, deckId, door, requestId })` via `decisions.record` (T037)
- [ ] T048 [US2] `apps/api/src/routes/me.ts`: `GET /me` returns `readerLanguage` (`?? 'en'`); `PUT /me/reader-language` copying the `PUT /me/analytics-consent` route (`AUTH_SECURITY`, body `setReaderLanguageSchema`, 200 `readerLanguageSchema`, 400/401 problems)
- [ ] T049 [US2] Inside each door's transaction, right after the membership is accepted and only when the deck it holds has `language === 'he'`, call `adoptInviteLanguage` and return the outcome with the door's result (like `join`): `apps/api/src/services/auth.service.ts` `inviteUser` (`membership_invite`), `deckInviteUser` (`deck_invite`), `waitlistUser` only when the ride-along deck was accepted (`waitlist_invite`), `inviteLinkUser` (`link_invite`); `apps/api/src/services/invite-links.service.ts` `accept` (`link_invite`, inside its `deps.transaction`). Record with `recordLanguageAdopted` after commit, next to the existing after-commit records: the magic-link callback, `finishGoogle`, and `invite-links.service.accept` after its transaction; so T036 passes
- [ ] T050 [US2] `pnpm api:openapi` (regenerate `@gobbit/api-client`)
- [ ] T051 [US2] `apps/web/src/i18n/reader-language.ts`: replace the T004 pin with the real `useReaderLanguage` / `useSetReaderLanguage` (contract: contracts/reader-frame.md; the mutation copies `apps/web/src/api/analytics-consent.ts`'s cache write, plus the device value and the pending re-send) and `useReaderLanguageReady`; remove the `shortcut:` comment
- [ ] T052 [US2] `apps/web/src/api/session.ts`: `signOut` removes `gobbit:reader-language`
- [ ] T053 [US2] `apps/web/src/settings/LanguageSection.tsx` before Appearance in `apps/web/src/settings/SettingsScreen.tsx`: one `.segmented` radio group inside `SettingsSection`, options "English" and "עברית" each in its own `lang`, note copy saying it is saved for the person on every device, all words from `settings-copy.ts` (both languages); sibling: AppearanceSection's Theme fieldset; screenshots: phone 412 px + desktop 1280 px, light + dark, in English and Hebrew, compared with AppearanceSection

### Implementation for User Story 1 (the frame and direction)

- [ ] T054 [US1] `apps/web/src/routes/__root.tsx`: `<div className="app" lang={frame.lang} dir={frame.dir}>` with `frame = frameOf(useFrameLanguage())`; `<html lang="en">` stays (D498); on a reader route, render `LoadingState` instead of the outlet while `useReaderLanguageReady()` is false (first sign-in on a new device, SC-004); 054's Join, consent wall, welcome and own-deck note keep their own deck frame inside, and `apps/web/src/deck-header/DeckWelcome.tsx` now sets `lang` / `dir` from `frameOf(deck.language)` for English decks too (it leaves them unset today, which would inherit RTL), so T042 passes
- [ ] T055 [US1] Browse direction (D593): `apps/web/src/browse/CategoryTrack.tsx` drops the forced `dir="ltr"` and the render-time `document.documentElement.dir` read; `apps/web/src/browse/browse-keys.ts`, `use-end-pull.ts`, `motion.ts` and `use-category-track.ts` read `getComputedStyle(track).direction` once and use absolute scroll offsets, so T041 passes; sibling: Browse today in English; screenshots: phone 412 px + desktop 1280 px, light + dark, in English and Hebrew, compared with Browse before the change
- [ ] T056 [US1] Check direction-bearing icons on the reader screens: `back` / `forward` mirror already (`ui/icons/icon-paths.ts`, `styles.css`); any other arrow-like icon found on a reader screen gets the same mirroring rule, or a note in implementation-notes.md that there is none

**Checkpoint**: both stories work end to end; quickstart passes.

---

## Phase 4: Close-out (ships with PR 6)

- [ ] T057 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int && pnpm build:web && pnpm budget` (initial JS ≤ 150 KB gzip)
- [ ] T058 `pnpm test:e2e --grep @full` passes `hebrew-reader.spec.ts`; `@smoke` passes unchanged in CI
- [ ] T059 [P] `docs/adr.md`: ADR-094 "A person's reader language for the signed-in app" (D585, D587, D588), amending ADR-087 for signed-in surfaces; `docs/architecture.md`: one index row and at most one line in the i18n summary (< 250 lines)
- [ ] T060 [P] `docs/design/i18n.md`: the reader language, the route frame, the device value, problem wording, Browse direction, the copy ratchet, and "Deviations" from implementation-notes.md
- [ ] T061 [P] `CLAUDE.md` "Language" ground rule: "signed-in reading screens and Settings follow the person's `users.reader_language`; the deck's language decides only the way in and public pages"; `docs/design/api-conventions.md` decision event list if it enumerates events (`users.reader_language_adopted`, `me.reader_language`)
- [ ] T062 [P] `PLAN.md` and `community-go-list.md`: link the spec, log deviations, tick E2b part 2 on merge
- [ ] T063 Curator review: the Hebrew string table in implementation-notes.md reviewed batch by batch (after each of PRs 1–5); fixes applied before the switch PR merges (plan "Settle before starting")
- [ ] T064 Hebrew walkthrough per quickstart.md on the running app: screenshots of every reader screen (phone 412 px + desktop 1280 px, light + dark) in Hebrew, compared with the same screen in English and with 054's Hebrew Join and welcome; any line in the wrong direction is fixed before merge (SC-001, SC-006)
- [ ] T065 `/speckit-converge` until it reports Converged; `/ponytail:ponytail-review` before the PR

---

## Dependencies & Execution Order

- **Phase 1 (PR A)** blocks everything; T001 before T003; T002, T004, T005 in parallel.
- **PRs 1–5** depend on PR A, not on each other (different folders), except: PR 1's `problem-messages` (T010) before T022, T023 and T032, which use it; T019 before T021. Each PR ends with its baseline task (T013, T017, T024, T028, T033).
- **PR 6** depends on PRs 1–5 (nobody may get Hebrew before every reader screen has it, D595). Within it: tests T034–T043 first; T044 → T045 → T046 → T047 → T048 → T049 → T050 → T051 → T052/T053; T054–T056 after T051.
- **Close-out** with PR 6; T063 runs alongside PRs 1–5.

### Parallel examples

- PR 2: T014, T015, T016 together (browse/, cards/, items/).
- PR 4: T025, T026, T027, T066, T067 together (T026 needs T019).
- PR 6 tests: T034–T042 together; T043 after T051–T055 exist to run against.

## Implementation strategy

1. PR A (foundation), then PRs 1–5 in any order, each merged on its own with English unchanged and a curator batch.
2. PR 6 turns it on: the API, the doors, Settings, the frame and direction, the e2e journey and the docs.
3. MVP = PR 6 merged: US1 and US2 are only useful together (spec Slicing).

## Notes

- Log decisions the plan did not make, and deviations, in implementation-notes.md as you go.
- Commit per task or logical group (`feat(web): …`, `feat(api): …`, `refactor(web): …` for the copy PRs).
- Never change an `en` string while moving it; a wording fix is a separate, named change.
