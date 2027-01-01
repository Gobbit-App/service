import { describe, it, expect } from 'vitest';
import { MEMBER_NAME } from '@gobbit/shared';
import { ROLE_COPY } from '@gobbit/shared/authz';
import {
  escapeHtml,
  signInEmail,
  setPasswordEmail,
  inviteEmail,
  deckOwnerEmail,
  deckWaitingEmail,
  accountClosedEmail,
  waitlistConfirmEmail,
  waitlistExistingUserEmail,
  waitlistInviteEmail,
  secondStepChangeEmail,
} from './templates';

describe('deckOwnerEmail (060)', () => {
  const link = 'https://app.example.test/d/drafts?a=1&b=<y>';

  it('names the deck, who handed it over and the link', () => {
    const mail = deckOwnerEmail({ link, deckName: 'Drafts <x>', handedBy: 'Dana' });
    expect(mail.subject).toBe('You now own Drafts <x> on Gobbit');
    expect(mail.text).toContain('"Drafts <x>"');
    expect(mail.text).toContain('Dana handed it over to you.');
    expect(mail.text).toContain(link);
    expect(mail.html).toContain('<strong>Drafts &lt;x&gt;</strong>');
    expect(mail.html).toContain('a=1&amp;b=&lt;y&gt;');
  });

  it('omits the hand-over line without a person', () => {
    expect(deckOwnerEmail({ link, deckName: 'Drafts' }).text).not.toContain('handed');
  });

  it('is Hebrew with lang and dir for a Hebrew deck', () => {
    const mail = deckOwnerEmail({ link, deckName: 'Drafts', handedBy: 'Dana', language: 'he' });
    expect(mail.subject).toMatch(/[\u{590}-\u{5FF}]/u);
    expect(mail.html.startsWith('<div lang="he" dir="rtl">')).toBe(true);
  });
});

describe('deckWaitingEmail (060)', () => {
  it('names the deck, the member count and the admin link, escaped', () => {
    const mail = deckWaitingEmail({
      link: 'https://a.test/admin/decks?a=1&b=2',
      deckName: 'D <x>',
      members: 3,
    });
    expect(mail.subject).toBe('A deck needs an owner: D <x>');
    expect(mail.text).toContain('3 members are waiting');
    expect(mail.text).toContain('https://a.test/admin/decks');
    expect(mail.html).toContain('<strong>D &lt;x&gt;</strong>');
    expect(mail.html).toContain('a=1&amp;b=2');
    expect(deckWaitingEmail({ link: 'l', deckName: 'D', members: 1 }).text).toContain(
      '1 member is',
    );
  });
});

describe('accountClosedEmail (060)', () => {
  const link = 'https://app.example.test/account/reopen?t=a&b=<y>';
  const base = { link, eraseDate: '16 December 2026', handedOver: 0, waiting: 0, removed: 0 };

  it('has the erase date, the reopen link and only the deck lines that apply', () => {
    const mail = accountClosedEmail({ ...base, handedOver: 2, removed: 1 });
    expect(mail.subject).toBe('Your Gobbit account is closed');
    expect(mail.text).toContain('2 decks were handed over');
    expect(mail.text).toContain('1 deck was taken offline');
    expect(mail.text).not.toContain('waiting');
    expect(mail.text).toContain('erased on 16 December 2026');
    expect(mail.text).toContain(link);
    expect(mail.html).toContain('t=a&amp;b=&lt;y&gt;');
    expect(mail.html).toContain('Reopen my account');
  });

  it('says a single waiting deck in the singular', () => {
    expect(accountClosedEmail({ ...base, waiting: 1 }).text).toContain('1 deck is waiting');
  });
});

