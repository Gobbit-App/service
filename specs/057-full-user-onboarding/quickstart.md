# Quickstart: validate 057

## Automated

```bash
pnpm typecheck && pnpm test:unit       # gate, store, copy, PersonalDeckEmpty
pnpm test:int -- own-deck-note          # eligibility, PUT, me.own_deck_note events
pnpm test:e2e -- --grep own-deck-note   # @full journey (own Compose stack)
pnpm api:openapi && git diff --exit-code packages/api-client   # no drift after regenerating
```

## Manual (local, `pnpm dev`)

1. As the owner, create a shared deck and make an invite link (deck settings).
2. In a private window, open the link with a new address and register through the mailbox. Close the consent question, the welcome and "How to browse".
   - **Expect**: no own-deck note, because it is the same day.
3. Set the device clock (or the DevTools "Sensors" time zone) one day ahead and open the deck again.
   - **Expect**: the note sits above the Browse cards and covers nothing. In a card list, it sits under the header. It shows in the deck's language: set the deck to Hebrew to check the RTL layout.
4. Tap **Open my deck**.
   - **Expect**: you land on `/d/me`, which shows "Your own deck" with "Add a card" and "Start a deck to share". The note is gone on every deck, and on a second browser signed in as the same person.
5. Tap **Start a deck to share**.
   - **Expect**: the new-deck form opens in place, and creating a deck goes to its settings.
6. Offline check: repeat steps 2–3 with a second invited person, go offline, and tap the close button.
   - **Expect**: the note is gone at once. Back online, the PUT is sent, and the logs show `me.own_deck_note` with outcome `dismissed`.

## Negative checks

- A person who signed up through open sign-in, or whose account has no recorded door, never sees the note.
- An invited person who already has a card in their own deck, or owns a shared deck, never sees it.
- The deck owner and co-owners on the deck's account never see it.
- The personal deck's Favorites view, when empty, keeps its existing copy.

See [contracts/own-deck-note.md](contracts/own-deck-note.md) and [data-model.md](data-model.md).
