# Custom deck domains (Phase 12, `specs/062-custom-deck-domains`, ADR-095)

A shared or communal deck can be served on a hostname its community owns (`recipes.example.org`).
Cloudflare for SaaS terminates TLS for the hostname; the request reaches the same `web` image and API
as the main domain. Decisions D597-D616 are in `specs/062-custom-deck-domains/research.md`; this page
is how the code behaves.

Off until `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` are both set (D612): assignment answers
`not_configured`, the check job does nothing, and any non-main host still answers 421.

## Host resolution (D597)

`middleware/host-resolve.ts` runs first in `app.ts` (before metrics, `cors`, `csrf`, session auth). It
reads only `Host` (never `X-Forwarded-Host` or `Forwarded`): lowercased, one port and one trailing
dot dropped, anything that is not LDH labels or is an IPv4 literal is invalid. Then:

- `/health` passes on any host (probes send `Host: api:3000`).
- Exactly the `APP_URL` host: `main`. No suffix or prefix match.
- A `deck_domains` row with that hostname, `active`, on a live deck: `deck`, with
  `{ domainId, deckId, slug, name, language, hostname, origin }` on the request context. A main-only
  path (below) answers 404 here.
- A row that is `failed`, or whose deck is soft-deleted: 503 "not connected" page in the deck's
  language, `no-store`, `noindex`, no deck content. An offline deck (060) shares this path.
- Anything else, including a `pending` row: 421, counted by `gobbit_misdirected_requests_total`.

One indexed query, only for non-main hosts, no cache, so removal and failure apply on the next
request. Every deck URL is built from the stored hostname plus the scheme and port of `APP_URL`
(`origin` above), never from the request. A deck host is same-origin, so `CORS_ORIGINS` is unchanged.

`GET /host` (also `/api/host`; outside OpenAPI, class `anon`) is what Caddy's `forward_auth` calls: 200
with `X-Gobbit-Host: main|deck`, or the 421/503 response, which Caddy returns as it is.

## Route classes (D599)

`apps/api/src/access/route-scope.ts` gives every route one class, keyed `METHOD pattern`. A unit test
fails on a route without one. A scoped session (below) on an unclassified route is refused as
`account_action`.

| Class | Main-domain session | Scoped session | Routes (from `ROUTE_CLASSES`) |
| ----- | ------------------- | -------------- | ----------------------------- |
| `deck` | allowed, unless the deck has an active domain (404 `deck_on_domain`) | only its own deck (else 404 `other_deck`) | `/decks/:id` and everything under it, `/items/:id` and its actions |
| `scoped-ok` | allowed | allowed, narrowed to its deck | `/auth/logout`, `/me`, `/me/analytics-consent`, `/me/reader-language`, `/me/pending`, `/me/push-subscriptions*`, `GET /decks`, `/members/lookup`, `/shares/:id*`, `POST /ingest`, `GET /ingest/:id`, `/invites/preview`, `/invite-links/accept` |
| `account` | allowed | 403 `account-action` | `/auth/logout-all`, `/auth/token-exchange`, `/auth/reopen`, `/me/own-deck-note`, `/me/profile`, `/me/username/check`, `/me/avatar/*`, `/me/export`, `/me/deletion`, `/me/notification-preferences`, `/me/ingest-tokens*`, `POST /decks`, `POST /decks/:id/handoff` |
| `admin` | platform admins | 403 `account-action` | `/admin/waitlist*`, `/admin/decks*`, `/admin/domains*` |
| `anon` / `auth` | as without a domain | as without a domain, for the host's deck only | `/health`, `/host`, `/manifest.webmanifest`, `/config`, `/openapi.json`, `/sitemap.xml`, `/robots.txt`, `/waitlist`, `/waitlist/confirm`, `/public/:slug*`, `/p/:slug*`, `/`, `/search`, `/c/:category`, `/i/:itemId`, `/i/:itemId/report`, `/s/*`, `/auth/magic-link`, `/auth/callback` |
| `main-only` | as today | 404 on a deck host, for everyone | `/auth/google/*`, `/welcome`, `/welcome/joined`, `POST /welcome`, `/privacy`, `/webhooks/*` (any path under it, registered or not) |

