import { describe, expect, it } from 'vitest';
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  closeReportsSchema,
  reportInputSchema,
  reportNoteSchema,
  reportReasonSchema,
} from './index';

const note = (value: string) => reportNoteSchema.parse(value);

describe('reportReasonSchema', () => {
  it('accepts each reason and refuses an unknown one', () => {
    for (const reason of REPORT_REASONS) expect(reportReasonSchema.parse(reason)).toBe(reason);
    expect(reportReasonSchema.safeParse('spam').success).toBe(false);
  });
});

describe('reportNoteSchema', () => {
  it('removes control and bidi characters but keeps newlines', () => {
    expect(note('a\u0000b\tc\r\nd\u007F\u0085\u009Fe')).toBe('abc\nde');
    expect(note('x\u202A\u202B\u202C\u202D\u202E\u2066\u2067\u2068\u2069y')).toBe('xy');
  });

  it('trims, and turns empty into null', () => {
    expect(note('  hi \n')).toBe('hi');
    expect(note('')).toBeNull();
    expect(note(' \u202E \n ')).toBeNull();
  });

  it('counts code points and refuses rather than cuts', () => {
    expect(note('😀'.repeat(REPORT_NOTE_MAX))).toBe('😀'.repeat(REPORT_NOTE_MAX));
    expect(note('a'.repeat(500))).toHaveLength(500);
    expect(reportNoteSchema.safeParse('a'.repeat(501)).success).toBe(false);
    expect(reportNoteSchema.safeParse('😀'.repeat(501)).success).toBe(false);
  });
});

describe('reportInputSchema', () => {
  it('gives a null note when none is sent', () => {
    expect(reportInputSchema.parse({ reason: 'wrong' })).toEqual({ reason: 'wrong', note: null });
    expect(reportInputSchema.parse({ reason: 'wrong', note: null }).note).toBeNull();
  });

  it('requires a note for other', () => {
    for (const value of [undefined, null, '  ', '\u202E']) {
      expect(reportInputSchema.safeParse({ reason: 'other', note: value }).success).toBe(false);
    }
    expect(reportInputSchema.safeParse({ reason: 'other', note: 'why' }).success).toBe(true);
  });
});

describe('closeReportsSchema', () => {
  it('accepts only fixed or dismissed', () => {
    expect(closeReportsSchema.safeParse({ outcome: 'fixed' }).success).toBe(true);
    expect(closeReportsSchema.safeParse({ outcome: 'dismissed' }).success).toBe(true);
    expect(closeReportsSchema.safeParse({ outcome: 'card_removed' }).success).toBe(false);
  });
});
