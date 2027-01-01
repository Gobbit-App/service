# Quickstart: Deck branding

Prerequisites: Docker, `pnpm install`, and for the picture steps a `CLOUDINARY_URL` of a development account. Contracts: `contracts/`; rules: `data-model.md`.

## Automated

```
pnpm test:unit
pnpm test:int
pnpm typecheck && pnpm lint
pnpm build:web && pnpm budget
pnpm test:e2e -- custom-domain-branding
```

## By hand, locally

Connect a deck to a local host name as described in `docs/design/custom-domains.md`, then:

1. As the owner, open Deck settings → Branding. Pick `#ffd400`. The light-theme link colour becomes a dark yellow and the section says so. Save.
2. Open the deck's domain signed out, then signed in, in light and dark. Colours are the deck's; reload with a slow network and watch for a green flash: there must be none.
3. Set the light link colour to `#ffd400`. Saving is refused and a readable colour is offered.
4. Upload a wide logo. Check the public header, sign-in and app header at 320, 412 and 1280 px, in an English and a Hebrew deck.
5. Open the same deck on the main address: Gobbit's look.
6. In the installed app, go offline and open it: the deck and its look are still there.
7. Reset. The domain looks as before step 1.

## After a deploy, on real devices

- Android Chrome: install the site; check icon, opening screen and frame colour.
- iPhone Safari: Add to Home Screen; check the icon. This confirms the one belief of D769 that no test covers. If the icon is Gobbit's, record it and serve the touch icon from the API on deck hosts.
- Share a public card in two chat apps, change the logo, share it again.
