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
