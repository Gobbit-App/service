import type { Language } from '@gobbit/shared/i18n';

const EN = {
  signIn: {
    subject: 'Your Gobbit sign-in link',
    intro: (p: { email: string }) =>
      `Someone (hopefully you) asked to sign in to Gobbit as ${p.email}.`,
    rules: (p: { ttlMinutes: number }) =>
      `The link works once and expires in ${p.ttlMinutes} minutes. If you didn't request this, you can ignore it.`,
  },
  setPassword: {
    subject: 'Set your Gobbit password',
    intro: (p: { email: string }) =>
      `Someone (hopefully you) asked to set a Gobbit password for ${p.email}.`,
  },
  invite: {
    floorInviter: 'A Gobbit member',
    subject: (p: { who: string; deck: string }) => `${p.who} invited you to ${p.deck} on Gobbit`,
    intro: (p: { who: string; deck: string; role: string }) =>
      `${p.who} invited you to the deck ${p.deck} on Gobbit with the role ${p.role}.`,
    accept: 'Click the link below to accept.',
    expires: (p: { ttlDays: number }) => `This link expires in ${p.ttlDays} days.`,
    acceptLink: 'Accept invitation',
  },
  deckOwner: {
    subject: (p: { deck: string }) => `You now own ${p.deck} on Gobbit`,
    intro: (p: { deck: string }) => `You are now an owner of the deck ${p.deck} on Gobbit.`,
    byWho: (p: { who: string }) => `${p.who} handed it over to you.`,
    openLink: 'Open the deck',
  },
};

// Names are passed in; the template decorates them (quotes in text, <strong> in HTML).
const HE: typeof EN = {
  signIn: {
    subject: 'קישור ההתחברות שלך ל-Gobbit',
    intro: (p) => `מישהו (כנראה את/ה) ביקש להתחבר ל-Gobbit עם הכתובת ${p.email}.`,
    rules: (p) =>
      `הקישור תקף לשימוש חד-פעמי ופג אחרי ${p.ttlMinutes} דקות. אם לא ביקשת אותו, אפשר להתעלם מהמייל.`,
  },
  setPassword: {
    subject: 'קביעת סיסמה ל-Gobbit',
    intro: (p) => `מישהו (כנראה את/ה) ביקש לקבוע סיסמת Gobbit לכתובת ${p.email}.`,
  },
  invite: {
    floorInviter: 'חבר/ה ב-Gobbit',
    subject: (p) => `${p.who} הזמין/ה אותך אל ${p.deck} ב-Gobbit`,
    intro: (p) => `${p.who} הזמין/ה אותך לדק ${p.deck} ב-Gobbit בתפקיד ${p.role}.`,
    accept: 'כדי להצטרף, לוחצים על הקישור שלמטה.',
    expires: (p) => `הקישור תקף למשך ${p.ttlDays} ימים.`,
    acceptLink: 'קבלת ההזמנה',
  },
  deckOwner: {
    subject: (p) => `הפכת לבעלים של ${p.deck} ב-Gobbit`,
    intro: (p) => `הפכת לבעלים של הדק ${p.deck} ב-Gobbit.`,
    byWho: (p) => `${p.who} העביר/ה אותו אליך.`,
    openLink: 'פתיחת הדק',
  },
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Deckless, so English only (060). Never a code or a key (FR-007).
export const SECOND_STEP_COPY = {
  app_added: {
    subject: 'An authenticator app was added to your Gobbit account',
    intro: 'An authenticator app was added to your Gobbit account as a second step at sign-in.',
  },
  app_removed: {
    subject: 'An authenticator app was removed from your Gobbit account',
    intro: 'The authenticator app was removed from your Gobbit account.',
  },
  passkey_added: {
    subject: 'A passkey was added to your Gobbit account',
    intro: 'A passkey was added to your Gobbit account as a second step at sign-in.',
  },
  passkey_removed: {
    subject: 'A passkey was removed from your Gobbit account',
    intro: 'A passkey was removed from your Gobbit account.',
  },
  codes_replaced: {
    subject: 'Your Gobbit recovery codes were replaced',
    intro: 'New recovery codes were made for your Gobbit account. The old ones no longer work.',
  },
  app_paused: {
    subject: 'Authenticator app codes are paused on your Gobbit account',
    intro:
      'Too many wrong codes were entered in a row at sign-in, so codes from your authenticator app are no longer accepted. Use a passkey or a recovery code; after that, app codes work again.',
  },
  recovery_used: {
    subject: 'A recovery code was used on your Gobbit account',
    intro: 'A recovery code was used to pass the second step at sign-in to your Gobbit account.',
  },
  reset: {
    subject: 'The second step on your Gobbit account was reset',
    intro:
      'A Gobbit administrator reset the second step on your account. Your authenticator app, passkeys and recovery codes were removed, you were signed out everywhere, and notifications to your devices were stopped.',
  },
  /** FR-024, the reset only. */
  resetTokens:
    'Your share tokens and email-in addresses are still there but no longer publish directly, even after you set up a second step again; what they send waits for review. Look them over in your settings and revoke any you do not recognise.',
  resetNotAsked: 'If you did not ask for this, sign in to Gobbit and check your settings.',
  codesLeft: (n: number) => `You have ${plural(n, 'recovery code', 'recovery codes')} left.`,
  /** FR-023, the first method only. */
  olderTokens:
    'Share tokens and email-in addresses made before this no longer publish directly; what they send waits for review. To publish directly again, make them again.',
  turnedOff: 'It was your last method, so signing in no longer asks for a second step.',
  notYou: 'If this was not you, sign in to Gobbit and check your settings.',
};

// Deckless, so English only (060).
export const ACCOUNT_CLOSED_COPY = {
  subject: 'Your Gobbit account is closed',
  intro: 'Your Gobbit account was closed, and you were signed out everywhere.',
  personal: 'Your personal deck and what only you could see are kept until the date below.',
  handedOver: (n: number) =>
    `${plural(n, 'deck was', 'decks were')} handed over to a new owner, and ${n === 1 ? 'stays' : 'stay'} with them.`,
  waiting: (n: number) =>
    `${plural(n, 'deck is', 'decks are')} waiting for a Gobbit admin to choose an owner.`,
  removed: (n: number) =>
    `${plural(n, 'deck was', 'decks were')} taken offline and will be deleted on the date below.`,
  erase: (date: string) =>
    `Everything that identifies you will be erased on ${date}. Until then you can undo this.`,
  reopenLink: 'Reopen my account',
};

// Deckless, so English only (060).
export const DECK_WAITING_COPY = {
  subject: (p: { deck: string }) => `A deck needs an owner: ${p.deck}`,
  intro: (p: { deck: string; members: number }) =>
    `The deck ${p.deck} has no owner, and ${plural(p.members, 'member is', 'members are')} waiting for one.`,
  openLink: 'Choose an owner',
};

export const MAIL_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
