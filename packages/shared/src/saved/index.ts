import { z } from 'zod';
import { itemTypes } from '../enums';
import { REACTION_KINDS } from '../reactions';
import { deckSchema } from '../schemas/deck';
import { limitSchema, pageSchema } from '../schemas/pagination';

/** In display order. */
export const SAVED_LABELS = ['favorite', ...REACTION_KINDS] as const;

export const savedLabelSchema = z.enum(SAVED_LABELS);
export type SavedLabel = z.infer<typeof savedLabelSchema>;

export const savedCardSchema = z.strictObject({
  itemId: z.uuid(),
  title: z.string(),
  type: z.enum(itemTypes),
  labels: z
    .array(savedLabelSchema)
    .min(1)
    .refine(
      (labels) =>
        labels.every(
          (l, i) => i === 0 || SAVED_LABELS.indexOf(labels[i - 1]!) < SAVED_LABELS.indexOf(l),
        ),
      'Labels must not repeat and must be in display order',
    ),
  deck: deckSchema
    .pick({ id: true, slug: true, name: true, language: true, domain: true })
    .strict(),
});
export type SavedCard = z.infer<typeof savedCardSchema>;

export const savedQuerySchema = z.strictObject({
  label: savedLabelSchema.optional(),
  cursor: z.string().optional(),
  limit: limitSchema,
});
export type SavedQuery = z.infer<typeof savedQuerySchema>;

export const savedPageSchema = pageSchema(savedCardSchema).strict();
export type SavedPage = z.infer<typeof savedPageSchema>;
