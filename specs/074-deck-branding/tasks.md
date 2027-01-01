---

description: "Tasks for 074 Deck branding"
---

# Tasks: Deck branding

**Input**: Design documents from `specs/074-deck-branding/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: plan § Settle before starting: D761–D775, ADR-106 and migration `0050` still free. No env var or dependency.

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: full, from plan Technical Context.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US5 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:full]`
- **UI tasks** name their sibling and end with the screenshot requirement (constitution X)

"Screenshots" below means: phone 412 px and desktop 1280 px, light and dark, compared with the named sibling.

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: the tables, the colour module, the permission and the one read function. All stories use these.

- [ ] T001 Tables per data-model.md in packages/db/src/schema/deck-branding.ts: `deck_branding.deck_id`, `deck_branding.brand_color`, `deck_branding.button_color`, `deck_branding.accent_light`, `deck_branding.accent_dark`, `deck_branding.icon_background`, `deck_branding.logo_asset_id`, `deck_branding.icon_asset_id`, `deck_branding.updated_at`, and `deck_branding_changes.id`, `deck_branding_changes.deck_id`, `deck_branding_changes.actor_id`, `deck_branding_changes.action`, `deck_branding_changes.changes`, `deck_branding_changes.created_at` (all data-model.md). Generated packages/db/migrations/0050_deck_branding.sql and hand-written packages/db/migrations/down/0050_deck_branding.down.sql. Classify both tables in apps/api/src/privacy/personal-data.ts as data-model.md says. Run the migration round trip.
- [ ] T002 [P] [int] apps/api/test/deck-branding.int.test.ts, database part: each CHECK of data-model.md refuses a bad value, an override without a brand colour included; deleting an asset empties the reference; deleting the deck deletes both tables' rows. Depends on T001.
- [ ] T003 [P] [unit] packages/shared/src/branding/index.test.ts per contracts/api.md § `@gobbit/shared/branding` and D763, D764: over a grid of brand colours (step 15 per channel plus white, black, greys and `#ffd400`, `#d21f3c`, `#22e3a2`), every recommended accent has 4.5:1 on every background of its theme, accent, text and muted text have 4.5:1 on each derived background, button text has 4.5:1 and the outline 3:1; overrides are used unchanged and leave the other values alone; `readableAccent` returns a passing colour as it is and a failing one changed until it passes; icon and logo delivery strings.
- [ ] T004 New packages/shared/src/branding/index.ts, exported as `./branding` in packages/shared/package.json, zod-free, per contracts/api.md and D763. Depends on T003.
- [ ] T005 [P] [unit] `BRANDING_BACKGROUNDS` and the text and muted colours in the module equal the tokens: app tokens in apps/web/src/styles.test.ts, public page tokens in apps/api/src/public/layout.test.ts. Depends on T004.
- [ ] T006 [P] Schemas in packages/shared/src/schemas/deck-branding.ts (request, response, `HostBranding`) with deck-branding.test.ts [unit], and `host.branding` in schemas/config.ts, per contracts/api.md. Colour format is data-model.md `deck_branding.brand_color`. Depends on T004.
- [ ] T007 [P] Permission `deck.brand` for owners in packages/shared/src/authz/permissions.ts, with every role in can.test.ts [unit] (D771).
- [ ] T008 apps/api/src/repositories/deck-branding.repo.ts (`find`, `findForActiveDomain` with the join of D766, `save`, `remove`) and deck-branding-changes.repo.ts (`insert`), both taking a transaction; model: deck-domain-changes.repo.ts. `forDeckHost(deckId)` in new apps/api/src/services/branding.service.ts returns data-model.md `HostBranding` or null. Depends on T001, T004, T006.
- [ ] T009 [int] Same int file: `forDeckHost` answers null for a pending, failed and missing domain and for a deck with no row; a row with nothing set is still branded; a rejected picture is null while the rest stays; a removed and re-added domain brings the branding back. Depends on T008.

**Checkpoint**: branding can be stored and read; nothing shows it.

---

## Phase 2: User Story 1 - The deck's site wears its own colours (Priority: P1) 🎯 MVP

