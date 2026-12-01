import { describe, expect, it } from 'vitest';
import { surveyOpen, surveyResultsVisible } from './index';

const now = new Date('2026-06-01T12:00:00Z');
const p = (o = {}) => ({ deadline: null, noDeadline: false, resultsOpen: false, ...o });

describe('surveyResultsVisible', () => {
  it('hides results from a reader before the deadline', () => {
    expect(
      surveyResultsVisible({
        payload: p({ deadline: '2026-06-02T00:00:00Z' }),
        now,
        canManage: false,
      }),
    ).toBe(false);
  });
  it('shows them to managers, when open, or at the deadline instant', () => {
    expect(
      surveyResultsVisible({
        payload: p({ deadline: '2026-06-02T00:00:00Z' }),
        now,
        canManage: true,
      }),
    ).toBe(true);
    expect(surveyResultsVisible({ payload: p({ resultsOpen: true }), now, canManage: false })).toBe(
      true,
    );
    expect(
      surveyResultsVisible({ payload: p({ deadline: now.toISOString() }), now, canManage: false }),
    ).toBe(true);
  });
});

describe('surveyOpen', () => {
  const base = { status: 'published', deletedAt: null, now };
  it('is open before the deadline and with no deadline', () => {
    expect(surveyOpen({ ...base, payload: p({ deadline: '2026-06-02T00:00:00Z' }) })).toBe(true);
    expect(surveyOpen({ ...base, payload: p({ noDeadline: true, resultsOpen: true }) })).toBe(true);
  });
  it('closes at the deadline instant, when unpublished or deleted', () => {
    expect(surveyOpen({ ...base, payload: p({ deadline: now.toISOString() }) })).toBe(false);
    expect(surveyOpen({ ...base, status: 'proposed', payload: p() })).toBe(false);
    expect(surveyOpen({ ...base, deletedAt: new Date(), payload: p() })).toBe(false);
  });
});
