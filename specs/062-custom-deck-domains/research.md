# Research: Custom deck domains

Decisions D597–D613 for [plan.md](./plan.md). D597–D601 and D603 are durable and become ADR-095.
PLAN Phase 12 cites D84–D91 from `docs/plans/custom-domains.md`, which is not in the repository; the
rules it states in `PLAN.md` are honoured below and the clarified spec amends one of them (main-domain
`/d/<slug>` no longer works while a domain is active, spec Clarifications Q2).

## Hosting facts (checked 2026-12-10)

From Cloudflare's documentation (Cloudflare for SaaS, custom hostnames):

- The Free plan includes 100 custom hostnames; more are billed per hostname. That covers the launch
  (one communal deck) and the near term. <https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/>
- API: `POST /zones/{zone_id}/custom_hostnames` with `{"hostname": "...", "ssl": {"method": "http", "type": "dv"}}`;
  `GET`, `PATCH`, `DELETE /zones/{zone_id}/custom_hostnames/{id}`; `GET /zones/{zone_id}/custom_hostnames?hostname=`.
  Bearer token with the zone's "SSL and Certificates: Edit" permission.
  <https://developers.cloudflare.com/api/resources/custom_hostnames/>
- A hostname is ready when `result.status = active` and `result.ssl.status = active`. HTTP domain
  control validation completes on its own once the customer's CNAME reaches the zone: no TXT record,
  no manual step. <https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/domain-support/hostname-validation/>
- `status = moved` means the hostname no longer points at the zone; Cloudflare deletes it after 7 days
  in that state. A `PATCH` re-runs validation. <https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/domain-support/hostname-validation/realtime-validation/>
- Traffic for a custom hostname goes to the zone's fallback origin (a proxied record in the SaaS zone),
  with the customer's hostname as `Host`. `GET /zones/{zone_id}/custom_hostnames/fallback_origin` returns it.
- Apex hostnames need apex proxying (Enterprise); subdomains only, as the spec already says.

### Tunnel spike (2026-12-12)

Confirmed by hand on the current zone:

- A locally managed tunnel whose only ingress rule is a catch-all (`- service: http://…`, no
  `hostname`) delivers custom-hostname traffic with the original `Host`. The path was a subdomain of a
  maintainer-owned domain, CNAME to the fallback origin, through the tunnel to an echo container.
  The request arrived with `Host: <custom host>`, `X-Forwarded-Proto: https` and `Cf-Connecting-Ip`.
- With HTTP validation, the hostname and its certificate were both active within minutes of the CNAME
  change. The community adds one CNAME and nothing else.
- A dashboard-managed tunnel only routes the hostnames it lists (anything else 404s), and Cloudflare's
  guide works around that by rewriting `Host`. So production's `cloudflared` must carry a catch-all
  rule to `web` as its last ingress entry, from a config file or the tunnel configuration API. Track I
  (I4) sets this up.
- A new tunnel and DNS record on a zone that already has a wildcard record to another tunnel took a
  few minutes before the specific record won. Expect this on first setup.

Still open (not blocking): how quickly a removed CNAME shows as `moved`. It only sets the gap before a
repointed domain loses its sessions, which the daily check bounds (D603).

## D597: Host resolved once per request, never trusted

- **Decision**: one API middleware, `host-resolve`, classifies `Host` before anything else:
  - **main**: the host of `APP_URL`;
  - **deck**: a `deck_domains` row with that hostname that is `active`, on a live deck;
  - **not connected**: a row that is `failed`, or whose deck is offline (060). Answers 503 with a
    plain "not connected" page and no deck content;
  - **misdirected**: anything else. Answers 421 and increments `gobbit_misdirected_requests_total`.

  The lookup is one indexed query, made only for non-main hosts, with no cache, so removal and failure
  take effect on the next request (SC-003). Every URL for a deck host is built from the stored hostname
  plus the scheme and port of `APP_URL` (`https` in production, `http://…:<port>` in e2e). Nothing is
  built from the request's `Host` (FR-008). CSRF compares `Origin` with the resolved host's origin.
  A custom host is same-origin, so `CORS_ORIGINS` is unchanged.
- **Rationale**: one choke point. The deck owner controls the hostname's DNS, so the host string itself
  must never reach a URL. A cache would only trade correctness for a query the main domain never makes.
- **Alternatives**: a host list in Caddy or Traefik (needs a deploy per domain); trusting `Host` and
  checking later (the spec forbids it); an in-process cache with invalidation (two processes, stale on
  removal).