describe('waitlistInviteEmail (032)', () => {
  const link = 'https://api.example.test/auth/callback?token=abc&x=<y>';

  it('says you are in, with the link, its lifetime and the sign-in fallback', () => {
    const mail = waitlistInviteEmail({ link, ttlDays: 5 });
    expect(mail.subject).toBe("You're in — welcome to Gobbit");
    expect(mail.text).toContain(link);
    expect(mail.text).toContain('expires in 5 days');
    expect(mail.text).toContain('sign-in screen');
    expect(mail.text.trimEnd().endsWith('Gobbit')).toBe(true);
  });

  it('escapes the link in html', () => {
    const mail = waitlistInviteEmail({ link, ttlDays: 7 });
    expect(mail.html).toContain('token=abc&amp;x=&lt;y&gt;');
    expect(mail.html).not.toContain('<y>');
  });
});

describe('waitlistConfirmEmail (D218)', () => {
  const link = 'https://api.example.test/waitlist/confirm?token=abc&x=<y>';

  it('words the landing mail as keeping a place on the waitlist', () => {
    const mail = waitlistConfirmEmail({ link, ttlDays: 7, source: 'landing' });
    expect(mail.subject).toBe('Confirm your place on the Gobbit waitlist');
    expect(mail.text).toContain('keep your place on the waitlist');
  });

  it("words the sign-in mail as 'not on Gobbit yet'", () => {
    const mail = waitlistConfirmEmail({ link, ttlDays: 7, source: 'sign_in' });
    expect(mail.subject).toBe('Join the Gobbit waitlist');
    expect(mail.text).toContain("you're not on Gobbit yet");
  });

  it('carries the link and the TTL, escaped in HTML', () => {
    const mail = waitlistConfirmEmail({ link, ttlDays: 7, source: 'landing' });
    expect(mail.text).toContain(link);
    expect(mail.text).toContain('7 days');
    expect(mail.html).toContain('7 days');
    expect(mail.html).toContain('&lt;y&gt;');
    expect(mail.html).not.toContain('<y>');
  });
});

describe('waitlistExistingUserEmail (D218)', () => {
  it('links the sign-in page', () => {
    const mail = waitlistExistingUserEmail({ signInUrl: 'https://app.example.test/sign-in' });
    expect(mail.text).toContain('https://app.example.test/sign-in');
    expect(mail.html).toContain('href="https://app.example.test/sign-in"');
    expect(mail.text).toContain('already have a Gobbit account');
  });
});

describe('escapeHtml', () => {
  it('escapes & to &amp;', () => {
    expect(escapeHtml('&')).toBe('&amp;');
  });

  it('escapes < to &lt;', () => {
    expect(escapeHtml('<')).toBe('&lt;');
  });

  it('escapes > to &gt;', () => {
    expect(escapeHtml('>')).toBe('&gt;');
  });

  it('escapes " to &quot;', () => {
    expect(escapeHtml('"')).toBe('&quot;');
  });

  it("escapes ' to &#39;", () => {
    expect(escapeHtml("'")).toBe('&#39;');
  });
});

describe('signInEmail', () => {
  it('includes link verbatim in text', () => {
    const link = 'https://example.com/signin?token=abc123';
    const result = signInEmail({ link, email: 'a@example.test', ttlMinutes: 15 });
    expect(result.text).toContain(link);
  });

  it('includes escaped link in html', () => {
    const link = 'https://example.com/?q=<test>';
    const result = signInEmail({ link, email: 'a@example.test', ttlMinutes: 15 });
    expect(result.html).toContain('&lt;test&gt;');
    expect(result.html).not.toContain('<test>');
  });

  it('includes ttl minutes in text and html', () => {
    const result = signInEmail({
      link: 'https://example.com',
      email: 'a@example.test',
      ttlMinutes: 15,
    });
    expect(result.text).toContain('15');
    expect(result.html).toContain('15');
  });
});

describe('signInEmail content', () => {
  it('names the requesting address, escaped in html', () => {
    const result = signInEmail({
      link: 'https://x.test',
      email: '<b>@example.test',
      ttlMinutes: 15,
    });
    expect(result.text).toContain('<b>@example.test');
    expect(result.html).toContain('&lt;b&gt;@example.test');
    expect(result.html).not.toContain('<b>@');
  });

  it('says the link works once', () => {
    const result = signInEmail({ link: 'https://x.test', email: 'a@example.test', ttlMinutes: 15 });
    expect(result.text).toMatch(/works once/);
  });
});

