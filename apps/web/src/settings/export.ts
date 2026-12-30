import type { Language } from '@gobbit/shared/i18n';
import { ApiError, isApiError } from '../api/api-error';
import { SETTINGS_COPY } from './settings-copy';

export const EXPORT_RATE_LIMITED = SETTINGS_COPY.en.data.rateLimited;
export const EXPORT_FAILED = SETTINGS_COPY.en.data.exportFailed;

export function exportFileName(now: Date): string {
  return `gobbit-export-${now.toISOString().slice(0, 10)}.json`;
}

/** The line a failed download shows: 429 is its own copy, everything else the generic one. */
export function exportErrorMessage(err: unknown, language: Language = 'en'): string {
  const copy = SETTINGS_COPY[language].data;
  return isApiError(err) && err.status === 429 ? copy.rateLimited : copy.exportFailed;
}

/** Fetches `GET /me/export` and saves it as `gobbit-export-YYYY-MM-DD.json`. Throws `ApiError` on a non-2xx answer. */
export async function downloadExport(now = new Date()): Promise<void> {
  // Plain fetch: the response is a file download, not a typed JSON call.
  const response = await fetch('/api/me/export', { credentials: 'include' });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new ApiError(response.status, problem);
  }
  const href = URL.createObjectURL(await response.blob());
  try {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = exportFileName(now);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
}