## D598: Sessions are bound to a domain

- **Decision**: `sessions.domain_id` (null = main domain). `authenticate` treats a session whose
  `domain_id` differs from the request's resolved host as no session, and logs
  `session.scope` `refused` `wrong_host`. A scoped session puts `scope: { deckId, domainId }` on
  `CurrentUser`. Cookies on a custom host are host-only (no `Domain` attribute, whatever
  `COOKIE_DOMAIN` says). Failure revokes the domain's sessions (`revoked_at`) in the same transaction
  as the status change. Removal deletes the row, and its sessions cascade. A restored domain does not
  bring them back, because they are revoked rows, not a join on status (FR-005, US5-2).
- **Rationale**: the binding is in the database, so a captured cookie replayed on another host is just
  a missing session. "Sign out everywhere" (`revokeAllForUser`) and account closing already end every
  session, scoped ones included.
- **Alternatives**: separate cookie names per host (still needs a server-side binding); a join on
  `deck_domains.status` at authenticate (a restored domain would revive the sessions).

## D599: Deny by default, every route classified

- **Decision**: `apps/api/src/access/route-scope.ts` maps every route (method plus pattern, from
  `app.routes`) to one class:

  | Class | Main-domain session | Scoped session |
  |-------|---------------------|----------------|
  | `deck` (deck in the path or found from the item) | allowed unless the deck has an active domain | allowed only for its deck |
  | `scoped-ok` (own identity, consent, push, welcome, member lookup) | allowed | allowed, narrowed to its deck |
  | `account` (profile, settings, tokens, export, deletion, deck create, logout-all, token exchange) | allowed | refused, `account_action` |
  | `admin` | platform admins | refused, `account_action` |
  | `anon` / `auth` (public, share, sign-in, callback) | as today | as today, on the host's deck only |

  A unit test fails on any route without a class. That test, plus one integration test per class, is
  SC-002. Deck routes check the scope inside `authorize()`, which already runs on every deck action.
  It reads the deck's active domain in the same membership lookup and answers 404 when
  `scope.deckId ≠ deck.id` (`other_deck`), or when a main-domain session meets a deck whose domain is
  active (`deck_on_domain`, FR-015). Exempt from the main-domain refusal: platform admin routes, `ing_`
  send-in tokens (not sessions), export and account deletion (account services, no `authorize()`), and
  worker jobs (no session).
- **Rationale**: the `personal-data.ts` pattern (a test fails on an unclassified table) applied to
  routes. A blanket `/me/*` refusal would break consent and push on the custom domain (FR-010, FR-023);
  a deny list would miss the next route someone adds.
- **Alternatives**: path-prefix rules in middleware (`/items/{id}` carries no deck); a check in each
  service (38 `authorize()` call sites already funnel into one function).

## D600: Every sign-in token is bound to a domain

- **Decision**: `magic_links.domain_id` (null = main). A sign-in link asked for on a custom host, an
  invite mail sent while the deck's domain is active, and a hand-off (D601) store the domain. `consume`
  refuses a link whose `domain_id` differs from the host it is opened on, and makes the new session
  with that `domain_id`. Mail links are `<deck origin>/api/auth/callback?token=…`. Invite links (052)
  carry no domain: one made while the domain is active points at it, and `/s/invite` on the main domain
  for such a deck redirects there permanently, like a share link. Waitlist joins from a custom host
  keep their main-domain links (FR-013).
- **Rationale**: the same rule as sessions, on the one table every sign-in path already uses.
- **Alternatives**: signed URLs with the host inside (a second token format).

## D601: Hand-off is a magic link with purpose `handoff`

- **Decision**: `POST /decks/{id}/handoff` (main-domain session, a member of the deck, domain active)
  creates a `magic_links` row: purpose `handoff`, the domain, a validated `next` path, and a 60-second
  expiry (`HANDOFF_TTL_MS`, a code constant). It answers `{ url }` on the custom host. The main app
  navigates there, and the existing callback consumes it once. Refusals are `used`, `expired`,
  `invalid`, `wrong_host` or `not_member` (membership re-checked at consume), and each shows the
  host's sign-in screen. Nothing on a custom host can create a main-domain session: the route is
  `account` class, so a scoped session is refused it, and `consume` on the main host refuses any
  link with a `domain_id`.
- **Rationale**: reuses the single-use, hashed, expiring token the codebase already has, with its
  callback, cookie and next-path handling. The CHECKs on `magic_links` (invite and waitlist columns only
  with their own purposes) allow a new purpose. The migration adds
  `purpose = 'handoff' → domain_id is not null`.
