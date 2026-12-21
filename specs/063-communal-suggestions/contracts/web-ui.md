# Web contract: Suggesting on communal decks

Every new control copies a named sibling (constitution X, `docs/design/ui-system.md`). Copy is `Record<Language, …>` with whole sentences (D629); names render in `<bdi>`.

## Routes and frame (D627)

| Route | Frame list | Guard | Renders |
|-------|------------|-------|---------|
| `/d/$slug/suggest` (`?pending=` optional) | `READER_ROUTES` | `canSuggest(role, deck)`, else redirect to `/d/$slug` | `ShareForm` for that deck with suggest copy, then the confirmation |
| `/d/$slug/suggestions` | `READER_ROUTES` | `canSuggest(role, deck)`, else redirect to `/d/$slug` | `SharesScreen` list for that deck with suggester copy |
| `/share` | `ENGLISH_ROUTES` (unchanged) | unchanged | picker adds suggest decks; picking one navigates to `/d/$slug/suggest?pending=<id>` |
| `/d/$slug/shares` | unchanged | `item.create` (unchanged) | unchanged |

`reader-frame.test.ts` gets the two new route ids; `reader-copy.test.ts` gets baselines for any new folders.

## Create menu (`app/create-actions.ts`)

- Suggester (`canSuggest`): "Suggest a card" → `/d/$slug/suggest`, "Your suggestions" → `/d/$slug/suggestions`. Labels from the suggest copy record, in the reader language.
- Everyone else: unchanged (empty for readers without suggesting).
- Offline: same as "Paste or share" today.

## Suggest form (`/d/$slug/suggest`)

Sibling: the paste box (`ShareForm`, as on main after #239), the deck fixed (no picker).

- Intro paragraph (`p.muted`), before the fields: "Your suggestion goes to the curators of <bdi>{deck}</bdi> for review. It isn't published until they accept it, and then members see your name on it." (FR-006)
- Fields: as `ShareForm` (text, link, editable title; photos, PDF, audio or video only from a share-target payload; the AI toggle only for people with smart share).
- Send: primary button "Send suggestion", disabled offline and while sending.
- Confirmation: sibling `share/ShareSent`, "Sent for review. You'll see it in Your suggestions." with a link to `/d/$slug/suggestions`.
- Problems: `suggestions-closed` → "This deck isn't taking suggestions right now."; `suggestion-limit` → "You've reached today's limit for suggestions to this deck. Try again tomorrow."; other problems as the form shows them today.

## Your suggestions (`/d/$slug/suggestions`)

Sibling: `SharesScreen` / `ShareRow`. Title "Your suggestions"; states processing, waiting for review, published, not added, failed (no retry button: `canRetry` is false). A published row with `item` links to the card; without `item` it shows the state and the preview only. Empty state: "Nothing suggested yet." with a link to `/d/$slug/suggest`.

## `/share` picker (English, unchanged screen otherwise)

Sibling: `DeckPicker` (plain select). Options: decks the person can add to (as today), then suggest decks labelled "Suggest to {deck}". The "Nowhere to share to" empty state stays for people with neither.

## Notifications (`/notifications`, reader frame)

Sibling: the `ComingUp` section of `NotificationsScreen`. New section "Your suggestions", shown only when `published` is non-empty. Entry: "Published in <bdi>{deck}</bdi>: {title}" (or "your suggestion" with no title), linking with `NavLink` to `/i/{itemId}` when `itemId` is set, plain text otherwise. The bell count is unchanged.

## Review (`/d/$slug/review`, English)

The proposal row shows a "Suggestion" label beside who sent it when `job.suggestion` is true. Sibling: the existing sender line in the review row. Nothing else changes.

## Deck settings (`/d/$slug/settings`, English)

`deck-admin/SuggestionsSwitch.tsx`, a copy of `SurveysPublicSwitch`: `.admin-public` > `label.admin-public__switch` > checkbox `role="switch"` "Members can suggest cards" + `p.muted` "Readers can send cards for review. Nothing is published until an owner or maintainer accepts it." Shown on communal decks only, disabled unless owner, online and not saving.