`GET /me` on a scoped session lists only this deck, `isPlatformAdmin` false, no `location`. Narrowing
of the other `scoped-ok` routes: `GET /decks` lists this deck; `/me/pending` this deck's items; push
subscriptions are filtered and stored by `domain_id`; member lookup previews an email only for mates in
this deck; shares, ingest and invites answer 404 for another deck. `authorize()` reads the deck's
active domain in the membership lookup and throws the `other_deck` or `deck_on_domain` 404;
`middleware/route-scope.ts` records every refusal as a `session.scope` decision. `ing_` ingest tokens
and email-in call `authorize()` with `{ notASession: true }`; worker jobs never call it.
`DELETE /decks/:id`, `PATCH /decks/:id` and `PUT /decks/:id/owner` are `deck` class, so a scoped owner
can use them on the domain.

`middleware/deck-host-scope.ts` is the path-level 404 on a deck host: another deck's `/public/*`,
`/p/*`, `/s/<card>` and invite tokens answer like an unknown one.

The 404 page for a card, category or search on a deck host links to `/sign-in?next=<requested path>`,
so a signed-out member keeps the address. It does so for every such 404, whether or not the thing
exists; apart from that link the page is the same for all of them.

## Sessions and cookies (D598)

`sessions.domain_id` is null for the main domain. `authenticate` treats a session whose `domain_id`
differs from the request's resolved host as no session (`session.scope` `wrong_host`); a matching one
puts `scope: { deckId, domainId }` on the user.

On a deck host the cookie is `__Host-gobbit_session` (`lib/cookies.ts`): Secure even over the e2e
`http`, `Path=/`, never a `Domain`, whatever `COOKIE_DOMAIN` says. Session auth reads only that name
there and ignores a plain `gobbit_session`, because a sibling subdomain can set a parent-domain cookie
but never a `__Host-` one. The main host keeps `gobbit_session`. Caddy's cookie matchers accept both.

Magic links carry `domain_id` too (D600): a sign-in link asked for on a deck host, an invite mail sent
while the domain is active and a hand-off store it, and `consume` refuses a link opened on another host
(`wrong_host`) and makes the session with that `domain_id`. Mail links are
`<deck origin>/api/auth/callback?token=...`. Callback redirects are relative, so the browser stays on
the host; `next` stays a `safeNextPath` value.

Sign-out on a deck host answers `Clear-Site-Data: "cache", "storage"` (`routes/auth.ts`), clearing the
persisted query cache, drafts and the service worker for that origin. The 503 page does not send it.

## CSRF per host (D614)

`middleware/csrf.ts` takes its origin check from the resolved host: a deck host accepts exactly its
own origin; the main host accepts `CORS_ORIGINS` plus the `API_URL` origin, never a deck origin.
`Sec-Fetch-Site` passes only `same-origin` (`same-site` is refused, because a sibling subdomain is
same-site). A request with an `Authorization` header skips the check, as before: the bearer is then the
only credential. Login CSRF (luring someone into a sign-in link or hand-off made for the attacker's own
session) is a known class of magic links, accepted in ADR-095; a hand-off lives 60 s.

## Hand-off (D601)

`POST /decks/{id}/handoff` (class `account`, so a scoped session cannot call it) needs a main-domain
session of a member and an active domain. It stores a `magic_links` row, purpose `handoff`, with the
domain, a validated `next` path and `HANDOFF_TTL_MS` (60 s), and answers `{ url }` on the deck host.
The existing callback consumes it once and re-checks membership. Refusals: `used`, `expired`,
`invalid`, `wrong_host`, `not_member`, each showing the host's sign-in screen; each writes an
`auth.handoff` decision. The main host refuses any link that has a `domain_id`, so nothing on a deck
host can create a main-domain session. The deck switcher and the deck list open a deck with a domain
through this call.

## Links (D607)

