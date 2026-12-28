# Review log: Native mobile framework

## Analyze and fix

**Pass 1** (11 findings, 11 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| F1 | HIGH | T009 put the line with the system's direction on the deck list screen, while the guard of T008 refuses direction code on any screen | The line is a shared component, `PhoneLanguage` |
| C1 | HIGH | The app's own words (header titles, form labels, placeholders) were defined nowhere, though FR-005 judges a Hebrew placeholder | `SpikeLabels` in data-model.md, cited by T005 |
| C2 | MEDIUM | The helper that isolates names had no caller, so FR-003's names inside sentences were not tested as the app would show them | One app-built sentence with the member's name at the start and the deck's name at the end, shown by `CardView` (T011) |
| C3 | MEDIUM | T008's guard would pass on an empty folder | The rule also runs on a bad sample |
| C4 | MEDIUM | Nothing said how the work goes on after the maintainer's verdict | T019 says to run the implement step again on the same branch |
| E1 | MEDIUM | The plan said the maintainer reads the content (FR-009), but no task did | Added to T019 |
| C5 | MEDIUM | The Android build command used `--device`, which stops to ask for a device | Option removed |
| F2 | LOW | D715 and T023 listed different files for the results branch | D715 matches T023 |
| F3 | LOW | quickstart.md left out the format check that T003 and T022 run | Added |
| F4 | LOW | T010 and T011 did not name what they depend on | Added |
| B1 | LOW | Route step 7 did not say what should happen after the last category | Swiping further stays there |

**Pass 2** (1 finding, 1 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| C6 | LOW | The deck list is pinned to left to right, but a screen may not name a direction | `DeckScreen` without a deck is left to right (T009) |

**Pass 3**: no findings.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| CRITICAL | 0 | 0 | 0 |
| HIGH | 2 | 2 | 0 |
| MEDIUM | 5 | 5 | 0 |
| LOW | 5 | 5 | 0 |

## Ponytail review

Assumed load: one person, one phone, one simulator, once.

**Pass 1** (4 issues, 4 fixed)

| ID | Severity | Issue | Fix |
|----|----------|-------|-----|
| P1 | Must fix | The picture commands wrote the raw screenshot into the repository, where `git add -A` would publish it before anyone looked | It goes to a temporary folder |
| P2 | Must fix | The tool check accepted an Android emulator, though FR-012 asks for a real phone | Emulators are filtered out |
| P3 | Should fix | A screen could choose its layout by comparing the deck's language and still pass the guard for FR-007 | The guard refuses the literals `'he'` and `'en'` on screens |
| P4 | Nice to have | The tool check was split between T001 and quickstart.md | All commands are in quickstart.md |

**Pass 2**: no issues.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Must fix | 2 | 2 | 0 |
| Should fix | 1 | 1 | 0 |
| Nice to have | 1 | 1 | 0 |

## Final analyze (readiness)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| R1 | LOW | T015 checks a header action that only T013 adds | T015 depends on T013 |
| R2 | LOW | T008's guard could refuse the navigation option `headerRight`, which mirrors by itself | Named as allowed |

2 found, 2 fixed, 0 skipped. No unresolved finding of any severity.

## Security audit

Not run: switched off for this feature. The app has no sign-in, no network calls and no member data, and is never merged.
