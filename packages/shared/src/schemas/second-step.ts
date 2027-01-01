import { z } from 'zod';
import { emailSchema } from './auth';
import { utf8Bytes } from '../utils/utf8-bytes';

export const SECOND_STEP_REQUIRED_PROBLEM = '/problems/second-step-required';
/** 422: every wrong, used, expired or unusable code or passkey answer. */
export const SECOND_STEP_REFUSED_PROBLEM = '/problems/second-step-refused';
/** 404: an administrator reset for no account or no method. */
export const NOTHING_TO_RESET_PROBLEM = '/problems/nothing-to-reset';

/** The `reason` of a `403 /problems/second-step-required`. */
export const secondStepRequiredReasonSchema = z.enum(['pending', 'not_set_up', 'not_fresh']);
export type SecondStepRequiredReason = z.infer<typeof secondStepRequiredReasonSchema>;

/** Six digits is an app code, anything else a recovery code. */
const code = z.string().trim().min(6).max(32);
const remember = z.boolean().default(false);

/** The browser's JSON, passed through whole; the WebAuthn library verifies the rest. */
const credential = z.looseObject({ id: z.base64url().min(1).max(1400) });

const PASSKEY_BODY_MAX_BYTES = 16 * 1024;
const fitsPasskeyBody = (body: unknown) =>
  utf8Bytes(JSON.stringify(body)) <= PASSKEY_BODY_MAX_BYTES;

export const secondStepCodeSchema = z.object({ code, remember }).strict();

export const passkeyAnswerSchema = z
  .object({ credential, remember })
  .strict()
  .refine(fitsPasskeyBody, 'Too large');

export const secondStepAppConfirmSchema = z.object({ code }).strict();

export const passkeyCreateSchema = z
  .object({ credential })
  .strict()
  .refine(fitsPasskeyBody, 'Too large');

export const secondStepResetSchema = z.object({ email: emailSchema }).strict();

/** `GET /auth/second-step`: which methods can pass it. */
export const secondStepMethodsSchema = z.object({ app: z.boolean(), passkey: z.boolean() });

/** WebAuthn request or creation options, handed to the browser as they are. */
export const passkeyOptionsSchema = z.looseObject({ challenge: z.string() });

export const secondStepStatusSchema = z.object({
  app: z
    .object({ addedAt: z.string(), lastUsedAt: z.string().nullable(), paused: z.boolean() })
    .nullable(),
  passkeys: z.array(
    z.object({ id: z.string(), addedAt: z.string(), lastUsedAt: z.string().nullable() }),
  ),
  recoveryCodesLeft: z.number().int(),
  /** Not expired, on every address. */
  rememberedDevices: z.number().int(),
  required: z.boolean(),
});
export type SecondStepStatus = z.infer<typeof secondStepStatusSchema>;

export const secondStepAppSetupSchema = z.object({ key: z.string(), uri: z.string() });

/** After adding a method: codes only when it was the first. */
export const secondStepMethodAddedSchema = z.object({
  recoveryCodes: z.array(z.string()).nullable(),
});

export const secondStepRecoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });
