import { afterEach, describe, it, expect, vi } from 'vitest';
import { relativeTime } from './relative-time';

describe('relativeTime', () => {
  const now = new Date('2026-10-06T12:00:00Z');

  it('should format 21 days earlier as 3 weeks ago', () => {
    const from = new Date('2026-09-15T12:00:00Z');
    const result = relativeTime(from, now);
    expect(result).toBe('3 weeks ago');
  });

  it('should format 1 day earlier as yesterday', () => {
    const from = new Date('2026-10-05T12:00:00Z');
    const result = relativeTime(from, now);
    expect(result).toBe('yesterday');
  });

  it('should format 2 hours earlier as 2 hours ago', () => {
    const from = new Date('2026-10-06T10:00:00Z');
    const result = relativeTime(from, now);
    expect(result).toBe('2 hours ago');
  });

  it('should format 400 days earlier with year unit', () => {
    const from = new Date('2025-01-01T12:00:00Z');
    const result = relativeTime(from, now);
    expect(result).toMatch(/year/);
  });

  it('should format 10 seconds earlier', () => {
    const from = new Date('2026-10-06T11:59:50Z');
    const result = relativeTime(from, now);
    expect(result).toMatch(/second|now/);
  });

  describe('browser locale default (D591)', () => {
    const from = new Date('2026-09-15T12:00:00Z');
    const stubLocale = (locale: string) =>
      vi
        .spyOn(Intl, 'DateTimeFormat')
        .mockImplementation(() => ({ resolvedOptions: () => ({ locale }) }) as Intl.DateTimeFormat);

    afterEach(() => vi.restoreAllMocks());

    it('uses Hebrew words when the browser locale is he-IL', () => {
      stubLocale('he-IL');
      expect(relativeTime(from, now)).toMatch(/[\u0590-\u05FF]/);
    });

    it('keeps English words when the browser locale is en-US', () => {
      stubLocale('en-US');
      expect(relativeTime(from, now)).toBe('3 weeks ago');
    });
  });
});