- **Alternatives**: a `handoffs` table (duplicates the magic link's columns and consume path); a signed
  JWT (no single use without storing it).

## D602: Cloudflare client like the Google client

- **Decision**: `apps/api/src/domains/cloudflare.ts`. Plain `fetch` to a fixed, operator-configured
  base URL with a timeout, as `google/client.ts` does. It has five calls: create, get, delete, list, and
  get the fallback origin. The fallback origin hostname is the CNAME target shown to admins, so no env
  var holds it. Errors map to `provider_error` and are never retried inside a request.
- **Rationale**: `safe-fetch` guards user-supplied URLs (ADR-048) and would block the e2e fake on a
  private address. The Cloudflare URL is configuration, like Google's issuer.
- **Alternatives**: a Cloudflare SDK (a dependency for five calls); `createSafeJsonFetch` (GET only,
  blocks the fake).

## D603: Cloudflare's status decides; only a definitive answer fails a domain

- **Decision**: no DNS lookup of our own: a customer zone proxied by Cloudflare hides its CNAME, and
  Cloudflare's validation already tests the path the traffic takes. The status rule is:
  - pending becomes active when `status = active` and `ssl.status = active`;
  - active becomes failed on `moved`, `deleted` or `blocked`, or on a 404 for the hostname id;
  - failed becomes active on the active pair, after a `PATCH` to re-run validation;
  - a network error, a timeout or a 5xx changes nothing and logs `domain.check` `error`.

  The `domain-check` job runs every 10 minutes for pending and failed domains (SC-001: active within
  an hour) and daily for active ones (FR-003, SC-004). Admins can also re-check on demand. The daily
  run also lists the zone's custom hostnames and deletes any that have no `deck_domains` row, because
  an erased deck cascades in the database with no chance to call Cloudflare.
- **Rationale**: failing a domain ends every session on it, so a flaky lookup must never do that.
- **Alternatives**: `dns.resolveCname` (empty for proxied customer zones, and flaky); webhooks from
  Cloudflare (need a public receiver and Enterprise for some events).

## D604: Deck lifecycle

- **Decision**: deleting a deck (soft delete) removes its domain in the same transaction: audit row
  `deck_deleted`, sessions cascade, Cloudflare delete after commit, and the daily sweep catches a missed
  delete. Erase cascades in the database, and the sweep deletes the Cloudflare hostname. An offline
  deck (060) makes host resolution answer "not connected" (D597) and leaves the row as it is.
  Hand-over and waiting for an owner do not touch the domain (FR-022).
- **Alternatives**: keeping the domain on a soft-deleted deck for undelete (the spec says it is lost).

## D605: One SPA, URLs rewritten on a custom host

- **Decision**: the web app stays one build. `GET /config` gains `host`, computed per request:
  `{ deckId, slug, name, language, mainUrl } | null`. On a deck host the router uses TanStack Router's
  `rewrite` option (present in the installed `@tanstack/router-core` 1.171): the browser path `/x` is
  read as `/d/<slug>/x`, and `/d/<slug>/x` is written back as `/x`. `/i/<id>` and `/sign-in` pass
  through. Routes, `deckHref` and typed links are unchanged. Account destinations (Settings, Profile,
  "Open my deck", admin, other decks) render as document links to `mainUrl`. The deck switcher shows
  only this deck.
- **Rationale**: no second route tree; about 47 deck links keep working untouched.
- **Alternatives**: a duplicate route tree for deck hosts; a `basepath` (cannot drop a prefix that
  holds a parameter).

## D606: Caddy asks the API; Traefik gets a catch-all

- **Decision**:
  - Caddy keeps one site. For HTML navigations (the root, the SPA fallback and `/manifest.webmanifest`),
    `forward_auth` asks the API's `GET /host` (internal, outside OpenAPI). That answers 200 with
    `X-Gobbit-Host: main|deck`, or the 421 or 503 page, which Caddy returns as it is.
  - On a deck host without a session cookie, `/`, `/c/*`, `/i/*`, `/search` and `/s/*` go to the API's
    public pages, the way `@landing` does today. With a cookie, and for `/sign-in` and `/share`, the
    SPA is served. Hashed assets are served without a check (they hold no deck data).
  - Traefik gets a second, lower-priority router on `web` that matches any host, with no certificate
    resolver: Cloudflare terminates TLS.
- **Rationale**: no host list outside the database, and no new env var for Caddy (`PUBLIC_HOST` is
  only a Traefik label today).
- **Alternatives**: passing `PUBLIC_HOST` to Caddy and matching on it (still needs the API for the
  deck host's state); having the API serve the SPA shell (couples the images).

## D607: Public pages and links on a deck host

- **Decision**:
  - `publicPath` and `publicUrl` take an origin object, `{ url, deckHost: boolean }`. On a deck host,
    paths carry no `/p/<slug>` prefix.
  - One resolver, `deckOrigin(deckId)` in `domains/deck-origin.ts`, gives the active host's origin or
    the main origin. Every link builder named in the plan calls it: shares, public pages, invites, deck
    mails, notifications and the sitemap.
  - The page-cache key gains the host. Each host's sitemap lists only its deck. The main sitemap skips
    decks with an active domain.
  - On the main domain, `/p/<slug>…`, `/s/<id>` and `/s/invite` for such a deck answer 301 to the same
    page on the custom host.
  - `og:site_name` and the title use the deck's name on a deck host.
- **Rationale**: D177 already promised that a deck domain changes one function. Today ten call sites
  pick the origin from env, and they converge on the resolver.

## D608: Service worker on a deck host is network-first for navigations

- **Decision**: on a deck host the service worker answers navigations network-first and falls back to
  the cached shell offline. Online, Caddy decides between the public page (no cookie) and the app.
  Offline, the installed app opens on the last-viewed category from the persisted query cache
  (FR-018). The main host keeps its current strategy and `/p/` denylist.
- **Rationale**: on a deck host `/` and `/i/<id>` are both a public page and an app route, so a
  denylist cannot separate them. The sibling is the full load to `/welcome?from=app`.
- **Alternatives**: no service worker on deck hosts (loses offline, FR-018).

## D609: Push follows the domain

- **Decision**: `push_subscriptions.domain_id`, set from the host that registers the subscription.
  `notify` sends a deck's notifications only to subscriptions whose `domain_id` equals the deck's
  active domain, or is null when the deck has none. Notification mails and links use `deckOrigin`.
  VAPID keys stay the same: a push service accepts any origin's subscription.

## D610: White-label is per request, the icon stays

- **Decision**:
  - On a deck host, the API serves `/manifest.webmanifest`: `name` and `short_name` are the deck's
    name, `start_url` and `scope` are `/`, the `share_target` is `/share`, and the Gobbit icons stay
    (the spec asks for the deck's name, not its own icon).
  - The SPA sets `document.title` from the deck.
  - Pages carry a "Powered by Gobbit" footer, a link to the main site that is copy in both languages.
  - The analytics tracker's `data-domains` is the current host on a deck host, so the host counts as
    its own. Consent rules are unchanged.
  - FR-019's privacy and take-down links point at the main domain's pages (E7a/E9), and to what exists
    until then.

## D611: Apex detection with `tldts`

- **Decision**: refuse a hostname whose registrable domain (public-suffix aware) equals the hostname,
  using `tldts` (already in the lockfile through jsdom; a new direct dependency of `apps/api`). Also
  refuse the main domain and anything under it, IP literals, non-LDH labels, and anything over 253
  characters. Store hostnames lowercased, without a trailing dot.
- **Rationale**: a label count cannot tell `ourcommunity.co.uk` (apex) from `info.ourcommunity.org`.
- **Alternatives**: an embedded suffix list (stale); leaving it to Cloudflare (it accepts apexes that
  then never work).

## D612: Off until configured

- **Decision**: domain assignment exists only when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` are
  both set. Without them, the admin screen says "not configured", the check job does nothing, and host
  resolution still answers 421 for any non-main host. Production sets them only after the PR that ships
  sessions, refusal and links (plan Rollout).
- **Rationale**: no domain can turn active before the rules that make it safe exist.

## D613: Accountability signals

- **Decision**: domain state changes write `deck_domain_changes` in the same transaction. Decisions are
  `domain.assign` (accepted or refused, with reason), `domain.check` (`changed`, `unchanged`, `error`),
  `domain.sessions_ended` (with the count), `session.scope` (refused: `account_action`, `other_deck`,
  `wrong_host`, `deck_on_domain`) and `auth.handoff` (accepted or refused, with reason). They are
  counted by `decisionLogger`. Two worker gauges, `gobbit_deck_domains{status}` and
  `gobbit_deck_domain_oldest_seconds{status}`, carry the "stuck pending or failed" alert. Its threshold
  lives in the alert rule (K3), so it is operator-tunable without an env var.
- **Rationale**: fixed labels only; a hostname is never a label (ADR-092).
