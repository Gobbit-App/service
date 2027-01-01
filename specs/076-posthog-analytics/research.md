# Research: PostHog analytics for both sites

Decision numbers continue the `D` series (reserved in [`specs/README.md`](../README.md)). The durable ones become **ADR-108**, which supersedes the Umami parts of ADR-062, ADR-066 and ADR-068.

Facts about PostHog come from its public documentation, read on 2027-01-01. **Nothing was sent to a live PostHog project.** T001 proves the two calls we make (D790, D797) against a real one. If no project exists yet, the work goes on, the pull request says the calls are unproven, and the proof becomes the first step of switching on.

| Fact | Source |
|------|--------|
| Capture: `POST /i/v0/e/` with `api_key`, `event`, `distinct_id` (top level, ≤ 200 characters), `properties`, `timestamp` | `posthog.com/docs/api/capture` |
| `$process_person_profile: false` makes an event anonymous | `posthog.com/docs/data/anonymous-vs-identified-events` |
| A custom `$session_id` must be a UUIDv7. Its own time must not be after the session's first event, and no event may be more than 24 h after it. Never shared by two people | `posthog.com/docs/data/sessions` |
| PostHog's own script reports time on a page as `$prev_pageview_pathname` and `$prev_pageview_duration` (seconds), on `$pageleave` among others | The published `posthog-js` 1.469.0 package. Not described in the docs, so T001 checks it |
| `$geoip_disable: true` turns off location lookup for one event; dropping the client address is a project setting | `posthog.com/docs/privacy/data-collection` |
| `POST /api/projects/{id}/persons/bulk_delete/` takes `distinct_ids` and `delete_events`, and answers 202 with `deletion_errors`. Deleting recordings needs one more scope, and asking without it refuses the whole request | `posthog.com/docs/privacy/data-storage` |
| A deleted distinct id must not be used again. Deletion does not reach backups | `posthog.com/docs/privacy/data-storage` |
| Free plan: 1 million events a month, one project, one year of retention, cleaned up monthly and up to about two months late | `posthog.com/pricing`, `posthog.com/docs/data/events-retention` |
| A reverse proxy must set `Host` and drop cookies and sign-in headers | `posthog.com/docs/advanced/proxy` |

## D788: PostHog Cloud in the EU, one project for both sites

