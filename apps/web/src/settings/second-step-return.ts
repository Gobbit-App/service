/** 072: the deck page the setup was opened from; in memory only, a reload forgets it. */
let path: string | null = null;

export function rememberSecondStepReturn(next: string | null): void {
  path = next;
}

export const secondStepReturn = (): string | null => path;
