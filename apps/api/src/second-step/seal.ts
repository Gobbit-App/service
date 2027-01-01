import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

function sealingKey(serverKey: string): Buffer {
  return Buffer.from(hkdfSync('sha256', serverKey, '', 'gobbit:second-step:app-key', 32));
}

/** base64 of nonce, tag and ciphertext, bound to the user id (D723). */
export function seal(plain: Buffer, userId: string, serverKey: string): string {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, sealingKey(serverKey), nonce).setAAD(
    Buffer.from(userId),
  );
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64');
}

/** Null when the value was changed, cut short, or sealed for another user or server key. */
export function openSealed(sealed: string, userId: string, serverKey: string): Buffer | null {
  const bytes = Buffer.from(sealed, 'base64');
  try {
    const decipher = createDecipheriv(
      ALGORITHM,
      sealingKey(serverKey),
      bytes.subarray(0, NONCE_BYTES),
      // refuses a shortened tag, which GCM would otherwise accept
      { authTagLength: TAG_BYTES },
    );
    decipher.setAAD(Buffer.from(userId));
    decipher.setAuthTag(bytes.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
    const plain = decipher.update(bytes.subarray(NONCE_BYTES + TAG_BYTES));
    return Buffer.concat([plain, decipher.final()]);
  } catch {
    return null;
  }
}
