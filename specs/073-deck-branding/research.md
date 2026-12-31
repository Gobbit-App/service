# Research: Deck branding

Decisions D735–D749, continuing the project series. All paths are relative to the repository root.

## D735: Branding is one row per deck, in its own table

- **Decision**: a `deck_branding` table keyed by `deck_id`. A row exists only when something is branded. The logo and the icon are foreign keys to `assets`.
- **Rationale**: most decks have no branding and `decks` is read on almost every request, so it should not grow. The foreign keys give size, format and rejection state without copying them, and make a dangling reference impossible.
- **Alternatives considered**: columns on `decks` (loaded everywhere, seven nullable columns); a `jsonb` value like `users.avatar` (the colour format could not be checked per field as simply, and the copied dimensions could go stale); a column set on `deck_domains` (branding must survive the domain's removal, FR-002).
- **A row means branded**: a deck with a row but no usable logo shows its name in place of Gobbit's mark. The row, not its content, decides, so a logo that is rejected or cleaned up later never brings Gobbit's mark back.

## D736: One pure module derives the palette; the server resolves it for the site

- **Decision**: `@gobbit/shared/branding` holds the colour maths, the derivation and the readability check, with no dependency. The API resolves the finished palette and sends it to the deck's site. Only the settings screen runs the derivation in the browser, for the preview.
- **Rationale**: the public pages, the manifest, the preview picture and the app need the same values, and the app's initial bundle gets only the code that applies them (constitution VI).
- **Alternatives considered**: CSS `color-mix()` and relative colours (cannot check contrast, and do not exist in the manifest or in preview pictures); a colour library (a few dozen lines are enough, and `styles.test.ts` already has the contrast formula).

## D737: How the colours are derived

- **Decision**: per theme, with fixed background lists taken from the app's and the public pages' tokens:
  - *Accent*: the brand colour, mixed toward black (light) or white (dark) in 2 % steps until it has 4.5:1 on every background of that theme and on a 12 % tint of itself on the surface and the card.
  - *Button*: the brand colour unchanged. Text on it is `#ffffff` or `#000000`, whichever contrasts more.
  - *Button outline*: the button colour, mixed the same way per theme until it has 3:1 on every background.
  - *Soft background, card soft background, highlight*: the accent mixed into the surface or the card at a starting strength, reduced until the accent and the theme's text and muted colours have 4.5:1 on it (text only for the highlight).
  - *Icon background*: the brand colour at 12 % on white.
- **Rationale**: tried on 140,608 brand colours (every fifth value of each channel) in both themes: every one gave a full passing palette with visible soft backgrounds. Text on the button is never below 4.58:1. Without the 12 % condition some reds left no room for a soft background in the dark theme.
- **Alternatives considered**: steps in a perceptual colour space (nicer hues, more code, same guarantee; can replace the mixing later without a data change).

## D738: An override is checked against fixed backgrounds only

- **Decision**: an accent override passes when it has 4.5:1 on every background of its theme. Soft backgrounds then adapt to it and can shrink to nothing. The colour offered instead is the first passing one on the way to black or white. Button and icon-background overrides always pass.
- **Rationale**: the owner gets one clear rule. A check against a derived tint would refuse a colour because of something the owner cannot see.
- **Alternatives considered**: silent correction (the owner saves one colour and sees another); a warning only (unreadable text reaches readers).

## D739: The button's outline carries its visibility, and state fills get it too

- **Decision**: `--color-accent-edge` is the outline. Places that show a state with `--color-accent-fill` and no outline (the checked toggle, current and pressed chips, counters, progress) use the edge token for their border.
- **Rationale**: a white or pale yellow brand would otherwise make a checked toggle vanish on a light card. For Gobbit's own colours the change is a slightly deeper green line.
- **Alternatives considered**: 3:1 for the fill itself: Gobbit's mint has about 1.4:1 on the light page, and all light brands would be refused.

## D740: Branding is read where it is used, and the active domain is part of the query

- **Decision**: `branding.service.forDeckHost(deckId)` runs one query that joins `deck_domains` on `status = 'active'` and the two assets where they are not rejected. Its callers are `GET /config`, the manifest, the public pages (when one is rendered, never for a cached one) and the share pictures.
- **Rationale**: the domain rule (FR-001, FR-002) is enforced in one place. `host-resolve` runs on every request, including Caddy's check before each page, so it stays as it is.
- **Alternatives considered**: loading it in `host-resolve` (a wider query on every request for four users of it).
- **Exception**: the 429 page is written by the rate limiter, before any deck is looked up. It stays unbranded, because a query per refused request would undo what the limiter is for.

## D741: The app is branded before its first render, and offline

- **Decision**: `main.tsx` already waits for `/api/config` before it renders, so `config.host` gains `branding` and `setDeckHost` writes the colour tokens on `<html>`, the theme colour and the icon links. The page glow is hidden while the app's root is empty. `main.tsx` stores each `ok` answer in the `gobbit-host` cache, which the service worker already uses, and reads it only when the request itself fails (no network). An error answer, such as the 503 of a failed domain, never uses the copy (FR-002), and a cache that cannot be read or written never stops the app from starting. The worker alone refreshes that copy only when it starts, which can be days apart. Logo pictures are already kept offline by the worker's rule for Cloudinary images.
- **Rationale**: no new request, no inline script (the content policy forbids it) and no proxy change. The offline step also closes a gap recorded in `docs/design/custom-domains.md`: with no answer the app forgot that it was on a deck's domain.
- **Alternatives considered**: a `/brand.css` file (a second blocking request); a copy in `localStorage` (a second source to keep in step).
- **Limit**: the browser shows Gobbit's tab icon until the configuration arrives.

## D742: Logo and icon are ordinary deck images

- **Decision**: uploads use the existing signed flow for deck images. Saving checks the `assets` row: this deck's, an image, not rejected, `png`, `jpg` or `webp`, and the size rules of FR-013. The clean-up query counts `deck_branding` references. The foreign keys are `ON DELETE SET NULL`.
- **Rationale**: reuses signing, recording, verification and clean-up. SVG is refused because it can carry script.
- **Alternatives considered**: a separate folder and signature as for profile photos (that flow exists because a profile photo has no deck).
- **Check before saving**: the asset's size comes from the browser until the hourly check verifies it. A false size only affects the owner's own logo, and a rejected picture disappears by the query of D740.

## D743: Icons are delivery transformations

- **Decision**: from the icon picture, or the logo, with `<bg>` the icon background:
  - 32, 180, 192 and 512 px, purpose `any`: `c_pad,w_<n>,h_<n>,b_rgb:<bg>/f_png`;
  - 512 px maskable: `c_pad,w_288,h_288,b_rgb:<bg>/c_mpad,w_512,h_512,b_rgb:<bg>/f_png`, which keeps the whole picture inside the circle Android may cut.
- **Rationale**: nothing to generate, store or purge; a new picture or colour is a new address. Both forms were tried on Cloudinary's public demo account and returned the right sizes.
- **To verify on a device**: Safari on iPhone uses the `apple-touch-icon` link in the live page when the site is added to the home screen. This is believed, not tested; see `quickstart.md`.

## D744: Preview pictures: colour and name are drawn, the logo is laid over at delivery

- **Decision**: for a branded deck the picture's accent and soft colour come from the light palette. In place of Gobbit's lockup it shows the deck's name, or leaves the space empty when there is a logo, which is added by a delivery overlay like the existing cover panel. The content hash gains `{ accent, soft, hasLogo }` only when branding applies.
- **Rationale**: a new logo needs no new render, a colour change re-renders each picture on its next request, and unbranded decks keep their hashes, so nothing is regenerated for them. One stored picture per card is enough: while the domain is active the main site redirects these links to it.
- **Alternatives considered**: drawing the logo into the picture (a download within the 3-second render limit); a second stored picture per card.

## D745: One owner-only permission and a full replace

- **Decision**: a new permission `deck.brand` for the `owner` role. `GET` and `PUT /decks/{id}/branding`. `PUT` replaces everything; all parts empty deletes the row and is the reset.
- **Rationale**: `deck.update` also belongs to maintainers. A full replace has no partial states, and the form always holds everything. The save locks the deck's row first, as there may be no branding row to lock yet, so two saves at once run one after the other and each records what it really changed.
- **Alternatives considered**: a field on `PATCH /decks/{id}` (mixed permissions in one body); a separate `DELETE` (a second path to the same state).

## D746: Every change is an audit row, every refusal an event

- **Decision**: `deck_branding_changes`, append-only, written in the same transaction as the change, with the names of the changed parts and no values. `deck.branding` decision events for changes and refusals.
- **Rationale**: a logo on a sign-in screen can be misused to imitate someone, so who set it must be traceable for longer than logs live. Follows `deck_domain_changes`.

## D747: The installed icon follows the deck (changes D610)

- **Decision**: with a logo or an icon picture, a deck host's manifest and touch icon use it. Without either they stay Gobbit's. The splash background is the icon background and the frame colour is the button colour.
- **Rationale**: the maintainer asked for it. D610 kept the icon because 062 had no picture to use.

## D748: The browser bar has the button's colour in both themes

- **Decision**: `theme-color` is the button colour when a brand colour is set, in the app and on public pages. `applyTheme` keeps it when the theme changes.
- **Rationale**: one recognisable colour, and browsers pick a readable text colour on it themselves.

## D749: A change shows within five minutes

- **Decision**: `/config` and the manifest keep their five-minute cache. Saving calls `purgeDeck`, so public pages change at once on the server and after their own cache in a browser. A domain that fails or is removed does not purge: the deck's own address stops answering at once, and a main-site page made before can name a branded preview picture until its five minutes are over.
- **Rationale**: the same delay as a changed deck name today, and no cache on the way to every page load has to go.

## Durable decision

**ADR-105: a deck's look is data, resolved on the server and shown only on its active domain** (D735, D736, D738, D740, D747).
