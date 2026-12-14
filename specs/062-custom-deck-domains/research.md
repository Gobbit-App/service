# Research: Custom deck domains

Decisions D597–D616 for [plan.md](./plan.md). D597–D601, D603 and D614–D616 are durable and become
ADR-095. The security review of 2026-12-12 amended D597–D603, D606, D607 and D612 and added D614–D616.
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
repointed domain loses its sessions, which the hourly check bounds (D603).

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
  built from the request's `Host` (FR-008). A custom host is same-origin, so `CORS_ORIGINS` is
  unchanged.
- **Normalisation, failing closed**: the host comes from `Host` only; `X-Forwarded-Host` and
  `Forwarded` are ignored. It is lowercased, one trailing dot and the port are dropped, and anything
  that is not LDH labels is misdirected. "Main" is exact equality with the `APP_URL` host, never a
  suffix or prefix match, so `app.example.evil.test` and `x.<main host>` are both misdirected. A row
  lookup uses the same normalised string the hostname rule stores (D611). `GET /health` answers on any
  host, with no deck data, so internal probes that send `Host: api:3000` keep working.
- **Order**: `host-resolve` runs first in `app.ts`, before `cors` and `csrf` (today
  `cors → csrf → bodyLimits → requestId → sessionAuth`), because CSRF needs the resolved origin (D614).
- **Rationale**: one choke point. The deck owner controls the hostname's DNS, so the host string itself
  must never reach a URL. A cache would only trade correctness for a query the main domain never makes.
- **Alternatives**: a host list in Caddy or Traefik (needs a deploy per domain); trusting `Host` and
  checking later (the spec forbids it); an in-process cache with invalidation (two processes, stale on
  removal).

## D598: Sessions are bound to a domain

- **Decision**: `sessions.domain_id` (null = main domain). `authenticate` treats a session whose
  `domain_id` differs from the request's resolved host as no session, and logs
  `session.scope` `refused` `wrong_host`. A scoped session puts `scope: { deckId, domainId }` on
  `CurrentUser`.
- **Cookie on a deck host**: `__Host-gobbit_session` (Secure, `Path=/`, no `Domain`), whatever
  `COOKIE_DOMAIN` says. A sibling subdomain of the community's domain (`evil.<community domain>`) can
  set a plain cookie for the parent domain, but no cookie with the `__Host-` prefix. On a deck host
  session-auth reads only `__Host-gobbit_session` and ignores a plain `gobbit_session`, so a tossed
  cookie is never used. The main host keeps `gobbit_session` as it is. Chromium treats `*.localhost`
  as a secure context and keeps `Secure` cookies over `http` there; the PR 2 smoke test proves it before
  anything else builds on it. The Caddy cookie matchers (`@landing`, D606) match both names.
- **Failure ends everything bearing the domain**, in the same transaction as the status change:
  - sessions are revoked (`revoked_at`);
  - unconsumed `magic_links` with this `domain_id` (sign-in links, typed invite mails, hand-offs)
    are expired (`expires_at = now()`). A typed invite (`deck_invites`) keeps its row, and the owner
    re-sends it, which mails a main-domain link;
  - the deck's open `deck_invite_links` created since the domain last turned active are revoked
    (`revoked_at`, `revoked_by` null). Their URLs named the domain, so whoever now holds its DNS may
    have seen the token, and once the domain is failed `/s/invite` works on the main domain again.
    Owners make new links, which name the main domain.

  The audit row counts sessions ended, links expired and invite links revoked. Removal deletes the
  row; sessions and magic links cascade, and the same invite links are revoked. A restored domain
  (D615) brings none of them back, because they are revoked rows, not a join on status (FR-005,
  US5-2).
- **Browser storage**: on a deck host, sign-out answers `Clear-Site-Data: "cache", "storage"`, which
  clears the persisted query cache, drafts and the service worker for that origin. The 503 "not
  connected" page does not send it: an offline deck (060) is temporary and members' drafts must
  survive it. What remains is recorded in ADR-095: once someone else serves the hostname, our
  responses no longer reach the browser, so deck data persisted on a member's device is readable by
  that server until the member signs out or clears it.
- **Rationale**: the binding is in the database, so a captured cookie replayed on another host is just
  a missing session. "Sign out everywhere" (`revokeAllForUser`) and account closing already end every
  session, scoped ones included. The prefix is the only cookie defence against siblings: SameSite=Lax
  treats every subdomain of the community's domain as the same site.
- **Alternatives**: a per-host cookie name without the prefix (siblings can still toss it); a join on
  `deck_domains.status` at authenticate (a restored domain would revive the sessions); expiring every
  open invite of the deck on failure (also kills main-domain links that were never exposed).

