import { describe, expect, it } from 'vitest';
import { surveyDedupKey } from './dedup-key';

describe('surveyDedupKey', () => {
  it('ignores case, spacing and answer order', () => {
    expect(surveyDedupKey(' Which  DAY? ', ['sunday', 'Saturday '])).toBe(
      surveyDedupKey('which day?', ['Saturday', 'Sunday']),
    );
  });
  it('differs by question or answer set', () => {
    const k = surveyDedupKey('Q', ['a', 'b']);
    expect(surveyDedupKey('Q2', ['a', 'b'])).not.toBe(k);
    expect(surveyDedupKey('Q', ['a', 'c'])).not.toBe(k);
  });
});
