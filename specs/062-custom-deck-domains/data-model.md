# Data model: Custom deck domains

Migration `0041_custom_deck_domains.sql` with a hand-written down file. Every new table goes into
`apps/api/src/privacy/personal-data.ts`; its test fails on an unclassified table.

## New enum

`deck_domain_status`: `pending` | `active` | `failed`.

`magic_link_purpose` gains `handoff` (D601).

## `deck_domains` (new)

| Column | Type | Rules |
|--------|------|-------|
| `id` | uuid pk | |
| `deck_id` | uuid not null, **unique** | FK `decks` on delete cascade (erase); one domain per deck |
| `hostname` | text not null, **unique** | CHECK `hostname = lower(hostname)`; validated in the service (D611) |
| `status` | `deck_domain_status` not null | default `pending` |
| `provider_id` | text not null | Cloudflare custom hostname id |
| `assigned_by` | uuid null | FK `users` on delete set null |
| `checked_at` | timestamptz null | last status check, of any outcome |
| `status_changed_at` | timestamptz not null | default now; feeds the "oldest" gauge |
| `created_at`, `updated_at` | timestamptz | auto (existing trigger) |

The hostname index is the only lookup on every non-main request (D597).

State transitions (D603, D604):

```
(assign) → pending ──check: active+ssl active──► active
active ──check: moved/deleted/blocked/404──► failed   (sessions revoked, same tx)
failed ──check: active+ssl active (after PATCH)──► active
any ──admin remove / deck deleted──► (row deleted; sessions, links, push subs cascade)
```

Personal data: `assigned_by` is a person id; it unlinks on erase.

## `deck_domain_changes` (new, append-only audit)

Sibling: `deck_owner_changes`.

| Column | Type | Rules |
|--------|------|-------|
| `id` | uuid pk | |
| `deck_id` | uuid null | FK `decks` on delete set null |
| `domain_id` | uuid null | no FK (outlives the row) |
| `hostname` | text not null | the domain is public DNS, not personal data |
| `from_status` | `deck_domain_status` null | null on assign |
| `to_status` | `deck_domain_status` null | null on removal |
| `reason` | text not null | CHECK in (`assigned`, `activated`, `failed`, `restored`, `removed`, `deck_deleted`) |
| `actor_id` | uuid null | FK `users` on delete set null; null = system check |
| `sessions_ended` | integer not null default 0 | count revoked or cascaded by this change |
| `created_at` | timestamptz | |

Written only by `domains.service`, in the transaction that changes `deck_domains`.

## `sessions` (changed)

| Column | Type | Rules |
|--------|------|-------|
| `domain_id` | uuid null | FK `deck_domains` on delete cascade; null = main domain (D598) |

Index on `domain_id` (bulk revoke on failure). `findActiveByTokenHash` returns the session's
`domain_id`, and the domain's `deck_id` through a left join, so `authenticate` can build `scope`
without a second query.

## `magic_links` (changed)

| Column | Type | Rules |
|--------|------|-------|
| `domain_id` | uuid null | FK `deck_domains` on delete cascade (D600) |

New CHECK `magic_links_handoff_domain`: `purpose <> 'handoff' or domain_id is not null`.

## `push_subscriptions` (changed)

| Column | Type | Rules |
|--------|------|-------|
| `domain_id` | uuid null | FK `deck_domains` on delete cascade; set from the registering host (D609) |

## Not stored

- The CNAME target: read from Cloudflare's fallback origin (D602).
- The hand-off: a `magic_links` row (D601).
- Per-host analytics consent and drafts: browser storage, per origin, as today.

## Types in code

- `CurrentUser.scope: { deckId: string; domainId: string } | null` (`apps/api/src/types.ts`).
- `ResolvedHost = { kind: 'main' } | { kind: 'deck'; domainId; deckId; slug; hostname; origin }`, set by
  `host-resolve` middleware on the context.
- `deckDomainSchema` in `@gobbit/shared`: `{ hostname, status }`, plus `url` when active.
