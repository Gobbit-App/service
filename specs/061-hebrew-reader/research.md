# Research: Hebrew chrome, part 2 — the rest of the reader (061)

Decisions continue the project-wide D series. 061 reserves **D585–D596** and **ADR-094** (`specs/README.md`).

Starting facts (main @ `5b10f2b`):

- `@gobbit/shared/i18n` has `Language`, `LANGUAGES`, `frameOf()` (`en` → `en-GB` dates, `he` → `he-IL`, `rtl`).
- 054 copy modules keyed by language: `ui/sign-in-copy.ts`, `invites/join-copy.ts`, `deck-header/welcome-copy.ts`, `deck-header/own-deck-note-copy.ts`, `ROLE_COPY`, `ANALYTICS_PROMPT_COPY`, `ANALYTICS_BANNER_COPY`. Components pick `COPY[language]`.
- Frames sit on each surface's own root (D498); `<html lang="en">` is fixed; `#root` is empty until React renders.
- The reading screens and Settings hold roughly 500–550 hard-coded English strings in about 110 files (browse ≈ 65, cards ≈ 70, events/reminders/surveys ≈ 65, settings ≈ 70, profile ≈ 36, items ≈ 35, app/ui ≈ 35, search/Ask ≈ 25, deck header/menus ≈ 25, lib/api ≈ 30, routes ≈ 25). Several English-only modules already carry a `-copy` name (`search/ask-copy.ts`, `items/empty-copy.ts`, `events/event-copy.ts`, `lib/access-copy.ts`).
- Initial JS is 129.0 KB gzip of the 150 KB budget.
- Five doors accept a membership from an invite: `auth.service` `inviteUser` (membership-bound mail invite), `deckInviteUser` (deck invite to an address), `waitlistUser` (waitlist ride-along deck), `inviteLinkUser` (invite link, signed out), and `invite-links.service.accept` (invite link, signed in via Join). They write through two repositories (`memberships.repo.accept`, `invite-links.repo.accept`).

## D585 — Reader language column

**Decision**: `users.reader_language text NULL`, `CHECK (reader_language IN ('en','he'))`. Null means "never set" and reads as English. No backfill: every existing person stays null, so they keep English (FR-006). Migration `<next>_reader_language` plus a hand-written down file.

**Rationale**: The only automatic change (D587) is from "never set" to Hebrew, so null versus set is all the rule needs. A person who chose English is `'en'` and is never switched. One column, no default, no source column.

**Alternatives**: `NOT NULL DEFAULT 'en'` plus a `reader_language_chosen_at` (two columns for one bit of state); a separate settings table (nothing else needs it); keeping it on the device only (the spec requires every device).

## D586 — Reading and changing it

**Decision**: `GET /me` gains `readerLanguage: 'en' | 'he'` (effective, never null). `PUT /me/reader-language` with body `{ language }` answers `200 { language }`; the same answer when unchanged. Schemas in `@gobbit/shared` (`readerLanguageSchema`, `setReaderLanguageSchema`). The service records `me.reader_language` (`changed` / `unchanged`).

**Rationale**: Copies the `PUT /me/analytics-consent` sibling (one setting, one route, writes into the `me` cache). Kept off `PATCH /me/profile`, which has its own rate limit and username rules.

**Alternatives**: a field on `PATCH /me/profile` (mixes a setting with profile validation); no event for an own choice (the spec leaves it to the plan; one info line makes support questions answerable at no cost).

## D587 — Hebrew on joining a Hebrew deck by invite

**Decision**: Each of the five doors already holds the deck it accepts (`auth.service` loads it; `invite-links.repo.accept` returns it and gains `language`). Inside the door's transaction, right after the membership is accepted and only when `deck.language === 'he'`, the door calls `usersService.adoptInviteLanguage(r, userId)`, which runs `UPDATE users SET reader_language = 'he' WHERE id = $user AND reader_language IS NULL` and returns `'set'` or `'kept'`. The door returns that outcome with its result (like `join`), and the caller records `users.reader_language_adopted` (`set` · the door, or `kept` · `already_set`) **after the transaction commits**, through one `usersService.recordLanguageAdopted(…)` used by the three callers: the magic-link callback, `finishGoogle` and `invite-links.service.accept`. An English deck makes no call and records nothing.

**Rationale**: The rule is a decision about a person, so it lives in a service with a decision event (constitution I, VIII). Recording after commit follows the doors' existing pattern (`recordJoin`, `deck_invite.open`): a sign-in that fails later in the transaction rolls back and logs nothing. Passing the deck's language avoids re-reading a row the door already has.

**Alternatives**: a database trigger on `memberships.accepted_at` (catches every door but cannot write the decision event; the change would be silent); setting it in the two repositories (a repository would decide); recording inside the transaction (logs adoptions that rolled back); an `EXISTS (… decks.language = 'he')` subquery (re-reads the deck the door holds).

## D588 — The frame: one language per screen, resolved by route

**Decision**: `apps/web/src/i18n/reader-frame.ts` classifies every route id:

