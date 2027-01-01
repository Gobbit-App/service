# Implementation Plan: Deck branding

**Branch**: `074-deck-branding` | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md) | **Roadmap**: `PLAN.md` (after 062, custom deck domains)

**Input**: Feature specification from `/specs/074-deck-branding/spec.md`

## Summary

An owner of a deck with its own domain sets one brand colour, a logo and, if they like, an icon picture. The product calculates four readable colours from the brand colour and the owner can override each. The deck's own domain then uses them everywhere: app, public pages, sign-in, tab and install icon, and the pictures made for shared public cards. The main site does not change.

Technically: one new row per branded deck, one pure colour module in `@gobbit/shared`, one read function that applies the "active domain" rule, and four existing surfaces that consume its result (`/config`, the manifest, the public pages, the share pictures). The web app gets finished colour values with the configuration it already waits for before its first render.

## Starting point

main @ `e3df7d8`, latest migration `0047_reader_language`. Builds on `specs/062-custom-deck-domains` (ADR-095, D597–D616), `docs/design/custom-domains.md` § White-label, media (ADR-051, ADR-054) and share pictures. PR #327 (`e3df7d8`, deck host header without switcher and community mark) is the baseline for the app header. `072-second-factor` has reserved D718–D734, ADR-104 and migration `0048`; `073-card-locations` D735–D760, ADR-105 and the migration after it.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: the existing stack; nothing new

**Storage**: PostgreSQL 17; two new tables → [data-model.md](./data-model.md)

**Testing**: Vitest (unit, integration with Testcontainers), Playwright `@full`

**E2E tier**: full. A secondary, owner-only setting with variants (theme, language, host). Sign-in itself does not change and no new deployment boundary is crossed; the existing smoke sign-in journey guards the main site.

**UI reference**:

- Branding section → `apps/web/src/deck-admin/DomainSection.tsx` (section, status text), form and errors → `DeckSection.tsx`
- Logo and icon fields → `apps/web/src/editor/fields/CoverField.tsx`
- Reset dialog → `apps/web/src/deck-admin/PublicSwitchDialog.tsx`
- Colour field → none, there is no colour input in the product. A `.field` whose control row holds a native `<input type="color">` (44 px, control radius and border tokens) and the standard text input, gap from the 8 px step
- Preview → none. Two `.card-surface` panels in a `.field-group`, built from the real `ui/buttons`, link and highlight styles
- Logo on the public header and the sign-in screen → takes the slot of the mark it replaces; in the app only `DeckHeader` shows it, before the deck's name. `AppHeader` pages have Back there on a deck host and no mark

**Past bugs**:

- `2026-12-26-host-check-rate-limit`: a check that runs before each page multiplies any work in it. Branding is not loaded in `host-resolve`.
- `2026-12-26-landing-behind-service-worker`: service worker routes broke with query strings and on second visits. The offline test opens the app twice and with a query string.
- `2026-12-27-deck-host-404-loses-card`: the deck host's 404 must keep its sign-in link. The branded 404 test asserts it.
- `2026-12-29-button-rows-wrap`: picture actions use `ButtonRow`, checked at 320 px in both languages.
- `2026-12-23-sign-in-button-staircase`: the sign-in screen is reshot and judged by itself, with and without a logo.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome and iOS Safari (install icon)

**Project Type**: pnpm monorepo — API + worker, PWA, shared packages

**Performance Goals**: no new request on page load; one added indexed query on `/config`, the manifest and each public page rendered for a deck host

**Constraints**: web initial bundle ≤ 150 KB gzip (the derivation is imported only by the settings screen); same origin; the content policy allows no inline script

**Scale/Scope**: a handful of branded decks

## Constitution Check

*GATE: passed before research and again after design. One justified exception, see Complexity Tracking.*

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | `routes/deck-branding.ts` parses, `branding.service` decides, `deck-branding.repo` and `deck-branding-changes.repo` hold the SQL; access through `authorize()` and `can('deck.brand')` |
| II. One source of truth for contracts | `schemas/deck-branding.ts` and the `host.branding` addition in `schemas/config.ts`; `pnpm api:openapi` |
| III. Invariants live in the database | colour format, "overrides need a brand colour" and the change record's values are CHECKs; picture references are foreign keys; down file written by hand |
| IV. Private by default | settings are owner-only; the public result carries colours and pictures only for an active domain; a private deck's logo is visible at sign-in, and the owner is told first (FR-030) |
| V. Tests at the right tier | unit for the maths and consumers, integration for rules and SQL, one `@full` spec; table below |
| VI. Lean, offline-first web | finished values come with `/config`; the section is part of the lazy settings screen; subpath import; offline copy from the existing cache |
| VII. Simple, optional, deployable | no dependency, no env var, additive migration; without Cloudinary the picture fields are hidden and colours work |
| VIII. Accountable by default | audit row per change, event per change and refusal; exception for limits as constants below |
| IX. Reuse before writing | signed uploads, asset checks, sweep, `purgeDeck`, delivery transformations, `CoverField`, `DomainSection` pattern; only the colour maths is new |
| X. One UI system | siblings named above; tokens and `ui/` primitives only; screenshots per UI task |

