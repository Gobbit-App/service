# Spike Review Checklist: Native mobile framework

**Purpose**: Check that the requirements are complete and clear enough for the spike's answer to be trusted
**Created**: 2026-12-28
**Feature**: [spec.md](../spec.md)

**Note**: Owned by the reviewer of the spec pull request. `[x]` means the reviewer finds the requirement well written. It doesn't mean that anything was built.

## Requirement Completeness

- [ ] CHK001 Does the pass bar cover everything that could rule a framework out because of right-to-left text? [Completeness, Spec §Pass bar]
- [ ] CHK002 Are all controls that must mirror named, or can "back arrows, header, swiping, bottom sheets and toggles" leave one out? [Completeness, Spec §FR-006]
- [ ] CHK003 Is the content each deck must include specified, so that every pass-bar item has something to show? [Completeness, data-model.md]
- [ ] CHK004 Is it stated which phone settings and builds the checks need? [Completeness, Spec §FR-012]

## Requirement Clarity

- [ ] CHK005 Is "look right" in FR-002 tied to something a second person would judge the same way? [Clarity, Spec §FR-002]
- [ ] CHK006 Is the line between a shared fix and a per-screen hack clear? [Clarity, Spec §FR-007]
- [ ] CHK007 Is "three different fixes" specific enough to end the attempts on an item? [Ambiguity, Spec §Clarifications]
- [ ] CHK008 Is it clear when a patched library counts as a fail and another published library does not? [Clarity, Spec §Clarifications]

## Requirement Consistency

- [ ] CHK009 Do FR-011 (never merged) and FR-016 (results reach `main`) fit together without a gap? [Consistency, Spec §FR-011, §FR-016]
- [ ] CHK010 Do the spec's result rules say the same as ADR-102? [Consistency, Spec §FR-014, §FR-015]
- [ ] CHK011 Is the table requirement in FR-004 consistent with what the text of a card can contain? [Consistency, Spec §FR-004]
- [ ] CHK012 Is the exception for the deck list consistent between Clarifications and SC-003? [Consistency, Spec §SC-003]

## Acceptance Criteria Quality

- [ ] CHK013 Can each of the 14 outcomes be judged from the listed pictures and steps alone? [Measurability, Spec §SC-001, §SC-002]
- [ ] CHK014 Is it acceptable that typing and repeated switching are shown by still pictures and a written note only? [Measurability, Spec §FR-005]
- [ ] CHK015 Is it clear who sets an outcome and who only proposes it? [Clarity, Spec §Clarifications]

## Scenario and Edge Case Coverage

- [ ] CHK016 Are requirements defined for an item that fails on one platform and passes on the other? [Coverage, Spec §FR-015]
- [ ] CHK017 Is the next step specified if Flutter fails too? [Coverage, Spec §FR-015]
- [ ] CHK018 Are the first start in Hebrew and repeated switching covered? [Edge Case, Spec §Edge Cases]
- [ ] CHK019 Is a phone whose language is neither English nor Hebrew intentionally left out? [Gap]

## Non-Functional Requirements

- [ ] CHK020 Is leaving dark mode, large text and screen readers out of the bar acceptable for this decision? [Assumption, Spec §Clarifications]
- [ ] CHK021 Are the rules for public screenshots and invented content sufficient? [Privacy, Spec §FR-009]

## Dependencies & Assumptions

- [ ] CHK022 Are the tools and devices the spike needs listed, with who provides them? [Dependency, plan.md §Settle before starting]
- [ ] CHK023 Is it acceptable to decide for iOS on a simulator, with a real iPhone only before release? [Assumption, Spec §After the decision]
- [ ] CHK024 Are statements about the libraries marked as untested where nobody has seen them work? [Assumption, research.md §Hypotheses]

## Notes

- `/speckit-implement` reads the state of these boxes but does not change them.
