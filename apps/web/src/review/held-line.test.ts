import { describe, expect, it } from 'vitest';
import { autoPublishOutcomes } from '@gobbit/shared/ingest-constants';
import type { ReviewEntry } from '@gobbit/shared';
import { heldLine } from './held-line';

type ReviewJob = NonNullable<ReviewEntry['job']>;
const job = (autoPublish: ReviewJob['autoPublish']) => ({ autoPublish }) as ReviewJob;

describe('heldLine (D193)', () => {
  it.each(autoPublishOutcomes.filter((o) => o !== 'published'))('explains %s', (outcome) => {
    expect(heldLine(job(outcome))).toMatch(/^Not published directly: \S/);
  });

  it('says nothing without a held outcome', () => {
    expect(heldLine(job(null))).toBeNull();
    expect(heldLine(job('published'))).toBeNull();
    expect(heldLine(null)).toBeNull();
  });

  it('names the category case', () => {
    expect(heldLine(job('held_needs_category'))).toBe(
      'Not published directly: it needs a category',
    );
  });

  it('asks for a deadline for a held survey', () => {
    expect(heldLine(job('held_survey'))).toBe('Not published directly: set a deadline first');
  });

  it('names both causes of a held second step', () => {
    expect(heldLine(job('held_second_step'))).toBe(
      "Not published directly: publishing directly needs the sharer's second step, and a Shortcut or mail address made after it",
    );
  });
});
