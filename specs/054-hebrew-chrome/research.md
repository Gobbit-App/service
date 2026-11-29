# Research: Hebrew chrome, part 1 — the way in

Decisions D490–D502. Background: today every surface hardcodes English. Only API-rendered public pages set `lang`/`dir`, and they take them from the content's script (`packages/shared/src/utils/text-script.ts`). There is no i18n helper in the repository. The one precedent is the landing copy object (D230, `apps/api/src/public/landing-copy.ts`).

## D490 — Deck language is a column on `decks`

- **Decision**: `decks.language text not null default 'en'`. It has a CHECK `language in ('en','he')` and a CHECK `kind <> 'personal' OR language = 'en'`. The migration is `0032_deck_language`.
- **Rationale**: the language is a property of the deck chosen by its owners (clarify Q1). A not-null default means every existing and new deck is English with no backfill, and PostgreSQL adds a constant default without rewriting the table. The personal CHECK states FR-004's "personal decks have none" in the database (constitution III). Personal decks still carry `'en'`, so readers never handle null.
- **Alternatives considered**:
  - A nullable column (null = no language): every reader needs a null branch, for no gain.
  - A Postgres enum: adding a third language would need an `ALTER TYPE`. A text CHECK is easier to widen, and the rest of the schema mixes both styles.
  - Guessing the language from the deck name: rejected in clarify.

## D491 — Changing it

- **Decision**:
  - The field is `language` on `deckPatchSchema`, changed through the existing `PATCH /decks/{id}`.
  - `decks.service.update` throws `ownerRequired()` for a non-owner. That is the same rule and wording style as `isPublic` (D176); co-owners hold the `owner` role.
  - On a personal deck it answers 409 `PERSONAL_DECK_PROBLEM`. The test is `deck.kind === 'personal'`, the same as the DB CHECK and `invite-links.service`. It is not the `isDefault` test that slug and visibility use: `POST /decks` without a kind creates a non-default personal deck, which `isDefault` would let through to a CHECK violation.
  - `toDeckDto` returns `language` on every deck.
  - Deck settings shows a native `<select>` (English / עברית) in `DeckSection` to owners of non-personal decks (`deck.kind !== 'personal'`). The labels are English, since deck settings stay English until part 2.
- **Rationale**: this reuses the only deck-settings write path, and `purgeDeck` already runs on every PATCH (SC-005). The option text "עברית" names the language in its own script, which is the convention for language pickers.
- **Alternatives considered**: a dedicated `PUT /decks/{id}/language`. It would mean a second route and a second purge call for the same rule.

## D492 — Copy shape

- **Decision**:
  - Each surface has one copy module next to it, e.g. `join-copy.ts`: `export const JOIN_COPY = { en: EN, he: HE } satisfies Record<Language, typeof EN>` (or an explicit `type JoinCopy = typeof EN`).
  - Entries that carry values are functions with named parameters that return a whole sentence, e.g. `invitedAs: ({ inviter, role }) => …`. The translator sees and writes whole sentences; Hebrew verbs and role nouns agree in gender and number, which joined fragments can't express.
  - `@gobbit/shared/i18n` exports `type Language = 'en' | 'he'`, `LANGUAGES` and `frameOf(lang) → { lang, dir, locale, dateLocale }`. For `en` that is `en`, `ltr`, `en_US`, `en-GB`; for `he` it is `he`, `rtl`, `he_IL`, `he-IL`.
- **FR-012 check**: TypeScript fails `pnpm typecheck` (pre-push and CI) when a Hebrew object lacks a key or has the wrong parameter shape. One small unit test per copy module also asserts that every Hebrew string is non-empty and contains Hebrew letters, which catches an English string pasted as a placeholder. A missing string therefore cannot reach release, and the spec's "falls back to English" edge case never occurs at runtime.
- **Alternatives considered**:
  - **i18next / FormatJS (ICU)**: they handle plurals and gender in a message syntax. That is a new dependency of several KB in the initial bundle for ~110 strings in two languages, which constitution VII rejects. The function form gives the same expressiveness in plain TS.
  - **One central catalogue**: it would put every surface's copy in one file, while the copy shape is per surface (D230). Part 2 may centralise the reader's copy.
  - **A runtime English fallback per key**: the type check makes it dead code.

## D493 — Shared English constants

