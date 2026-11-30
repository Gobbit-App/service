import { describe, expect, it } from 'vitest';
import { SHARE_COPY } from './share-copy';

const hebrew = /\p{Script=Hebrew}/u;

describe('share copy', () => {
  it('has Hebrew in every string, including function results', () => {
    const he = SHARE_COPY.he;
    const all = [
      he.joinTitle({ deck: 'Family' }),
      he.invitedAs({ inviter: 'Dana', role: 'עורך' }),
      he.goneTitle,
      he.goneDescription,
      he.open,
    ];
    for (const s of all) expect(s).toMatch(hebrew);
    expect(all.join()).toContain('Family');
    expect(all.join()).toContain('Dana');
  });

  it('keeps English as today', () => {
    expect(SHARE_COPY.en.joinTitle({ deck: 'F' })).toBe('Join F on Gobbit');
    expect(SHARE_COPY.en.open).toBe('Open in Gobbit');
  });
});
