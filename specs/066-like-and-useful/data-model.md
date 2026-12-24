# Data model: Like and useful

## `item_reactions` (new)

One member's reaction of one kind to one card.

| Field | Type | Rules |
|-------|------|-------|
| `item_reactions.item_id` | uuid | not null; → `items.id`, on delete cascade |
| `item_reactions.user_id` | uuid | not null; → `users.id`, on delete cascade |
| `item_reactions.kind` | enum `reaction_kind` | not null; `like` or `useful` |
| `item_reactions.created_at` | timestamptz(3) | not null, default now |

- **Primary key** `(item_id, user_id, kind)`: at most one per member, card and kind (FR-002). It also serves the grouped read by `item_id`.
- **Index** `item_reactions_user_idx` on `(user_id)`: account export and the erase cascade.
- Rows are inserted and deleted, never updated, so there is no `updated_at`.
- No `deck_id`: a card never moves deck, and every read starts from cards.

**Lifecycle**: a row appears when a member adds a reaction and goes when they remove it, when the card is permanently deleted, or when the account is erased. Leaving the deck, closing the account, and editing, archiving or deleting the card leave it in place (FR-013, FR-014).

## Shared constants and schemas (`@gobbit/shared/reactions`)

| Name | Definition |
|------|------------|
| `REACTION_KINDS` | the values of `item_reactions.kind`, in display order |
| `reactionKindSchema` | enum of `REACTION_KINDS` |
| `reactionStateSchema` | strict object: `count` (integer ≥ 0), `mine` (boolean) |
| `reactionsSchema` | strict object: one `reactionStateSchema` per kind |

## Derived: `Item.reactions` (optional)

`reactionsSchema`. Present only for eligible cards (D661), and then always with both kinds, zeros included. `count` is the number of rows for that card and kind; `mine` is whether the caller has one.

**Eligible card**: the deck's kind is known and not `personal`; `items.status` is `published`; `items.deleted_at` is null; `items.reveal_at` is null or not in the future.

## Account export: `reactions`

List of `{ deck, title, kind }`, oldest first, for cards that are not deleted and that the member can read now (`visibleItems`).
