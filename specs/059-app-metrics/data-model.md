# Data model: App metrics and usage poll

One new table. Everything else is in-memory metrics (see [contracts/metrics.md](contracts/metrics.md)).

## `mail_sends` (migration `0039_mail_sends`, down file in `migrations/down/`)

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid, default random, primary key | |
| `kind` | text, not null | CHECK in (`sign_in`, `invite`, `waitlist`, `reminder`, `other`) |
| `outcome` | text, not null | CHECK in (`sent`, `failed`, `quota`) |
| `created_at` | timestamptz(3), not null, default now | auto timestamp |

- Index `mail_sends_created_idx` on `created_at desc` (day and month counts, and the 62-day prune).
- **No recipient, no address hash, no subject, no user id** (constitution IV): the table answers only "how many, of what kind, how did it end".
- Counts read: `count(*) where outcome = 'sent' and created_at >= <start of UTC day | month>`, grouped by `kind`. The poll uses UTC boundaries.
- UTC is assumed to match Resend's day and month windows; confirm in the Resend docs during implementation and record the answer in implementation-notes.md. A retried reminder send reuses its idempotency key, so the provider drops the duplicate but we may count it twice; accepted, since an over-count only warns early.
- Failed and quota sends are rows too, so a refused-for-quota spike is visible in the same table; only `sent` counts against the cap gauges.
- Retention: the poll deletes rows older than 62 days after it has counted (D565).

## Mapping from code

- `MailMessage.kind` (required, new) maps one to one to the column. The five call sites: `auth.service` (`sign_in`), `memberships.service` (`invite`), `waitlist.service` and `waitlist-admin.service` (`waitlist`), `notify.service` (`reminder`). `other` is the escape hatch for a future caller and is never chosen at an existing site.
- The recording mailer writes the row after the provider answers, outside the sender's transaction; a failed insert is logged and never fails the send (a lost count is better than a lost sign-in mail).

## Not stored

Vendor readings, queue stats, request counts, decision counters: in memory only, rebuilt after a restart (the poll refills gauges within the hour, and Grafana keeps history).
