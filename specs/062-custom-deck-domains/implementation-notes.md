# Implementation notes: 062 Custom deck domains

## Decisions

Decisions the plan did not make, appended per task.

- T011: added `tldts` (^7.6.7) to `apps/api` for public-suffix-aware hostname validation of custom domains.
- T043/T046: `authorize()` gets an opt-out `{ notASession: true }` (6th argument), used by `ingest.submit` for `ing_` tokens and email-in. Default is checked, so a new caller is refused for a deck with an active domain. Worker jobs call repositories and `resolveRole`, never `authorize()`.
- T046: `HttpError.scopeReason` (`other_deck` | `deck_on_domain`) tags the 404 `authorize()` throws; `middleware/route-scope.ts` reads it from `c.error` after the handler and records `session.scope`, because `authorize()` has no request id or logger.
- T046: a scoped session on a route with no class is refused as `account_action` (deny by default).
- T043: `isMainOnlyPath` also matches any path under `/webhooks/` (webhook routes are registered only when email-in is on).

## Deviations

Deviations from the plan or spec, appended per task. Copy them into `docs/design/` at close-out.

- T024: `cloudflare.ts` answers `{ ok: false, error: 'not_found' }` for an HTTP 404 (every other failure stays `provider_error`), so the status rule (active → failed on a 404 for the id) and restore (re-create on 404) can tell a gone hostname from a flaky provider. The plan listed a single `provider_error` result.
- T024: `sweep` reads the zone with one `list()` call and does not page; Cloudflare returns 20 hostnames per page by default, so a zone past that leaves orphans for a later run (fine at the expected volume; add paging if the zone grows).

## PR 2 review flags (to resolve before PR 4)

- `apps/web/src/main.tsx` awaits one `/api/config` fetch before first render (needed so the router `rewrite` knows `config.host`). Adds a round trip for every visitor and double-fetches config; offline on a deck host it starts with no host. Candidate fixes: cache the last host in `localStorage`, or have Caddy/the API inject the host into `index.html`. Decide with T080–T083 (install/offline).
- `hostRewrite` passes `/share` and `/auth` through in addition to `/i` and `/sign-in`.
- T046: the active-domain read is a second query (`memberships.hasActiveDomain`) run in parallel with `findActive`, not part of it: the owner-account path makes no membership query. One indexed query per `authorize()` call from a main-domain session; a scoped session makes none.
- T043: `POST /me/ingest-tokens` bound to a deck whose domain is active is refused for both session kinds (main: `deck_on_domain`, scoped: `account_action`), so a deck-bound `ing_` token cannot be minted after the domain goes active. Tokens made before keep working (T040).
- T043: classes with no D599 row: `/host`, `/openapi.json`, `/sitemap.xml`, `/robots.txt`, `/s/*`, `/waitlist/confirm` are `anon`; `/welcome/joined` is `main-only`.
- T046: paths that call `resolveRole` directly and so skip the scope check: `ingest.get`, `public-pages.service`, `invite-links.repo`, `ingest/sharer-role`, `access/inviter`. The `scoped-ok` narrowing tasks must cover them.
- T043: `DELETE /decks/:id`, `PATCH /decks/:id` and `PUT /decks/:id/owner` are `deck` class, so a scoped owner can use them on the custom domain (D599 lists no exception).

## PR 2 e2e findings (T064)

- Real bug found by the first e2e run: the web image `HEALTHCHECK` fetches `http://127.0.0.1/version.json`; with `forward_auth` the API 421'd the IP host and `web` was permanently unhealthy. `/version.json` is now excluded from the `forward_auth` matcher in `apps/web/Caddyfile`.
- `recipes.localhost` as written in the plan cannot be assigned: `tldts` has no suffix for `localhost` (apex) and any `*.localhost` is under a `localhost` main host. The e2e stack uses main host `gobbit-e2e.localhost` and deck hosts of the form `r<hex>.recipes.localhost`. Neither check was weakened.
- Node cannot resolve `*.localhost` (Chromium can): `e2e/lib/localhost-dns.cjs` patches `dns.lookup`; set by the runner through `NODE_OPTIONS`, tests read no env var.
- The "Continue on the main site" screen triggers only on an `account-action` problem. A typed account URL on a deck host (e.g. `/settings/profile`) is rewritten under `/d/<slug>/` and shows "Page not found"; menu links leave the host correctly. Decide at review whether T062's "account destinations" needs wiring.
- Invites on a deck with an active domain from the main host answer 404 (`deck_on_domain`) by design (FR-015); the e2e creates the member before assigning the domain.

