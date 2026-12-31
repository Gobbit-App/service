# Contracts: Deck branding

Schemas live in `@gobbit/shared` (`schemas/deck-branding.ts`). Field rules: `data-model.md`. Errors are `application/problem+json`.

## `GET /decks/{id}/branding` (route class `deck`, permission `deck.brand`)

`200`:

```json
{
  "brandColor": "#d21f3c",
  "overrides": { "button": null, "accentLight": null, "accentDark": "#ff8fa3", "iconBackground": null },
  "logo": { "publicId": "…", "width": 800, "height": 200 },
  "icon": null
}
```

An unbranded deck answers the same shape with every part `null`. A rejected picture is answered as `null`. `404` for someone who cannot see the deck, `403` for a member who is not an owner.

## `PUT /decks/{id}/branding` (same class and permission)

Body, strict, every field required:

```json
{
  "brandColor": "#d21f3c",
  "overrides": { "button": null, "accentLight": null, "accentDark": "#ff8fa3", "iconBackground": null },
  "logoPublicId": "…",
  "iconPublicId": null
}
```

Colours are accepted in either letter case and stored in lower case. `200` answers the `GET` shape. All parts `null` resets. The deck needs no domain: without an active one the branding is stored and shows nowhere.

| Status | `reason` | When |
|--------|----------|------|
| 400 | | body does not match the schema, including an override without a brand colour |
| 403 | `not_owner` | member who is not an owner |
| 404 | | the deck is not visible to the caller |
| 422 | `unreadable_color` | an accent override breaks the contrast rule; `errors` names `overrides.accentLight` or `overrides.accentDark` |
| 422 | `bad_image` | the picture is not this deck's, was rejected, or has the wrong kind or size; `errors` names `logoPublicId` or `iconPublicId`. An unknown picture and another deck's picture get the same answer |

Uploads use the existing `POST /decks/{id}/media/sign` and `POST /decks/{id}/media/assets`.

## `GET /config`

`host` gains `branding: HostBranding | null` (`data-model.md`). `null` on the main host's `host: null`, and when the deck has no branding. Cache header unchanged.

## `GET /manifest.webmanifest` on a deck host

With a palette: `theme_color` = `fill`, `background_color` = `iconBackground`. With an icon: `icons` holds 192 and 512 px `any` and 512 px `maskable` addresses (D743), and `background_color` = `icon.background`. Otherwise as today.

## Public pages on a deck host

- `<head>`: `<link rel="icon">` and `<link rel="apple-touch-icon">` from the icon, `<meta name="theme-color">` from `fill`, and one generated `:root` rule after the fixed style. Only values that passed the colour schema are written into it.
- `<header class="site">`: the logo with `alt` = deck name in place of Gobbit's mark and word, or the deck's name as text when `logo` is null. An image that fails to load shows its `alt` text.
- Every page rendered for that host, the 404 and the report pages included. The 503 (not connected) and 429 (too many requests) pages are unchanged.

## `@gobbit/shared/branding`

Free of Zod, so the web can import it.

| Export | Contract |
|--------|----------|
| `BRANDING_BACKGROUNDS` | `{ light, dark }`, the backgrounds text can sit on; a test keeps them equal to the CSS tokens |
| `contrast(a, b)` | WCAG ratio of two hex colours |
| `recommend(brandColor)` | the four recommended colours |
| `resolvePalette({ brandColor, overrides })` | `BrandPalette` |
| `readableAccent(color, theme)` | the colour itself when it passes, else the nearest passing one |
| `LOGO_LIMITS`, `ICON_LIMITS`, `BRANDING_FORMATS` | picture rules for the form and the server |
| `iconTransformation(size, background, purpose)`, `LOGO_TRANSFORMATION` | delivery strings shared by the API and the web |
