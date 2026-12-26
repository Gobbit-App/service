import { afterEach, describe, it, expect, vi } from 'vitest';
import { INGEST_CLIENT_LABEL_MAX } from '../ingest/constants';
import { discardImportRequestSchema, importRequestSchema } from './import';

const row = { type: 'text', title: 'A', body: 'b' };
const parse = (r: object) => importRequestSchema.safeParse({ label: 'x', rows: [r] });

describe('importRequestSchema', () => {
  it('accepts an old body', () => {
    expect(parse(row).success).toBe(true);
  });
  it('accepts strict and unmatched names (049)', () => {
    expect(importRequestSchema.safeParse({ label: 'x', rows: [row], strict: true }).success).toBe(
      true,
    );
    expect(parse({ ...row, unmatched: ['a'] }).success).toBe(true);
  });
  it('rejects media options until US7', () => {
    expect(parse({ ...row, cover: {} }).success).toBe(false);
    expect(parse({ ...row, type: 'media' }).success).toBe(false);
  });
  it('rejects an unknown row key', () => {
    expect(parse({ ...row, nope: 1 }).success).toBe(false);
  });
});

describe('importRequestSchema asOf (D693)', () => {
  afterEach(() => vi.useRealTimers());
  const at = (iso: string) => vi.useFakeTimers({ now: new Date(iso) });

  it.each(['2000-01', '2026-03'])('takes %s', (asOf) => {
    at('2026-03-15T00:00:00Z');
    expect(parse({ ...row, asOf }).success).toBe(true);
  });
  it.each(['1999-12', '2026-04', '2026-13', '2026-3', '2026-03-01', ''])('refuses "%s"', (asOf) => {
    at('2026-03-15T00:00:00Z');
    expect(parse({ ...row, asOf }).success).toBe(false);
  });
  it('takes a new month once the clock passes into it, without reloading', () => {
    at('2026-03-31T23:59:59Z');
    expect(parse({ ...row, asOf: '2026-04' }).success).toBe(false);
    at('2026-04-01T00:00:00Z');
    expect(parse({ ...row, asOf: '2026-04' }).success).toBe(true);
  });
});

describe('discardImportRequestSchema', () => {
  it('rejects an empty source and trims', () => {
    expect(discardImportRequestSchema.safeParse({ source: '  ' }).success).toBe(false);
    expect(discardImportRequestSchema.parse({ source: ' a ' }).source).toBe('a');
    // Stored labels are cut at INGEST_CLIENT_LABEL_MAX, so a longer source can never match: refuse it.
    expect(
      discardImportRequestSchema.safeParse({ source: 'x'.repeat(INGEST_CLIENT_LABEL_MAX + 1) })
        .success,
    ).toBe(false);
  });
});
