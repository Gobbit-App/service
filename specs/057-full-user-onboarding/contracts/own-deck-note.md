# Contract: own-deck note (057)

## `PUT /me/own-deck-note`

Marks the own-deck note as done for the signed-in person. Session auth is required (cookie or Bearer). Ingest tokens are refused, as for every `/me` route.

**Body** (`ownDeckNoteActionSchema`):

```json
{ "action": "opened" }
```

`action` is `"opened"` or `"dismissed"`.

**Responses**

| Status | When |
| --- | --- |
| 204 | Done. This includes when the note was already done: the call is idempotent, and the first action is the one kept. |
| 400 | The body is not valid (problem+json). |
| 401 | No session. |

**Decision event**: `me.own_deck_note`, outcome `opened`, `dismissed` or `already_done`, with fields `requestId` and `userId`. The level is info.

The route does not check whether the person was due. Marking done is harmless for anyone, and the answer reveals nothing.

## `GET /decks/{id}` (changed)

The deck detail gains:

```json
"ownDeckNote": { "welcomeClosedAt": "2026-12-01T18:04:11.000Z" }
```

or `"ownDeckNote": null`. The rules are in [data-model.md](../data-model.md#deck-detail-dto-changed). The field never appears on `/public/*`.

## UI contract

### Own-deck note

- **Where**:
  - Card-list screens of a deck: between the deck header and the content.
  - Browse: above the card stage.

  It is in normal flow, so content moves down. It never overlays.
- **Shown when**: `ownDeckNote` is non-null, and all of these hold, decided once per deck visit on the first fresh server answer, from the cache only when offline (D536, D537):
  - The local day of `welcomeClosedAt` is before today.
  - The consent wall is not pending.
  - The deck has no `welcome`, and no welcome dismissal is pending.
  - If the visit starts in Browse, "How to browse" is not due on this device.
  - No done is pending for this user.
- **Content** (deck language, `lang`/`dir` from the deck as 053's welcome does):
  - One short message.
  - A primary button, "Open my deck", which marks the note done as `opened` and navigates to `/d/me`.
  - A close icon button, "Got it" (its accessible name), which marks it done as `dismissed`.
- **After either action**: the note is gone from every deck at once, even offline. Other devices drop it on their next deck-detail refetch, because a server `null` always turns the note off mid-visit. It never shows again.
- **Turns off mid-visit** (never on): when the server answers `ownDeckNote: null`, or when the person moves from a card list into Browse while "How to browse" is due.
- **Accessibility** (FR-012): it is a labelled region in reading order. Both actions are real buttons reachable by Tab. When the note closes, focus goes to the deck content's first focusable element, never to `body`.

**Draft copy** (to be reviewed before the UI task; the tone is an offer, never "you missed this"; the personal deck is never named):

| | en | he |
| --- | --- | --- |
| message | Keep your own cards in a deck only you see, and start decks to share with family and friends. | שמרו כרטיסים משלכם בדק שרק אתם רואים, והתחילו דקים לשתף עם משפחה וחברים. |
| primary | Open my deck | פתיחת הדק שלי |
| close (accessible name) | Got it | הבנתי |

### Empty personal deck

- **Where**: the default deck (`/d/me`), All view, with no cards, in both the card list and Browse. Other views keep their current empty copy. Other decks keep theirs.
- **Content** (English only, FR-010):
  - Title: "Your own deck".
  - Body: "Only you see the cards you keep here. Save notes, links and lists for yourself, or start a deck to share with others."
  - Actions:
    - **"Add a card"** links to `/d/me/new`.
    - **"Start a deck to share"** replaces the actions with `NewDeckForm`. Its cancel brings the actions back, and on success it goes to the new deck's settings, as from the deck list.
- **Offline**: unchanged. The existing offline or error states win.