**Goal**: an owner sets and overrides colours; the deck's domain uses them everywhere.

**Independent Test**: set a brand colour on a deck with an active domain, open the site as visitor and member in both themes, then the same deck on the main site.

### Tests for User Story 1 (write first)

- [ ] T010 [P] [US1] [int] Same int file, API part per contracts/api.md: GET and PUT for an owner and a co-owner; 403 for each other role, 404 for a stranger, 401 signed out; upper-case colours stored in lower case; 400 for an override without a brand colour and for a missing field; 422 `unreadable_color` naming the field; a save writes one change row with the changed parts, an equal save none; of two saves at once the last wins and each change row names what that save changed; a public page of the deck host shows the new colour on the next request; `/config` carries the palette on the deck host and `host: null` on the main host.
- [ ] T011 [P] [US1] [unit] apps/api/src/services/branding.service.test.ts: event outcome and reason for updated, unchanged, `not_owner` and `unreadable_color` per plan § Accountability, with ids only.
- [ ] T012 [P] [US1] [unit] apps/web/src/app/brand.test.ts and theme/theme.test.ts: tokens set on `<html>` for a palette and untouched without one; `theme-color` is the button colour and stays so after a theme change; without branding the theme colours are as today.
- [ ] T013 [P] [US1] [unit] apps/web/src/deck-admin/BrandingSection.test.tsx per contracts/ui.md: hidden without a domain and for non-owners; recommendations appear when a brand colour is chosen; an override is marked, survives a new brand colour and can be returned; an unreadable override shows the theme and the readable colour and blocks saving until resolved; the notes for a waiting domain, for visibility and for adjusted colours; English and Hebrew.

### Implementation for User Story 1

- [ ] T014 [US1] `get` and `save` in branding.service.ts with branding.events.ts: right, then colours, then one transaction that locks the deck row, compares, saves and writes the change row, `purgeDeck` after the commit (D771, D772). Rules: data-model.md `deck_branding.accent_light`, `deck_branding.accent_dark`. Routes in new apps/api/src/routes/deck-branding.ts, classified `deck` in access/route-scope.ts, requests in apps/api/api.http. Run `pnpm api:openapi`. Depends on T006–T011.
- [ ] T015 [US1] `host.branding` in apps/api/src/routes/config.ts and the colours in routes/manifest.ts through `forDeckHost`; extend apps/api/test/config.int.test.ts and manifest.int.test.ts [int]. Depends on T008.
- [ ] T016 [US1] New apps/web/src/app/brand.ts: sets the token set that `:root[data-env='staging']` overrides in styles.css, per theme with `light-dark()`, plus `theme-color`; called by `setDeckHost` in app/host.ts; theme/theme.ts asks it for the colour. The staging rule must not win over it. Depends on T006, T012.
- [ ] T017 [US1] apps/web/src/styles.css: outline token on state fills as D765 lists (checked toggle, current and pressed chips; review every other use of `--color-accent-fill` without an outline, also in the feature style sheets), and no page glow while `#root` is empty (D767). Sibling: the same controls before the change. Screenshots, with Gobbit's colours and with `#ffd400`, `#d21f3c` and `#000000`. Depends on T016.
- [ ] T018 [US1] Public pages: `branding` in the page context of apps/api/src/services/public-pages.service.ts, read only when a page is rendered, never for a cached one, and for every page of the host, the 404, bad-request, message and report pages included (their builders in public/pages.ts take no context today); the 503 of host-resolve and the 429 of the limiter stay as they are (FR-003); in public/layout.ts and its style, fill, text-on-fill and outline variables that default to the accent, one generated `:root` rule and `theme-color` (contracts/api.md § Public pages). layout.test.ts and public-pages.service.test.ts [unit]: colours on a deck host, today's exact output elsewhere, the 404 keeps its sign-in link (bug 2026-12-27). Screenshots of the deck page, a card with a survey, search and the 404 against today's pages. Depends on T008.
- [ ] T019 [US1] New ColorField.tsx, BrandingPreview.tsx, BrandingSection.tsx and branding-copy.ts in apps/web/src/deck-admin/, placed in DeckAdminScreen.tsx after the domain section, per contracts/ui.md items 1–3, 5 (without logo and icon) and 6 (Save only). Siblings: DomainSection.tsx, DeckSection.tsx. After a save, refresh the branding query. Screenshots, plus 320 px and one in Hebrew. Depends on T013, T014, T017.