- **Decision**:
  - `ROLE_LABELS`, `ROLE_WELCOME`, `ANALYTICS_PROMPT` and `ANALYTICS_BANNER` keep their names and values.
  - New `ROLE_COPY: Record<Language, { labels, welcome }>`, `ANALYTICS_PROMPT_COPY` and `ANALYTICS_BANNER_COPY` hold `en` (the existing constants) and `he`.
  - The surfaces in this feature read the `…_COPY[lang]` form. Every other screen keeps the English constant.
- **Rationale**: those constants feed out-of-scope screens (deck settings, members, invite forms). Changing them in place would translate screens the spec keeps English. The English values are referenced, not copied, so the two can't drift.

## D494 — Public pages

- **Decision**:
  - `public-pages.service.contextFor` adds `language: deck.language` to `PageContext`.
  - `pages.ts` builds the head:
    - `he` → `frameOf('he')`, whatever the content;
    - `en` → today's `languageOf(content)`, unchanged. A Hebrew-named English deck still opens RTL with English labels, exactly as today (FR-009).
  - Labels come from `PAGE_COPY[language]`, including the item renderer's file/PDF/calc lines and the consent banner (`ANALYTICS_BANNER_COPY`).
  - The page cache is keyed by deck id and purged on PATCH, so no key change is needed.
  - **Errors**:
    - Unknown slug, private deck and every other "not public" reason keep the one uniform English `notFound()` (D174).
    - A Hebrew `notFound`/`badRequest` (`notFound(copy)`) is returned only after the deck is known public: an unknown category (the category miss inside `answer()` takes the localised `notFound`) or a bad cursor.
    - A missing or non-public card stays English: `itemPage` looks the card up by id (`publicDecks.itemById`) before any deck is known, and that lookup answers `null` alike for a missing card and a private deck. No extra deck lookup is added for it (owner decision, review 2026-11-29).
    - `rateLimitedHtml` stays English: it runs as middleware before any lookup.
- **Rationale**: a Hebrew 404 on a private slug would tell a stranger that the address exists and what language it uses. That breaks D174 and constitution IV. For a public deck its language is already public. Looking up a deck inside the rate limiter would add a database read on the path meant to shed load.
- **Spec impact**: FR-005 says "'not found' under its address" and FR-008 lists "too many requests". Both are narrowed as above, and `spec.md` is amended in the same commit (owner to confirm; plan § Settle).

## D495 — Invite page and Join

- **Decision**:
  - `invitePreviewSchema` gains `language?: Language`. It is set, like `deckName`, only while the link waits; `stillValid` already loads the deck row.
  - `invitePage` uses `SHARE_COPY[language ?? 'en']` for the title, description, role label and open label, and `frameOf` for `lang`/`dir`/`og:locale`.
  - `renderSharePage` gains optional `dir` and `openLabel`, both defaulting to today's values, so `/s/:itemId` renders byte-identically.
  - `JoinScreen` reads `preview.language`. It renders its container with `lang`/`dir` and its copy from `JOIN_COPY`, and it passes `SIGN_IN_COPY[lang]` into the embedded `SignInForm`.
  - A gone or invalid link has no deck in its preview, so it stays English.
- **Rationale**: the OG title and description are what WhatsApp shows before anyone taps, which is the first Hebrew a person meets. The invite page meta-refreshes to `/join` at once, so Join is what they read.

## D496 — Sign-in mail

- **Decision**:
  - `invites.findWaiting(token)` returns `{ id, language }`.
  - `requestMagicLink` calls it whenever `input.invite` is set, for existing accounts too (today only for new ones), and keeps `waiting` for the new-account branch as now.
  - `signInEmail({ …, language })` picks the copy. A missing, stopped or unknown token gives `en`.
  - The HTTP answer, rate limits and `auth.magic_link` outcomes are unchanged.
- **Rationale**: FR-007 says the mail follows the surface that caused it. The token is the only deck signal in the request. The lookup is indexed, and the existing-account path already builds `next=/join?t=`.
- **Privacy**: the sender proves nothing new. Whoever holds the token can open its invite page, which already shows the language. The answer is the same 200 for every address.

## D497 — Invite mails

