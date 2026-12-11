# Contracts: Custom deck domains

Errors are `application/problem+json`. "404" means the plain member 404, with no hint that anything
exists (D35). Every route below is classified in `route-scope.ts` (D599).

## Host behaviour (all paths)

| Request host | Result |
|--------------|--------|
| host of `APP_URL` | as today, plus the main-domain rules below |
| active domain, live deck | served as that deck (below) |
| failed domain, or offline deck | 503, plain "not connected" page in the deck's language, no deck content, `Cache-Control: no-store` |
| anything else | 421 "misdirected request", plain text, nothing built from the host |

### On an active deck host

| Path | No session cookie | Scoped session |
|------|-------------------|----------------|
| `/`, `/c/<category>`, `/i/<id>`, `/search` | public page of the deck (API, as `/p/<slug>…` today) when the deck is public; otherwise a 302 to `/sign-in` | SPA |
| `/sign-in`, `/share`, other SPA paths | SPA | SPA |
| `/s/<id>`, `/s/invite` | share preview or invite landing, this deck only | same |
| `/sitemap.xml`, `/robots.txt` | this deck only | same |
| `/manifest.webmanifest` | deck manifest (D610) | same |
| `/api/*` | API, with the scoped rules | same |
| `/api/auth/google/*`, MCP paths | 404 (FR-012, FR-020) | 404 |

Any other deck, slug or item: 404.

### On the main host, for a deck whose domain is active

| Request | Result |
|---------|--------|
| `/p/<slug>…`, `/s/<id>` (card of the deck), `/s/invite?t=` (invite to the deck) | 301 to the same page on the custom host (no slug prefix) |
| any `deck`-class API route from a session | 404, `session.scope` `deck_on_domain` |
| `GET /decks` | the deck is listed with `domain.url`; the app shows it as a link (FR-015) |
| admin routes, export, account deletion, `POST /ingest` with an `ing_` token | as today |

## Admin (platform admins; everyone else 404)

Sibling: `routes/admin-decks.ts`.

### `GET /admin/domains`

200 `{ configured: boolean, cnameTarget: string | null, domains: AdminDomain[] }`

`AdminDomain = { id, deck: { id, name, slug, visibility }, hostname, status, checkedAt, statusChangedAt, createdAt }`

When `configured` is false (D612), `domains` still lists existing rows.

### `POST /admin/domains`

Body `{ deckId: uuid, hostname: string }` → 201 `AdminDomain` (status `pending`).

422 `reason` is one of `personal_deck`, `apex`, `invalid_hostname`, `main_domain`, `hostname_taken`,
`deck_has_domain`, `deck_not_found`, `not_configured` or `provider_error`. Each refusal logs
`domain.assign` `refused`.

### `POST /admin/domains/{id}/check`

Runs the D603 rule for this one domain now → 200 `AdminDomain`. When Cloudflare fails, the status is
unchanged and the answer is still 200 (`domain.check` `error` logged).

### `DELETE /admin/domains/{id}`

204. Deletes the row (its sessions, links and push subscriptions cascade) and writes the audit row
with `sessions_ended`, then deletes the Cloudflare hostname after commit (the sweep retries a missed
delete).

## Deck DTO (members)

`DeckDto.domain: { hostname, status, url? } | null`. `url` is present only while the domain is active.
Owners and co-owners see it in settings, read-only (FR-004). Other members get the same field; the
hostname is public DNS.

## Hand-off

### `POST /decks/{id}/handoff` (`account` class: main-domain session only)

Body `{ next?: string }` (a `safeNextPath` value in deck-host form, default `/`) → 200
`{ url: "<deck origin>/api/auth/callback?token=…" }`.

404 when the caller is not a member, or the domain is not active. The `magic_links` row is
purpose `handoff`, carries the domain, and lives 60 s (D601).

### `GET /api/auth/callback?token=` (existing, on any host)

| Link | Opened on | Result |
|------|-----------|--------|
| `domain_id` null | main host | as today |
| `domain_id` X | host of domain X, active | session with `domain_id` X, host-only cookie, 302 to `next` (deck-host path) |
| `domain_id` X | any other host | refused `wrong_host` → that host's sign-in screen |
| `handoff`, used or expired | | refused `used` or `expired` → sign-in screen |
| `handoff`, person no longer a member | | refused `not_member` → sign-in screen |

## Sign-in on a deck host

`POST /auth/magic-link` (existing) on a deck host stores the domain and mails a deck-host link, with
the copy in the deck's language. The registration gate is unchanged: an unknown address in waitlist
mode joins the waitlist, and its mails stay on the main domain in English (FR-013).

## Scoped sessions (summary of D599)

| Route | Scoped session |
|-------|----------------|
| `GET /decks` | `[this deck]` |
| `POST /decks`, `/me/profile` writes, `/me/ingest-tokens*`, `/me/export*`, `/me/deletion*`, `/auth/logout-all`, `/auth/token-exchange`, `/admin/*`, `/decks/{id}/handoff` | 403 problem `account-action` with `mainUrl`; `session.scope` `account_action` |
| `GET /me` | own identity without `location` (see plan, Settle before starting #3) |
| `PUT /me/analytics-consent`, `/me/push-subscriptions*`, `POST /members/lookup` | allowed; push stores the domain; lookup previews only mates of this deck |
| any `deck` route for another deck or the personal deck | 404, `session.scope` `other_deck` |

## `GET /config` (existing)

Gains `host: { deckId, slug, name, language, mainUrl } | null`, computed per request (the rest stays
cached).

## `GET /host` (internal, outside OpenAPI)

Used only by Caddy `forward_auth` (D606). Answers 200 with `X-Gobbit-Host: main | deck`, or the 421 or
503 response from the host table. Not reachable from outside: Caddy does not proxy `/host` to the API
under `/api`.

## Metrics (add to `docs/design/metrics.md` first)

| Metric | Type | Labels |
|--------|------|--------|
| `gobbit_misdirected_requests_total` | counter | none |
| `gobbit_deck_domains` | gauge | `status` |
| `gobbit_deck_domain_oldest_seconds` | gauge | `status` (pending, failed) |
