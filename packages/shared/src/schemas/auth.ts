import { z } from 'zod';
import { deckSchema } from './deck';
import { analyticsConsentSchema } from './analytics-consent';
import { profileSchema } from './profile';
import { LANGUAGES } from '../i18n';
import { PASSWORD_MAX, PASSWORD_MIN, PASSWORD_RAW_MAX, passwordLength } from '../password';

/** Maximum length of an email address (RFC 5321 path limit). */
export const EMAIL_MAX = 254;

export const emailSchema = z.email().max(EMAIL_MAX);

/** Maximum length of the post-sign-in deep link (mirrors the API's `safeNextPath`). */
export const NEXT_PATH_MAX = 512;

export const magicLinkRequestSchema = z
  .object({
    email: emailSchema,
    /** Same-origin path to land on after sign-in; off-site values are ignored by the API. */
    next: z.string().max(NEXT_PATH_MAX).optional(),
    /** 052: invite-link token; the sign-in mail then lands on the invite page. */
    invite: z.string().min(1).max(256).optional(),
    /** 065: mail a link that sets a password instead of a sign-in link. */
    setPassword: z.literal(true).optional(),
  })
  .strict();

/** 065 D646: the token of a password link, the address it was mailed to and the new password. */
export const passwordSetRequestSchema = z
  .object({
    token: z.string().min(1).max(200),
    // Not `emailSchema`: it only has to equal the link's address after normalising.
    email: z.string().min(1).max(EMAIL_MAX),
    password: z
      .string()
      .max(PASSWORD_RAW_MAX)
      .refine(
        (v) => passwordLength(v) >= PASSWORD_MIN && passwordLength(v) <= PASSWORD_MAX,
        `Must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`,
      ),
  })
  .strict();

export const passwordSetResponseSchema = z.object({ next: z.string(), created: z.boolean() });

/** 065: an identifier with `@` is an address, else a username. */
export const passwordSignInRequestSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(1)
      .max(EMAIL_MAX)
      // PostgreSQL refuses NUL, and its error would carry the value into the log.
      .refine((v) => !v.includes('\0')),
    // No PASSWORD_MIN here: sign-in must not tell the rules apart from a wrong password.
    password: z.string().min(1).max(PASSWORD_RAW_MAX),
  })
  .strict();

export const okSchema = z.object({ ok: z.literal(true) });

export const tokenExchangeResponseSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
});

/** 062 D601: `next` is checked by `safeNextPath` on the server; a bad one is dropped. */
export const handoffRequestSchema = z.object({ next: z.string().max(512).optional() });
export const handoffResponseSchema = z.object({ url: z.string() });

export const meSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string(),
    displayName: z.string(),
  }),
  /** 046: the member's own profile (the only schema that carries `location`). */
  profile: profileSchema,
  decks: z.array(deckSchema),
  /** 032: the address is in `PLATFORM_ADMINS` (the app shows the Waitlist link). */
  isPlatformAdmin: z.boolean(),
  /** 035 (D260): the member's analytics choice; follows them across devices. */
  analyticsConsent: analyticsConsentSchema,
  /** 061: the language of the member's reader screens; `en` when never set. */
  readerLanguage: z.enum(LANGUAGES),
  /** The member can have shares processed by AI (their smart-share flag, or a platform admin). */
  smartShare: z.boolean(),
});

export const callbackQuerySchema = z.object({ token: z.string().min(1).max(256) });

/** 058: `GET /auth/google/start`. */
export const googleStartQuerySchema = z.object({
  next: z.string().max(NEXT_PATH_MAX).optional(),
  invite: z.string().min(1).max(256).optional(),
});

/** 058: `GET /auth/google/callback`; Google sends `code` or `error`. */
export const googleCallbackQuerySchema = z.object({
  code: z.string().max(2048).optional(),
  state: z.string().max(256).optional(),
  error: z.string().max(256).optional(),
});

export type MagicLinkRequest = z.infer<typeof magicLinkRequestSchema>;
export type TokenExchangeResponse = z.infer<typeof tokenExchangeResponseSchema>;
export type Me = z.infer<typeof meSchema>;
