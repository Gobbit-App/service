/** D650: length is the only rule, counted in code points after NFC. */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
/** Cap on the raw request string; bounds the work of one request. */
export const PASSWORD_RAW_MAX = 512;

export function passwordLength(password: string): number {
  return [...password.normalize('NFC')].length;
}