**Pruned while planning** (constitution IX): a `DELETE` route (an all-empty save is the reset), a branding field on the deck DTO, branding in `host-resolve`, a separate button colour per theme, a dark-theme logo, a `/brand.css` endpoint, a separate upload flow for logos, a stored copy of derived colours, a colour library, a new metric.

## Decisions this plan pins down

| ID | Decision | ADR? |
|----|----------|------|
| D761 | One `deck_branding` row per branded deck, pictures as foreign keys | ADR-106 |
| D762 | One pure module derives the palette; the server resolves it for the site | ADR-106 |
| D763 | Derivation: mix toward black or white until the contrast rules hold | no |
| D764 | Overrides are checked against the theme's fixed backgrounds and refused when unreadable | ADR-106 |
| D765 | The outline carries the button's visibility; state fills use it too | no |
| D766 | One read function, with the active domain in its query | ADR-106 |
| D767 | The app is branded before its first render, and offline from the existing cache | no |
| D768 | Logo and icon are ordinary deck images; no SVG | no |
| D769 | Icons are delivery transformations | no |
| D770 | Share pictures: colour and name drawn, logo laid over at delivery | no |
| D771 | Owner-only permission `deck.brand`; full replace | no |
| D772 | Append-only change record plus `deck.branding` events | no |
| D773 | The installed icon follows the deck (changes D610) | ADR-106 |
| D774 | Browser bar in the button's colour | no |
| D775 | Changes show within five minutes | no |

## Project Structure

### Documentation (this feature)

```text
specs/074-deck-branding/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/           # api.md, ui.md
├── checklists/
├── tasks.md
└── implementation-notes.md  # written during /speckit-implement
```

### Source Code (repository root)

```text
packages/shared/src/
├── branding/index.ts            # new: colour maths, derivation, picture limits, delivery strings (+ test)
├── schemas/deck-branding.ts     # new: request, response, HostBranding (+ test)
├── schemas/config.ts            # host.branding
└── authz/{permissions,can}.ts   # deck.brand
packages/db/
├── src/schema/deck-branding.ts  # new: both tables
└── migrations/0050_deck_branding.sql + down/

apps/api/src/
├── routes/{deck-branding,config,manifest}.ts     # first one new
├── services/branding.service.ts                  # new, with branding.events.ts
├── repositories/{deck-branding,deck-branding-changes}.repo.ts  # new
├── repositories/assets.repo.ts                   # sweep keeps branding pictures
├── services/public-pages.service.ts, public/layout.ts          # header, head, colour rule
├── share/{share.service,og-template,content-hash}.ts           # branded picture
├── access/route-scope.ts, privacy/personal-data.ts             # classification
apps/api/test/deck-branding.int.test.ts           # new

apps/web/src/
├── deck-admin/{BrandingSection,ColorField,BrandingPreview}.tsx, branding-copy.ts  # new
├── deck-admin/DeckAdminScreen.tsx
├── app/{host,brand}.ts          # brand.ts new: applies tokens, icons, theme colour
├── main.tsx, theme/theme.ts, styles.css
├── deck-header/DeckHeader.tsx, routes/sign-in.tsx

e2e/tests/full/custom-domain-branding.spec.ts     # new
docs/design/custom-domains.md, docs/adr.md, docs/architecture.md, CLAUDE.md
```

