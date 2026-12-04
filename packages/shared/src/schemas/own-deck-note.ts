import { z } from 'zod';

export const ownDeckNoteActionSchema = z.object({ action: z.enum(['opened', 'dismissed']) });

export type OwnDeckNoteAction = z.infer<typeof ownDeckNoteActionSchema>;
