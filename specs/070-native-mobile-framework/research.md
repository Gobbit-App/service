# Research: Native mobile framework

Decisions D696–D698 (target, condition, release gate) are in [ADR-102](../../docs/adr.md). This file adds D708–D716, which say how the spike is built and judged. D699–D707 are taken by another feature.

Statements about how the libraries treat direction come from their published sources and documentation. Nobody has seen them work on a device yet. They are listed as **hypotheses**, and testing them is the point of the spike.

## Hypotheses to test

| # | Hypothesis | Source | Tests | If it is wrong |
|---|------------|--------|-------|----------------|
| H1 | A `direction` style on one view turns the layout of everything in it, whatever the app's own direction is | React Native 0.88 style types and layout engine | FR-001, FR-002 | The main risk. No other per-deck switch is known: `I18nManager.forceRTL` covers the whole app and needs a restart |
| H2 | Android takes a paragraph's direction from `direction` on the text, iOS from `writingDirection`, so setting both covers both | React Native 0.88 Android sources; docs mark `writingDirection` as iOS only | FR-003, FR-004 | Try the text's own first strong letter, then invisible direction marks, in the shared text component |
| H3 | `TextInput` follows the same two styles for cursor, placeholder and selection | none found; the documentation is silent | FR-005 | Try `textAlign` in the shared field, chosen from the deck's direction |
| H4 | Changing the `direction` of React Navigation's container while the app runs turns the header, the back arrow, the slide and the back gesture | `native-stack` 7.22 passes it to the header; on iOS `react-native-screens` sets it on the whole navigation controller, not on one screen | FR-001, FR-006 | One navigation container per deck, or a header drawn by our shared component |
| H5 | `react-native-pager-view` can be set to left-to-right or right-to-left per pager | version 9.0.7 has `layoutDirection` on both platforms; its default follows the phone | FR-006 | Reverse the pages in the shared pager, or use a horizontal list |
| H6 | The content of a native sheet follows `direction` like any other view, although the sheet is drawn in its own container | none found | FR-006 | Wrap the content again inside the sheet, or use another published sheet |
| H7 | The web app's Markdown libraries run unchanged in React Native | they are plain JavaScript; `vfile` picks files through conditional `imports`, which Metro has to resolve | FR-004 | Not a direction failure: parse with the same shared plugins and walk the tree with a small function of our own |

## D708 — A separate Expo app in `apps/mobile-spike`

- **Decision**: a workspace package `@gobbit/mobile-spike` on Expo SDK 58 (React Native 0.88, React 19.3). Added libraries: `@react-navigation/native`, `@react-navigation/native-stack`, `react-native-screens`, `react-native-safe-area-context`, `react-native-pager-view`, plus `react-markdown`, `remark-breaks` and `remark-directive` in the versions the web app has. Versions of native libraries are the ones Expo pins for the SDK. Built with `expo run:android` and `expo run:ios`.
- **Rationale**: SDK 58 is the current stable release and pins the same React version as the web app, so the workspace keeps one copy. The four navigation libraries are what a real app would use, so a pass says something about the real app. `expo run` makes real builds without an Expo account.
- **Alternatives**: SDK 59 (beta); Expo Go (excluded by FR-012); `expo-dev-client`, Expo Router, gesture-handler, reanimated and a third-party bottom sheet (nothing in the pass bar needs them); a separate repository (could not use `@gobbit/shared`, FR-011).

## D709 — Direction comes from the deck, through one shared component

- **Decision**: a shared `DeckScreen` sets `direction` from `frameOf(deck.language).dir` and hands it down by context. `I18nManager` is never used to change anything. The deck list is pinned to left to right. The app declares English and Hebrew as supported languages and allows right-to-left on both platforms.
- **Rationale**: declaring Hebrew matters. An app that does not is shown left to right even on a Hebrew phone, and FR-002 would pass without having been tested. For the same reason the deck list shows a line with the phone's language and the direction the system reports, so each run's screenshots prove which phone setting was on.
- **Alternatives**: `I18nManager.forceRTL` (whole app, restart); switching right-to-left off for the app (would hide the problem a real app has).

## D710 — Each paragraph gets its own direction, names are isolated