- `domains/deck-origin.ts` `deckOrigin(deckId)` gives the deck's active-host origin
  (`{ url, deckHost: true, domainId }`) or the main origin. A `pending` or `failed` domain counts as
  none. Share URLs and previews, public page links, invite mails and invite links, deck sign-in mails
  and the sitemap use it (`share/wiring.ts`, `services/index.ts`), and so does the card link in a
  reminder mail (`push/push-wiring.ts`; its settings link stays on the main origin, settings being
  account-wide). `publicPath`/`publicUrl` take that origin object; on a deck host paths have no
  `/p/<slug>` prefix.
- On the main host, `middleware/main-domain-redirect.ts` (GET only) sends `/p/<slug>...` of a deck with
  an active domain to the same page there with a 301 and `Cache-Control: private, max-age=86400`, and
  `/s/<card>` and `/s/invite?t=` with a 302 and `no-store` (a share or invite URL can be a capability).
  The target comes from the stored hostname.
- Sitemap and robots: a deck host lists only its deck; the main sitemap skips decks with an active
  domain. The page-cache key includes the host, and `purgeDeck` purges the host's key too.
- Pages use the deck's name for the title and `og:site_name` on a deck host. `/waitlist` joins from a
  deck host keep main-domain links (FR-013).
- Push: a deck's notifications go only to subscriptions whose `domain_id` equals its active domain, or
  null when it has none (D609).

## Lifecycle

Status: `pending` -> `active` -> `failed` (`services/domains.service.ts`, `nextStatus`).

- **Assign** (`POST /admin/domains`, admin screen `/admin/domains`): refusals `personal_deck`, `apex`
  (`tldts`, public-suffix aware), `invalid_hostname`, `main_domain` (the main host or anything under
  it), `hostname_taken`, `deck_has_domain`, `deck_not_found`, `not_configured`, `provider_error`. It
  creates the Cloudflare custom hostname (HTTP validation, DV) and the row in `pending`, with a
  `deck_domain_changes` row.
- **Check**: pending becomes active when Cloudflare reports `status` and `ssl.status` both `active`.
  Active becomes failed on `moved`, `deleted`, `blocked`, or a 404 for the hostname id. A network
  error, timeout or 5xx changes nothing (`domain.check` `error`). A failed domain is never polled and
  never revived by a check. Jobs: `domain-check-pending` every 10 minutes, `domain-check-active`
  hourly, `domain-sweep` daily at 03:15.
- **Failure and removal** end everything bearing the domain in the status-change transaction: its
  sessions are revoked, its unconsumed `magic_links` expire, and the deck's open invite links created
  since the domain last turned active are revoked. A typed invite (`deck_invites`) keeps its row. The
  counts go in the audit row and in `domain.sessions_ended`. Removal then deletes the row and the
  Cloudflare hostname after commit.
- **Restore** (`POST /admin/domains/{id}/restore`, platform admin only, D615): only for a failed
  domain. It PATCHes the hostname to re-run validation, or creates it again if Cloudflare answers 404
  (it deletes a `moved` hostname after about 7 days), and stores the new `provider_id`. On the active
  pair the row becomes active; otherwise 409 `not_ready` and the status stays failed. Sessions, links
  and invites are not brought back.
- **Deck delete** removes the domain in the same transaction (`removeForDeck`, reason `deck_deleted`).
  Hand-over and waiting for an owner leave it. Erasing a deck cascades in the database; the daily sweep
  deletes the leftover hostname.
- **Sweep** lists the zone and deletes a hostname only when its id is in
  `deck_domain_changes.provider_id` and in no `deck_domains` row (D616). It lists one page (Cloudflare
  returns 20 by default), so a larger zone leaves orphans for a later run.
- **Signals**: decisions `domain.assign`, `domain.check`, `domain.restore`, `domain.sweep`,
  `domain.sessions_ended`, `session.scope`, `auth.handoff`; gauges `gobbit_deck_domains{status}` and
  `gobbit_deck_domain_oldest_seconds{status}` carry the stuck-pending/failed alert.

## White-label, install and offline (D608, D610)

