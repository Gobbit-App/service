# Implementation Plan: Native mobile framework

**Branch**: `070-native-mobile-framework-impl` (never merged, D715) | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md) | **Roadmap**: `PLAN.md` § Phase 19

**Input**: Feature specification from `/specs/070-native-mobile-framework/spec.md`

## Summary

Build a small Expo app with one English and one Hebrew deck, walk a fixed route through it on a real Android phone and the iOS Simulator with the phone in both languages, and record 14 outcomes with pictures. The deck's direction is set on views by shared components, never by the app-wide switch. If everything passes, React Native is approved. If something fails, the failing screens are built in Flutter first. Only the results reach `main`.

## Starting point

`main` @ `74e48378`, latest migration `0044_item_reactions`, deployed. There is no native code in the repository. ADR-102 names React Native as the target "until the spike is run". The web app already has what the spike reuses: per-deck language (ADR-087), rich-text rules (ADR-069), Browse with cards up and down and categories sideways (ADR-072).

## Technical Context

**Language/Version**: TypeScript (strict, ESM) on Node ≥ 22; React 19.3

**Primary Dependencies**: `@gobbit/shared`. New, on the spike's branch only: Expo SDK 58 with React Native 0.88, React Navigation's native stack with `react-native-screens` and `react-native-safe-area-context`, `react-native-pager-view` (D708). `react-markdown`, `remark-breaks` and `remark-directive` are already used by the web app

**Storage**: none

**Testing**: Vitest unit tests for the direction helpers, the content and the "no direction code on screens" rule. Everything visual is checked by hand on devices with pictures, because no test here renders native views

**E2E tier**: none. The app is thrown away, never merged and not reachable by members; Playwright can't drive it. The evidence is the route in [quickstart.md](./quickstart.md)

**UI reference**: siblings are web components, copied for structure and not for CSS, which doesn't exist here:

| Screen | Sibling |
|--------|---------|
| Deck list, card list | the web's deck list rows: borderless, separated by fill and gap |
| Card, rich text, table | `cards/Card.tsx`, `cards/TextCard.tsx`, `cards/TableCard.tsx` |
| Browse | `browse/BrowseStack.tsx` in `browse/CategoryTrack.tsx` |
| Bottom sheet | `ui/sheet/Sheet`, with a grab handle; the toggle row from Settings |
| Form | `.field` in `editor/fields/TextInput.tsx`: label, 4 px, control; 24 px between fields |

The usual 412/1280 px, light and dark screenshots don't apply: there is no desktop version and no dark mode. The pictures listed in quickstart.md replace them.

**Past bugs**: `2026-12-01-rtl-list-markers` (markers cut off in right-to-left and mixed lists; the first fix was not checked with a mixed list): the content must include such a list (data-model.md) and the `rich-text` picture shows it. `2026-12-23-sign-in-button-staircase` (a picture was compared with its sibling but not judged alone): quickstart.md asks for both

**Target Platform**: a real Android phone and the iOS Simulator, current versions

**Project Type**: one extra package in the pnpm monorepo, on a branch that is not merged

**Performance Goals**: N/A, out of scope

**Constraints**: public repository, so invented content and clean screenshots; no sign-in, no API; no new env var; nothing installed on the machine by the run itself

**Scale/Scope**: 2 decks, 6 kinds of screen, 14 outcomes, 84 pictures

## Constitution Check

| Principle | How this plan complies (or "N/A") |
|-----------|-----------------------------------|
| I. Layered API | N/A, no API |
| II. One source of truth for contracts | Language, rich-text rules, table shape and card limits are imported from `@gobbit/shared` |
| III. Invariants live in the database | N/A, no database |
| IV. Private by default | No member data, no network calls; screenshots show the test app only |
| V. Tests at the right tier | Unit tests for all logic; visual items by hand with pictures; e2e none, reason above |
| VI. Lean, offline-first web | The web app is not touched |
| VII. Simple, optional, deployable | New libraries stay on an unmerged branch; no env var; deployment unchanged |
| VIII. Accountable by default | No decision about a person; see Accountability |
| IX. Reuse before writing | Checked: `frameOf`, `textDirection`, rich-text plugins, `PALETTE`, `tablePayloadSchema`, card limits (reused). Written because nothing exists: a two-line isolate helper, native components |
| X. One UI system | Siblings named above. The web's tokens and `ui/` primitives are CSS and can't be used; see Complexity Tracking |

Re-checked after the design: no change.

**Removed while planning** (IX): `expo-dev-client`, `expo-localization`, Expo Router, gesture-handler, reanimated, a third-party bottom sheet, a state library, a component test setup for React Native, automatic device tests, a script for taking pictures, `contracts/` (the app has no interface to anything), a Flutter app built in parallel "to compare".

## Decisions this plan pins down

| ID | Decision | ADR? |
|----|----------|------|
| D708 | Separate Expo SDK 58 app in `apps/mobile-spike` with the libraries a real app would use | no |
| D709 | Direction comes from the deck through one shared component; the app-wide switch is not used; the app declares Hebrew so that the phone-language check is real | ADR-102 note if it passes |
| D710 | Each paragraph has its own direction; names inside sentences are isolated | no |
| D711 | Rich text through the web app's libraries and the shared plugins | no |
| D712 | The phone's own header, sheet, pager and switch | no |
| D713 | A fixed list of small pictures from release builds, committed with the results | no |
| D714 | Starts with a tool check, ends with the maintainer's verdict | no |
| D715 | Results reach `main` on a separate branch; the app's branch gets no pull request | no |
| D716 | Flutter only for failing screens | no |

