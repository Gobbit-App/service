# Spike Specification: Native mobile framework

**Feature Branch**: `070-native-mobile-framework`

**Created**: 2026-12-27

**Status**: Draft

**Roadmap**: Phase 19 · Decision: [ADR-102](../../docs/adr.md) (D696–D698)

## Background

Native Android and iOS apps are meant to become the main way members use Gobbit. The target framework
is React Native with Expo. Decks are English or Hebrew, chosen per deck, so right-to-left support
decides whether that target holds.

## Scope

A throwaway app that shows test content in one English deck and one Hebrew deck. It lives in the
monorepo so it can use `@gobbit/shared`, and is not merged into `main`. It has no sign-in and calls no
API. Test content is invented (the repository is public).

It builds these screens: deck list, card list, one card with rich text, a swipeable card view with
categories, a bottom sheet, and a form with single-line and multi-line fields.

Out of scope: sign-in links, the share extension and push. Each gets its own prototype later and does
not decide the framework.

## Where it runs

- **Android**: a real phone.
- **iOS**: the iOS Simulator on a Mac. No iPhone or paid Apple developer account is needed.
- Both use a development or release build, not Expo Go.

## Pass bar

All seven items pass on **both** Android and iOS.

| # | Requirement |
|---|---|
| 1 | **Per-deck direction**: moving between the two decks flips layout and text with no app restart |
| 2 | **Phone language does not matter**: both decks look right with the phone in English and in Hebrew |
| 3 | **Mixed text**: Hebrew with English words, numbers, phone numbers, URLs and punctuation reads in the right order, including member and deck names inside sentences |
| 4 | **Rich text**: headings, lists, tables, links, underline, sizes and colours render correctly through the `@gobbit/shared/rich-text` plugins |
| 5 | **Inputs**: cursor, selection and placeholder behave in single-line and multi-line fields, including mixed text |
| 6 | **Navigation**: back arrows, header, swiping between cards and categories, bottom sheets and toggles all mirror correctly |
| 7 | **No per-screen hacks**: every direction fix lives in a shared component, none on a screen |

## Result

- **Every item passes on both platforms**: React Native is approved.
- **Any item fails on either platform**: build the failing screens in Flutter and check them on the
  same devices. If Flutter passes them, the apps are built in Flutter. If it does not, the decision is
  reopened.

Record the outcome per item and platform, with screenshots, in `results.md` beside this file.

## After the decision

No public iOS release until the app has run on a real iPhone: sharing from other apps, push delivery,
sign-in links and performance are not proven by a simulator.
