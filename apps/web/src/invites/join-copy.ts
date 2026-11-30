import type { Language } from '@gobbit/shared/i18n';

/** `{inviter}`, `{role}` and `{name}` mark where the screen puts names and the role label. */
const EN = {
  invitedAs: '{inviter} invited you as {role}.',
  aMember: 'a member',
  signedInAs: 'Signed in as {name}',
  join: 'Join',
  joinFailed: "Couldn't join. Try again.",
  alreadyIn: "You're already in",
  openDeck: 'Open the deck',
};

const HE: typeof EN = {
  invitedAs: '{inviter} הזמינו אתכם בתור {role}.',
  aMember: 'חברים',
  signedInAs: 'מחוברים בתור {name}',
  join: 'הצטרפות',
  joinFailed: 'לא הצלחנו להצטרף. נסו שוב.',
  alreadyIn: 'אתם כבר בפנים',
  openDeck: 'פתיחת החפיסה',
};

export const JOIN_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