**Checkpoint**: colours work alone; this can ship.

---

## Phase 3: User Story 2 - The deck's logo replaces Gobbit's (Priority: P1)

**Goal**: the logo in the public header, the sign-in screen and the app header.

**Independent Test**: upload a logo and open the three places on the deck's domain in English and Hebrew.

### Tests for User Story 2 (write first)

- [ ] T020 [P] [US2] [int] Same int file: a logo is saved, answered with its size and shown; `bad_image` for another deck's picture, a rejected one, a wrong format, one with no size, and each limit of data-model.md at and just past its edge; an unknown picture and another deck's get the same answer. In branding.service.test.ts [unit]: the `refused` event with reason `bad_image`, ids only. In apps/api/test/media-sweep.int.test.ts: a used logo and icon survive the grace period, a replaced one is removed.
- [ ] T021 [P] [US2] [unit] layout.test.ts (logo with the deck's name as `alt` in place of mark and word; the name alone for a branded deck without a logo; Gobbit's mark for an unbranded one), apps/web/src/deck-header/DeckHeader.host.test.tsx (logo beside the name, gone after a load error), apps/web/src/routes/-sign-in.test.tsx (logo named by the deck; the name with no logo and after a load error; Gobbit's mark when unbranded), BrandingSection.test.tsx (choose, replace, remove, a refused picture, no fields without picture storage).

### Implementation for User Story 2

- [ ] T022 [US2] Picture rules in branding.service.ts for data-model.md `deck_branding.logo_asset_id` and `deck_branding.icon_asset_id`, following services/media-reference.ts, with event reason `bad_image`; both references kept by the unreferenced query in repositories/assets.repo.ts. Depends on T014, T020.
- [ ] T023 [US2] Logo, or the deck's name, in the public header, apps/api/src/public/layout.ts, sizes per contracts/ui.md. Sibling: today's header. Screenshots, plus 320 px with a long name and one in Hebrew. Depends on T018, T021, T022.
- [ ] T024 [US2] Logo in the app's deck header (apps/web/src/deck-header/DeckHeader.tsx) and logo or deck name on apps/web/src/routes/sign-in.tsx, sizes per contracts/ui.md, one row at 320 px. Sibling: the same screens without a logo. Screenshots, plus 320 px with a long name and one in Hebrew; judge the sign-in screen by itself (bug 2026-12-23). Depends on T016, T021, T022.
- [ ] T025 [US2] Logo field in BrandingSection.tsx and the logo in the preview, per contracts/ui.md items 4 and 5. Sibling: apps/web/src/editor/fields/CoverField.tsx, with `ButtonRow` (bug 2026-12-29). Screenshots, plus 320 px and one in Hebrew. Depends on T019, T022.

**Checkpoint**: the maintainer's minimum, colours and logo, is complete.

---

## Phase 4: User Story 3 - The deck's icon in the tab and on the home screen (Priority: P2)

**Goal**: tab, touch and install icons from the icon picture or the logo.

**Independent Test**: open and install the site with a logo saved.

- [ ] T026 [P] [US3] [int] apps/api/test/manifest.int.test.ts: icon addresses and splash colour for a logo, for an icon picture with a logo, on white without a brand colour, and today's manifest without pictures.
- [ ] T027 [US3] Icons in apps/api/src/routes/manifest.ts and icon links in public/layout.ts (with layout.test.ts [unit]) through `iconTransformation` (D769, D773). Depends on T022, T026.
- [ ] T028 [US3] Tab and touch icon links in apps/web/src/app/brand.ts, with brand.test.ts [unit]. Depends on T016, T022.
- [ ] T029 [US3] Icon field with its note, and the icon tile in the preview, per contracts/ui.md items 4 and 5, in apps/web/src/deck-admin/. Sibling: the logo field. BrandingSection.test.tsx [unit]: the tile shows the icon picture, else the logo. Screenshots. Depends on T025.

**Checkpoint**: an installed site shows the deck's icon.

---

## Phase 5: User Story 4 - Shared links look like the community's (Priority: P2)

**Goal**: pictures made for public cards carry the deck's colour and logo.

**Independent Test**: share a public text card, change the logo, share it again.

- [ ] T030 [P] [US4] [unit] apps/api/src/share/content-hash.test.ts (the hash of an unbranded card is unchanged; colour and having a logo change it, another logo does not), og-template.test.ts (the deck's name or an empty place instead of the lockup), share.service.test.ts (logo overlay alone and after a cover panel; a failed render falls back as today; a card's own picture and the neutral picture are untouched; no branding without an active domain).
- [ ] T031 [US4] Branding in apps/api/src/share/share.service.ts, og-template.ts and content-hash.ts per D770. Look at one rendered picture per case: colours only, logo, logo with a cover, a Hebrew deck. Depends on T008, T022, T030.

**Checkpoint**: shared cards are branded.

---

## Phase 6: User Story 5 - Going back to Gobbit's look (Priority: P2)

**Goal**: reset, and safe behaviour when the domain goes away.

**Independent Test**: reset a branded deck; on another, fail and restore the domain.

- [ ] T032 [P] [US5] [int] Same int file: an all-empty save deletes the row, writes a `reset` change row and event, and the site is as before; an all-empty save on an unbranded deck is `unchanged`.
- [ ] T033 [US5] Reset per contracts/ui.md item 6 in BrandingSection.tsx, sending the all-empty save, with BrandingSection.test.tsx [unit] (confirm, cancel, hidden when nothing is saved). Sibling: PublicSwitchDialog.tsx. Screenshots of the dialog. Depends on T014, T019, T032.

**Checkpoint**: every story works.

---

## Phase 7: Close-out

- [ ] T034 Offline: apps/web/src/main.tsx stores each `ok` `/api/config` answer in the `gobbit-host` cache (one constant shared with sw.ts) and reads it only when the request itself fails (D767). Put the logic in app/host.ts so it can be tested; host.test.ts [unit]: no network uses the copy, a 503 does not, a good answer without branding replaces the copy, a failing cache still starts the app. Depends on T016.
- [ ] T035 [e2e:full] New e2e/tests/full/custom-domain-branding.spec.ts: an owner sets a colour and an override and is refused an unreadable one; the deck's domain shows the colours to a visitor on the public page and the 404, at sign-in and in the app, with the deck's name and not Gobbit's mark on the public page and at sign-in (SC-002), and no Gobbit accent on `<html>` at the first painted frame; the main site is unchanged; a second offline visit, and one with a query string, keeps the colours (bug 2026-12-26); reset. Pictures stay in the integration tests, because e2e never calls Cloudinary. Depends on T019, T033, T034.
- [ ] T036 [P] Docs: docs/design/custom-domains.md § White-label (branding, the changed D610, deviations; remove the offline gap note), ADR-106 in docs/adr.md with its row in docs/architecture.md, docs/design/ui-system.md (colour field), one line in CLAUDE.md, PLAN.md link. Depends on T031.
- [ ] T037 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int && pnpm build:web && pnpm budget`, then the new spec with `pnpm test:e2e`.
- [ ] T038 quickstart.md § By hand. List § After a deploy as open checks in the PR: the iPhone icon can only be confirmed on a phone.

---

## Dependencies

- Phase 1 blocks everything. US1 comes first: US2 extends its service, its form and its page context.
- US3, US4 and US5 need US2, US2 and US1. They are independent of each other, except that T029 and T033 both edit BrandingSection.tsx.

## Parallel examples

- Phase 1: T003 with T001 and T007. US1: T010–T013 together, then T015, T016 and T018 beside T014. US2: T023 and T024. After US2: US3, US4 and US5 on the API side.

## Implementation strategy

1. **MVP**: Phases 1 and 2. A deck's site has its own colours.
2. **The maintainer's minimum**: Phase 3 adds the logo.
3. Phases 4 to 6 in any order, then close-out. One PR; each checkpoint leaves main shippable.
