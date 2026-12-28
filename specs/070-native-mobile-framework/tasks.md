# Tasks: Native mobile framework

**Input**: Design documents from `/specs/070-native-mobile-framework/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md (no contracts/: the app has no interface)

**Tests**: unit tests for all logic. What is visual is checked on both devices with the pictures listed in quickstart.md.

## Rules for every task here

- Work on `070-native-mobile-framework-impl`. Never open a pull request for it and never merge it (D715).
- **Device tasks** (any `.tsx`) name a web sibling for structure and end with "pictures": the listed `<screen>` names from quickstart.md, in all their combinations, on both platforms, saved to `results/` and looked at. They replace the 412/1280 px screenshots (plan.md, UI reference). Without them the task is blocked, not done.
- A direction problem is fixed in `apps/mobile-spike/src/ui/` or `src/direction/`, never on a screen (FR-007). Log each attempt in `implementation-notes.md` under the pass-bar item. After three different attempts, or if only a patched library helps, record a proposed fail and go on with the next task. A failed item does not stop the spike.
- Native tools are never installed by the run (D714).

## Phase 1: Setup

- [ ] T001 Tool check: run the commands in quickstart.md § Tools. If one prints nothing or fails, stop the whole run here and name what is missing (Xcode, iOS Simulator, Android SDK, connected phone). Install nothing (FR-012, D714)
- [ ] T002 Create the package `apps/mobile-spike` (`package.json`, `app.json`, `tsconfig.json`, `index.ts`, a one-line `src/App.tsx`) per D708, with library versions from `expo install`. `app.json` declares English and Hebrew and allows right-to-left on both platforms (D709). Add `typecheck` to its scripts. In the same change: ignore `apps/mobile-spike/ios/` and `apps/mobile-spike/android/` in `.gitignore` and `eslint.config.js`, and allow install scripts in `pnpm-workspace.yaml` only if pnpm asks for them
- [ ] T003 Build and start the empty app on both devices with the commands in quickstart.md § Build and checks; `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test:unit` pass from the root

**Checkpoint**: an empty release build runs on both devices.

## Phase 2: Foundational

- [ ] T004 [P] [unit] Write `apps/mobile-spike/src/content/decks.test.ts`: `data-model.md` SpikeDeck.slug, SpikeDeck.name, SpikeDeck.language, SpikeDeck.memberName, SpikeDeck.categories, SpikeDeck.cards, SpikeCard.id, SpikeCard.categoryId, SpikeCard.title, SpikeCard.type, SpikeCard.body, SpikeCard.payload, the "Content each deck must include" list, and only example addresses (FR-009)
- [ ] T005 Write the two decks in `apps/mobile-spike/src/content/decks.ts` until T004 passes, with the constraints of `data-model.md` SpikeDeck.slug, SpikeDeck.name, SpikeDeck.language, SpikeDeck.memberName, SpikeDeck.categories, SpikeDeck.cards, SpikeCard.id, SpikeCard.categoryId, SpikeCard.title, SpikeCard.type, SpikeCard.body and SpikeCard.payload, and the app's own words in `apps/mobile-spike/src/content/labels.ts` with `data-model.md` SpikeLabels.byLanguage (depends on T004)
- [ ] T006 [P] [unit] Write `apps/mobile-spike/src/direction/direction.test.ts`: Hebrew, English and mixed text; text without letters follows the deck; `isolate` wraps a name once
- [ ] T007 Implement `blockDirection(text, deckDirection)` and `isolate(name)` in `apps/mobile-spike/src/direction/direction.ts` on top of `textDirection` (D710; depends on T006)
- [ ] T008 [P] [unit] Write `apps/mobile-spike/src/screens/no-direction-code.test.ts`: no file in `src/screens/` contains `direction`, `writingDirection`, `I18nManager`, `isRTL`, `textAlign`, `row-reverse`, a style key with `left`/`right` in it (the navigation option `headerRight` is not a style and is allowed), or the literal `'he'` or `'en'`, so that no screen decides by language (FR-007); no file in `src/` contains `fetch(` or `@gobbit/api-client` (FR-010). Test files are skipped. The rule is a function that the test also runs on a bad sample, so it can't pass only because there are no screens yet

**Checkpoint**: content and helpers are tested; screens can start.

## Phase 3: User Story 1 - Read an English and a Hebrew deck in one app (P1) 🎯 MVP

**Goal**: both decks can be read, one after the other, with the phone in either language.

**Independent Test**: quickstart.md route steps 1–5, 12 and 13.

- [ ] T009 [US1] Build `DeckScreen.tsx`, `AppText.tsx`, `Rows.tsx` and `PhoneLanguage.tsx` in `apps/mobile-spike/src/ui/` (D709, D710), and `DeckListScreen.tsx` and `CardListScreen.tsx` in `src/screens/` with the native stack in `src/App.tsx`, whose container direction follows the deck of the screen in front (D712, H1, H2, H4). The deck list is left to right, because `DeckScreen` without a deck is, and shows `PhoneLanguage`: the phone's language and the direction the system reports, read without an extra library. Screens take every word from `labels.ts`. Sibling: the web's deck list rows. Pictures: `deck-list`, `card-list` (depends on T005, T007, T008)
- [ ] T010 [US1] Walk route steps 12 and 13 on both devices and write down in `implementation-notes.md` what happened (FR-001; depends on T009)
- [ ] T011 [US1] Build `RichText.tsx` in `apps/mobile-spike/src/ui/` with the web `TextCard`'s plugin list (D711, H7), `CardView.tsx`, and `CardScreen.tsx` in `src/screens/`. `CardView` ends with the sentence that has the member's and the deck's name, each wrapped by `isolate` (FR-003). List markers have room on both sides, whatever the direction of an item (past bug `2026-12-01-rtl-list-markers`). Sibling: `cards/Card.tsx`, `cards/TextCard.tsx`. Pictures: `rich-text`, `mixed-text` (depends on T009)
- [ ] T012 [US1] Build `TableCard.tsx` in `apps/mobile-spike/src/ui/` and show it from `CardView.tsx`; the first column is on the deck's start side, each cell reads in its own direction. Sibling: `cards/TableCard.tsx`. Pictures: `table` (depends on T011)

**Checkpoint**: FR-001 to FR-004 can be judged. If FR-001 has failed for good, go on: the other outcomes are still recorded.

## Phase 4: User Story 2 - Move around in both directions (P2)

**Goal**: header, swiping, sheet, toggle and going back mirror in the Hebrew deck.

**Independent Test**: quickstart.md route steps 6–8 and 11.

- [ ] T013 [US2] Build `CategoryPager.tsx` in `apps/mobile-spike/src/ui/` (sideways between categories, up and down between cards; D712, H5) and `BrowseScreen.tsx` in `src/screens/`, opened from a header action. Sibling: `browse/CategoryTrack.tsx`, `browse/BrowseStack.tsx`. Pictures: `browse-moving`, `browse` (depends on T012)
- [ ] T014 [US2] Build `ToggleRow.tsx` in `apps/mobile-spike/src/ui/` and `SheetScreen.tsx` in `src/screens/`, shown as a native sheet with a grab handle (D712, H6), opened from the card list. Sibling: `ui/sheet/Sheet`. Pictures: `sheet` (depends on T009)
- [ ] T015 [US2] Walk route step 11 on both devices, check arrow, title, header action, slide and back gesture, and take the pictures `back-moving` (depends on T013, which adds the header action)

**Checkpoint**: FR-006 can be judged.

## Phase 5: User Story 3 - Type in both directions (P2)

**Goal**: cursor, selection and placeholder behave in both kinds of field.

**Independent Test**: quickstart.md route steps 9–10.

- [ ] T016 [US3] Build `Field.tsx` in `apps/mobile-spike/src/ui/` (one-line and many-line, H3) and `FormScreen.tsx` in `src/screens/`, opened from the card list. Sibling: `.field` in `editor/fields/TextInput.tsx`. Pictures: `form-empty` (depends on T009)
- [ ] T017 [US3] Do the typing script on both devices in all four combinations, note every step that misbehaves in `implementation-notes.md`, and take the pictures `form-typed` (depends on T016)

**Checkpoint**: FR-005 can be judged.

## Phase 6: User Story 4 - Have a recorded answer (P1, last)

**Goal**: one page with 14 outcomes and the framework they lead to.

**Independent Test**: someone who has not run the app names the framework and the reason from `results.md`.

- [ ] T018 [US4] From a fresh release build of the final code, walk the whole route again on both devices, replace every picture that changed, and check that all 84 are there (SC-002, SC-003). Then write `specs/070-native-mobile-framework/results.md`: device and system versions, the table with `data-model.md` Outcome.item, Outcome.platform, Outcome.proposed, Outcome.outcome, Outcome.evidence and Outcome.notes, and which hypotheses held. Every `outcome` stays `open` (depends on T010, T012–T017)
- [ ] T019 [US4] **Maintainer only**: look at both devices and the pictures and set every `data-model.md` Outcome.outcome in `specs/070-native-mobile-framework/results.md`. An unattended run stops here: commit, push, and say that the verdict is needed (D714; depends on T018). Read `content/decks.ts` and `content/labels.ts` too: everything is invented (FR-009) and the Hebrew is right. Afterwards run `/speckit-implement` again on the same branch; it goes on with T020
- [ ] T020 [US4] Only if T019 recorded a fail, otherwise tick it with "not needed": build the failing screens in `apps/flutter-spike` with the same content, take the same pictures on the same devices into `results/<platform>/flutter/`, and add their rows to `results.md` (D716, FR-015). Needs Flutter's SDK; if it is missing, stop and say so. The maintainer sets these outcomes too (depends on T019)
- [ ] T021 [US4] Write the answer at the top of `specs/070-native-mobile-framework/results.md`: React Native, Flutter, or reopened, with the reason (FR-014, FR-015, SC-004; depends on T019, T020)

**Checkpoint**: the question is answered.

## Phase 7: Close-out

- [ ] T022 On the app's branch: `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit` pass
- [ ] T023 Create the branch `070-native-mobile-framework-results` from `origin/main` and bring over only `specs/070-native-mobile-framework/` (D715). On it, update ADR-102 in `docs/adr.md` (status, result, and what D709 taught if React Native passed), its row in the index of `docs/architecture.md`, and Phase 19 in `PLAN.md` (tick the spike; if the framework changed or the decision is reopened, say so). Set the first line of `READY.md` to `STATUS: IMPLEMENTED` (depends on T021, T022)
- [ ] T024 Check that `git diff --name-only origin/main...HEAD` lists only `specs/070-native-mobile-framework/`, `docs/` and `PLAN.md` (FR-011, FR-016, SC-005), look at every picture once more for private content, then push and open the results pull request (depends on T023)
- [ ] T025 `/speckit-converge` until it reports Converged. The app's branch stays until the results pull request is merged; the maintainer deletes it

## Dependencies & Execution Order

- T001 → T002 → T003 block everything.
- T004, T006 and T008 can run in parallel; T005 follows T004, T007 follows T006.
- US1 (T009–T012) comes first, because it holds the biggest risk. T014 and T016 need only T009; T013 needs T012 and T015 needs T013.
- Tasks that use the devices run one at a time: there is one phone.
- US4 needs all other stories. T019 needs a person.

### Parallel example

```text
T004 decks.test.ts · T006 direction.test.ts · T008 no-direction-code.test.ts
```

## Implementation Strategy

**MVP**: phases 1 to 3. After T009 the biggest question, one app with two directions, already has a first answer. A fail there does not end the spike: the remaining outcomes tell which screens Flutter has to prove.

An unattended run ends in one of two places: at T001 when a tool is missing, or at T019 when the maintainer's verdict is due. Both are expected.
