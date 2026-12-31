# UI contract: Second step

English and Hebrew for settings and the notice (typed `Record<Language, T>`); `/second-step` and administration are English.

| Screen | Copies | Contents |
|--------|--------|----------|
| `/second-step?next=` | `account/SetPasswordScreen` | Title "Second step". With a passkey here: button "Use a passkey". With an app: field "Code from your app or a recovery code" (`autocomplete="one-time-code"`, paste allowed, text input mode because of recovery codes) and "Continue". Below the methods, for both: the toggle "Remember this device for 14 days", off, with the hint "Only on a device that is yours." Link "Sign out". On a deck domain with only passkeys: the text why and a link to this page on the main address, which asks also in a passed session and then hands back to the deck. Opened because of `not_fresh`, the line "Confirm it's you to make this change." stands above the methods. Help line: "Lost your device? Use a recovery code." |
| `/settings/second-step` | `/settings/profile` page frame, `SettingsSection` | Sections: "Authenticator app", "Passkeys", "Recovery codes", and "Remembered devices" only when there are any: the line "2 devices are not asked for the second step" and the action "Forget remembered devices", without a confirm sheet. Each has its state line, dates in the device's locale and one action row |
| App setup, in the section | `settings/TokenSecret` | QR picture (text alternative: use the key below), key with copy button, "Open in app" link, code field, "Turn on" |
| Recovery codes, after making | `settings/TokenSecret` | The ten codes, "Copy", the line that they are shown once, "I saved them" |
| Remove, or new codes | `WaitingDecksScreen` confirm sheet | Says what follows; for the last method, that the second step turns off and, when `required`, that deck tools turn off |
| Section on `/settings/profile` | `settings/PasswordSection` | One line, link "Second step". Not on a deck domain |
| Notice in the deck | `deck-header/OwnDeckNote` | "Deck tools are off until you set up a second step." and the link "Set up". Cannot be dismissed. On a deck domain the link goes to the main address |
| Reason of a held share | `review/held-line.ts`, `shares/share-state.ts` | In review: "publishing directly needs the sharer's second step, and a Shortcut or mail address made after it". For the sharer: "to publish directly, set up a second step, then make a new Shortcut token or mail address". English, like the other reasons |
| `/admin/second-step` | `admin/WaitingDecksScreen`, waitlist form | Address field, "Reset", confirm sheet that names the address and reminds to check who is asking |

Behaviour:

- `pending` and `not_fresh` go to `/second-step?next=<path and query>` as a replace. `next` goes through the existing safe-path check, is never `/second-step` itself, and never carries the hash (a mailed token can be in it). A `pending` answer to the first `GET /me` does the same; it is not "signed out". Drafts and stored data are not cleared. A change answered `not_fresh` was not made and is not repeated by itself: the person is back on the page they came from.
- `/join`, `/account/reopen` and `/set-password` keep working: someone pending who accepts an invite goes through the second step and back to the invite.
- The toggle is there on a deck domain too and remembers that address only. When the page was opened because of `not_fresh`, it works the same way.
- After passing: clear cached errors, then go to `next`.
- After setup from the notice, return to the deck; the deck query is refetched.
- Wrong code: message under the field, field selected, focus kept. 429: the time to try again.
- Offline: actions disabled with the existing reason text.
- Codes and keys are never put in the query cache that is saved on the device.
