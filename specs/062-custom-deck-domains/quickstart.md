# Quickstart: validating 062

Contract: [api](contracts/api.md). Data: [data-model](data-model.md). Decisions: [research](research.md).

## Prerequisites

- `pnpm install`, Docker running, `.env` per `README.md`.
- Custom domains are off without `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID` (D612). Locally, point
  `CLOUDFLARE_API_URL` at the `fake-cloudflare` service from the e2e overlay. It turns a hostname
  active on its next check.
- Chromium resolves `*.localhost` to loopback, so `recipes.localhost:<web port>` works as a custom host
  with no DNS change.

## Automated

```bash
pnpm typecheck
pnpm test:unit                 # hostname rules, Cloudflare status rule, route classification (every route), router rewrite, SW routes
pnpm test:int                  # host resolution (hostile Host never echoed, normalisation fails closed), scoped sessions per route class and per scoped-ok route, CSRF per host, hand-off, removal/failure ends sessions, links and invite links, admin-only restore, sweep only over recorded ids, deckOrigin in every link builder, main-domain 301/302s and refusals, push filter, personal-data classification
pnpm api:openapi               # no drift
pnpm build:web && pnpm budget  # initial JS stays under 150 KB gzip
pnpm test:e2e                  # @smoke custom-domain.spec.ts; @full custom-domain-*.spec.ts
```

## Manual walkthrough (phone 412 px and desktop 1280 px, light and dark)

1. As a platform admin, open `/admin/domains`. Assign `recipes.localhost` to a communal public deck.
   The row shows the CNAME target and "pending". Assigning an apex, a name under the main domain, or a
   personal deck is refused inline.
2. Press "Check now". The row turns "active".
3. As a stranger, open `http://recipes.localhost:<port>/`. The deck's public home is at the root, with
   the deck name as title and a "Powered by Gobbit" footer. `/c/<category>` and `/i/<id>` work.
   Another deck's slug is not found.
4. On the main domain, `/p/<slug>` answers 301 to the custom host. As a member, the deck no longer opens
   there: the deck list shows it as a link that hands over to the custom host, signed in.
5. On the custom host, sign out, then sign in by mail. The link names the custom host, and there is no
   Google button. The session lists one deck. Every deck action works, deck settings included (the
   domain is shown read-only).
6. Settings → account actions (profile location, export, deletion) lead to the main domain via
   "Continue on the main site". Opening a link from the custom host's mail on the main domain does not
   sign in.
7. Install the app from the custom host (Android Chrome). The manifest name is the deck name. Go offline
   and reopen it: the last category shows.
8. Make the fake report the hostname `moved` and press "Check now": the domain is failed, the host
   shows "not connected", and an invite link made while it was active no longer works on either host.
   Make the fake report it active again: "Check now" leaves it failed; "Restore" turns it active, and
   the member signs in again (the old session stays ended).
9. As the admin, remove the domain. The custom host answers "misdirected request" (421), the member's session there
   has ended, and links (shares, invites, notifications) name the main domain again.
10. Send a request with `Host: evil.example`: 421, and the name appears in no body or header.
11. From `http://other.localhost:<port>`, submit a form POST to the custom host with the member's
    cookie: 403.

Expected: SC-001 to SC-007 hold. Main-domain behaviour for decks without a domain is unchanged.
