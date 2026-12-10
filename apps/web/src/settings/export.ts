import { ApiError, isApiError } from '../api/api-error';

export const EXPORT_LABEL = 'Download my data';
export const EXPORT_RATE_LIMITED = 'Try again later';
export const EXPORT_FAILED = "Couldn't download your data. Check your connection and try again.";

export function exportFileName(now: Date): string {
  return `gobbit-export-${now.toISOString().slice(0, 10)}.json`;
}

/** The line a failed download shows: 429 is its own copy, everything else the generic one. */
export function exportErrorMessage(err: unknown): string {
  return isApiError(err) && err.status === 429 ? EXPORT_RATE_LIMITED : EXPORT_FAILED;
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