- `GET /manifest.webmanifest` (`routes/manifest.ts`, class `anon`) answers the deck's manifest on a
  deck host: `name` and `short_name` are the deck's name, `start_url` and `scope` `/`, `share_target`
  `/share`, Gobbit icons kept. Caddy sends it there when `forward_auth` says `deck`; the main host keeps
  the static file.
- The SPA sets `document.title` from the deck. API-rendered pages carry a "Powered by Gobbit" footer
  and a privacy and a take-down link (`public/layout.ts`); `data-domains` of the analytics tracker is
  the current host, in both the pages and the SPA.
- `config.host` (`{ deckId, slug, name, language, mainUrl } | null`) is computed per request. The
  router rewrites browser paths `/x` to `/d/<slug>/x` and back, so routes and `deckHref` are unchanged.
  Account destinations render as document links to `mainUrl`; the "Continue on the main site" screen
  shows for an `account-action` problem.
- The service worker reads `host` from `/api/config` on start (network, else a copy in the
  `gobbit-host` cache). On a deck host navigations are network-first and never stored; the precached
  `/index.html` is the only offline fallback, so public HTML is never kept as the shell. The main host
  keeps its strategy and `/p/` denylist.

## The deck is the whole site

On a deck host the app shows nothing that only means something with several decks: no deck switcher,
no deck-kind mark in the header, no Back to a deck list (`backTarget` answers null on the deck's main
page), no deck picker when sharing, no deck name on Saved or notification rows, and no own-deck note (the API
leaves it out for a scoped session). `hostHref` keeps `/`, `/notifications` and `/join` on the host
(`host-routes.test.ts` places every top-level route); account pages still open on the main site
(FR-011), and the "Powered by Gobbit" footer stays (FR-017).

## Keeping a native app possible

Not planned yet. A later iOS/Android app fronts the main domain and also opens communities that have
their own domain. Direction (2026-12-26): the app holds one main-domain session and reads those decks
through the main API; it never calls a deck host. Until then, every change keeps these true:

1. **Main-domain credentials never go to a deck host**, and nothing there creates a main-domain
   session (D598, D601). The community controls that DNS.
2. **The `deck_on_domain` refusal stays in `authorize()` only.** It is a product choice (FR-015), not a
   security boundary: the app will need it relaxed. No feature may rely on a main-domain session never
   reaching a deck that has a domain.
3. **Deck-host paths map one to one to the main app**: `/x` is `/d/<slug>/x`. Shared links are
   permanent and become the app's deep links.
4. **Member features go through the typed API** (`@gobbit/api-client`), never a web-only path.

Known work for then: relax rule 2's check for the app's sessions, and add native device tokens with an
exception to the per-domain push filter (D609, `notifications.repo.ts` `recipients`), without notifying
someone twice who also installed the deck's site. For a deck host's links to open the app, the host has
to be listed in the app build. That is fine for a few partners. With many, stop listing them and have
deck-host pages offer an "open in the app" link on the main domain, the only host the app then needs.

## Caddy and Traefik

`apps/web/Caddyfile`: for HTML navigations (everything not under `/assets`, `/icons`, `/og`,
`/favicon.svg`, `/version.json`) `forward_auth` asks the API's `/host`. On a deck host without a session
cookie (either name), `/`, `/c/*`, `/i/*` and `/search` go to the API's public pages; with a cookie, and
for `/sign-in` and `/share`, the SPA is served. The exception is the visitor report form,
`/i/{id}/report`, which goes to the API with or without a cookie (064). Compose adds a second Traefik router on `web`,
`gobbit-domains`, `HostRegexp(`^.+$`)` at priority 1 with no certificate resolver (Cloudflare
terminates TLS); the API's `/host` refuses unknown hosts with 421.

## Deck-host surface review

