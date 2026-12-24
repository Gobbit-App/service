import { randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

// D649: the OWASP Argon2id baseline; memoryCost is in KiB. Argon2id is the library default.
const PARAMETERS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password.normalize('NFC'), PARAMETERS);
}

export function verifyPassword(stored: string, password: string): Promise<boolean> {
  return verify(stored, password.normalize('NFC'));
}

// D651: made at load, so the first refusal costs the same as every later one.
const DUMMY = await hashPassword(randomBytes(32).toString('base64'));

/** The one verification of a sign-in that has no credential to check. */
export async function verifyDummy(password: string): Promise<false> {
  await verifyPassword(DUMMY, password);
  return false;
}
