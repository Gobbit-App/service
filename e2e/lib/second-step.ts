/** 072: what an authenticator app does, and the API calls that set one up. */
import { createHmac } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';

const STEP_MS = 30_000;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Bytes(key: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of key) {
    value = ((value << 5) | ALPHABET.indexOf(char)) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

/** RFC 6238: SHA-1, six digits, 30 seconds. */
export function totpAt(key: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', base32Bytes(key)).update(counter).digest();
  const number = mac.readUInt32BE(mac.readUInt8(mac.length - 1) & 0x0f) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

/**
 * The codes of one app. The server takes a time step once, and one step either side of now, so
 * each call moves to a later step, waiting (up to 30 s) from the third quick call on.
 */
export function appCodes(key: string): () => Promise<string> {
  let last = 0;
  return async () => {
    const step = Math.max(Math.floor(Date.now() / STEP_MS), last + 1);
    const wait = (step - 1) * STEP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = step;
    return totpAt(key, step);
  };
}

/** Sets up the app over `api`'s cookie session (which counts as passed from then on). */
export async function setUpApp(api: APIRequestContext) {
  const start = await api.post('me/second-step/app');
  expect(start.status(), 'start app setup').toBe(200);
  const { key } = (await start.json()) as { key: string };
  const code = appCodes(key);
  const confirm = await api.post('me/second-step/app/confirm', { data: { code: await code() } });
  expect(confirm.status(), 'confirm app').toBe(200);
  const { recoveryCodes } = (await confirm.json()) as { recoveryCodes: string[] };
  return { code, recoveryCodes };
}
