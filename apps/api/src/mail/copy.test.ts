import { describe, it, expect } from 'vitest';
import { LANGUAGES } from '@gobbit/shared/i18n';
import { MAIL_COPY } from './copy';

const HEBREW = /[\u{590}-\u{5FF}]/u;

describe('mail copy', () => {
  it('has both languages', () => {
    expect(Object.keys(MAIL_COPY).sort()).toEqual([...LANGUAGES].sort());
  });

  it('Hebrew strings are non-empty and contain a Hebrew letter', () => {
    const he = MAIL_COPY.he;
    const strings = [
      he.signIn.subject,
      he.signIn.intro({ email: 'a@example.test' }),
      he.signIn.rules({ ttlMinutes: 15 }),
      he.invite.floorInviter,
      he.invite.subject({ who: 'Alice', deck: 'Deck' }),
      he.invite.intro({ who: 'Alice', deck: 'Deck', role: 'עורך' }),
      he.invite.accept,
      he.invite.expires({ ttlDays: 7 }),
      he.invite.acceptLink,
      he.deckOwner.subject({ deck: 'Deck' }),
      he.deckOwner.intro({ deck: 'Deck' }),
      he.deckOwner.byWho({ who: 'Alice' }),
      he.deckOwner.openLink,
    ];
    for (const s of strings) {
      expect(s.length).toBeGreaterThan(0);
      expect(s).toMatch(HEBREW);
    }
  });
});