Reasons, alternatives and the seven hypotheses are in [research.md](./research.md).

## Project Structure

### Documentation (this feature)

```text
specs/070-native-mobile-framework/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── checklists/
├── review-log.md, READY.md
├── implementation-notes.md   # during the spike: fixes tried per item
├── results.md                # the 14 outcomes and the answer
└── results/{android,ios}/    # pictures
```

### Source Code (branch only, never on `main`)

```text
apps/mobile-spike/
├── package.json, app.json, tsconfig.json, index.ts
└── src/
    ├── App.tsx                    # container (direction of the screen in front) and the stack
    ├── content/                   # decks.ts (the two decks), decks.test.ts, labels.ts (the app's own words)
    ├── direction/direction.ts     # blockDirection, isolate; direction.test.ts
    ├── ui/                        # every direction fix lives here
    │   ├── DeckScreen.tsx         # sets the deck's direction, hands it down
    │   ├── AppText.tsx, Rows.tsx, PhoneLanguage.tsx, RichText.tsx, TableCard.tsx, CardView.tsx
    │   └── CategoryPager.tsx, ToggleRow.tsx, Field.tsx
    └── screens/                   # DeckList, CardList, Card, Browse, Sheet, Form
        └── no-direction-code.test.ts
.gitignore, eslint.config.*        # ignore the generated ios/ and android/
pnpm-workspace.yaml, pnpm-lock.yaml  # new package, install scripts Expo needs
```

**On `main`, through the results branch**: `specs/070-native-mobile-framework/`, `docs/adr.md` (ADR-102), its row in `docs/architecture.md`, `PLAN.md`.

**Structure Decision**: one package and no change to the others. If `@gobbit/shared` turns out to need a change to run in React Native, that is a finding for `results.md`, not a change to `main`.

## Invariant → test traceability

Pictures are named as in quickstart.md. "Route" is its numbered steps.

| Invariant / rule | Enforced in | Test |
|------------------|-------------|------|
| FR-001 per-deck direction, no restart | `DeckScreen`, `App` | `card-list`, `back-moving`; route 2, 11–13 |
| FR-002 phone language does not matter | `DeckScreen`, `app.json` | all pictures, pairs with the same deck; `deck-list` shows the phone setting |
| FR-003 mixed text, names | `AppText`, `CardView`, `direction.ts` | `direction.test.ts` (unit); `mixed-text`, `deck-list` |
| FR-004 rich text, table | `RichText`, `TableCard` | `decks.test.ts` (unit: content complete); `rich-text`, `table` |
| FR-005 inputs | `Field` | `form-empty`, `form-typed`; route 9–10 |
| FR-006 navigation | `App`, `CategoryPager`, `ToggleRow` | `card-list`, `browse`, `browse-moving`, `sheet`, `back-moving`; route 6–8, 11 |
| FR-007 no per-screen hacks | code layout | `no-direction-code.test.ts` (unit) |
| FR-008 screens and content | `screens/`, `content/` | `decks.test.ts` (unit); one picture per screen |
| FR-009 invented content | `content/decks.ts` | `decks.test.ts` (unit: only example addresses); read by the maintainer (T019) |
| FR-010 no sign-in, no API | `src/` | `no-direction-code.test.ts` also refuses `fetch(` and `@gobbit/api-client` in `src/` |
| FR-011, FR-016, SC-005 nothing but results on `main` | D715 | the results pull request changes no file outside `specs/070-…`, `docs/` and `PLAN.md` |
| FR-012 real devices and builds | D714 | tool check; release builds in quickstart.md |
| FR-013, SC-001, SC-002, SC-003 | `results.md` | every outcome filled in, every listed picture present |
| FR-014, FR-015, SC-004 the answer | `results.md`, ADR-102 | read against the 14 outcomes |

## Accountability

None. The app has no members, no server and no network calls, so it decides nothing about a person, their content or their experience. The one decision, the framework, is recorded in ADR-102.

**Operator controls**: none.

## Rollout

- **Migrations**: none
- **Env / config**: none
- **API client**: unchanged
- **Deploy order / flags**: nothing is deployed. The results pull request is documentation only

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Direction can't be set per view for native parts (H4–H6) | M / H | That is the question. Tried early, with named second and third fixes in research.md |
| A pass that was not tested, because the app ignores the phone's language | M / H | Hebrew is declared; the phone setting is visible in the pictures (D709) |
| The Markdown libraries don't bundle in React Native (H7) | M / L | Tried on the first card; fallback keeps the shared plugins |
| The simulator hides what a real iPhone does | L / M | ADR-102's release gate: no public release before a real iPhone (D698) |
| The app is merged by accident | L / M | No pull request for its branch (D715) |
| A private notification in a public picture | M / M | Notifications cleared, every picture looked at before commit |
| Expo, pnpm and the workspace disagree | M / L | Documented fallback in research.md |

## Settle before starting

These are on the maintainer's side. The first task checks the first three.

- [ ] Xcode with an iOS Simulator on the Mac that runs the spike. Checked 2026-12-28 on the planning machine: only the command line tools are there
- [ ] Android Studio or the Android SDK with `adb`. Not there either
- [ ] An Android phone with USB debugging, connected
- [ ] A Hebrew keyboard on the phone and in the simulator
- [ ] Only if something fails: Flutter's SDK

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| X: colours and spacing are plain numbers in the app, not the web's tokens | Tokens are CSS variables, which React Native can't read | Turning the tokens into shared values is a real design decision for the first app version, not for an app that is thrown away |
