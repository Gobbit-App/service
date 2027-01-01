# Data model: PostHog analytics for both sites

This file is the only place field constraints are written; tasks and contracts cite `Entity.field`. **No table, column or migration.** What is described here lives in the environment, in the browser and in requests.

## `Env`

| Field | Where | Constraint |
|-------|-------|------------|
| `POSTHOG_PROJECT_TOKEN` | API and worker | Optional; empty is unset; unset turns analytics off. `^phc_[A-Za-z0-9]{1,100}$`, so a personal key can't be published by mistake. Replaces `ANALYTICS_SITE_ID`. |
| `ANALYTICS_UPSTREAM` | web (Caddy) | Optional; an origin with scheme, no path. Default `https://eu.i.posthog.com`. |
| `POSTHOG_PROJECT_ID` | worker only | Optional; empty is unset. `^[0-9]{1,20}$`. |
| `POSTHOG_PERSONAL_API_KEY` | worker only, secret | Optional; empty is unset. `^phx_[A-Za-z0-9]{1,200}$`. Never logged, never in an error. |
| `Env.deletionPair` | worker start | `POSTHOG_PROJECT_ID` and `POSTHOG_PERSONAL_API_KEY` are set together or not at all, and must be set when `POSTHOG_PROJECT_TOKEN` is. Otherwise the worker exits with the names that are missing. |

## `AnalyticsConfig` (in `/config` and the page tag)

| Field | Constraint |
|-------|------------|
| `token` | `Env.POSTHOG_PROJECT_TOKEN` |
| `host` | The public host the page belongs to, as today. The sender stays off on any other host. |

`analytics` is null when the token is unset.

## `Visit` (`sessionStorage`, key `gobbit.analytics.visit`)

| Field | Constraint |
|-------|------------|
| `id` | UUIDv7 made with `crypto.getRandomValues`; its time is `startedAt`. |
| `startedAt`, `lastAt` | Milliseconds. `lastAt` is set by every event sent. |
| `identity` | The member's id, or `visitor`. |

A new visit starts when there is none, it can't be read, `identity` differs, more than 30 minutes passed since `lastAt`, or 24 hours since `startedAt`. A `$pageleave` never starts a visit: it belongs to the visit of its page view, moves `lastAt`, and is dropped when 24 hours have passed since `startedAt`. Without usable `sessionStorage` the visit lives in memory. Nothing is written before the person allowed analytics, and the record is removed when they decline or sign out.

## `CaptureBody` (the only thing sent)

| Field | Constraint |
|-------|------------|
| `api_key` | `AnalyticsConfig.token` |
| `event` | `$pageview`, `$pageleave` or a name in `FeatureEvent` or the existing content events |
| `distinct_id` | The member's id, a UUID; for a visitor `Visit.id` |
| `timestamp` | The browser's time, ISO 8601, from the same clock as `Visit.id` |
| `properties.$session_id` | `Visit.id` |
| `properties.$process_person_profile` | `false` for visitors; absent for members |
| `properties.$geoip_disable` | always `true` |
| `properties.$host` | The page's host |
| `properties.$pathname` | The screen's pattern from the catalogue |
| `properties.$current_url` | The page's origin followed by that pattern; no query, no fragment |
| `properties.screen_name` | The screen's fixed name from the catalogue |
| `properties.deck_id` | UUID; absent when the screen has no deck or it wasn't known in time, and always on the share and invite previews |
| `properties.$referring_domain` | `$pageview` only. Host of an `http(s)` referrer on another origin, else absent |
| `properties.$device_type` | `Mobile`, `Tablet` or `Desktop`: a coarse pointer and a shorter screen side under 600 px is `Mobile`, another coarse pointer `Tablet`, else `Desktop` |
| `properties.$screen_width`, `$screen_height` | Positive integers up to 20000, else absent |
| `properties.$browser_language` | `^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$`, else absent |

Anything not in this table, `VisiblePiece`, `Campaign` or `FeatureEvent` is never sent. No body is built when the person didn't allow analytics, the browser is offline, the screen isn't in the catalogue, or the host isn't `AnalyticsConfig.host`.

## `VisiblePiece` (`$pageleave`)

| Field | Constraint |
|-------|------------|
| `properties.$prev_pageview_pathname` | The left screen's pattern. `$pathname`, `screen_name` and `deck_id` are also the left screen's. |
| `properties.$prev_pageview_duration` | Seconds, one decimal, 1 to 1800. Under 1 is not sent; over 1800 is sent as 1800. |

## `Campaign` (`$pageview` on the landing page's two screens only)

| Field | Constraint |
|-------|------------|
| `properties.utm_source`, `utm_medium`, `utm_campaign` | `^[A-Za-z0-9_-]{1,64}$`, else absent. |

## `FeatureEvent`

Each has `deck_id` (UUID; absent when not in the cache) and the screen fields of `CaptureBody`.

| Event | Extra fields | Sent when |
|-------|--------------|-----------|
| `search-run` | `found`: boolean | The server's answer for a newly opened member search is shown; once per deck and query on an opened page |
| `ask-asked` | `outcome`: `answered`, `no-answer`, `failed` | The question ended; `no-answer` is an answer without sources |
| `card-favorited` | `type`: an item type | The server accepted it; never on removal |
| `card-reacted` | `type`; `reaction`: a reaction kind | The server accepted it; never on removal |
| `survey-answered` | none | The server accepted the answer |

The existing five (`card-created`, `card-edited`, `card-deleted`, `card-shared`, `invite-shared`) keep their rules; `deckId`, `itemId` are sent as `deck_id`, `item_id`, with `count`, `type` and `channel` unchanged. A field that isn't listed for an event is dropped from it.

## `DeletionRequest` (worker to PostHog)

| Field | Constraint |
|-------|------------|
| `distinct_ids` | Exactly one: the closed member's id |
| `delete_events` | `true` |

Accepted means status 202 and an absent or empty `deletion_errors`. Anything else, a redirect or 10 seconds without an answer included, is a failure.

**Who it is sent for**: members with at least one `analytics_consent_events` row whose `to_value` is `allowed`.

## `account.analytics_erase` (decision event)

| Field | Constraint |
|-------|------------|
| `outcome` | `requested` (PostHog accepted) or `skipped` |
| `reason` | With `skipped`: `never_allowed` (info) or `not_configured` (warn: the person once allowed it, and there is no access to delete) |
| `deletionId`, `jobId` | As on `account.erase` |

A failure throws and is recorded by `account.erase · failed` with reason `analytics_<class>`, where the class is `4xx`, `5xx`, `redirect`, `timeout`, `network` or `rejected`.
