# Quickstart: Password sign-in

## Prerequisites

`pnpm install`, `pnpm compose:up` (or `pnpm dev` with Postgres), `pnpm db:migrate`. No new configuration. Local mails are printed by the console mailer or land in the e2e mailbox.

## Automated

```
pnpm test:unit
pnpm test:int
pnpm test:e2e          # smoke, builds the production image, so it also proves the native hashing binary loads there
pnpm api:openapi && git diff --exit-code packages/api-client
```

## Manual scenarios

1. **Join** (`REGISTRATION_MODE=open`): sign-in page → "Use a password" → "Set or reset password" → `noa@example.test` → open the mail → the page shows that address → choose a password → skip or pick a username → you are in.
2. **Sign in**: sign out → "Use a password" → address, then again with the username in capitals. Both work.
3. **Refusals**: wrong password, `nobody@example.test`, an account without a password. Same message each time; the API log shows three different reasons.
4. **Pause**: eleven tries for one address → "wait or use the mail link"; the mail link still works.
5. **Reset**: sign in on two browsers, press the button in Settings → Password on one, set a new password. The other is signed out; the old password is refused.
6. **Crossed links**: put a password link's token into `/api/auth/callback?token=…` → link error; then use the original link → it still works.
7. **Waitlist** (`REGISTRATION_MODE=waitlist`): an unknown address asks for a password link → the usual answer, an entry in the waitlist, no password mail.
8. **Hebrew invite**: open a link invite to a Hebrew deck signed out → the password form is in Hebrew and right-to-left.
9. **Password manager**: on the set page, generate and save → it is stored under the shown address and fills on the sign-in form.
