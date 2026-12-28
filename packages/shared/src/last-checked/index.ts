import type { ItemStatus, ItemType } from '../enums';

export const STALE_MONTHS = 6;

const UNCHECKABLE: readonly ItemType[] = ['event', 'reminder', 'survey'];

export function isCheckable(type: ItemType): boolean {
  return !UNCHECKABLE.includes(type);
}

export function checkCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - STALE_MONTHS);
  // A shorter month overflows into the next one; day 0 steps back to its last day.
  if (cutoff.getUTCDate() !== now.getUTCDate()) cutoff.setUTCDate(0);
  return cutoff;
}

export function isCheckDue(
  card: {
    type: ItemType;
    status: ItemStatus;
    deletedAt?: Date | string | null;
    lastCheckedAt?: Date | string | null;
    verifiedAt?: Date | string | null;
  },
  now: Date,
): boolean {
  const since = card.lastCheckedAt ?? card.verifiedAt;
  if (!since || card.deletedAt || card.status !== 'published' || !isCheckable(card.type)) {
    return false;
  }
  return new Date(since) < checkCutoff(now);
}

/** No `locale` means the device's (D591); only server-rendered pages pass their deck's. */
export function checkMonthText(moment: Date | string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(moment));
}

/** `YYYY-MM` from 2000-01 to the current UTC month, as its first moment; else null. */
export function parseCheckMonth(text: string, now: Date): Date | null {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(text) || text > now.toISOString().slice(0, 7)) return null;
  return new Date(`${text}-01T00:00:00.000Z`);
}