| Surface | Rule on a deck host |
| ------- | ------------------- |
| `Host` | only `Host`, normalised, exact main match, else 421 (D597) |
| `/health` | any host, no deck data |
| `/host`, `/api/host` | `anon`, reveals only the host kind; no rate limit, because Caddy asks it on every page load, members' too |
| Form POSTs | exact deck origin, `same-site` refused (D614) |
| Session cookie | `__Host-gobbit_session` only (D598) |
| `/auth/callback` | link bound to the host, relative `Location` (D600) |
| `/webhooks/*`, `/welcome`, `/privacy`, `/auth/google/*` | 404 (`main-only`) |
| `/public/*`, `/p/*`, `/s/*`, `/invites/preview` | the host's deck only, else the unknown-deck 404 |
| `/stats/*` | as on the main host, no deck data in payloads |
| `/metrics` | never public (internal `METRICS_PORT`, ADR-092) |
| `/config` | `host` computed per request |
| Response headers | the Caddy block applies to every host: CSP with `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy strict-origin-when-cross-origin` |
| HSTS | not added; if ever added on a deck host, never `includeSubDomains` or `preload` |
| Edge cache | Cloudflare caches neither HTML nor JSON by default; a cache rule for HTML must skip requests with a session cookie, and `/api` gets none (runbook) |
| Browser storage | cleared on sign-out; otherwise readable by whoever serves the hostname later (residual risk) |
| Redirects from main | pages 301 with a 1-day private cache; share and invite links 302 `no-store` |

Residual risks (ADR-095): whoever controls a domain's DNS can repoint it and, until the next hourly
check sees `moved`, read cookies and sign-in or invite tokens sent to it. This is bounded by the hourly
check, the scoped session (one deck, no account actions, no `location`) and failure ending sessions,
links and invite links. Deck data persisted in a member's browser stays readable by whoever serves the
hostname later, until the member signs out or clears it.

## Operator runbook

**Cloudflare zone, once per environment (D616).** Use a SaaS zone with Custom Hostnames enabled and a
fallback origin (the CNAME target the community points at; the admin screen shows it). Create an API
token scoped to that zone only, with "SSL and Certificates: Edit", and set it as `CLOUDFLARE_API_TOKEN`
with `CLOUDFLARE_ZONE_ID` in that environment's Dokploy variables. One zone and one token per
environment: staging gets its own, and a token never leaves its environment's secrets (no repository
`.env`, no local copy, no CI secret outside the deploy job). Never add a cache rule
for `/api`. A cache rule for HTML must skip any request whose cookie contains `gobbit_session` (this also
matches `__Host-gobbit_session`): a deck host's `/`, `/c/*`, `/i/*` and `/search` are the public page
without the cookie and the app with it. The main host's `/p/*` rule is in `infra/README.md` § Edge cache.
Deck hosts have no rule yet; add one, with the same cookie check, only after this feature's demos pass
on a real domain.

**Tunnel.** `cloudflared` needs a catch-all ingress rule as its last entry, to `web`, so a custom host
reaches Traefik with its `Host` intact (a rule for the main host alone returns 404 for deck hosts).
Expect a few minutes before a new record wins over an existing wildcard.

**Cookies.** No environment may sit under another's `COOKIE_DOMAIN` (a production cookie would reach
it). Deck hosts never use `COOKIE_DOMAIN`.

**Assign.** Platform admin, `/admin/domains`: pick the deck and enter the hostname (a subdomain, not an
apex). Give the community the CNAME target shown. The pending check runs every 10 minutes; it turns
active when Cloudflare's hostname and certificate are both active.

**Check now.** The admin screen's button, or run a queue: `pnpm job:run domain-check-pending`,
`domain-check-active` or `domain-sweep` (the queue names; `domain-check` alone is not a queue).

**Restore.** A failed domain may have changed hands. Confirm with the community, out of band, that they
still control the DNS, then press Restore. If it answers `not_ready`, wait a few minutes and press it
again. Members must sign in again; old links and invite links stay dead.

**Remove.** The admin screen's Remove deletes the row and the Cloudflare hostname and ends the
domain's sessions and links. The host then answers 421.

**Bearer and CLI limit.** A main-domain session, a bearer one included (so the CLI), gets 404 for a
deck with an active domain, and a bearer cannot be exchanged on a deck host (`token-exchange` is
`account`). Import through the web app on the domain. `ing_` tokens made before the domain went active
keep working; a deck-bound one cannot be minted afterwards.

