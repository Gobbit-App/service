# Contract: analytics

Field constraints: [data-model.md](../data-model.md).

## 1. `GET /config`

`analytics: { token, host } | null` in place of `{ siteId, host } | null`. Regenerate the client.

## 2. The tag on server-rendered pages

```html
<script defer src="/analytics/page.js"
  data-token="…" data-domains="…" data-pattern="…" data-screen="…"
  data-deck="…" data-lang="he"></script>
```

`data-pattern` and `data-screen` are always present, on the landing page too. `data-deck` on the public deck, category, card, report and search pages only; never on the share and invite previews, where it would tell a private card from a missing one. `data-lang` as today. Error pages, the sitemap, robots and the app's `index.html` carry no tag, as today.

Landing screens added to `PUBLIC_SCREENS`: `/welcome` "Landing" and `/welcome/joined` "Waitlist joined".

## 3. Browser → our site

`POST /stats/e`, body `CaptureBody`, `Content-Type: application/json`, `keepalive`, no credentials, no referrer. The browser ignores the answer.

| Request | Answer |
|---------|--------|
| `POST /stats/e`, up to 16 KB | PostHog's status code, with an empty body and none of its headers |
| `POST /stats/e`, larger | 413 |
| Any other method on `/stats/e`, anything else under `/stats/` | 404 |

## 4. Our site → PostHog (capture)

`POST {ANALYTICS_UPSTREAM}/i/v0/e/`, empty query, body unchanged. Headers set by us: `Host`, `Content-Type`. No other header of the browser, Cloudflare or Traefik, and no `X-Forwarded-*`. Only the status code of the answer is used: a page or a header from another company must never be served from our address.

## 5. Worker → PostHog (deletion)

```http
POST https://eu.posthog.com/api/projects/{POSTHOG_PROJECT_ID}/persons/bulk_delete/
Authorization: Bearer {POSTHOG_PERSONAL_API_KEY}
Content-Type: application/json

{ "distinct_ids": ["<user id>"], "delete_events": true }
```

Key scope: `person:write` on that one project.

## 6. The e2e stand-in

`e2e/fake-posthog`, in-network port 8092: `POST /i/v0/e/` stores body and headers and answers 200; `GET /events` returns them; any other path is 404. Caddy reaches it in-network; a port on `127.0.0.1` serves `GET /events` to the tests, as the Cloudflare stand-in does.
