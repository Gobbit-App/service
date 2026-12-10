import { z } from 'zod';
import { memberRoles } from './enums';
import { uuidSchema } from './schemas/common';

export const deletionOutcomes = ['handover', 'waiting', 'removed'] as const;

export const deletionPreviewSchema = z.object({
  blocked: z.literal('platform_admin').nullable(),
  decks: z.array(
    z.object({
      deckId: uuidSchema,
      name: z.string(),
      outcome: z.enum(deletionOutcomes),
      members: z.array(
        z.object({ userId: uuidSchema, name: z.string(), role: z.enum(memberRoles) }),
      ),
      heirUserId: uuidSchema.nullable(),
    }),
  ),
});

export const deletionConfirmSchema = z
  .object({
    confirm: z.literal(true),
    acknowledged: z.literal(true).optional(),
    decks: z.array(
      z.object({
        deckId: uuidSchema,
        outcome: z.enum(deletionOutcomes),
        heirUserId: uuidSchema.nullish(),
      }),
    ),
  })
  .superRefine((v, ctx) => {
    v.decks.forEach((d, i) => {
      if (d.outcome === 'handover' && !d.heirUserId) {
        ctx.addIssue({
          code: 'custom',
          path: ['decks', i, 'heirUserId'],
          message: 'heir_required',
        });
      }
    });
    if (!v.acknowledged && v.decks.some((d) => d.outcome !== 'handover')) {
      ctx.addIssue({ code: 'custom', path: ['acknowledged'], message: 'not_acknowledged' });
    }
  });

export const reopenAccountSchema = z.object({ token: z.string().min(1) });

export type DeletionPreview = z.infer<typeof deletionPreviewSchema>;
export type DeletionConfirm = z.infer<typeof deletionConfirmSchema>;
export type ReopenAccount = z.infer<typeof reopenAccountSchema>;