describe('inviteEmail', () => {
  it('uses the floor copy when the inviter name is the member placeholder', () => {
    const base = { link: 'https://x.test/i', deckName: 'My Deck', role: 'editor', ttlDays: 7 };
    const floor = inviteEmail({ ...base, inviterName: MEMBER_NAME });
    expect(floor.subject).toBe('A Gobbit member invited you to My Deck on Gobbit');
    expect(floor.text).toContain('A Gobbit member invited you to the deck');
    expect(floor.html).toContain('A Gobbit member</strong> invited you');
    expect(inviteEmail({ ...base, inviterName: 'Alice' }).subject).toBe(
      'Alice invited you to My Deck on Gobbit',
    );
  });

  it('includes link verbatim in text', () => {
    const link = 'https://example.com/invite?token=xyz';
    const result = inviteEmail({
      link,
      deckName: 'My Deck',
      inviterName: 'Alice',
      role: 'editor',
      ttlDays: 7,
    });
    expect(result.text).toContain(link);
  });

  it('includes escaped link in html', () => {
    const link = 'https://example.com/?q=<test>';
    const result = inviteEmail({
      link,
      deckName: 'My Deck',
      inviterName: 'Alice',
      role: 'editor',
      ttlDays: 7,
    });
    expect(result.html).toContain('&lt;test&gt;');
    expect(result.html).not.toContain('<test>');
  });

  it('includes ttl days in text and html', () => {
    const result = inviteEmail({
      link: 'https://example.com',
      deckName: 'My Deck',
      inviterName: 'Alice',
      role: 'editor',
      ttlDays: 7,
    });
    expect(result.text).toContain('7');
    expect(result.html).toContain('7');
  });

  it('names the role in text and html', () => {
    const result = inviteEmail({
      link: 'https://example.com',
      deckName: 'My Deck',
      inviterName: 'Alice',
      role: 'editor',
      ttlDays: 7,
    });
    expect(result.text).toContain('editor');
    expect(result.html).toContain('editor');
  });

  it('escapes script tag in deckName for html but not text', () => {
    const result = inviteEmail({
      link: 'https://example.com',
      deckName: '<script>alert(1)</script>',
      inviterName: 'Alice',
      role: 'editor',
      ttlDays: 7,
    });
    expect(result.html).not.toContain('<script>');
    expect(result.html).toContain('&lt;script&gt;');
    expect(result.text).toContain('<script>alert(1)</script>');
  });

  it('escapes script tag in inviterName for html but not text', () => {
    const result = inviteEmail({
      link: 'https://example.com',
      deckName: 'My Deck',
      inviterName: '<script>alert(1)</script>',
      role: 'editor',
      ttlDays: 7,
    });
    expect(result.html).not.toContain('<script>');
    expect(result.html).toContain('&lt;script&gt;');
    expect(result.text).toContain('<script>alert(1)</script>');
  });
});

const HEBREW = /[\u{590}-\u{5FF}]/u;
const ROOT = /^<div(?=[^>]*lang="he")(?=[^>]*dir="rtl")/;

