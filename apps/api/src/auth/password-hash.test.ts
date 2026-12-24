import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as argon2 from '@node-rs/argon2';
import { hashPassword, verifyDummy, verifyPassword } from './password-hash';

vi.mock('@node-rs/argon2', async (importOriginal) => {
  const real = await importOriginal<typeof argon2>();
  return { ...real, hash: vi.fn(real.hash), verify: vi.fn(real.verify) };
});

const PASSWORD = 'correct horse battery';

// First in the file on purpose: it is the first call to verifyDummy.
describe('verifyDummy (D651)', () => {
  it('resolves to false and hashes nothing on its first call', async () => {
    vi.clearAllMocks();
    await expect(verifyDummy(PASSWORD)).resolves.toBe(false);
    expect(argon2.hash).not.toHaveBeenCalled();
    expect(argon2.verify).toHaveBeenCalledTimes(1);
  });
});

describe('password hashing (D649, D650)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('round trips, and refuses another password', async () => {
    const stored = await hashPassword(PASSWORD);
    await expect(verifyPassword(stored, PASSWORD)).resolves.toBe(true);
    await expect(verifyPassword(stored, `${PASSWORD}!`)).resolves.toBe(false);
  });

  it('is an Argon2id string with the pinned parameters', async () => {
    expect(await hashPassword(PASSWORD)).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('salts: two hashes of one password differ', async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD));
  });

  it('matches the two ways of typing an accent', async () => {
    const stored = await hashPassword('caf\u00e9 au lait 12');
    await expect(verifyPassword(stored, 'cafe\u0301 au lait 12')).resolves.toBe(true);
  });

  it('keeps surrounding spaces', async () => {
    const stored = await hashPassword(` ${PASSWORD} `);
    await expect(verifyPassword(stored, PASSWORD)).resolves.toBe(false);
    await expect(verifyPassword(stored, ` ${PASSWORD} `)).resolves.toBe(true);
  });
});
