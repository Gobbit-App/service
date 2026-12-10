import { z } from 'zod';
import { memberRoles } from '../enums';
import { isoDateTimeSchema, uuidSchema } from './common';

export const deckOwnerChangeSchema = z.object({ userId: uuidSchema }).strict();

export const waitingDeckListSchema = z.object({
  decks: z.array(
    z.object({
      deckId: uuidSchema,
      name: z.string(),
      slug: z.string(),
      waitingSince: isoDateTimeSchema,
      members: z.array(
        z.object({
          userId: uuidSchema,
          name: z.string(),
          role: z.enum(memberRoles),
          joinedAt: isoDateTimeSchema,
        }),
      ),
    }),
  ),
});

export type DeckOwnerChange = z.infer<typeof deckOwnerChangeSchema>;
export type WaitingDeckList = z.infer<typeof waitingDeckListSchema>;
