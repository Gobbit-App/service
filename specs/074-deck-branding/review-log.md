# Review log: 074 deck branding

## Stage: analyze-and-fix (3 passes)

Pass 1: CRITICAL 0 · HIGH 2 · MEDIUM 4 · LOW 2. Pass 2: HIGH 1 · MEDIUM 2 · LOW 3. All fixed. Pass 3: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| F1 | HIGH | A branded deck without a logo would still show Gobbit's mark | The deck's name takes its place (FR-015, D761) |
| F2 | HIGH | T001 did not cite every constrained field | Each field cited with `data-model.md` and `table.column` |
| F3 | MEDIUM | The plan put a logo in `AppHeader`, which has no mark on a deck's domain | Only `DeckHeader` shows it |
| F4 | MEDIUM | The reset dialog named the wrong sibling | `PublicSwitchDialog.tsx` |
| F5 | MEDIUM | The baseline ignored PR #327 | Named as merged and used as the baseline |
| F6 | MEDIUM | FR-022 and FR-025 were unclear about a deck with no domain | Reworded; the API stores branding without a domain |
| F7 | LOW | The icon address form differed between files | One form, D769 |
| F8 | LOW | The sign-in test had the wrong file name | `-sign-in.test.tsx` |
| P2-A | HIGH | The offline copy could be used when a failed domain answers 503, against FR-002 | Used only when the request itself fails (D767, T034) |
| P2-B | MEDIUM | No test for the `bad_image` refusal event | T020 |
| P2-C | MEDIUM | "Every page is branded" also covered the rate limiter's page, which must do no extra work | Exception in FR-001, FR-003, SC-002, D766; T018 names the pages that need branding passed in |
| P2-D | LOW | FR-015 read as if it covered the tab icon | Limited to the places of FR-014 |
| P2-E | LOW | Nothing end to end checked a deck with colours only | T035 |
| P2-F | LOW | Broken list in D761 | Fixed |

Skipped: none.

## Stage: ponytail-review (2 passes)

Must fix 0 · Should fix 2 · Nice to have 0. Both fixed. The second pass was a re-read of the fixed text during readiness: nothing new.

| # | Finding | Fix |
|---|---------|-----|
| 1 | Two owners saving at once could record the wrong changed parts, and a first save has no branding row to lock | The save locks the deck row first (D771, T014), tested in T010 |
| 2 | After a domain fails, cached main-site pages can name a branded preview picture for up to 5 minutes, which FR-002 forbade | The limit is stated in FR-002 and D775; no new purge for a rare case |

## Stage: security-audit (2 passes)

Focused design review of the spec, plan and tasks (guidance mode, no full audit). No code exists yet to test. The second pass was a re-read of the fixed text during readiness: nothing new.

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | LOW | The refusal of a picture could tell an owner whether a picture id exists in someone else's deck | Unknown and foreign pictures get the same answer (contracts, T020) |

Looked at and found covered: colours written into a style rule (schema and database check), SVG and script (formats limited), permission (owners only), a private deck's logo at sign-in (the owner is told, FR-030), imitation of another organisation (admin-only domains, lasting record), picture ids in delivery addresses (signed on upload), pages of two hosts sharing a cache entry (the key holds the host).

Skipped: none.

## Stage: readiness (final analyze pass)

Run on the text after all edits above and after the renumbering. MEDIUM 1 · LOW 3, all fixed. Constrained-Field Coverage complete.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| R1 | MEDIUM | FR-002 and its scenario promised that no preview anywhere shows the branding after a domain fails, but chat services keep their own copies | Limited to what Gobbit serves |
| R2 | LOW | T008 returns a type from T006 without depending on it | Dependency added |
| R3 | LOW | The plan named an old commit of main as its starting point | Updated, with the reservations of 072 and 073 |
| R4 | LOW | The performance goal spoke of cache misses, but pages that are never cached read the branding too | "Each public page rendered" |

Renumbered before publishing, because `073-card-locations` (draft PR, not on main yet) had taken the same numbers: feature 073 → 074, D735–D749 → D761–D775, ADR-105 → ADR-106, migration 0049 → 0050.

Skipped: none.
