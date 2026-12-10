import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import {
  downloadExport,
  EXPORT_FAILED,
  EXPORT_RATE_LIMITED,
  exportErrorMessage,
  exportFileName,
} from './export';

afterEach(() => vi.unstubAllGlobals());

describe('export', () => {
  it('names the file by date', () => {
    expect(exportFileName(new Date('2026-12-09T23:30:00Z'))).toBe('gobbit-export-2026-12-09.json');
  });

  it('shows the try-again copy on 429 and the generic one otherwise', () => {
    expect(exportErrorMessage(new ApiError(429, null))).toBe(EXPORT_RATE_LIMITED);
    expect(exportErrorMessage(new ApiError(500, null))).toBe(EXPORT_FAILED);
    expect(exportErrorMessage(new TypeError('offline'))).toBe(EXPORT_FAILED);
  });

  it('throws an ApiError carrying the status on 429', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"title":"Slow down"}', { status: 429 })),
    );
    await expect(downloadExport()).rejects.toMatchObject({ status: 429 });
  });

  it('saves the body under the dated name', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"format":"x"}')),
    );
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    let name = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      name = this.download;
    });
    await downloadExport(new Date('2026-01-02T00:00:00Z'));
    expect(click).toHaveBeenCalled();
    expect(name).toBe('gobbit-export-2026-01-02.json');
  });
});
