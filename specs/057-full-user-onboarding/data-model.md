# Data model: Invited people learn they are full users (057)

## `users` (changed)

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `own_deck_note_done_at` | `timestamptz(3)` | yes | null | Set once, when the person first takes either action on the own-deck note. It is never reset or backfilled (D534). In Drizzle it is `ownDeckNoteDoneAt`. |

- **Migration**: `00NN_own_deck_note.sql`, using the next free number after `0034`, with `down/00NN_own_deck_note.sql` dropping the column.
- **Write**: `UPDATE users SET own_deck_note_done_at = now() WHERE id = $1 AND own_deck_note_done_at IS NULL RETURNING id`. A returned row means `opened` or `dismissed`; no row means `already_done`.
- No new index: the column is read only by primary key.

## Derived: "due for the note" (D539)

This is not stored. `users.repo.ownDeckNoteDue(userId)` returns true only when all of these hold:

| Fact | Source |
| --- | --- |
| Registered through an invite | `users.registered_via IN ('deck_invite','link_invite','waitlist_invite')`. Null does not count. |
| Not done | `users.own_deck_note_done_at IS NULL` |
| No card in the personal deck | `NOT EXISTS` an item with `deleted_at IS NULL` (any status) in the account's deck where `is_default` |
| Owns no deck | `NOT EXISTS` a live deck on the person's account with `kind <> 'personal'` |

"Account" here means the person's own account, the one `users.service.register` creates with its default deck. The implementer follows the existing join from user to account, as `decks.service` does for `isDefault`, and does not add a new relationship.

## Deck detail DTO (changed)

`deckDetailSchema` in `packages/shared/src/schemas/deck.ts`:

```ts
ownDeckNote: z.object({ welcomeClosedAt: z.string().datetime() }).nullable()
```

It is non-null only when all of these hold (D535):

- The caller is an accepted, active member.
- The deck is on an account other than the caller's own.
- The deck is not personal.
- The membership's `welcome_dismissed_at` is set.
- `ownDeckNoteDue` is true.

`welcomeClosedAt` is `welcome_dismissed_at` as an ISO string. The field is never on public DTOs.

## Request body (new)

`ownDeckNoteActionSchema`: `{ action: 'opened' | 'dismissed' }`, in `@gobbit/shared`.

## Device-local store (new)

| Key | Value | Lifetime |
| --- | --- | --- |
| `gobbit:own-deck-note-done:v1` | `{ userId: string, action: 'opened' \| 'dismissed' } \| absent` | Written on either action. Removed after a 204 or 400. Kept on a 401 or a network error. Ignored when `userId` is not the signed-in user. Uses `defaultStore()`, following the `welcome-store.ts` pattern. |

Sign-out leaves the entry in place. It is harmless, because it only ever sends for the same user.

## State

```text
not due ── (register via invite, no card, no owned deck) ──► due
due ── (welcome closed on day N; visit on day > N, no sheets) ──► shown
shown ── Open my deck | Got it ──► done (column set; terminal)
due ── (adds a card to own deck | creates a deck) ──► not due (until those change; never shown after done)
```
