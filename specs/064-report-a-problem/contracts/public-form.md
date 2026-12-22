# Contract: visitor report pages

These pages are API-rendered HTML (`hono/html`), outside OpenAPI, with route class `anon`. They are served on the product domain and, through `host-resolve`, on a connected deck host.

| Host | GET (form) | POST (submit) |
|------|------------|---------------|
| product | `/p/{slug}/i/{itemId}/report` | same path |
| deck host | `/i/{itemId}/report` | same path |

Build URLs with `publicPath()`/`publicUrl()` (`deckOrigin()` on deck hosts).

## GET

- The card is resolved through `public-deck.service` with `role = null`.
  - Anything the card page would 404 also 404s here: deck not public, personal, private category, proposal, archived, deleted, hidden reminder.
  - A signed-in member gets the same 302 to the app as the card page.
- Renders: the card title, the reason radios, the note textarea (max 500), the hidden honeypot `website` (visually hidden, `tabindex=-1`, `autocomplete=off`), and a submit button.
- Language and direction follow the deck (`PAGE_COPY`, `he` = RTL).
- With `?sent=1`, renders the thank-you page instead: "Thanks — the people who look after this deck will see it. It is not shown publicly."
- Headers: `Cache-Control: no-store`; never stored in `page-cache`; analytics head as for public pages.

## POST (`application/x-www-form-urlencoded`: `reason`, `note`, `website`)

Checks run in this order:

1. `website` non-empty → 303 to `?sent=1`. Nothing stored. `report.submit` dropped · honeypot.
2. Anon limiter bucket `report` per client IP (`clientIp(c, env.CLIENT_IP_HEADER)`, `REPORT_VISITOR_PER_IP_PER_HOUR`) over the limit → 429 page with `Retry-After`. `recordIpRefusal`. `report.submit` refused · per_ip.
3. Card not visible → 404 page. Refused · not_found.
4. Invalid reason or note → 400, the form re-rendered with the input kept and an inline error. Refused · invalid.
5. Visitor reports on the deck in the last 24 h ≥ `REPORT_VISITOR_DECK_DAILY_CAP` → 429 page. Refused · deck_ceiling.
6. Insert `from_visitor = true`, `reporter_user_id = null` → 303 to `?sent=1`. Accepted.

Every response carries `Cache-Control: no-store`. Session credentials are never read. Nothing about the visitor (IP, user agent, device) is stored on the row. Events carry the keyed `ipHash` only.

## Public card page (changed)

`/p/{slug}/i/{itemId}` and the deck-host `/i/{itemId}` gain a plain "Report a problem" link to the form. No count or report data is ever shown there.