- **reader**: `/`, `/d/$slug` and its reading children (index, browse, `c/$category`, favorites, upcoming, archived, search), `/i/$itemId`, `/notifications`, `/settings`, `/settings/profile`. These take the person's reader language.
- **english**: the editor (`/d/$slug/new`, `/i/$itemId/edit`), `/share`, `/d/$slug/shares`, review, import, links, log, deck settings, `/admin/*`, `/sign-in`, `/auth/error`, `/join` (054 frames Join itself). These stay as today.

`useFrameLanguage()` returns the language of the screen in view: the reader language on a reader route, `en` otherwise. `RootLayout` sets `lang`/`dir` from it on `<div className="app">`. 054's own frames (Join, consent dialog, welcome sheet, own-deck note) keep setting their own `lang`/`dir` inside it, so the way in still follows the deck. A unit test walks `routeTree.gen.ts` and fails when a route is in neither list, so a new route must be classified (FR-014). `<html lang="en">` stays.

**Rationale**: One place decides, and an out-of-scope screen is English as a whole (no half-Hebrew bar around an English editor). It extends D498 from "each surface's root" to "the app root, per screen".

**Alternatives**: setting the frame on each screen's root (about 15 edits, and a forgotten one stays half framed); setting `<html>` (needs a pre-paint script and fights 054's nested frames); an English frame by default with `lang="he"` only inside content areas (the bar and menus would stay English).

## D589 — On the device: first frame and offline changes

**Decision**: `localStorage['gobbit:reader-language']` holds `{ userId, language, pending }`. Rules:

- `useReaderLanguage()` reads the `me` cache and falls back synchronously to the stored value, so the first render is already in the person's language, online or offline (FR-007).
- The stored value is written whenever `me` arrives and when the person changes the setting.
- A change saves through `PUT`; if the save fails, the value stays with `pending: true` and the device keeps showing it. The next successful `me` load (or the `online` event) re-sends it before taking the server value, **only when its `userId` is `me.user.id`**; a value from another user is dropped, never sent (a session that expires clears nothing, so the next person on a shared phone could otherwise inherit it).
- On a new device with no `me` cache and no stored value, reader routes show the loading view until the `me` request settles; if it fails, they fall back to English (no endless loading).
- Sign-out removes the stored value with the other local data (`api/session.ts`).

**Rationale**: `#root` is empty until React renders, so a synchronous read before the first render is enough; no pre-paint script like `theme-init.js` is needed. A paused TanStack mutation does not survive a reload, so the `pending` flag carries the offline case (US2 scenario 3). The user id follows `OwnDeckNote`'s per-user device flag.

**Alternatives**: a `language-init.js` like the theme (needed only for `<html>`, which D588 does not touch); disabling the control offline like the analytics consent (D266), which the spec rules out (FR-007).

## D590 — Copy

**Decision**:

