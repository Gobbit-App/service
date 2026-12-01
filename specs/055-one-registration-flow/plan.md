# Implementation Plan: One registration flow, invites ride along

**Branch**: `055-one-registration-flow` | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md) | **Roadmap**: `PLAN.md` § first communal deck launch, stage 4 (`community-go-list.md` H7, closes G18)

**Input**: Feature specification from `/specs/055-one-registration-flow/spec.md`

This is the project's override of the core template. It is written for outside readers, because the repository is public.

## Summary

No account exists until a person opens a mail sent to their address. The account is then created in the one place every account is created, which also brings along whatever invites wait for that address.

- **Invites to unregistered addresses** (D503, D505):
  - A mail invite to an address with no account writes a `deck_invites` row and no user.
  - Opening the mail is the registration. One transaction locks the invite, re-checks it, registers the person (`deck_invite`, by the inviter) and accepts the membership.
  - Invites to existing accounts stay pending memberships, as today. A pending membership grants nothing (every access read filters on `accepted_at`), so only the not-yet-a-person case needed a new home.
- **Registration brings the invites along** (D504): `users.service.register()` turns every open `deck_invites` row for the address into a pending membership, in the same transaction. Every door gets FR-008 and FR-009 that way:
  - deck invite mail;
  - link invite, recorded as a new `link_invite` reason (D513);
  - waitlist invite;
  - a sign-in link through a waiting invite;
  - open sign-in.
- **Expiry** (D506–D508, D516):
  - Invites to addresses expire after `INVITE_TTL_DAYS`. Invites to existing accounts gain `memberships.expires_at` with a new `MEMBER_INVITE_TTL_DAYS` (default 30). Already pending invites are counted from the release.
  - Expiry is derived and refused when met, with no sweep.
  - Owners see waiting and expired rows in the members list, cancel address invites through a new route, and invite again through the existing form (D509).
- **Sign-in link through a waiting invite** (D512): an unknown address with a waiting invite gets a sign-in link in any mode. Opening it registers with the newest waiting invite as the door, accepts nothing, and lands on the personal deck.
- **Waitlist** (D510, D511, D515):
  - A waitlist invite no longer registers anyone. The person registers on opening the mail, which carries `waitlist_entry_id`.
  - An attached communal deck and role ride as a `deck_invites` row by the admin, so the same conversion and acceptance apply.
  - "Registered" is a timestamp on the invited entry, set by `register()` whichever door the person used.
  - A new admin deck list feeds the picker.
- **Cohorts** (D514): `POST /admin/waitlist/cohorts` invites the oldest confirmed entries of a kind.
  - The entries are picked in one transaction with `FOR UPDATE SKIP LOCKED`, up to `WAITLIST_COHORT_MAX` (default 30), and the single-entry invite step runs for each.
  - Mails go out after commit; failures stay resendable.
  - The browser computes the preview from the counts it already shows.
- **Three PRs** (D517): (1) deck invites, (2) waitlist registers on opening, deck on a single invite, (3) cohorts.

## Starting point

- `origin/main @ 7f85407` (after 053 first-run welcome #196, 054 spec #194). 054 (Hebrew chrome) is being implemented in parallel. It touches web copy, not these tables.
- The latest migration is `0031_membership_welcome`. This feature adds `0032_deck_invites` (PR 1), `0033_link_invite_reason` (PR 1, alone) and `0034_waitlist_invite_deck` (PR 2).
- It builds on:
  - the registration gate (D222–D224, D241, ADR-027);
  - the waitlist and its admin (Phase 9, D217–D243);
  - link invites (052: D466–D477, ADR-085);
  - member email privacy (051: D459–D465);
  - the first-run welcome (053: D478–D489, ADR-086).
- Today:
  - `memberships.service invite()` calls `register(email,'deck_invite')` at invite time;
  - `waitlist-admin.service invite()` calls `register(email,'waitlist_invite')` at invite time;
  - pending memberships never expire;
  - neither invite records a decision event.
- Next free ids: D503 and ADR-088. Not deployed.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22; React 19

**Primary Dependencies**: existing only. No new dependency.

**Storage**: PostgreSQL 17. New table `deck_invites`. New columns `memberships.expires_at`, `magic_links.deck_invite_id`, `magic_links.waitlist_entry_id`, and `waitlist_entries.invite_expires_at`, `deck_invite_id`, `invite_mailed_at`, `registered_at`. New enum value `registration_reason.link_invite`. See `data-model.md`.

**Testing**: Vitest unit and integration (Testcontainers), Playwright `@smoke` and `@full`.

**E2E tier**: smoke for PR 1, full for PRs 2–3.
- PR 1 (smoke): a fresh address invited by mail registers by opening the mail and lands on the deck. Sign-in and joining a deck are critical journeys that cross the mail boundary. This extends `e2e/tests/smoke/members.spec.ts`, whose invitee today already has an account.
- PRs 2–3 (full): the waitlist cohort with a deck, opened from the mailbox, lands on the deck. The admin screen is a secondary path. This extends `e2e/tests/full/waitlist-admin.spec.ts`.
- `registration-gate.spec.ts` (full) gains the FR-007 sign-in-link case.

**UI reference**:

| New UI | Sibling it copies | Layout |
|--------|-------------------|--------|
| Expired pending row, Cancel on an address invite | `MembersSection` pending row ("Invited · label") and its Remove / Keep confirm | same row; "Expired" in the muted meta line; Cancel reuses the remove confirm pair |
| Deck + role on a waitlist row invite | `InviteForm` role `<select>` in a `.field-group` | inline under the row's actions after Invite is pressed: deck `<select>`, role `<select>`, Send / Cancel |
| Cohort form | `InviteForm` (`.field-group`, select + submit) and the waitlist `Kind` select | a `.field-group` above the list: Kind, Size (number input), Deck, Role, then "Invite N" primary |
| Registered / Not mailed on an invited row | `WaitlistRow` muted meta line (`kind · when`) | same line |
| "Replaced" failure copy | `auth.error.tsx` reasons | copy only |

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome.

**Project Type**: pnpm monorepo: API and worker, PWA, shared packages.

**Performance Goals**:
- A cohort of 30 commits in one transaction (well under 1 s).
- The mails go out sequentially after commit, about 30 × the provider round trip.
- The invite and callback paths add one locked row read.

**Constraints**:
- Same origin; the bundle budget of 150 KB gzip applies, and the admin screen is in a lazy chunk.
- No address in any answer except to the inviter (D461).
- No enumeration on `POST /auth/magic-link`.

**Scale/Scope**: cohorts of up to 30 a day; tens of pending invites per deck.

## Constitution Check

*Gate before Phase 0; re-checked after Phase 1 design. It passes, with no violations.*

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | New `deck-invites.repo.ts`. Rules sit in `memberships.service`, `auth.service`, `users.service` and `waitlist-admin.service`. Routes only parse. Access goes through `authorize()`/`can()` (`member.invite`, `member.remove`) and `createPlatformAdmins` for `/admin/*`. |
| II. One source of truth | `memberSchema`, `inviteResponseSchema` and the waitlist admin schemas change in `@gobbit/shared`. `pnpm api:openapi` runs in each PR. `registrationReasons` gains `link_invite` in shared, and the pgEnum follows it. |
| III. Invariants in the database | Unique live invite per (deck, address). CHECKs: lowercase address; converted xor cancelled; link purpose per FK; registered only when invited. One migration per PR, each with a down file. The `link_invite` down file is documented as lossy (maps to `deck_invite`). |
| IV. Private by default | Address-invite rows show the address only to the inviter. A cancel 404 is uniform. The sign-in answer is unchanged (no enumeration). `/admin/decks` is platform-admin only and returns ids, names and slugs. |
| V. Tests at the right tier | Unit tests for the rules and copy. Integration for conversion, the callback outcomes, concurrency (two opens, two cohorts) and migrations. E2E smoke (PR 1) and full (PRs 2–3) as in Technical Context. Traceability is below. |
| VI. Lean, offline-first web | Members section: two fields and a Cancel. Admin: a lazy chunk. No new query persistence. |
| VII. Simple, optional, deployable | No new dependency or service. Two env vars with defaults (`MEMBER_INVITE_TTL_DAYS`, `WAITLIST_COHORT_MAX`), with CHANGELOG entries that are not blocking. Works with mail off, where invites are created and mails fail as today. |
| VIII. Accountable by default | New `deck_invite.*` and `waitlist.cohort` events. `waitlist.admin`, `waitlist.registered`, `auth.magic_link` and `users.register` are extended. Expiry is counted by SQL. Limits are env-tunable. See Accountability. |
| IX. Reuse before writing | Reuses `register()` as the single conversion point, `memberships.accept`, the D37 re-invite, `expireUnused*`, 052's lock-check-register-accept shape, the existing waitlist counts for the preview, and the existing `invite` route for re-invites. See "Pruned from the plan". |
| X. One UI system | The UI reference table is filled. Tokens and `ui/` primitives only. Screenshots per UI task: phone 412 and desktop 1280, light and dark. |

## Decisions this plan pins down

| ID | Decision | ADR? |
|----|----------|------|
| D503 | Only an unregistered address gets a `deck_invites` row; existing accounts keep pending memberships | yes → ADR-088 |
| D504 | `register()` converts the address's open deck invites into pending memberships in its transaction | yes → ADR-088 |
| D505 | Opening a deck-invite mail takes the address lock, locks the invite, checks, registers and accepts in one transaction; every registering door takes the address lock first; `replaced` told apart from `expired` | no |
| D506 | `memberships.expires_at` for invites to existing accounts; legacy pending rows get release + 30 days | no |
| D507 | A converted invite keeps its original expiry | no |
| D508 | `INVITE_TTL_DAYS` (address), `MEMBER_INVITE_TTL_DAYS` = 30 (account), waitlist deck uses `WAITLIST_INVITE_TTL_DAYS` | no |
| D509 | Members list shows both pending kinds (`userId` nullable, `inviteId`, `expired`); `DELETE /decks/{id}/invites/{inviteId}`; invite answer `{ member }` | no |
| D510 | Waitlist invite registers on opening; its deck rides as a `deck_invites` row by the admin, skipped (`deckSkipped`) over an existing invite or membership (D519 adds an existing account or an admin's address); an owner re-invite takes over the ride-along (D519); resend renews and keeps deck and role | no |
| D511 | Registered = `registered_at` on an invited entry, no new status | no |
| D512 | A sign-in link through a waiting invite: newest invite is the door (open deck invites on live decks whose inviter is still an owner, not held by an unexpired waitlist entry, plus unexpired waitlist invites whose admin is still a platform admin, D518), nothing accepted | yes → ADR-088 |
| D513 | `link_invite` registration reason, from now on, no backfill | no |
| D514 | Cohort: one transaction, `SKIP LOCKED`, `WAITLIST_COHORT_MAX` = 30, mails after commit, preview client-side | no |
| D515 | `GET /admin/decks`: live communal decks for the picker | no |
| D516 | Expiry derived, refused when met, counted by SQL plus `resent` events with `wasExpired` | no |
| D517 | Three PRs: deck invites; waitlist + deck; cohorts | no |
| D518 | An invite works only while its inviter can still invite (live user, still an owner; a waitlist invite's admin still a platform admin); refused `inviter_gone`; one `inviterStillOwner` helper shared with 052 | yes → ADR-088 |
| D519 | A ride-along deck is reader or editor only, rides only to an address with no account that is not an admin's (`deckSkipped`), and an owner's re-invite detaches it | no |
| D520 | Conversion re-points the invite's unused links to the new membership; the callback reads `membership_id` first | yes → ADR-088 |

## Project Structure

### Documentation (this feature)

```text
specs/055-one-registration-flow/
├── spec.md, checklists/requirements.md
├── plan.md                    # this file
├── research.md                # D503–D520
├── data-model.md
├── contracts/deck-invites.md  # PR 1
├── contracts/waitlist-admin.md # PRs 2–3
├── quickstart.md
├── tasks.md                   # /speckit-tasks
└── implementation-notes.md    # during /speckit-implement
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/deck-invites.ts             # new (PR 1)
├── src/schema/{memberships,magic-links,waitlist-entries,common}.ts
└── migrations/0032_deck_invites.sql, 0033_link_invite_reason.sql, 0034_waitlist_invite_deck.sql (+ down/)

packages/shared/src/
├── schemas/membership.ts                  # memberSchema, inviteResponseSchema
├── schemas/waitlist-admin.ts              # invite body, entry fields, counts.registered, cohort, admin decks
├── auth/registration.ts                   # + link_invite
└── limits.ts / waitlist/constants.ts      # MEMBER_INVITE_TTL_DAYS_DEFAULT, WAITLIST_COHORT_MAX_DEFAULT

apps/api/src/
├── env.ts                                 # MEMBER_INVITE_TTL_DAYS, WAITLIST_COHORT_MAX
├── repositories/deck-invites.repo.ts      # new: upsert, lock, cancel, convertForAddress, listForDeck, hasOpenFor
├── repositories/{memberships,magic-links,users,waitlist}.repo.ts
├── services/memberships.service.ts        # invite(): address → deck_invites; expires_at; cancel
├── services/users.service.ts              # register(): conversion + registered_at
├── services/auth.service.ts               # consume(): deck_invite_id / waitlist_entry_id doors; signInUser door (D512); requestMagicLink check
├── services/auth.events.ts                # reasons + replaced
├── services/deck-invites.events.ts        # new: deck_invite.* recorder
├── services/waitlist-admin.service.ts     # invite without register; deck; cohort
├── routes/members.ts                      # DELETE /decks/{id}/invites/{inviteId}
├── routes/admin-waitlist.ts               # invite body, cohorts
└── routes/admin-decks.ts                  # new: GET /admin/decks
apps/api/test/deck-invites.int.test.ts, waitlist-cohort.int.test.ts (new); registration-gate, invites, admin-waitlist, invite-links int (extended)

apps/web/src/
├── deck-admin/MembersSection.tsx          # expired state, cancel for address invites
├── admin/WaitlistRow.tsx                  # deck + role on invite; Registered / Not mailed
├── admin/CohortForm.tsx                   # new
├── admin/{WaitlistScreen.tsx,waitlist-queries.ts,waitlist-copy.ts}
└── lib/auth-error-copy.ts                 # replaced

e2e/tests/smoke/members.spec.ts            # PR 1
e2e/tests/full/{waitlist-admin,registration-gate}.spec.ts  # PRs 1–3
docs/design/auth.md, docs/design/waitlist.md, docs/adr.md (ADR-088), docs/architecture.md (one row), README env, CHANGELOG
```

**Structure Decision**:
- `deck-invites.repo.ts` is the only new API module. The rules stay in the services that own each door.
- `CohortForm.tsx` is the only new component. It is a separate file because `WaitlistScreen` is already 119 lines.
- `admin-decks.ts` is a new route file because it is not a waitlist route.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001 inviting an address creates no user | `memberships.service.invite` | `deck-invites.int.test.ts`, int; `members.spec.ts`, smoke |
| FR-003/FR-004 opening the mail registers and accepts in one step | `auth.service.consume` | `deck-invites.int.test.ts`, int; `members.spec.ts`, smoke |
| FR-005 lands on the deck with the welcome | `callbackSuccessLocation` `next` | `members.spec.ts`, smoke |
| FR-006 door and actor recorded, `link_invite` | `users.repo.createWithAccount` | `registration-gate.int.test.ts`, `invite-links.int.test.ts`, int |
| FR-007 sign-in link through a waiting invite, nothing accepted | `auth.service.requestMagicLink`, `signInUser` | `registration-gate.int.test.ts`, int; `registration-gate.spec.ts`, full |
| FR-008 other invites become pending, not accepted | `users.service.register` conversion | `deck-invites.int.test.ts`, int |
| FR-009 one account per address, any order | `users.email` unique + conversion + lock | `deck-invites.int.test.ts` (two decks both orders; two concurrent opens of two decks' mails for one new address, no deadlock, D505 address lock), int |
| An open address invite for an account that already exists still opens and lands on the deck (registration raced the invite) | callback converts on every open (D505 step 4) | `deck-invites.int.test.ts` (create the user directly, then open the mail), int |
| Resend never renews a cancelled ride-along; a cancelled deck isn't shown on the entry | `waitlist-admin.service` resend, entry DTO | `admin-waitlist.int.test.ts`, int |
| Ride-along never overwrites an owner's invite; owner re-invite over a ride-along wins | `on conflict do nothing`, D37 re-invite | `admin-waitlist.int.test.ts`, `waitlist-cohort.int.test.ts`, int |
| FR-007 door is never `deck_invite` by an admin | `signInUser` candidate query (D512) | `registration-gate.int.test.ts`, int |
| FR-010 deck invite passes the waitlist gate | `consume` deck-invite door | `registration-gate.int.test.ts`, int |
| FR-011 existing-account invite expires on its TTL | `memberships.expires_at`, accept check | `memberships.int.test.ts`, int |
| FR-012 owners see waiting/expired, cancel, invite again | members list, `DELETE …/invites/{id}` | `invites.int.test.ts`, int; `MembersSection.test.tsx`, unit |
| FR-013 expired/cancelled/replaced/deck gone → nothing created, says why | `consume` + `auth-error-copy` | `deck-invites.int.test.ts`, int; `auth-error-copy.test.ts`, unit |
| One live invite per (deck, address) | DB unique partial index | `deck-invites.int.test.ts`, int |
| FR-002 waitlist invite creates no user | `waitlist-admin.service.invite` | `admin-waitlist.int.test.ts`, int |
| FR-014 communal deck only, reader or editor, no account (D519) | service + shared schema | `admin-waitlist.int.test.ts`, int; schema unit |
| FR-015/FR-016 oldest confirmed of kind, capped | cohort repo query + env | `waitlist-cohort.int.test.ts`, int; `CohortForm.test.tsx` (preview), unit |
| FR-017 at most once, concurrent cohorts disjoint, mail failure resendable | `SKIP LOCKED`, `invite_mailed_at` | `waitlist-cohort.int.test.ts`, int |
| FR-018 resend keeps deck and role | `waitlist-admin.service.invite` resend | `admin-waitlist.int.test.ts`, int |
| FR-019 registered through any door | `register()` sets `registered_at` | `registration-gate.int.test.ts`, int |
| US2 cohort mail → deck | all of the above | `waitlist-admin.spec.ts`, full |
| FR-020 username invites, link invites, welcome unchanged | existing tests stay green | existing suites |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------|---------------------------|------|
| Deck invite sent / re-sent | `deck_invite.send` | sent, resent · `address` \| `account` | requestId, deckId, inviteId or membershipId, actorId, role, emailHash, `wasExpired` (resent) | info | aggregate per day | none | `memberships.service.test.ts`, unit |
| Deck invite refused on send | `deck_invite.send` | refused · already_member, own_address, personal_deck | requestId, deckId, actorId, emailHash | info | rate | none | same |
| Deck invite cancelled | `deck_invite.cancel` | cancelled | requestId, deckId, inviteId or membershipId, actorId | info | aggregate | none | `invites.int.test.ts`, int |
| Invite opened | `deck_invite.open` | accepted (`registered: bool`) · refused · expired, replaced, cancelled, deck_gone, inviter_gone | requestId, deckId, inviteId or membershipId, userId (when accepted) | info / warn on refused | refusal rate | refused > 20/h | `deck-invites.int.test.ts`, int |
| Invites expired unopened | none at expiry (D516); refusal when met; `wasExpired` on the resend that renews one | — | — | — | runbook: open rows past expiry + resent events with `wasExpired` | none | quickstart query; resend unit tests |
| Registration and its door | `users.register` (existing) + `users.registered_via/by` | registered · deck_invite, link_invite, waitlist_invite, open_sign_in | requestId, userId, actorId | info | aggregate by door | none | `users.service.test.ts`, unit |
| Sign-in link through a waiting invite | `auth.magic_link` (existing) | sent · via deck_invite, waitlist_invite | requestId, emailHash | info | aggregate | none | `auth.service.test.ts`, unit |
| Invite converted at registration | `deck_invite.convert` | converted, skipped · already_member, deck_gone | requestId, userId, inviteId, membershipId | info | aggregate | none | `users.service.test.ts`, unit |
| Waitlist invite sent / re-sent | `waitlist.admin` (existing) + `waitlist_events` row | invited, resent (+ deckId, role), deck_skipped · already_invited, already_member, account_exists | requestId, entryId, actorId, deckId, `wasExpired` (resent) | info | aggregate | none | `waitlist-admin.service.test.ts`, unit |
| Waitlist invite refused | `waitlist.admin` | refused · not_invitable, deck_not_communal, invite_role | requestId, entryId, actorId, deckId | info | rate | none | same |
| Ride-along skipped for an admin's address | `waitlist.admin` | deck_skipped · admin_address | requestId, entryId, actorId, deckId | warn | instance | > 0 | `waitlist-admin.service.test.ts`, unit |
| Cohort invited | `waitlist.cohort` + one `waitlist_events` row per entry | invited (requested, actual, mailFailed) · refused · deck_not_communal, invite_role, size | requestId, actorId, kind, deckId, role, counts | info / warn if mailFailed > 0 | instance | mailFailed > 0 | `waitlist-cohort.int.test.ts`, int |
| Waitlist mail failed | `waitlist.mail` (existing) | failed | requestId, entryId | warn | instance | > 0 | existing |
| Waitlist invite opened | `waitlist.registered` (existing) | registered · refused · expired, removed, inviter_gone | requestId, entryId, userId | info | refusal rate | refused > 20/h | `admin-waitlist.int.test.ts`, int |
| Entry registered through another door | `waitlist.registered` | registered · via `<door>` | requestId, entryId, userId | info | aggregate | none | `registration-gate.int.test.ts`, int |

**Operator controls**:
- `INVITE_TTL_DAYS` (7, existing);
- `MEMBER_INVITE_TTL_DAYS` (new, 30);
- `WAITLIST_INVITE_TTL_DAYS` (7, existing);
- `WAITLIST_COHORT_MAX` (new, 30).

Alerts are read with the jq queries in `infra/README.md` § Registration (no monitoring backend yet), one row per alerting event above.

Defaults live in `@gobbit/shared`. The runbook entries (`docs/design/waitlist.md`, `docs/design/auth.md`) hold the expiry count queries from `quickstart.md`.

## Rollout

- **Migrations**:
  - `0032_deck_invites` (PR 1): table, `memberships.expires_at` with the backfill of pending rows, `magic_links.deck_invite_id`. Reversible, with a down file.
  - `0033_link_invite_reason` (PR 1, alone): enum value. The down file is lossy, mapping `link_invite` to `deck_invite`.
  - `0034_waitlist_invite_deck` (PR 2): entry columns, `magic_links.waitlist_entry_id`, and the backfill of legacy invited entries. Reversible.
- **Env / config**: `MEMBER_INVITE_TTL_DAYS` (PR 1) and `WAITLIST_COHORT_MAX` (PR 3) go in the README env tables, Compose `x-api-env` and `CHANGELOG.md`. Neither is required.
- **API client**: `pnpm api:openapi` in every PR.
- **Deploy order / flags**: the normal CI → Dokploy flow.
  - Invite mails sent before PR 1 keep their own link expiry, `INVITE_TTL_DAYS` from sending, as today. The migration does not touch `magic_links`.
    - Their pending membership shows as waiting until release + 30 days.
    - When the old link has died, the person can't accept from it (as today). The owner re-invites, which sends a fresh link with the new TTL.
  - Waitlist mails sent before PR 2 carry plain sign-in links to accounts that already exist. They keep their 7-day expiry.
- **Docs**:
  - ADR-088 (D503, D504, D512, D518, D520), with ADR-027's "an invite creates the user" marked superseded;
  - one index row in `docs/architecture.md`;
  - CLAUDE.md "Registration gate" line updated: `link_invite`, no account before opening; "Roles": an invite works only while its inviter can still invite;
  - `docs/design/auth.md` and `docs/design/waitlist.md` (flows, runbook queries, Deviations at close-out).

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Conversion inside `register()` misses a door that creates users elsewhere | L / H | `register()` is the sole caller of `createWithAccount` (D222); an int test registers through each door and asserts conversion |
| Cohort mails sent inline time out behind a proxy (30 × provider latency) | M / M | 30 is the cap; entries are committed before mailing and `invite_mailed_at` marks the unsent ones for resend. `shortcut:` mail inline; move to a pg-boss job if the cap is raised |
| Re-invite race between two owners on one address | L / L | unique live index; the second upsert updates the same row |
| Legacy pending rows suddenly show "expires in 30 days" to owners | M / L | intended (spec Assumptions); noted in CHANGELOG |
| Admin attaches a communal deck they can't see | L / M | intended (clarification 5); the admin's id is the inviter, the deck's owners can cancel |
| Two mails for one new address opened at once deadlock in conversion | L / M | address advisory lock before any invite or entry row, in every registering door (D505); concurrency int test |
| A ride-along collides with an owner's invite on the same deck | M / L | nothing overwritten: ride-along skipped (`deck_skipped`), owner re-invite updates the row (D510) |
| An existing-account invite link now lives 30 days, and it signs the person in | M / M | single use, hashed; expired on re-invite, cancel and remove; sent only to the account's own address, the same reach as a sign-in mail |
| Legacy invited waitlist entries look unregistered when their link was never used | M / L | backfill from used magic links only, approximate if links were pruned; accounts left as they are (data-model). These entries, and anyone opening a pre-PR-2 waitlist mail (a plain sign-in link), stay invited then expired, so the runbook's expired count overstates by that legacy set |
| `memberSchema.userId` turning nullable breaks a web consumer keyed on it | M / M | typecheck catches it; `MembersSection` keys rows by `userId ?? inviteId`; `ReminderFields` reads accepted rows only |

## Settle before starting

- [ ] None outside the repo. Mail and the waitlist are already live locally and in e2e.

## Complexity Tracking

No violations.

## Pruned from the plan (constitution IX)

| Considered | Why removed |
|------------|-------------|
| Moving every mail invite into `deck_invites` (pending memberships retired) | a pending membership grants nothing; would need a data migration, link repointing and a lossy down, against clarification 3 (D503) |
| An expiry sweep job | nothing to delete at expiry; derived like D474 (D516) |
| A `registered` waitlist status | pgEnum + CHECKs + tabs for one count; `registered_at` is enough (D511) |
| A cohort preview endpoint / `dryRun` | counts by kind are already on screen; `cohortMax` added to the list answer (D514) |
| A pg-boss job for cohort mails | 30 mails inline; upgrade path recorded (Risks) |
| A "resend" route for deck invites | the existing invite form re-invites (D37) |
| Extending converted invites to the account TTL | an extra rule that hides stale invites (D507) |
| `deck_id`/`role` columns on waitlist entries | a second pending-deck representation; the deck rides as a `deck_invites` row (D510) |
| Backfilling `link_invite` for past link registrations | clarification 3: leave existing data |
