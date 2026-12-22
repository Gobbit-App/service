# Review log: 064 Report a problem

## Stage: analyze-and-fix (2 passes)

Pass 1 findings: CRITICAL 0 · HIGH 1 · MEDIUM 4 · LOW 3. All fixed. Pass 2: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| C1 | HIGH | FR-013: D636 and T023 covered only `archive` and `remove`. Cards are also archived by `items.service.update` (`status: 'archived'`) and by `reminders.repo.dismiss`, which writes `items` directly. D636 also said reminder dismiss went through `items.service`. | D636 (research, plan) lists all four removal writes. T023 changes the reminders repo/service too, and T019 tests each path. Plan structure and traceability updated. |
| U1 | MEDIUM | `deck/BottomBar.tsx` doesn't exist. | `app/BottomBar.tsx` in plan and T025. |
| U2 | MEDIUM | T035 named no file. | `notifications/NotificationsScreen.tsx`, with a row test in T033. |
| U3 | MEDIUM | T038 named a missing test file; T036 didn't say its file is new. | `account-erasure.int.test.ts`; T036 marked "(new file)". |
| I1 | MEDIUM | Plan said alert thresholds sit in monitoring rules, but none exist before K3. FR-024 only had a doc line. | Plan § Operator controls and T043: thresholds plus the log query for each, until K3. |
| L1 | LOW | T016 restated the note limit. | It cites data-model.md `card_reports.note` only. |
| L2 | LOW | FR-017 (no push or mail) was never asserted. | Added to T019. |
| L3 | LOW | FR-026 for a soft-deleted deck was not stated. | D636: reports stay until the deck's hard delete cascades them. |

Skipped: none.

## Stage: ponytail-review (2 passes)

Pass 1: Must fix 0 · Should fix 2 · Nice to have 0. Both fixed. Pass 2: clean.

| # | Finding | Fix |
|---|---------|-----|
| 1 | The T040 e2e over-limit case shares the in-process per-IP limiter with the happy path (one address for the whole stack), so its result depends on test order. | Dropped from T040 and the plan's E2E tier line; T027 int covers it. |
| 2 | The partial unique index `card_reports_open_member_uq` matches `ON CONFLICT` only when the statement repeats its predicate, so the second PUT would 500. | T009: `onConflictDoUpdate` with `targetWhere` equal to the index predicate. T010 covers it. |

Not raised: the member cap's check-then-insert race (a few extra rows under concurrent submits). This is accepted at community scale.
Skipped: none.

## Stage: security-audit

Focused design review of spec.md, plan.md and tasks.md (guidance mode, no full audit). 2 passes.

**Pass 1** — findings: CRITICAL 0, HIGH 0, MEDIUM 0, LOW 1, INFO 1.

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | LOW | A note could carry control characters or bidi overrides that make it display misleadingly to a curator (the note is shown next to other members' names and the card title). | data-model.md `card_reports.note`: C0/C1 controls except newline and bidi overrides/isolates are removed before trim and length check; T004/T005 implement and test it; T026 renders the note with `dir="auto"`. |
| S2 | INFO | The specs did not state that honeypot posts (which skip the `report` bucket) are still rate-limited. Verified in code: `app.ts` applies the anon page limiter to `/p/*` and to deck-host `/i/*`. | T030 states the routes stay behind that limiter, with the `report` bucket counted in addition. |

Checked and not raised:
- CSRF on the visitor form: sessions are ignored and anyone can post directly.
- IDOR: there is 404 parity through the member item read and `public-deck.service`, and curators need `item.publish`.
- Stored XSS: notes are plain text, escaped by React and `hono/html`.
- Caching: the routes are `no-store`.
- Visitor IP: only a keyed hash, in decision events.
- Export: `reportsMade` holds the user's own notes plus itemId/deckSlug, with no card titles.

**Pass 2** — clean.

Totals: 2 found, 2 fixed, 0 skipped.

## Maintainer decision (2026-12-21)

OQ-1 resolved: the report limits are code constants, not env vars. Updated:
- spec.md: the Clarifications entry, FR-021 and Open Questions;
- plan.md: VII/VIII, Operator controls, Needs approval, Rollout and the structure tree;
- data-model.md: Shared constants;
- research.md: D637/D638 wording;
- tasks.md: T004 cites FR-021, T006 removed, T045 drops the README env row, and the prerequisites and dependencies are updated;
- quickstart.md: the deck-ceiling step.

Re-checked after the edit:
- every FR still traces to the plan or tasks;
- all 12 `card_reports` fields are still cited;
- no reference to `env.ts`, "pending approval" or OQ-1 as open remains.