## Deviations from the plan

From `specs/062-custom-deck-domains/implementation-notes.md`:

- `/host` lost its per-IP limit (2026-12-26): it counted members' page loads in the anonymous read
  budget and answered 429 for the app itself after 600 an hour from one address.
- `cloudflare.ts` answers `not_found` for an HTTP 404 (other failures stay `provider_error`), so a gone
  hostname can be told from a flaky provider; the plan had one `provider_error`.
- The sweep reads one `list()` page, so a zone past 20 hostnames leaves orphans for a later run.
- `authorize()` has an opt-out `{ notASession: true }` for `ing_` tokens and email-in; the default is
  checked. `HttpError.scopeReason` carries the refusal reason to `middleware/route-scope.ts`, since
  `authorize()` has no logger or request id.
- The active-domain read in `authorize()` is a second query (`memberships.hasActiveDomain`) run in
  parallel with `findActive`, not part of it: one indexed query per call from a main-domain session.
- Paths that call `resolveRole` directly skip the scope check: `ingest.get`, `public-pages.service`,
  `invite-links.repo`, `ingest/sharer-role`, `access/inviter`.
- `POST /me/ingest-tokens` bound to a deck with an active domain is refused for both session kinds.
- Classes the plan table had no row for: `/host`, `/openapi.json`, `/sitemap.xml`, `/robots.txt`,
  `/s/*`, `/waitlist/confirm` are `anon`; `/welcome/joined` is `main-only`; `isMainOnlyPath` matches any
  path under `/webhooks/`. A scoped session on an unclassified route is refused as `account_action`.
- `hostRewrite` passes `/share` and `/auth` through as well as `/i` and `/sign-in`.
- `apps/web/src/main.tsx` awaits one `/api/config` fetch before first render (the router `rewrite`
  needs `config.host`): a round trip for every visitor and a double fetch of config; offline on a deck
  host it starts with no host. Not resolved; a cached host or Caddy-injected host would fix it.
- Caddy `forward_auth` puts the API on the path of every main-host HTML navigation: if the API is
  down, the main host's HTML fails too. `/version.json` is excluded (the image healthcheck calls it by
  IP, which the API refuses with 421).
- The service worker learns it is on a deck host from `/api/config` (D608 named no signal).
- A typed account URL on a deck host (for example `/settings/profile`) is rewritten under `/d/<slug>/`
  and shows "Page not found"; only menu links leave the host.
- Invites on a deck with an active domain, made from the main host, answer 404 (`deck_on_domain`).
- A scoped owner can use `DELETE`/`PATCH /decks/:id` and `PUT /decks/:id/owner` on the domain (D599
  lists no exception).
- Link origins (T072/T076). Kept on the main origin on purpose: admin and account-reopen mails, the
  DTO `origin`, the `/s/invite` page's canonical and image, the static OG image, waitlist and auth
  mails not about a deck, the landing page, the settings link in reminder mails. Not ticked, because
  no test covers `og:url` and `og:site_name` on a deck host, or the main-origin fallback of sign-in
  mails and the sitemap while a domain is pending or failed.
- FR-019: the footer links on a deck host point at the main site's `/privacy` and `/privacy#take-down`
  (`public/layout.ts`; `/welcome` until E7a). Error and not-found pages carry no footer.
- E2E hostnames: `recipes.localhost` cannot be assigned (`tldts` has no suffix for `localhost`, and any
  `*.localhost` sits under a `localhost` main host), so the stack uses the main host
  `gobbit-e2e.localhost` and deck hosts like `r<hex>.recipes.localhost`; no check was weakened. Node
  cannot resolve `*.localhost`, so `e2e/lib/localhost-dns.cjs` patches `dns.lookup` through
  `NODE_OPTIONS`, set by the runner.
- Traefik: the catch-all label is written in v3 syntax (`HostRegexp(`^.+$`)`). Traefik v2 reads
  `HostRegexp` arguments as `{name:regexp}` patterns, so on v2 the label must be
  `HostRegexp(`{host:.+}`)`. Which version production runs was not checked.
