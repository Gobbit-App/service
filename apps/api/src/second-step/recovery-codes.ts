import { createHash, randomBytes } from 'node:crypto';
import { RECOVERY_CODES_COUNT } from '@gobbit/shared/limits';
import { base32 } from './totp';

/** 80 random bits each, `xxxx-xxxx-xxxx-xxxx` (D725). */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODES_COUNT }, () =>
    base32(randomBytes(10)).toLowerCase().match(/.{4}/g)!.join('-'),
  );
}

// Unsalted and fast on purpose: 80 bits cannot be searched.
export function hashRecoveryCode(typed: string): string {
  return createHash('sha256').update(typed.replace(/[\s-]/g, '').toLowerCase()).digest('hex');
}
