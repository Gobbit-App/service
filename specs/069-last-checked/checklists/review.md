# Review Checklist: Last checked date

**Purpose**: Judge whether the requirements are complete, clear and consistent before implementation, with a focus on who may set the date, what it means, and the import
**Created**: 2026-12-26
**Feature**: [spec.md](../spec.md)
**Audience and depth**: PR reviewer, standard depth

**Note**: Reviewer-owned. `[x]` means the reviewer finds the requirement well written; it says nothing about the implementation. `/speckit-implement` reads this file and does not change its marks.

## Requirement Completeness

- [ ] CHK001 Is every way the date can be set listed, and every other way excluded by name? [Completeness, Spec §FR-001, §FR-003]
- [ ] CHK002 Are all places where the date is shown listed for members and for visitors? [Completeness, Spec §FR-002]
- [ ] CHK003 Are the card types and card states without "Still correct" listed in full? [Completeness, Spec §FR-005]
- [ ] CHK004 Is it specified which import formats take a month and which do not? [Completeness, Spec §FR-008]
- [ ] CHK005 Are the languages of every new text specified, including the view menu exception? [Completeness, Spec §Edge Cases]

## Requirement Clarity

- [ ] CHK006 Is "more than six months ago" defined exactly, including months of different length? [Clarity, Spec §FR-013, data-model `LastChecked.cutoff`]
- [ ] CHK007 Is the time zone of the shown month and of "the same day" stated? [Clarity, Spec §FR-002, §FR-007]
- [ ] CHK008 Is the accepted form and range of an "as of" month exact? [Clarity, Spec §FR-009]
- [ ] CHK009 Is it clear when "Still correct" is on the bar and when it is in "More actions"? [Clarity, Spec §Clarifications]
- [ ] CHK010 Is the difference between "Cards to check" and "Links to check" clear to a reader of the spec? [Clarity, Spec §Background]

## Requirement Consistency

- [ ] CHK011 Do the list and the action leave out the same types and states? [Consistency, Spec §FR-005, §FR-013]
- [ ] CHK012 Do the import and the action ask for the same right? [Consistency, Spec §FR-004, §Clarifications]
- [ ] CHK013 Is the merge rule consistent with "ordinary edits do not change it"? [Consistency, Spec §FR-003, §FR-011]
- [ ] CHK014 Is showing only a month consistent with the request to set the date "to today"? [Consistency, Spec §Clarifications]

## Acceptance Criteria Quality

- [ ] CHK015 Can the membership and order of the list be checked objectively? [Measurability, Spec §SC-003]
- [ ] CHK016 Is the working speed in SC-001 measurable? [Measurability, Spec §SC-001]

## Scenario and Edge Case Coverage

- [ ] CHK017 Are requirements defined for the first day, when every old card is due? [Coverage, Spec §Clarifications]
- [ ] CHK018 Are paging requirements defined for cards that leave the list while it is read? [Coverage, Spec §FR-014]
- [ ] CHK019 Are offline, and cards stored before the feature, addressed? [Coverage, Spec §Edge Cases]
- [ ] CHK020 Is it specified what happens when the card changes state before the press arrives? [Edge Case, Spec §Edge Cases]
- [ ] CHK021 Is a press on the wrong card addressed, or its absence justified? [Recovery, Spec §Clarifications]

## Security, Privacy and Accountability

- [ ] CHK022 Is it stated that the server refuses, whatever the app shows, for both the action and the list? [Coverage, Spec §FR-004, §FR-012]
- [ ] CHK023 Is it stated what visitors must not learn? [Completeness, Spec §FR-017]
- [ ] CHK024 Is the record of each mark specified, with who and when? [Completeness, Spec §FR-007]

## Dependencies & Assumptions

- [ ] CHK025 Is the fixed six months justified against the rule that limits can be tuned? [Assumption, Spec §Assumptions, Plan §Complexity Tracking]
- [ ] CHK026 Are the differences from the roadmap's earlier idea of a staleness watcher recorded? [Traceability, PLAN.md Phase 10]
