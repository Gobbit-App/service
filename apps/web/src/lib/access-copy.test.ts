import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/api-error';
import { ACCESS_COPY, accessErrorCopy, isRetryable } from './access-copy';

describe('accessErrorCopy', () => {
  it('uses the no-access copy for 403 and 404', () => {
    expect(accessErrorCopy(new ApiError(404, null), 'card', 'en')).toMatch(
      /ask the person who shared it/,
    );
    expect(accessErrorCopy(new ApiError(403, null), 'card', 'en')).toMatch(
      /ask the person who shared it/,
    );
    expect(isRetryable(new ApiError(404, null))).toBe(false);
  });

  it('explains offline and generic failures', () => {
    expect(accessErrorCopy(new TypeError('Failed to fetch'), 'deck', 'en')).toMatch(/offline/);
    expect(accessErrorCopy(new ApiError(500, null), 'card', 'en')).toBe("Couldn't load this card.");
    expect(isRetryable(new ApiError(500, null))).toBe(true);
  });

  it('has Hebrew for every case', () => {
    const { noAccess, offline, failed } = ACCESS_COPY.he;
    for (const text of [noAccess, ...Object.values(offline), ...Object.values(failed)]) {
      expect(text).toMatch(/[א-ת]/);
    }
    expect(accessErrorCopy(new ApiError(500, null), 'deck', 'he')).toBe(failed.deck);
  });
});
