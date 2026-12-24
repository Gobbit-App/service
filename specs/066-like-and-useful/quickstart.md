# Quickstart: Like and useful

Prerequisites: `pnpm install`, Docker, `pnpm db:migrate && pnpm db:seed`, `pnpm dev`. Use a communal deck with two members and one published card.

1. **React**: as member A, open the card and press Useful. It shows pressed with "1". Reload: the same. Press again: no number.
2. **Totals**: as A press both; as B open the deck list, Browse, the full view, a search for the card, and the card page. Each shows "Like 1" and "Useful 1", neither pressed, and no name.
3. **Offline**: turn the network off and press Like. Nothing changes, and the button says it needs a connection.
4. **Not eligible**: a card in a personal deck, a proposal and an archived card have no row. `curl -X PUT …/items/<id>/reactions/like` on each answers 404.
5. **Public**: open `/p/<slug>/i/<id>` in a private window and `GET /public/<slug>/items`: no buttons, no `reactions`.
6. **Own data**: export A's account and find both reactions.

Automated:

```
pnpm test:unit
pnpm test:int
pnpm test:e2e          # includes e2e/tests/full/reactions.spec.ts in the @full tier
pnpm api:openapi && git diff --exit-code packages/api-client
pnpm build:web && pnpm budget
```
