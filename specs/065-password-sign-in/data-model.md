# Data model: Password sign-in

One new table and one new column. Migration: next free number at implementation (`0042_…` if nothing lands first), with a hand-written down file.

## `password_credentials` (new)

At most one row per person; no row means no password.

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | uuid, primary key | FK `users.id` `on delete cascade`; the key is the "one per person" rule |
| `password_hash` | text, not null | PHC string; CHECK `password_credentials_hash_argon2id`: `password_hash like '$argon2id$%'`, so a readable password can never be stored |
| `created_at` | timestamptz(3), not null, default now | when a password was first set |
| `updated_at` | timestamptz(3), not null, default now | when it was last changed (auto-timestamp trigger, like other tables) |

## `magic_links` (changed)

| Column | Type | Notes |
|--------|------|-------|
| `sets_password` | boolean, not null, default `false` | CHECK `magic_links_sets_password_sign_in`: `not sets_password or (purpose = 'sign_in' and domain_id is null)` |

Existing rows take the default. Lifetime (`MAGIC_LINK_TTL_MINUTES`), single use and pruning are those of every link.

## Input limits (`@gobbit/shared/password`, no database column)

| Name | Value | Applies to |
|------|-------|------------|
| `PASSWORD_MIN` | 12 code points after NFC | setting |
| `PASSWORD_MAX` | 128 code points after NFC | setting |
| `PASSWORD_RAW_MAX` | 512 characters | setting and sign-in requests |
| `RATE_PASSWORD_PER_IDENTIFIER` | 10 per hour (in `limits.ts`) | sign-in tries per identifier |

## State transitions

| From | Event | To |
|------|-------|----|
| no row | password link used | row created |
| row | password link used | `password_hash` and `updated_at` replaced |
| row | account closed | row kept, sign-in refused (undo within the closing period restores it) |
| row | account erased | row gone (cascade) |

Every "password link used" step also ends the person's sessions and expires their unused hand-off and other password links, in the same transaction and in the order of D653.

## Existing entities touched

- `sessions`: revoked and created through the existing repository; no schema change.
- `rate_limit_counters`: three new keys (password sign-in per IP, per identifier hash; password set per IP).
- Personal-data inventory and account export: one entry each (D658).
