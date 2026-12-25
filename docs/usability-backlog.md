# Usability backlog

Logged first, then planned in `PLAN.md` § Usability pass. Each item names the feature that fixes it. Newest batch at the bottom.

## 2026-10-21

### Card editor

- [x] URL fields: prefill `https://` automatically → 023
- [x] Image card: alt text must be optional, not required → 023
- [x] Card actions (Edit etc.) belong inside the card, styled like a modern app — today they sit below it and look unstyled → 024
- [x] Back button while editing a card exits the deck — should return to the deck → 022
- [x] Guard against losing unsaved work on navigation or tab/window close (confirm prompt) → 022
- [x] Category change should save automatically → 023
- [ ] Think later: auto-save for all edits, with undo/redo → later feature

### Browse / reading

- [x] Remove the prev/next arrows in browse mode (look bad) → 024

### Navigation

- [x] Back button on home does nothing → 022

### Visual / buttons

- [x] Delete button is just a pink block — needs proper styling → 024
- [x] All buttons: high-end flat icons instead of text labels → 024

### Branding

- [x] Remove every mention of "pocketbook" → 025–027

## 2026-11-03

### Family quick start

- [x] Create a new deck from the app and invite family members → fix/deck-nav-and-new-deck (D269)
- [x] Non-admins open a deck in Browse → fix/deck-nav-and-new-deck (D268)
- [x] Back is inconsistent: inside a deck's sub-page it must go to the deck's main page; only the main page goes to the deck list → fix/deck-nav-and-new-deck (D267)
- [x] Palette: move to the green brand palette → chore/green-palette
- [x] One fixed bottom bar that never hides: + on the right (short press = create options, long press = new card), Browse and Review always visible, the rest in a ⋯ menu → 036 (D274–D277)
- [x] Deck and app settings are two confusing pages with similar icons; merge them → 036 (D278)

### Card editor

- [x] Table/calc: start new cards from a sample with a Clear button → fix/editor-sample-payloads

## 2026-12-25

### Adding media

- [ ] drag and drop supported files (mainly desktop) instead of using the file chooser, both onto the main interface (starts a new card from the file) and into the editor of a media card; covers and the profile photo already accept a dropped image (`use-drop-image.ts`) → later feature

### Playing media

- [ ] Audio and video keep playing while the member moves around the app, including opening another card or another deck; a mini player carries on the playback, attached to the top on mobile and to the side on desktop. Reverses 045 FR-016 (playback stops when the card leaves Browse's current position or the member leaves the deck); one at a time still holds → later feature
