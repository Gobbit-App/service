# Review log: 065 Password sign-in

## Stage: analyze-and-fix (2 passes)

Pass 1 findings: CRITICAL 0 · HIGH 1 · MEDIUM 3 · LOW 1. All fixed. Pass 2: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| E1 | HIGH | T005 cited the input limits only as a section, so four constrained values had no exact citation. | T005 cites each of them as data-model.md `Input limits.<name>`. |
| E2 | MEDIUM | FR-022, SC-001, SC-002, SC-007 and SC-008 were missing from the plan's traceability table. | Rows added. |
| C1 | MEDIUM | The plan and T034 changed "the privacy notice", which does not exist yet (E7a in the go list). | The inventory in `docs/design/privacy.md` and the E7a line record what the notice must say. |
| I1 | MEDIUM | T026 tracked `/set-password` by pattern, while its sibling pages are not tracked, and it listed `browse-layer.ts`, which holds no paths. | `null` in the catalogue; `browse-layer.ts` dropped from the plan and T026. |
| I2 | LOW | The dependency notes missed files shared between US1 and US2 tasks. | T021 after T013, T024 after T015, T027 after T016, with the files named. |

Skipped: none.

## Stage: ponytail-review (2 passes)

Pass 1: Must fix 2 · Should fix 2 · Nice to have 0. All fixed. Pass 2: clean. Checked against `auth.service.ts`, `magic-links.repo.ts` and `sessions.repo.ts`.

| # | Finding | Fix |
|---|---------|-----|
| 1 | Must fix. Sessions were revoked before hand-off links were voided. A hand-off in use at that moment would open its deck-domain session after the revocation, and that session would survive a password reset. | D653 fixes the order: credential, expire links, revoke sessions, new session. Contract, data model and T023 follow; T028 tests it. |
| 2 | Must fix. Two different password links of one address submitted together would each hold their own row and wait for the other's. The database would end one with a `500`. | A flagged link takes the existing `lockAddress` before it is consumed. T018 tests for one `200` and one `410`. |
| 3 | Should fix. `auth.password_set` records the number of sessions ended, but `revokeAllForUser` returns nothing. | T023 makes it return the count, as `revokeForDomain` does. |
| 4 | Should fix. Voided links were to be marked used, while the repository's convention is to expire them. | `expireUnusedForPasswordSet`, sibling `expireUnusedForDomain`. |

Not raised: a hand-off link minted by a request already running in the milliseconds around a reset; closing the account and resetting the password at the same instant, where the database may end one of the two and a retry works.
Skipped: none.

## Stage: security-audit

Focused design review of spec.md, plan.md and tasks.md (guidance mode, no full audit). 2 passes.

**Pass 1** — findings: CRITICAL 0, HIGH 0, MEDIUM 1, LOW 1, INFO 0.

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | MEDIUM | On a shared device, a person who signs in or sets a password inside the app would see the previous member's cached decks. The mail link reloads the page and refetches; these forms do not. | FR-015, D656: both forms clear the cached queries and the last deck on success. T012 and T019 test it; T016 and T025 implement it. |
| S2 | LOW | The dummy hash was made at first use, so the first unknown identifier after each start took about twice as long as a known one. | D651, T003, T007: made when the module loads. |

Checked and not raised:
- Cross-site sign-in or password setting: JSON bodies are required and there is no CORS.
- Pre-registration takeover: nothing is stored before the mailed link is used.
- A doctored link: the API compares the submitted address with the link's.
- Open redirect: `next` keeps the existing `safeNext` rule, also after the username step.
- Token leakage: it travels in the fragment, so it reaches neither access logs nor referrers; the page is not tracked, and a used token is worthless in the browser history.
- Hashing as a load attack: limits run first, and memory is bounded by the thread pool.
- An address or password typed in the wrong field: events hold a keyed hash only.

**Pass 2** — clean.

Totals: 2 found, 2 fixed, 0 skipped.