## D599: Deny by default, every route classified

- **Decision**: `apps/api/src/access/route-scope.ts` maps every route (method plus pattern, from
  `app.routes`) to one class:

  | Class | Main-domain session | Scoped session |
  |-------|---------------------|----------------|
  | `deck` (deck in the path or found from the item) | allowed unless the deck has an active domain | allowed only for its deck |
  | `scoped-ok` (own identity, consent, push, member lookup, shares, send-in, invites) | allowed | allowed, narrowed to its deck (below) |
  | `account` (profile, settings, tokens, export, deletion, deck create, logout-all, token exchange) | allowed | refused, `account_action` |
  | `admin` | platform admins | refused, `account_action` |
  | `anon` / `auth` (public, share, sign-in, callback) | as today | as today, on the host's deck only |
  | `main-only` (webhooks, landing, Google, MCP) | as today | 404 on a deck host, for everyone |

  Every route that does not take a deck id in its path is listed here, from the routes on `main`
  (`239627a`), so none is classified by guesswork. Each `scoped-ok` route names where it narrows: the
  service reads `user.scope`, and an int test asks it for another deck's resource.

  | Route | Class | On a scoped session |
  |-------|-------|---------------------|
  | `GET /me` | scoped-ok | `decks` is `[this deck]`, `isPlatformAdmin` false, no `location` (plan, Settle #5) |
  | `PUT /me/analytics-consent` | scoped-ok | own consent; nothing deck-wide |
  | `GET /me/pending` | scoped-ok | items of this deck only (`pending.list`) |
  | `GET/POST/DELETE /me/push-subscriptions`, `POST …/test` | scoped-ok | only subscriptions with this `domain_id` are listed, deleted or tested; a new one stores it (D609) |
  | `POST /members/lookup` | scoped-ok | email preview only for mates in this deck |
  | `GET /shares/{id}`, `POST /shares/{id}/retry` | scoped-ok | 404 unless the share targets this deck |
  | `POST /ingest` (session, not `ing_`), `GET /ingest/{id}` | scoped-ok | the target deck must be this deck, else 404; the share target and paste box send here |
  | `GET /invites/preview`, `POST /invite-links/accept` | scoped-ok | an invite to this deck only, else 404 |
  | `POST /auth/logout` | scoped-ok | ends this session; answers `Clear-Site-Data` (D598) |
  | `GET /decks` | scoped-ok | `[this deck]` |
  | `GET/PUT /me/notification-preferences` | account | account-wide setting |
  | `/me/profile`, `/me/avatar/*`, `/me/username/check` | account | profile editing is on the main domain |
  | `PUT /me/own-deck-note` | account | about the personal deck |
  | `/me/ingest-tokens*`, `/me/export*`, `/me/deletion*`, `/auth/reopen`, `/auth/logout-all`, `/auth/token-exchange`, `POST /decks`, `POST /decks/{id}/handoff` | account | refused |
  | `/admin/*` | admin | refused |
  | `/config`, `/health`, `/waitlist`, `/public/{slug}*`, `/auth/magic-link`, `/auth/callback` | anon / auth | `/public/{slug}` answers only for the host's deck; `/waitlist` keeps main-domain links (FR-013) |
  | `/webhooks/*`, `/welcome`, `/auth/google/*`, MCP | main-only | 404 on a deck host |

  A unit test fails on any route without a class. That test, plus an integration test per class and
  one per `scoped-ok` route (another deck's resource → 404), is SC-002. Deck routes check the scope inside `authorize()`, which already runs on every deck action.
  It reads the deck's active domain in the same membership lookup and answers 404 when
  `scope.deckId ≠ deck.id` (`other_deck`), or when a main-domain session meets a deck whose domain is
  active (`deck_on_domain`, FR-015). Exempt from the main-domain refusal: platform admin routes, `ing_`
  send-in tokens (not sessions), export and account deletion (account services, no `authorize()`), and
  worker jobs (no session).
- **Rationale**: the `personal-data.ts` pattern (a test fails on an unclassified table) applied to
  routes. A blanket `/me/*` refusal would break consent and push on the custom domain (FR-010, FR-023);
  a deny list would miss the next route someone adds.
- **Alternatives**: path-prefix rules in middleware (`/items/{id}` carries no deck); a check in each
  service (38 `authorize()` call sites already funnel into one function); refusing all of `scoped-ok`
  (breaks sharing, push and invites on the domain).

## D600: Every sign-in token is bound to a domain

- **Decision**: `magic_links.domain_id` (null = main). A sign-in link asked for on a custom host, an
  invite mail sent while the deck's domain is active, and a hand-off (D601) store the domain. `consume`
  refuses a link whose `domain_id` differs from the host it is opened on, and makes the new session
  with that `domain_id`. Mail links are `<deck origin>/api/auth/callback?token=…`. Invite links (052)
  carry no domain: one made while the domain is active points at it, and `/s/invite` on the main domain
  for such a deck redirects there with a 302 and `Cache-Control: no-store` (D607), so no browser or
  cache keeps a URL with a token. Failure revokes such links (D598). Waitlist joins from a custom host
  keep their main-domain links (FR-013).
- **Callback redirects**: `callbackSuccessLocation` and `callbackFailureLocation` answer a relative
  `Location` (`/…`) instead of one built from `APP_URL`, so the browser stays on the host the link was
  opened on and nothing is built from `Host`. `next` stays a `safeNextPath` value; `//evil.test` and
  absolute URLs fall back to `/` (int test).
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
  - failed never becomes active from a check: only an admin restore does that (D615);
  - a network error, a timeout or a 5xx changes nothing and logs `domain.check` `error`.

  The `domain-check` job runs every 10 minutes for pending domains (SC-001: active within an hour) and
  hourly for active ones (FR-003 asks for at least daily; hourly shortens the time a repointed domain
  keeps its sessions, at ≤ 100 calls an hour). Failed domains are not polled. Admins can also re-check
  on demand. The daily run also sweeps orphans: it lists the zone's custom hostnames and deletes one
  only when its id is in this database's `deck_domain_changes.provider_id` and in no `deck_domains`
  row. That catches an erased deck, which cascades in the database with no chance to call Cloudflare,
  and never touches a hostname another environment made (D616).
- **Rationale**: failing a domain ends every session on it, so a flaky lookup must never do that.
  Hourly checks cost nothing that matters and cut the exposure window of the accepted threat (plan,
  Settle #5) from a day to an hour.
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
    `forward_auth` asks the API's `GET /host` (outside OpenAPI). That answers 200 with
    `X-Gobbit-Host: main|deck`, or the 421 or 503 page, which Caddy returns as it is. `/host` is also
    reachable from outside as `/api/host` (Caddy strips `/api`). That is harmless: it reveals only
    what any request to the same host reveals, takes no credentials and does the same single lookup, so
    it is classed `anon` and shares the per-IP anonymous rate limiter.
  - The cookie matchers test for `gobbit_session` or `__Host-gobbit_session` (D598).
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
  - On the main domain, `/p/<slug>…` for such a deck answers 301 with `Cache-Control: private,
    max-age=86400` to the same page on the custom host: permanent for search engines, but a browser
    re-asks within a day, so a failed or removed domain stops receiving visitors from cached
    redirects. `/s/<id>` and `/s/invite?t=` answer 302 with `Cache-Control: no-store`: a share or
    invite URL can work as a capability, and must not be cached pointing at a host that may change
    hands.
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
- **Never in local or test**: `.env.example`, the e2e overlay and tests never carry a real token; e2e
  points `CLOUDFLARE_API_URL` at `fake-cloudflare`. Environment isolation is D616.

## D613: Accountability signals

- **Decision**: domain state changes write `deck_domain_changes` in the same transaction. Decisions are
  `domain.assign` (accepted or refused, with reason), `domain.check` (`changed`, `unchanged`,
  `error`), `domain.restore` (accepted or refused, with reason),
  `domain.sessions_ended` (with the count), `session.scope` (refused: `account_action`, `other_deck`,
  `wrong_host`, `deck_on_domain`) and `auth.handoff` (accepted or refused, with reason). They are
  counted by `decisionLogger`. Two worker gauges, `gobbit_deck_domains{status}` and
  `gobbit_deck_domain_oldest_seconds{status}`, carry the "stuck pending or failed" alert. Its threshold
  lives in the alert rule (K3), so it is operator-tunable without an env var.
- **Rationale**: fixed labels only; a hostname is never a label (ADR-092).

## D614: CSRF on deck hosts is an exact-origin check

- **Decision**:
  - `csrf` takes its allow-list per request from the resolved host (D597): on a deck host, exactly that
    deck's origin; on the main host, the current list (`CORS_ORIGINS` plus the `API_URL` origin), never
    a deck origin. Hono's `csrf` accepts a function for `origin`.
  - Its `Sec-Fetch-Site` path passes only `same-origin`; `same-site` is refused.
  - The wrapper's skip when an `Authorization` header is present stays: session-auth then uses the
    bearer and never the cookie, and a bad bearer is a 401, so a forged form gains nothing.
  - GET routes stay free of side effects, apart from `GET /auth/callback`, which consumes a token by
    design (below).
- **Rationale**: SameSite=Lax treats `evil.<community domain>` and the deck host as one site, so the
  cookie rides along on a form POST from a sibling. The origin check is the only barrier there, and it
  has to be exact. Cross-origin JSON needs a preflight that fails, since there is no CORS for these
  origins.
- **Tests** (`csrf.domain.int.test.ts`):
  - a form POST on a deck host with a valid scoped cookie and `Origin: https://sibling.<community domain>` → 403;
  - the same with `Sec-Fetch-Site: same-site` and no `Origin` → 403;
  - a deck origin POSTing to the main host, and the main origin POSTing to a deck host → 403;
  - an `Authorization` header plus a cookie → the bearer is used, the cookie never.
- **Accepted (pre-existing class)**: login CSRF. Anyone can mint a sign-in link for their own address,
  or a hand-off for their own main session, and lure someone to open it; that person is then signed in
  as the sender. Magic links already allow this today. The app shows who is signed in, and a hand-off
  lives 60 s. Recorded in ADR-095; binding the callback to the browser that asked would need a
  pre-session cookie on both hosts, which the spec does not ask for.
- **Alternatives**: a CSRF token in every form (the API has no server-rendered forms on a deck host
  that write, and the SPA sends JSON); trusting `same-site` (siblings pass).

## D615: Restoring a failed domain needs a platform admin

- **Decision**:
  - A check never turns a failed domain active, and failed domains are not polled.
  - `POST /admin/domains/{id}/restore` (platform admin) asks Cloudflare: it `PATCH`es the hostname to
    re-run validation or, when Cloudflare has deleted it (7 days after `moved`), creates it again and
    stores the new `provider_id`. On the active pair it moves the row to `active` and writes
    `deck_domain_changes` `restored` with the admin as `actor_id`. Otherwise it answers 409
    `not_ready`, the status stays `failed`, and the admin presses Restore again once validation has run
    (minutes). Every attempt logs `domain.restore`.
  - The admin screen shows a failed domain with a "Restore" button. Restoring brings back no session,
    link or invite (D598).
- **Rationale**: a domain that fails may have changed hands: the community let it lapse, or someone
  else now controls its DNS. Restoring it automatically would hand the deck's sign-ins and links to
  whoever holds it. An admin confirms with the community first, out of band.
- **Alternatives**: automatic restore (the risk above); a fourth status or a "ready" column (the
  restore call checks readiness live); forcing remove and re-assign (loses the row's audit history for
  the same check).

## D616: Environments cannot touch each other's domains

- **Decision**:
  - **One SaaS zone and one token per environment.** Production's token is scoped to production's
    zone only ("SSL and Certificates: Edit"); staging, if it has custom domains, gets its own zone and
    token. A token never leaves its environment's secrets: no `.env` in the repository, no local copy,
    no CI secret outside the deploy job. This is the invariant: whatever a staging database holds (a
    restore from a production dump carries production `provider_id`s), staging's token cannot reach
    production's hostnames.
  - **Defence in depth**: every Cloudflare call names a `provider_id` this database created or
    recorded. The orphan sweep deletes only ids in `deck_domain_changes.provider_id` (D603), never
    "anything in the zone without a row". Cloudflare's per-hostname `custom_metadata` could tag an
    environment, but it is an Enterprise feature, so the plan does not rely on it.
  - **Cookies**: a non-production environment never sits under production's `COOKIE_DOMAIN`, or a
    production cookie reaches it. Deck hosts never use `COOKIE_DOMAIN` (D598). The runbook states this
    for the main hosts too.
  - Databases, sessions and magic links are already per environment, so a staging link or session
    is just unknown in production.
- **Rationale**: the user's rule (2026-12-12): staging and production cannot affect each other. The
  token scope is the only control that holds even when data crosses environments; the sweep rule only
  stops our own code from doing harm.
- **Alternatives**: a startup check comparing the zone's fallback origin with the `APP_URL` host
  (they need not match, and would need a new env var to compare against); `custom_metadata` tagging
  (Enterprise only); one zone for all environments (a staging bug could delete production hostnames).

## Residual risks accepted (ADR-095)

- Whoever controls a domain's DNS can repoint it and, until the next hourly check sees `moved`, read
  cookies, sign-in and invite tokens sent to it, and use them through Cloudflare's edge while the
  hostname is still active there. Bounded by the hourly check, the scoped session (one deck, no account
  actions, no `location`) and failure ending every session, link and invite link (D598).
- Deck data persisted in a member's browser for the deck origin stays readable by whoever serves the
  hostname later (D598).
- A deck host reveals that its deck exists, even when the deck is not public: the hostname and the
  sign-in screen name it. This is an exception to D35, made when an admin assigns the domain on the
  community's request.
- Login CSRF through sign-in links and the hand-off (D614).
