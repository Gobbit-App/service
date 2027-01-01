# Review Checklist: Card locations

**Purpose**: Judge whether the requirements are complete, clear and consistent before implementation, with a focus on what automation may do, what people decide, and what leaves Gobbit
**Created**: 2027-01-01
**Feature**: [spec.md](../spec.md)
**Audience and depth**: PR reviewer, standard depth

**Note**: Reviewer-owned. `[x]` means the reviewer finds the requirement well written; it says nothing about the implementation. `/speckit-implement` reads this file and does not change its marks.

## Requirement Completeness

- [ ] CHK001 Are all sources automation may use listed, in order, and all others excluded? [Completeness, Spec §FR-012, §FR-013, §FR-019]
- [ ] CHK002 Are all places where readers and visitors see the location listed? [Completeness, Spec §FR-004]
- [ ] CHK003 Is it stated for every way a card is made (app, share, email, import, merge) where its location comes from? [Completeness, Spec §FR-007, §FR-012, §FR-024, §FR-025]
- [ ] CHK004 Is every answer to a prompt defined, with its lasting effect? [Completeness, Spec §FR-010, §FR-020]
- [ ] CHK005 Is who may set, change and see the home area stated? [Completeness, Spec §FR-023]

## Requirement Clarity

- [ ] CHK006 Is a "clear match" defined well enough that two people would sort the same results alike? [Clarity, Spec §FR-015, Data model §Matching]
- [ ] CHK007 Is "in or near the home area" quantified? [Clarity, Data model §Matching]
- [ ] CHK008 Is each level of precision defined with examples? [Clarity, Spec §FR-002]
- [ ] CHK009 Is "looks like an address" bounded enough to judge a wrong offer? [Ambiguity, Spec §FR-021]
- [ ] CHK010 Is it clear which text readers see when the service writes the address differently? [Clarity, Spec §FR-009, §Clarifications]

## Requirement Consistency

- [ ] CHK011 Is "automation never overwrites a person" consistent with adding a position to a person's text? [Consistency, Spec §FR-009, §FR-017]
- [ ] CHK012 Do the event rules agree with the general rules for editing, merging and the activity log? [Consistency, Spec §FR-003, §FR-011, §FR-025]
- [ ] CHK013 Is "new cards only" consistent with an old event whose location text is edited? [Consistency, Spec §FR-019, §SC-007]
- [ ] CHK014 Is what visitors get consistent between the page, search and the service's credits? [Consistency, Spec §FR-005, §FR-030, §FR-031]

## Acceptance Criteria Quality

- [ ] CHK015 Can the matching target be measured, with the list's size, languages and tolerated errors given? [Measurability, Spec §SC-002]
- [ ] CHK016 Is it stated what happens if the matching target is missed before work starts? [Coverage, Plan §Settle before starting]
- [ ] CHK017 Are the time targets tied to stated conditions? [Measurability, Spec §SC-004]

## Scenario and Edge Case Coverage

- [ ] CHK018 Are requirements given for no service, a reached limit, a failing service and a late key? [Coverage, Spec §FR-027, §Edge Cases]
- [ ] CHK019 Is a change of text during a lookup covered? [Edge Case, Spec §Edge Cases]
- [ ] CHK020 Are removed, archived and restored cards, and unrevealed reminders, covered? [Edge Case, Spec §Edge Cases]
- [ ] CHK021 Are several addresses, coordinates only and texts that aren't places covered? [Edge Case, Spec §FR-013, §Edge Cases]
- [ ] CHK022 Are Hebrew, Greek and mixed directions covered for matching, prompts and display? [Coverage, Spec §FR-021, §SC-002, §SC-008]

## Privacy, Limits and Accountability

- [ ] CHK023 Is everything sent to the service listed, and everything else excluded? [Completeness, Spec §FR-029]
- [ ] CHK024 Is the result of automation reaching public pages without a review acceptable as written? [Assumption, Spec §FR-004, §FR-015]
- [ ] CHK025 Is it stated which outcomes the operator sees, and that no place is in them? [Clarity, Spec §FR-028]
- [ ] CHK026 Is the fixed hourly search limit justified against the rule that limits can be tuned? [Assumption, Plan §Complexity Tracking]

## Dependencies & Assumptions

- [ ] CHK027 Is the right to store the service's results for good backed by its published terms? [Assumption, Spec §Assumptions]
- [ ] CHK028 Is the order with the community deck's import stated where that work is planned? [Dependency, Spec §Assumptions]
- [ ] CHK029 Is what the later map needs named, and nothing more built for it? [Dependency, Spec §Assumptions, §Out of scope]
