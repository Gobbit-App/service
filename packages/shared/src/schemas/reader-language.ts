import { z } from 'zod';
import { LANGUAGES } from '../i18n';

/** D586: the member's reader language as `PUT /me/reader-language` returns it. */
export const readerLanguageSchema = z.object({ language: z.enum(LANGUAGES) });

/** D586: body of `PUT /me/reader-language`. */
export const setReaderLanguageSchema = readerLanguageSchema.strict();

export type ReaderLanguage = z.infer<typeof readerLanguageSchema>;
export type SetReaderLanguage = z.infer<typeof setReaderLanguageSchema>;
