# Quickstart: Native mobile framework

How to build the test app, and the fixed route that produces the evidence. Everything happens on the branch `070-native-mobile-framework-impl`, which is never merged.

## Tools

A Mac with Xcode and an iOS Simulator, the Android SDK with `adb`, and an Android phone with USB debugging on. Hebrew is added as a keyboard on both.

```bash
xcodebuild -version
xcrun simctl list devices available | grep -m1 iPhone           # an iPhone simulator
adb devices | awk '$2=="device" && $1 !~ /^emulator-/'         # the real phone, not an emulator
```

Each must print something. Close any Android emulator, so that the build goes to the phone.

## Build and checks

```bash
pnpm install
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit
cd apps/mobile-spike
pnpm exec expo run:android --variant release
pnpm exec expo run:ios --configuration Release
```

Expected: the app opens on the deck list without a developer menu. `run:android` picks the connected phone by itself; `--device` would stop and ask.

## The route

Walk it with the phone set to English and again set to Hebrew (change it in the phone's Settings and start the app again; that restart belongs to the phone setting, not to the deck). Take the pictures while walking.

| Step | Do | Picture | Decks | Checks |
|------|----|---------|-------|--------|
| 1 | Open the app; the phone-language line shows the setting | `deck-list` | none | FR-002, FR-003 |
| 2 | Open the deck | `card-list` | both | FR-001, FR-002, FR-006 (header, arrow) |
| 3 | Open the rich card and scroll through it | `rich-text` | both | FR-004 |
| 4 | Open the mixed-text card | `mixed-text` | both | FR-003 |
| 5 | Open the table card | `table` | both | FR-004 |
| 6 | Open Browse, drag towards the next category and hold | `browse-moving` | both | FR-006 |
| 7 | Swipe to the first and last category (swiping further stays there) and up and down through cards | `browse` | both | FR-006 |
| 8 | Open the sheet, flip the toggle | `sheet` | both | FR-006 |
| 9 | Open the form, before typing | `form-empty` | both | FR-005 |
| 10 | Do the typing script | `form-typed` | both | FR-005 |
| 11 | Hold the back gesture halfway, then go back | `back-moving` | both | FR-001, FR-006 |
| 12 | Without closing the app, open the other deck, back, and again, five times | none | both | FR-001 |
| 13 | Close the app, start it and open the Hebrew deck first | none | Hebrew | FR-001 |

This gives 42 pictures per platform: 2 of the deck list, and 10 others × 2 decks × 2 phone languages.

**Typing script** (step 10), in the one-line and then in the many-line field:

1. Type a Hebrew sentence with an English word and a number in the middle.
2. Tap in the middle of the English word, type a letter, delete it.
3. Put the cursor on each end of the English word and type a space.
4. Double-tap a Hebrew word: only that word is selected. Replace it.
5. In the many-line field, add a second line in English only.

At each step the text changes where the cursor is shown.

## Pictures

```bash
raw=$(mktemp -d)/raw.png                       # outside the repository: it may show something private
adb exec-out screencap -p > "$raw"             # Android
xcrun simctl io booted screenshot "$raw"       # iOS
sips -s format jpeg -s formatOptions 70 -Z 1200 "$raw" \
  --out specs/070-native-mobile-framework/results/<platform>/<screen>--<deck>--<phone language>.jpg
```

The paths are relative to the repository root. `<deck>` is `en` or `he`, left out for `deck-list`. Turn on "Do not disturb" and clear notifications before the Android pictures. Look at every picture before committing it: only the test app may be visible, and no notification icon in the status bar.

## Judging

An outcome is `pass` only if all its pictures and steps are right in every combination. Compare the two directions of one screen side by side: the Hebrew one is the mirror image, except for numbers, URLs and English words. Also judge each picture alone: nothing cut off, nothing overlapping. For lists, look at all-Hebrew, all-English and mixed items.

The fields of an outcome are in [data-model.md](./data-model.md#outcome).
