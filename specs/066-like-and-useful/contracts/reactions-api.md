# Contract: reactions

Session or bearer auth, as every member route. Both routes are class `deck` in `route-scope.ts`. Schemas: [data-model.md](../data-model.md).

## `PUT /items/{id}/reactions/{kind}` · `DELETE /items/{id}/reactions/{kind}`

Adds or removes the caller's own reaction. No body. Repeating either is a success that changes nothing.

| Status | When | Body |
|--------|------|------|
| 200 | added, removed, or already so | `reactionStateSchema` of that kind: `{ "count": 3, "mine": true }` |
| 400 | `kind` is not in `REACTION_KINDS`, or `id` is not a uuid | problem+json |
| 401 | not signed in | problem+json |
| 404 | the card is unknown, unreadable to the caller, in a deck this session can't reach (custom domains, D599), or not eligible (data-model.md, "Eligible card") | problem+json, the same as `GET /items/{id}` gives for an unknown card |

## `Item.reactions`

Every member answer that holds an item (card, list, search hit, write answers) carries it on eligible cards:

```json
{ "reactions": { "like": { "count": 2, "mine": false }, "useful": { "count": 0, "mine": false } } }
```

It is absent on every other card and on all `/public/*` answers.