- Each surface gets one copy module beside it, `Record<Language, T>` with Hebrew typed as the English shape (D492). The English-only `-copy.ts` modules become keyed.
- Components read `COPY[useFrameLanguage()]`.
- Shared primitives that carry their own words (`ui/StatusViews`, `ui/MoreMenu`, `FavoriteButton`, `ShareButton`, `CardActionBar`'s offline reason, `api/problem-messages`, the root "Page not found") use the frame language too, so they stay English on English screens.
- `ANALYTICS_SETTINGS` gains `ANALYTICS_SETTINGS_COPY` (the D493 pattern).
- Completeness (FR-013): typecheck, plus 054's per-module unit check that every Hebrew string is non-empty and has Hebrew letters.
- Ratchet (FR-014): `reader-copy.test.ts` scans the reader folders for string-literal JSX text and literal `aria-label`/`label`/`placeholder`/`title` props containing Latin letters, plus sentence literals (Latin letters and a space) in `.ts` files. Its baseline is today's count, lowered by each PR and ending at 0; a later surface added with English literals fails it.
  *Since PR 5 (T033)*: a TypeScript-parser scan that allows none, with a short list of exact strings nobody reads; no baselines.

**Rationale**: It reuses 054's shape exactly, with no library. The ratchet copies `ui-system.test.ts` (lower baselines, never raise).

**Alternatives**: an i18n library such as i18next or lingui (054 rejected it, D492; adds bundle and a second pattern); one big copy file (every screen would import every string).

## D591 — Dates and times

**Decision**: Reader screens format every date, time and relative time with the browser's own locale, never the reader language (FR-003):

- Callers that already use the browser default (`toLocale…()` with no locale: `Card.tsx`, `CardSource.tsx`, `LinkHealthBadge.tsx`, `SurveyCard.tsx`, `PrivacySection.tsx`, `ingest-token-view.ts`) stay as they are.
- The three that fix a locale move to the browser's: `relativeTime` (default `'en'`), `reminder-status.ts` (`'en-GB'`) and the reader's `formatEventWhen` / `formatEventStatus` calls (default `en-GB`), which get `locale: Intl.DateTimeFormat().resolvedOptions().locale`. This is the one deliberate change to English output (FR-011, SC-003).
- The app's own words around dates are copy in the reader language: the event status words ("Ended", "Happening now", "Today", "Tomorrow", "In N days") pass as `labels` (the D500 pattern), and `card-age` returns `{ kind: 'added' | 'edited', … }` so the "Added" / "Edited" words come from copy and `CardSource.tsx` stops testing `label.startsWith('Edited')`.

Time zones are unchanged. Public pages and 054's surfaces keep their deck locale.

**Rationale**: The device's language setting is how the person already reads dates on that phone; it takes no new code in the callers that already use it. This is formatting, not choosing the surface language, so ADR-087's "never from the browser" for the surface language still holds.

**Alternatives**: the frame's `dateLocale` (`en-GB` for English would change dates for every English reader outside the UK, and Hebrew dates for a person whose phone is set otherwise).

## D592 — Messages from the server

**Decision**: On reader screens the web words every problem itself. `api/problem-messages.ts` maps problem `type` / status to copy in the frame language. Server `detail` / `title` is shown only in the English frame, as today; in Hebrew the per-surface fallback is a generic sentence. The callers that show `detail` directly change to the helper: `surveys/use-survey-response.ts`, `surveys/RevealDialog.tsx`, `reminders/use-dismiss.ts`, `api/api-error.ts`. No API change, no `Accept-Language`.

**Rationale**: It meets FR-002 ("whether the app or the server words it") without making the API language-aware on every error path. The reader screens hit a handful of problem types.

**Alternatives**: localizing `detail` on the server from `users.reader_language` (touches the central error handler and every problem producer for a few strings); `Accept-Language` (rejected by ADR-087 and the spec).

## D593 — Direction

**Decision**:

- `CategoryTrack` drops its forced `dir="ltr"` and follows the frame.
- Browse's key, swipe and scroll code reads the direction once (`getComputedStyle(track).direction`): in right to left, → is previous, a right swipe is next, and scroll offsets stay signed (in RTL `offsetLeft` and `scrollLeft` are both ≤ 0, so `scrollTo({ left: offsetLeft })` is already right; an absolute value would clamp to the first page, checked in Chromium). This touches `browse-keys.ts` and `use-end-pull.ts`.
- `CategoryTrack`'s render-time read of `document.documentElement.dir` goes.
- Icons: `back` / `forward` already mirror (`icon-paths.ts`, `styles.css`); `send` and `sign-out` point along the reading direction too and join them (T056). Physical CSS on reader screens becomes logical as each area is converted (the 054 practice).

**Rationale**: Native scroll-snap already lays out right to left; only the code that turns gestures into "next" assumes left to right (ADR-065 stays: no gesture library).

**Alternatives**: keeping the track left to right in Hebrew (fails US1 scenario 7).

## D594 — Settings: the language choice

**Decision**: A new `LanguageSection` in Settings, placed before Appearance, with one segmented radio group copying AppearanceSection's Theme fieldset (`.segmented`, `SettingsSection`). The options are "English" and "עברית", each wrapped in its own `lang`, and the note says it is saved for the person on every device. Choosing an option applies at once (writes the `me` cache and the device value) and saves via `PUT`.

**Rationale**: The sibling exists, and a native radio group gives the keyboard and screen-reader behaviour.

**Alternatives**: a `<select>` like 054's deck setting (fine for owners' settings; two options read better as a segmented control); putting it inside Appearance (that section says "Saved on this device", which is false for the language).

## D595 — Slicing: copy first, switch last

**Decision**: The copy PRs come first, the switch PR last.

- **PRs 1 to n (copy)**: move each area's strings into keyed copy with Hebrew; the frame language is still always `en`, so users see no change (FR-011). Suggested areas, matching the inventory:
  1. app shell, ui primitives, problem messages, dates, root
  2. browse, cards, items
  3. events, reminders, surveys (reader)
  4. search, Ask, notifications, deck list, deck header and menus
  5. settings, profile, analytics privacy
- **Last PR (switch)**: the column, the API, adoption at the five doors, the device value, route classification, the Settings section, direction, the e2e journey and the docs.

**Rationale**: Nobody can choose Hebrew, or be given it, before every reader screen has it, with no flag and no env var. Each copy PR is a reviewable, behaviour-neutral refactor, which also gives the curator its Hebrew review batches.

**Alternatives**: the switch first behind a flag (needs an env var, constitution VII); one PR (≈ 110 files, too large to review, against the small-PR practice).

## D596 — E2E

**Decision**: One `@full` spec, `e2e/tests/full/hebrew-reader.spec.ts`:

- **Hebrew path**: an owner makes a Hebrew deck and an invite link; a fresh person joins through it, reads the deck home, a card and a search in Hebrew right to left (`lang="he"`, `dir="rtl"` on `.app`), and opens their personal deck, still Hebrew.
- **Switching back**: the same person opens Settings and switches to English; the frame becomes English, left to right.
- **Negative**: an English member of the same Hebrew deck reads it in English; the editor opened by a Hebrew reader is English.

`@smoke` is unchanged: reading and search are already smoke journeys, and English output is unchanged (FR-011).

**Rationale**: It is a variant of journeys smoke already covers (constitution V: role and language variants are `full`).
