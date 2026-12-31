# Data model: Deck branding

Migration `0049_deck_branding.sql` with a hand-written down file. Additive: two new tables, no backfill. This file is the only place where field constraints are defined.

## `deck_branding`

One row per branded deck.

| Column | Type | Constraint |
|--------|------|------------|
| `deck_id` | `uuid` | primary key, FK `decks(id)` ON DELETE CASCADE |
| `brand_color` | `text` null | CHECK `~ '^#[0-9a-f]{6}$'` |
| `button_color` | `text` null | same CHECK; override |
| `accent_light` | `text` null | same CHECK; override |
| `accent_dark` | `text` null | same CHECK; override |
| `icon_background` | `text` null | same CHECK; override |
| `logo_asset_id` | `uuid` null | FK `assets(id)` ON DELETE SET NULL; indexed |
| `icon_asset_id` | `uuid` null | FK `assets(id)` ON DELETE SET NULL; indexed |
| `updated_at` | `timestamptz(3)` | not null, default now, existing auto-timestamp trigger |

CHECK `deck_branding_overrides_need_brand`: `brand_color IS NOT NULL OR (button_color, accent_light, accent_dark and icon_background are all NULL)`.

Rules the service enforces (they need other rows or colour maths):

- `accent_light` and `accent_dark`: contrast ≥ 4.5:1 on every background of their theme (`BRANDING_BACKGROUNDS` in `@gobbit/shared/branding`).
- `logo_asset_id` and `icon_asset_id`: an `assets` row with this `deck_id`, `kind = 'image'`, `rejected_at` null, `format` in `png`, `jpg`, `webp`, and known width and height.
- Logo size: shorter side ≥ 64 px, width ≤ 8 × height, height ≤ 2 × width.
- Icon size: shorter side ≥ 192 px.
- A save that leaves every part empty deletes the row.

The two asset columns can become null through a media clean-up, so a row with nothing set is possible. It still counts as branded: the deck's name stays in place of Gobbit's mark until the next save, which deletes the row if it is empty.

## `deck_branding_changes`

Append-only audit record.

| Column | Type | Constraint |
|--------|------|------------|
| `id` | `uuid` | primary key |
| `deck_id` | `uuid` | not null, FK `decks(id)` ON DELETE CASCADE; indexed with `created_at` |
| `actor_id` | `uuid` null | FK `users(id)` ON DELETE SET NULL |
| `action` | `text` | CHECK in `updated`, `reset` |
| `changes` | `text[]` | not null, CHECK not empty and a subset of `brandColor`, `button`, `accentLight`, `accentDark`, `iconBackground`, `logo`, `icon` |
| `created_at` | `timestamptz(3)` | not null, default now |

A save that changes nothing writes no row.

Personal data (`apps/api/src/privacy/personal-data.ts`): `deck_branding` has no person; `deck_branding_changes` is `unlink`, like `deck_domain_changes`.

## Derived values (never stored)

`BrandPalette`, from `resolvePalette(colors)`:

| Field | Meaning |
|-------|---------|
| `fill`, `onFill` | button colour and its text |
| `light`, `dark` | each `{ accent, edge, soft, cardSoft, highlight }` |
| `iconBackground` | icon and splash background |

`HostBranding`, what a deck's site receives when its row exists and its domain is active, else `null`: `{ palette: BrandPalette | null, logo: { publicId, width, height } | null, icon: { publicId, background } | null }`. `icon.publicId` is the icon picture, else the logo. `icon.background` is `#ffffff` without a brand colour.

## States

| Domain | Row | What shows |
|--------|-----|------------|
| active | present | the branding |
| active | absent | Gobbit's look on the deck's site, as today |
| pending, failed or none | any | Gobbit's look; the row is untouched |