## T076: APP_URL left on purpose (deck-origin)

- `deckOrigin` (`domains/deck-origin.ts`) is optional on each service so unit tests keep a plain `origin`; `services/index.ts` and `share/wiring.ts` always pass it.
- Main origin kept on purpose: `/admin/decks` and `/account/reopen` mail links (`account.service`, `worker.ts` erase deps: not deck links), DTO `toDeckDto` origin, `invitePage` canonical/image (`/s/invite` preview has no deck id; the invite link itself names the deck host), the static OG image URL, `waitlist`/`auth` non-deck mails, `landing`.
- Invite mails on a deck host carry `magic_links.domain_id` so the callback on that host accepts them.
- Reminder mails: the card link follows the deck (`DeliveryContext.deckId`, fixed 2026-12-26); the settings link stays on the main origin on purpose (account-wide).

## T084: how the service worker knows it is on a deck host

D608 names no signal. The worker reads `host` from `/api/config` once per start (network, else a copy kept in the `gobbit-host` cache), so an offline start still knows. The navigation handler is network-first on a deck host and never stores the network response; the precached `/index.html` is the only offline fallback, so the API's public HTML is never kept as the shell.

## PR 4 notes

- FR-019 footer links: no privacy notice or take-down page exists on the main site yet (E7a/E9), so both footer links on a deck host point at `<mainUrl>/welcome` (the constant `MAIN_SITE_PATH` in `apps/api/src/public/layout.ts`); the take-down link has no real destination until E9. Change that constant (or give each link its own path) when the pages land. Error and not-found pages (`messagePage`) on a deck host carry no footer.
- `apps/web/src/sw.ts` passes `directoryIndex: '__none__'` to `precacheAndRoute`: Workbox's default `index.html` answered `/` with the shell before the NavigationRoute, hiding a deck host's public page; `null` fails tsc in `tsconfig.sw.json`.

- FR-018/SC-007 "last-viewed category" is met at deck level, as the main app does: only the last deck is remembered (localStorage `gobbit:last-deck`) and its Browse "All" opens offline from the persisted query cache. No last-category memory exists on either host; decision for the maintainer: accept, or add last-category memory as new behaviour.

## T094 quickstart walkthrough (what ran, what did not)

No device or hosted instance was available, so the manual walkthrough was **not** run by hand; each step is covered by an automated test instead, and the manual-only parts are listed as pending.

| Step | Covered by |
|------|-----------|
| 1–2 assign, check now, refusals | `admin-domains.int.test.ts`, `DomainsScreen.test.tsx`, `custom-domain.spec.ts` (@smoke) |
| 3 stranger on the host, footer, other deck 404 | `host-resolve.int.test.ts`, `custom-domain-hosts.spec.ts`, `layout.test.ts` |
| 4 old links 301/302, hand-off from main | `main-domain-refusal.int.test.ts`, `custom-domain-redirects.spec.ts`, `custom-domain-handoff.spec.ts` |
| 5 sign-in on the host, no Google, one deck | `auth-domain.int.test.ts`, `custom-domain.spec.ts`, `SignInForm.test.tsx` |
| 6 account actions → main, wrong-host link | `scoped-session.int.test.ts` (403 account-action), `ContinueOnMain.test.tsx`, `auth-domain.int.test.ts` (`wrong_host`) |
| 7 install, offline | manifest: `manifest.int.test.ts`, `custom-domain-install.spec.ts`; offline `/` in Chromium via the install spec. **Android Chrome install not done.** |
| 8 moved → failed → restore | `domain-sessions.int.test.ts`, `custom-domain-lifecycle.spec.ts` |
| 9 remove → 421, links back to main | `domain-lifecycle.int.test.ts`, `custom-domain-lifecycle.spec.ts`, `deck-origin.int.test.ts` (reminder mails included) |
| 10 `Host: evil.example` | `host-resolve.int.test.ts` (421, never echoed) |
| 11 cross-origin form POST | `csrf.domain.int.test.ts` |

**Pending manual checks:** the Android Chrome install (SC-007), and a human look at the deck-host public home, footer and sign-in at phone 412 px and desktop 1280 px, light and dark, on a running stack (screenshots of the sign-in, footer, admin and settings screens exist in the preview folder; the deck-host public home page was not screenshotted).