**Structure Decision**: the colour module and schemas go to `shared` because the API and the settings screen both need them. The API gets its own service rather than more of `domains.service`: branding belongs to the deck and outlives a domain. No Caddy, worker or infra change.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001, FR-002 active domain only, kept otherwise | repo query (D766) | `deck-branding.int.test.ts`, int; `custom-domain-branding.spec.ts`, full |
| FR-003 not-connected and "too many requests" pages unchanged | no code path | existing `custom-domain-hosts.spec.ts`, full; `layout.test.ts`, unit (exact output without branding) |
| FR-004, FR-006 colour format; overrides need a brand colour | CHECKs, schema | `deck-branding.int.test.ts`, int; `schemas/deck-branding.test.ts`, unit |
| FR-005, FR-007, FR-008, FR-009, SC-003 readable for every brand colour | derivation | `branding/index.test.ts`, unit (a grid over all colours) |
| D763 backgrounds equal the CSS tokens | test only | `apps/web/src/styles.test.ts` and `apps/api/src/public/layout.test.ts`, unit |
| FR-010, SC-004 unreadable override refused | service | `branding.service.test.ts`, unit; `deck-branding.int.test.ts`, int |
| FR-011 browser bar, kept on theme change | `brand.ts`, `theme/theme.ts`, layout, manifest | `brand.test.ts`, `theme.test.ts`, unit; `manifest.int.test.ts`, int |
| FR-012, FR-013 pictures checked | service | `deck-branding.int.test.ts`, int |
| FR-014, FR-015 logo or name | layout, header, sign-in | `layout.test.ts`, `DeckHeader.host.test.tsx`, `-sign-in.test.tsx`, unit; screenshots |
| FR-016, FR-017 icons | `iconTransformation`, manifest | `branding/index.test.ts`, unit; `manifest.int.test.ts`, int |
| FR-018, SC-007 sweep keeps used pictures, takes replaced ones | `assets.repo` | `media-sweep.int.test.ts`, int |
| FR-020, FR-021 share pictures; neutral one untouched | share service | `share.service.test.ts`, `content-hash.test.ts`, unit |
| FR-022 owners only | `can()` | `can.test.ts`, unit; `deck-branding.int.test.ts`, int |
| FR-019, FR-023, FR-024, FR-025, FR-030 editing screen | `BrandingSection` | `BrandingSection.test.tsx`, unit; spec, full |
| FR-026 fresh within five minutes | `purgeDeck`, cache headers | `deck-branding.int.test.ts`, int |
| FR-027 no Gobbit colours first | `main.tsx`, `styles.css` | `custom-domain-branding.spec.ts`, full |
| FR-028 offline; FR-002 an error answer never uses the kept look | cached `/config` | `custom-domain-branding.spec.ts`, full; unit test of T034 |
| FR-029 record of changes | same transaction | `deck-branding.int.test.ts`, int |
| SC-006 main site unchanged | D766 | `custom-domain-branding.spec.ts`, full |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids only) | Level | Watched | Alert threshold | Test |
|----------|-------------------|--------------------|-------------------|-------|---------|-----------------|------|
| Branding saved or reset | `deck_branding_changes` row and `deck.branding` event | `updated`, `reset`, `unchanged` | requestId, deckId, actorId, changed part names | info | instance (who branded a sign-in screen); aggregate in `gobbit_decisions_total` | none, a rare owner action | `deck-branding.int.test.ts`, int; `branding.service.test.ts`, unit |
| Branding refused | `deck.branding` event | `refused` · `not_owner`, `unreadable_color`, `bad_image` | requestId, deckId, actorId | info | refusal rate by event | none beyond the shared refusal alert | `branding.service.test.ts`, unit |

Not decisions about a person: falling back to the deck's name when a picture is missing, and showing Gobbit's look while a domain is not active (the domain's own events already record that).

**Operator controls**: none new. An abusive logo is handled like an abusive domain: a platform admin removes the domain (`DELETE /admin/domains/{id}`), and the branding stops showing with it. `deck_branding_changes` says who set it.

## Needs approval

Nothing: no env var, no dependency, no external account.

## Rollout

- **Migrations**: `0050_deck_branding`, additive, reversible, no backfill. The down file drops both tables.
- **Env / config**: none
- **API client**: `pnpm api:openapi` yes
- **Deploy order / flags**: normal flow. An old app with a new API ignores `host.branding`; a new app with an old API treats a missing value as no branding.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| A logo imitates another organisation on a sign-in screen | L / H | only a platform admin connects a domain, and can remove it; the address is visible; "Powered by Gobbit" stays; lasting record |
| A screen uses an accent colour on a background the list does not know | M / M | background lists tested against the tokens; screenshots with a yellow, a red and a black brand colour |
| iPhone ignores the icon link set by the app | M / L | real-device check in `quickstart.md` with the fallback written down |
| Logo unreadable on one theme | M / L | both headers in the preview, help text |
| Installed phones and chat services keep old pictures | H / L | told in the section; outside our control |

## Settle before starting

- [ ] D761–D775, ADR-106 and migration number `0050` are still free on `origin/main`

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| VIII: contrast ratios and picture limits are code constants, not env-tunable | the browser and the server must agree on them, and a lower contrast would break a promise of the spec | env vars would need the maintainer's approval, a way to reach the browser, and give an operator nothing useful to tune |