describe('Hebrew mails (054, D497)', () => {
  const link = 'https://x.test/a?t=1&u=<y>';

  it('sign-in mail: Hebrew, address and link kept, lang/dir on the HTML root', () => {
    const mail = signInEmail({ link, email: 'a@example.test', ttlMinutes: 15, language: 'he' });
    expect(mail.subject).toMatch(HEBREW);
    expect(mail.text).toMatch(HEBREW);
    expect(mail.text).toContain('a@example.test');
    expect(mail.text).toContain(link);
    expect(mail.text).toContain('15');
    expect(mail.html).toMatch(ROOT);
    expect(mail.html.trimEnd().endsWith('</div>')).toBe(true);
    expect(mail.html).toContain('&lt;y&gt;');
    expect(mail.html).not.toContain('<y>');
  });

  it('invite mail: Hebrew with the Hebrew role label, names escaped, lang/dir on the HTML root', () => {
    const mail = inviteEmail({
      link,
      deckName: '<b>x</b>',
      inviterName: 'Alice',
      role: 'editor',
      ttlDays: 7,
      language: 'he',
    });
    const label = ROLE_COPY.he.labels.editor.label;
    expect(mail.subject).toMatch(HEBREW);
    expect(mail.text).toMatch(HEBREW);
    expect(mail.text).toContain(label);
    expect(mail.html).toContain(label);
    expect(mail.text).not.toContain('editor');
    expect(mail.html).not.toContain('editor');
    expect(mail.text).toContain(link);
    expect(mail.html).toMatch(ROOT);
    expect(mail.html).not.toContain('<b>');
    expect(mail.html).toContain('&lt;b&gt;');
  });

  it('English (explicit or omitted) is exactly today, with the raw role word and no wrapper', () => {
    const si = { link: 'https://x.test', email: 'a@example.test', ttlMinutes: 15 };
    expect(signInEmail({ ...si, language: 'en' })).toEqual(signInEmail(si));
    expect(signInEmail(si)).toEqual({
      subject: 'Your Gobbit sign-in link',
      text: "Someone (hopefully you) asked to sign in to Gobbit as a@example.test.\n\nhttps://x.test\n\nThe link works once and expires in 15 minutes. If you didn't request this, you can ignore it.",
      html: '<p>Someone (hopefully you) asked to sign in to Gobbit as a@example.test.</p>\n<p><a href="https://x.test">https://x.test</a></p>\n<p>The link works once and expires in 15 minutes. If you didn&#39;t request this, you can ignore it.</p>',
    });
    const inv = {
      link: 'https://x.test/i',
      deckName: 'D',
      inviterName: 'Alice',
      role: 'editor',
      ttlDays: 7,
    };
    expect(inviteEmail({ ...inv, language: 'en' })).toEqual(inviteEmail(inv));
    expect(inviteEmail(inv).text).toContain('with the role "editor"');
    expect(inviteEmail(inv).html.startsWith('<p>')).toBe(true);
  });
});

describe('setPasswordEmail (065, D648)', () => {
  const p = {
    appUrl: 'https://app.example.test',
    token: 'tok_-1',
    email: 'a+b&c@example.test',
    ttlMinutes: 15,
  };
  const link = 'https://app.example.test/set-password#t=tok_-1&email=a%2Bb%26c%40example.test';

  it.each(['en', 'he'] as const)(
    'carries address and token only in the fragment (%s)',
    (language) => {
      const mail = setPasswordEmail({ ...p, language });
      expect(mail.text).toContain(link);
      expect(mail.html).toContain(`href="${escapeHtml(link)}"`);
      expect(mail.text.match(/https:\/\/\S+/g)).toEqual([link]);
      expect(mail.text).toContain('15');
    },
  );

  it('is Hebrew with lang and dir for a Hebrew deck', () => {
    const mail = setPasswordEmail({ ...p, language: 'he' });
    expect(mail.subject).toMatch(/[\u{590}-\u{5FF}]/u);
    expect(mail.html.startsWith('<div lang="he" dir="rtl">')).toBe(true);
  });
});

describe('secondStepChangeEmail', () => {
  it('says that older share tokens stop publishing, for the first method only (FR-023)', () => {
    const line = /made before this no longer publish directly/;
    expect(secondStepChangeEmail({ change: 'app_added', first: true }).text).toMatch(line);
    expect(secondStepChangeEmail({ change: 'app_added' }).text).not.toMatch(line);
  });

  it('says how many recovery codes are left after one was used', () => {
    const left = (codesLeft: number) =>
      secondStepChangeEmail({ change: 'recovery_used', codesLeft }).text;
    expect(left(9)).toContain('You have 9 recovery codes left.');
    expect(left(1)).toContain('You have 1 recovery code left.');
    expect(left(0)).toContain('You have 0 recovery codes left.');
  });
});
