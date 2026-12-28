STATUS: PENDING

# 070 Native mobile framework — readiness

There are no blocking open questions, no unresolved CRITICAL or HIGH findings and no uncovered constrained fields. "Ready" means the work is fully described. It can only start on a computer that has the phone tools, see "Next step".

## Decisions to check

The spec settled these without asking. The first ones are the most expensive to change later.

1. **What counts as a fail.** A requirement fails when it still misbehaves after three different fixes, or when the only fix is our own patched copy of someone else's software. A stricter or looser rule could turn the answer from React Native to Flutter, and with it the technology of every later app version.
2. **Only the maintainer decides pass or fail.** Whoever builds the test app collects pictures and proposes an outcome. The maintainer looks at both devices and gives the final one, because judging Hebrew needs a person who reads it. The work therefore always pauses once for a person.
3. **Every screen is checked in four combinations:** English and Hebrew deck, each with the phone in English and in Hebrew. One wrong combination fails the requirement on that platform. Members mix these freely, so a weaker check would let the app break for some of them. The price is 84 pictures.
4. **The list of decks always reads left to right with English labels,** as the web app's pages outside a deck do. Hebrew-only members would see an English first screen if the real app copied this. That can still be decided differently for the real app.
5. **Dark mode, large text and screen readers are not part of the test.** They are checked with the first real app version. A problem there would show up only after the framework is chosen.
6. **The test app is thrown away.** Nothing from it goes into the real app without a new spec, and members never receive it.

## Deviations

1. **Tables are tested as a table card, not inside a card's text.** The first version of this spec listed tables among the text formatting, but a card's text can't contain a table in Gobbit.
2. **The test app gets no pull request.** Features normally end in one. This app must never be merged, so only the results page, the pictures and the updated decision arrive through a separate pull request.
3. **No comparison with a desktop view or dark mode.** The project's rules ask for both on every new screen. The test app has neither, so pictures from the two devices replace them.
4. **The test app does not use Gobbit's exact colours and spacing.** They are written in a form only the web app can read. How a real app shares them is left to its own spec.
5. **No separate security review.** It was switched off for this feature: the test app has no sign-in, no member data and no connection to Gobbit.

No review findings were skipped.

## Blocking open questions

None.

## Other clarification assumptions (spec.md § Clarifications, all `(assumed)`)

7. Cards move up and down and categories sideways, as in the web app; only the sideways movement mirrors.
8. Movement is shown by still pictures taken in the middle or before and after, not by video.
9. Pictures show only the test app with invented content, because they are public.

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `SpikeDeck.slug`, `.name`, `.language`, `.memberName`, `.categories`, `.cards` | T005 | Covered |
| `SpikeCard.id`, `.categoryId`, `.title`, `.type`, `.body`, `.payload` | T005 | Covered |
| `SpikeLabels.byLanguage` | T005 | Covered |
| `Outcome.item`, `.platform`, `.proposed`, `.outcome`, `.evidence`, `.notes` | T018, T019 | Covered |

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| Analyze and fix | 3 | 12 | 12 | 0 |
| Ponytail review | 2 | 4 | 4 | 0 |
| Security audit | not run | – | – | – |
| Final analyze | 1 | 2 | 2 | 0 |

`checklists/review.md` holds 24 unticked questions for the reviewer.

## Next step

Before the work starts, the computer that runs it needs Xcode with an iOS Simulator, the Android tools and a connected Android phone (plan.md § Settle before starting). On 2026-12-28 the planning computer had none of them. The first task checks this and stops at once if something is missing. An automatic run stops there, or later at the maintainer's verdict; both are expected.
