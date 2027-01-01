import { createHmac, timingSafeEqual } from 'node:crypto';

const STEP_SECONDS = 30;
const DIGITS = 6;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32, unpadded. */
export function base32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(value >>> bits) & 31];
    }
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export function totpCode(key: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', key).update(counter).digest();
  const offset = mac.readUInt8(mac.length - 1) & 0x0f;
  const number = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return String(number).padStart(DIGITS, '0');
}

export type TotpResult =
  { ok: true; step: number } | { ok: false; reason: 'wrong_code' | 'replayed' };

/** One step either side of now; a step at or before `lastStep` is spent (D722). */
export function checkTotp(
  key: Buffer,
  code: string,
  lastStep: number | null,
  nowMs = Date.now(),
): TotpResult {
  if (!/^\d{6}$/.test(code)) return { ok: false, reason: 'wrong_code' };
  const now = Math.floor(nowMs / 1000 / STEP_SECONDS);
  const matches = [now - 1, now, now + 1].filter((step) =>
    timingSafeEqual(Buffer.from(totpCode(key, step)), Buffer.from(code)),
  );
  const step = matches.find((s) => lastStep === null || s > lastStep);
  if (step !== undefined) return { ok: true, step };
  return { ok: false, reason: matches.length > 0 ? 'replayed' : 'wrong_code' };
}