- **Decision**: the shared text component uses `textDirection()` from `@gobbit/shared/text-script`. Text without any letter follows the deck. Deck and member names inside a sentence are wrapped in the Unicode isolate characters (U+2068 … U+2069) by one helper, as `<bdi>` does on the web.
- **Rationale**: a Hebrew paragraph in the English deck must read right to left. `textDirection()` answers left to right for a bare phone number, which would put it on the wrong side in the Hebrew deck.
- **Alternatives**: copying the web's `dir="auto"`, which looks at the first letter only (a Hebrew sentence that starts with an English word turns around).

## D711 — Rich text through the shared rules

- **Decision**: `react-markdown` with the plugin list of the web app's `TextCard` and `components` that map each element to native text and views. Colours come from `PALETTE`. Raw HTML is skipped. Tables are a table card (`tablePayloadSchema`), drawn as rows of cells.
- **Rationale**: FR-004 asks for the same rules, and a second parser would test something else than the app would use.
- **Alternatives**: a React Native Markdown library (own parser, no Gobbit directives); a web view (not native, so not an answer).

## D712 — Native navigation, sheet, pager and switch

- **Decision**: `native-stack` for screens and header; its `formSheet` presentation for the bottom sheet; `react-native-pager-view` for categories with a vertical, paging scroll view for the cards inside each; React Native's `Switch`. The container's direction follows the deck of the screen in front.
- **Rationale**: a native look depends on the phone's own controls, and these are what FR-006 doubts. JavaScript copies of them would pass more easily and prove less.
- **Alternatives**: the JavaScript stack and a JavaScript sheet, kept as the shared fixes to try if H4 or H6 fails.

## D713 — Evidence is a fixed set of small, public pictures

- **Decision**: screenshots go to `specs/070-native-mobile-framework/results/<platform>/<screen>--<deck>--<phone language>.jpg`, resized with `sips` to at most 1200 px high, JPEG. The set is listed in [quickstart.md](./quickstart.md). They are taken from release builds.
- **Rationale**: a fixed list shows what is missing. Full-size pictures would stay in the repository's history forever. A release build has no developer overlay.
- **Alternatives**: `.artifacts/` (never committed, so the results page would have no pictures); video (assumed out in Clarifications).

## D714 — The run starts with a tool check and ends with the maintainer

- **Decision**: the first task checks for Xcode with an iOS Simulator, the Android SDK and a connected Android phone, and halts with the missing item's name. It installs nothing. The last build task is the maintainer's verdict. Whoever builds the app only proposes outcomes.
- **Rationale**: an unattended run should stop within minutes, not after building an app nobody can start. Installing tools is a change outside the repository and needs the maintainer's consent.

## D715 — Results reach `main` on their own branch

- **Decision**: the app's branch gets no pull request. After the verdict, a branch from `main` takes only the feature's folder under `specs/` (with `results.md`, `results/`, the ticked `tasks.md` and `READY.md` set to `STATUS: IMPLEMENTED`), ADR-102, its row in `docs/architecture.md` and `PLAN.md`, and gets a normal pull request. The app's branch stays until that is merged.
- **Rationale**: FR-011 and FR-016. Removing the branch earlier would also make the automatic implementer pick the spec up again.
- **Alternatives**: merging the app and deleting it (puts it, its libraries and its lockfile changes on `main`).

## D716 — Flutter only if something fails

- **Decision**: the Flutter tasks run only after a recorded fail. They cover only the failing screens, in `apps/flutter-spike` on the same branch, with the same content and the same screenshot list.
- **Rationale**: FR-015. If React Native passes, a Flutter app answers nothing.

## Living together with the repository

- Metro reads a pnpm workspace without extra configuration, and `@gobbit/shared` exports TypeScript files with extensionless imports, which Metro resolves. If isolated installs cause trouble, `nodeLinker: hoisted` in `pnpm-workspace.yaml` is Expo's documented way out, on this branch only.
- `apps/*` picks the package up, so root lint, format check, typecheck, unit tests and the push hook include it. The generated `ios/` and `android/` folders are ignored by git and ESLint, on this branch.
- pnpm refuses install scripts it does not know. Any that Expo needs are added to `allowBuilds`, on this branch.
- The Docker images copy named `package.json` files with a frozen lockfile. Since the app never reaches `main`, they are not changed.