- **Decision**: One project on the EU cloud. Every event carries the site (`$host`) and, where there is one, the deck (`deck_id`).
- **Rationale**: Nothing to run on a small server, a free allowance far above our volume, and funnels and retention that Umami lacks. The free plan has one project, and one project lets both sites be compared.
- **Alternatives**: Umami on the production server (memory and a database beside the app's). Umami Cloud (weaker on features and time). Our own reports only (answers totals, not journeys). One project per site (not on the free plan).

## D789: Our own small sender, no PostHog script

- **Decision**: The browser builds one JSON event and posts it to our own address with `fetch(…, { method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' })`. The result is ignored.
- **Rationale**: `posthog-js` measured 62 KB (slim) to 122 KB (full) gzipped, against a 150 KB budget for the whole app. It also stores an identifier and collects by itself, and we would have to switch each of those off and trust every update. We need two kinds of event and a filter we already have. `keepalive` lets the last event survive a page being closed, so one mechanism is enough.
- **Alternatives**: `posthog-js` with everything off. `navigator.sendBeacon` for the last event (a second path with cookies attached). Sending from the API (would put a browser's every screen on our own API and its logs).

## D790: One narrow proxy path that forwards nothing it wasn't told to

- **Decision**: Caddy accepts only `POST /stats/e`, at most 16 KB, rewrites it to `/i/v0/e/` with an empty query, **clears every request header** (`header_up -*`), then sets only `Host` and `Content-Type: application/json`. The browser gets PostHog's status code only, without its body or headers (`handle_response`). Everything else under `/stats/` is 404. The upstream is `ANALYTICS_UPSTREAM`, by default `https://eu.i.posthog.com`.
- **Rationale**: A list of headers to strip has to know them all, and one missed (`Referer` has the deck's address, `CF-Connecting-IP` the person's) is a leak. Clearing all is complete by construction. Checked locally with Caddy 2.11.9, the image we ship: an echo server behind this block received only `Host`, `Content-Type`, `Content-Length` and the two headers Go adds itself (`User-Agent: Go-http-client`, `Accept-Encoding`). A 20 KB body got 413, `GET /stats/e` and `/stats/script.js` got 404. The query string survived a plain `rewrite`; `rewrite * /i/v0/e/?` drops it. With an answer that set a cookie and held HTML, the browser got the status and an empty body. Passing the answer on would let PostHog, or anyone who finds a way to shape its error page, serve content from our address.
- **Consequence**: PostHog sees our server's address only, so there is no country breakdown.
- **Alternatives**: Posting straight to PostHog (gives it the person's address, needs a CSP change, and blockers stop it). Forwarding the address for a country breakdown (personal data for a number nobody asked for).

## D791: A member id for members, a visit id for visitors

- **Decision**: A member's `distinct_id` is their Gobbit user id. A visitor's is the visit's id, with `$process_person_profile: false`. The visit id is a UUIDv7 in `sessionStorage`, renewed by the rules in `data-model.md` Visit. A change of identity starts a new visit.
- **Rationale**: It keeps today's promise (no cookies, no lasting identifier for visitors) and never links a visitor's pages to an account. `sessionStorage` ends with the tab.
- **Consequence**: "Unique visitors" in PostHog means visits for people who aren't signed in.
- **Alternatives**: A lasting id in `localStorage` (recognises people across visits; needs another consent text). PostHog's cookieless mode (hashes the address, which we don't send).

## D792: One pure builder is the filter

- **Decision**: `sanitizePayload` becomes `buildCapture(input, context)` in `@gobbit/shared/analytics`. It returns the complete request body or null, and is the only thing that makes one. It builds from known fields and copies nothing it doesn't name. `page.js` mirrors it, and one shared set of fixtures runs through both and must give the same bodies.
- **Rationale**: Today the filter rewrites what Umami's script collected. With our own sender there is nothing to rewrite, so building is simpler and safer. `page.js` is a static file without a build step, as today, hence the mirror and the parity test.
- **Alternatives**: Bundling `page.js` from the shared code (a second entry with its own file naming, script type and cache rules, to save about a hundred lines).

## D793: A page view waits for its deck

- **Decision**: When a route belongs to a deck whose id isn't in the query cache yet, the page view waits for it. It is sent with the deck when the cache has it, or without one when the person leaves or hides the page first. On a deck's own domain the id comes from the config.
- **Rationale**: FR-009 wants the deck on every event, and the first screen after a direct load would otherwise always miss it.
- **Alternatives**: Sending at once and the deck later (two events to join). Sending the slug (it is a name).

## D794: Time on screen in visible pieces

- **Decision**: A clock runs while the page is visible. On navigation, and when the page is hidden, one `$pageleave` is sent for the screen with the seconds since the last start, and the clock restarts at zero. Limits are in `data-model.md` VisiblePiece.
- **Rationale**: A hidden page on a phone often never comes back, so waiting for the end would lose most of the time. Pieces add up to the true sum.
- **Consequence**: On public pages, a page the browser restores from its back/forward cache counts as opened again, as going back does in the app. Reports must **sum** `$prev_pageview_duration` per screen; an average per event would be too low. The quickstart's report does this.
- **Alternatives**: A regular heartbeat (many events). PostHog's own property on the next page view (loses the last screen of each visit).

## D795: Five feature events, nothing that says which card

- **Decision**: `search-run`, `ask-asked`, `card-favorited`, `card-reacted`, `survey-answered`, with the fields in `data-model.md` FeatureEvent. Sent from the place that learns the server's answer. A search is sent once for each opened result list, not for refetches or cached lists.
- **Rationale**: These are the features the request names as "what works". A card id would show what a person likes or answers, and no question asked needs it.
- **Dropped**: `invite-accepted`. A new member is asked about analytics only after accepting, so it would count only people who were already members. `users.registered_via` has the true number.
- **Alternatives**: Sending the card id as the existing events do. Counting on our server instead (covers everyone, but without a person's journey and with new tables).

## D796: The landing page follows the same rule as every page

- **Decision**: `/welcome` and `/welcome/joined` become two fixed screens. `utm_source`, `utm_medium` and `utm_campaign` are read from the address on these two only and kept under `data-model.md` Campaign.
- **Rationale**: Today the landing page's address is sent as it is. With an outside company receiving it, a stray address in a link (for example an email) must not pass.

## D797: Deletion is a step of the existing erasure

- **Decision**: `createAccountEraser.erase` gets one more step right after it has the person's row, before any deck changes, any member is mailed or any image is deleted: if the person's consent history has an `allowed`, call PostHog's bulk delete with the one id and `delete_events: true`. A failure throws. `delete_recordings` is not sent, because nothing is recorded and it needs a wider key.
- **Rationale**: The erasure already has a claim, a daily retry, an `account.erase · failed` error and an `overdue` alert. Its outside steps are idempotent, and so is this one: an unknown id is a success. No table or queue is needed.
- **Trade-off**: A PostHog outage delays the erasure of our own data until the next day. Erasing first and deleting later would need a place to remember an id we just promised to forget.
- **Alternatives**: An own job with an outbox table. Deleting when the account closes (an undo would leave the person with an id PostHog ignores).

## D798: A small client like Google's and Cloudflare's

- **Decision**: `apps/api/src/analytics/posthog.ts` uses plain `fetch` with `redirect: 'manual'`, a 10 s timeout and an injectable `fetch`, as `google/client.ts` and `domains/cloudflare.ts` do (D602, ADR-095). The address `https://eu.posthog.com` is a constant.
- **Rationale**: `safe-fetch` exists for addresses that come from people. This one is fixed, no part of it comes from a request, and redirects are refused. `createSafeJsonFetch` is GET only, and widening it for one fixed address would loosen the guard for everyone. Recorded as a justified exception in the plan.
- **Errors**: `eraseAccounts` logs an error's `name` as the reason, so the client throws one named `analytics_<class>`, with no key, id or answer text anywhere in it.

## D799: Only the worker refuses to start

- **Decision**: `POSTHOG_PROJECT_ID` and `POSTHOG_PERSONAL_API_KEY` are given only to the `worker` service in Compose. The check "token set, so both must be set" is an assertion in `worker.ts` right after `parseEnv()`. One of the two without the other also fails.
- **Rationale**: The API and the worker share one env schema. A rule in the schema would force the key into the API, which faces the internet and never needs it. The deletion runs in the worker, so that is what must not run without it.
- **Consequence**: With a wrong setup the site keeps working while the worker stops, which the existing alerts on missing metrics and overdue jobs show.
- **Guard**: the token must look like a public project token (`phc_…`). It is printed into pages, and a personal key (`phx_…`) put there by mistake would be published.

## D800: Turning analytics off stops it, nothing more

- **Decision**: Withdrawing stops sending at once. What was sent stays until it expires or the account is erased, and the privacy page says so.
- **Rationale**: PostHog ignores a deleted id afterwards, so a later "on" would silently collect nothing.
- **Earlier answers**: the question appears only where analytics is on. Production never had it on, so no "allowed" should exist there. The quickstart checks this, and clears any found, before the token is set. A version column for consent texts is not added for a case that should be empty.

## D801: The text says what the code sends

- **Decision**: New English and Hebrew text for the consent question, Settings → Privacy and the landing note, and new English text on the privacy page. A test keeps the list of event names next to the phrase that covers each, so a new event without a phrase fails.
- **Rationale**: FR-025 and SC-008. Someone will add an event in a year and not think of the text.

## D802: The end-to-end stack gets a stand-in

- **Decision**: `e2e/fake-posthog`, built like `e2e/fake-cloudflare`, records what reaches it and serves the record. The web image in the e2e stack points to it. The smoke test sends one real page view through the real Caddy and checks body and headers. The worker in the stack has neither token nor key.
- **Tier**: smoke, because the path crosses the proxy, the environment and an outside company, which is where such things break unnoticed.
- **Alternatives**: Playwright route interception (never reaches Caddy, which is the part that protects people).

## D803: Umami goes completely

- **Decision**: The `umami` services, its databases, credits, documents and variables are removed. `ANALYTICS_SITE_ID` is replaced by `POSTHOG_PROJECT_TOKEN`, and a leftover one is ignored. Staging sets no token.
- **Old tabs**: an old app asks `/stats/script.js`, gets 404 and stays off, as its code already does when the tracker fails to load.
