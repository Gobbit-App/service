import { z } from 'zod';

/** In display order. */
export const REACTION_KINDS = ['like', 'useful'] as const;

export const reactionKindSchema = z.enum(REACTION_KINDS);
export type ReactionKind = z.infer<typeof reactionKindSchema>;

export const reactionStateSchema = z.strictObject({
  count: z.number().int().nonnegative(),
  mine: z.boolean(),
});
export type ReactionState = z.infer<typeof reactionStateSchema>;

export const reactionsSchema = z.strictObject({
  like: reactionStateSchema,
  useful: reactionStateSchema,
} satisfies Record<ReactionKind, typeof reactionStateSchema>);
export type Reactions = z.infer<typeof reactionsSchema>;