- **Decision**: `sendInvite` passes `deck.language` to `inviteEmail`. The Hebrew copy names the role through `ROLE_COPY.he.labels[role].label`. The English copy keeps today's text exactly, including the raw role word ("editor"), because FR-009 means byte-for-byte. Both mails set `lang`/`dir` on the HTML root.
- **Noticed, not fixed**: the English invite mail shows the raw role enum instead of the `ROLE_LABELS` label. That is a separate copy fix.

## D498 — SPA frame

- **Decision**:
  - `<html lang="en">` stays.
  - Each Hebrew surface sets `lang` and `dir` on its own root: Join's `<main>`, the consent `<dialog>` and the welcome `Sheet`'s `<dialog>` (new optional `lang`/`dir` props on `Sheet`).
  - Names are wrapped in `<bdi>`.
  - Physical properties on the touched surfaces become logical: `sheet.css` insets and the close button, and any `padding-left`/`left` met in Join, sign-in or the consent CSS. In LTR the computed values stay the same.
- **Rationale**: the reader around the welcome stays English and LTR until part 2. A document-level `dir` would flip it.

## D499 — Which deck the consent question belongs to

- **Decision**:
  - `useDeckLanguage()` reads the current matches:
    - under `/d/$slug` it uses `useQuery(deckQuery(slug))`, which `DeckLayout` already fetches and the query cache persists;
    - on `/join` it uses the invite preview query keyed by `t`, already fetched by `JoinScreen`;
    - otherwise it returns `en`.
  - It returns `{ language, pending }`. `ConsentPrompt` waits while `pending` is true, as it already waits for `me` and `config`, and then renders with that language's copy and frame.
- **Rationale**: a new person who signs in from an invite lands on `/d/{slug}` (`auth.service` callback). An existing account lands on `/join?t=`. These are the only two arrivals. Other routes, `/i/$itemId` included, are not part of the way in and stay English (FR-006/FR-008).
- **Alternatives considered**: mounting the prompt inside the deck route. That would move a root-level wall and change when it shows on deckless routes.

## D500 — Dates

- **Decision**:
  - `FormatOptions` gains `locale?: string` (default `'en-GB'`), and the formatter cache key includes it.
  - Public pages pass `frameOf(lang).dateLocale` plus the copy's suffixes (" · every year", "{time} {city} time"). They use a new optional `labels` option, defaulting to today's English text.
  - The English post-processing regexes are checked against `he-IL` output in tests: comma removal and the month strip for same-month all-day ranges. Node gives `יום ה׳, 3 בדצמ׳ 2026` and `18:00`, and the existing regexes keep a readable result. Any case that fails gets a `he` branch.
  - `page.js` (served statically by the web image) formats the consent date with `toLocaleDateString(script.dataset.lang)` when the server sets `data-lang`, and only for Hebrew decks. Otherwise it keeps today's browser-locale call (FR-009).
- **Rationale**: this is the smallest change that writes the date the Hebrew way and keeps every English output identical. Only public pages show event dates in this feature.

## D501 — Accountability for deck settings

- **Decision**:
  - `decks.service.update` records `deck.update` with:
    - `outcome: 'updated'` and `changes` (field names from the patch whose value differs), plus `language` when it changed;
    - or `outcome: 'refused'` with reason `not_owner` / `personal_deck` before throwing.
  - No event when nothing changed.
- **Rationale**: the spec asks that a language change be recorded. Constitution VIII also asks that the older `isPublic`/`autoPublishShares` changes, which record nothing today, be brought into line when this method is next touched. One event covers all of them. Field names only, as in ADR-057, because a deck name is content.

## D502 — E2E tier

- **Decision**: one `@full` spec, `e2e/tests/full/hebrew-deck.spec.ts`:
  1. An owner sets Hebrew through the API and creates a link.
  2. A fresh person opens `/s/invite?t=…`. The test asserts `lang="he"`, `dir="rtl"` and the Hebrew OG title.
  3. On Join, the person signs in. The test asserts a Hebrew sign-in mail; the mailbox helper finds the link by URL.
  4. The test asserts the Hebrew consent dialog, answers it, and asserts the Hebrew welcome.
  5. The owner makes the deck public. A stranger context opens `/p/{slug}` (Hebrew, RTL) and an unknown category under it (Hebrew 404), and checks an unknown slug for the English 404.

  `@smoke` stays unchanged.
- **Rationale**: as the spec says. Hebrew labels don't decide whether a person can get in, and English joining is already smoke-covered.
