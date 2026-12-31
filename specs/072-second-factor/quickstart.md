# Quickstart: check the second step by hand

Prerequisites: `pnpm install`, Docker, `pnpm compose:up` (or `pnpm dev`), migrations applied, an authenticator app. Chrome's developer tools have a virtual authenticator (More tools → WebAuthn). Contracts: [api.md](./contracts/api.md), [ui.md](./contracts/ui.md).

1. **Deck tools off.** Sign in as the owner of a shared deck. Expect the notice, no publish, members or settings tools. `PATCH /decks/{id}` answers 403 `second-step-required`, `not_set_up`. The personal deck has no notice.
2. **Set up.** Notice → Set up → scan → code. Expect ten codes once, a mail, and all tools back in the deck without signing in again.
3. **Sign in.** In another browser sign in by mail link with a card as `next`. Expect the second step; `GET /decks` answers 403 `pending`. Enter the code; expect that card. Enter the same code in a third browser within the minute; expect a refusal.
4. **Passkey.** Turn on the virtual authenticator, add a passkey, sign in again with it.
5. **Remember.** Sign out, sign in, tick "Remember this device for 14 days" and pass. Sign out and in again; expect no second step. Wait ten minutes and add a passkey; expect the second step. In the settings choose "Forget remembered devices"; sign out and in; expect the second step.
6. **Recovery.** Sign in with a recovery code; expect a mail that says nine are left. Use it again; expect a refusal.
7. **Turn off.** Remove all methods. Expect the notice again, also in the other browser.
8. **Reset.** As a platform administrator with a passed second step, reset the person. Expect their sessions ended, a mail, and a sign-in without the second step.
9. **Shares.** On a deck with direct publishing, send a share with the Shortcut token of an owner without a method. Expect it in review, with the second step as reason. Set up a method and send another with the same token: still in review. Make a new token and send again: published.
10. **Deck domain.** On a connected domain, sign in with the app code. With passkeys only, follow the link to the main address and back.
11. **Sensitive changes.** In the database set `second_step_at` of an owner's session back five hours. Rename the deck; expect no question. Invite someone; expect the second step, no invite, and the same page afterwards. Invite again; expect it to work. As a platform administrator who owns a communal deck, repeat with the rename; expect the question. Restart with `SENSITIVE_SECOND_CHECK_WINDOW=6` and set the time back five hours again; expect the invite to work without the question. With `240` the API does not start.

Automated: `pnpm test:unit`, `pnpm test:int`, `pnpm test:e2e --grep second-step`, `pnpm typecheck`, `pnpm lint`.
