import type { Language } from '@gobbit/shared/i18n';

const en = {
  offline: "You're offline — showing cards stored on this device.",
  somethingWrong: 'Something went wrong',
  tryAgain: 'Try again',
  updateReady: 'New version ready',
  reload: 'Reload',
  later: 'Later',
  loading: 'Loading…',
  moreActions: 'More actions',
  removeFromFavorites: 'Remove from favorites',
  addToFavorites: 'Add to favorites',
  favorite: 'Favorite',
  share: 'Share',
  linkCopied: 'Link copied',
  shareFailed: "Couldn't share this card",
  offlineReason: 'needs a connection',
  communal: 'Communal',
  member: 'Member',
  addedBy: (name: string) => `Added by ${name}`,
  characters: (used: number, max: number) => `${used} / ${max} characters`,
  bytes: (used: number, max: number) => `${used} / ${max} bytes`,
};

export type UiCopy = typeof en;

export const UI_COPY: Record<Language, UiCopy> = {
  en,
  he: {
    offline: 'אתם במצב לא מקוון, מוצגים הכרטיסים המאוחסנים במכשיר הזה.',
    somethingWrong: 'משהו השתבש',
    tryAgain: 'נסו שוב',
    updateReady: 'גרסה חדשה מוכנה',
    reload: 'טעינה מחדש',
    later: 'אחר כך',
    loading: 'בטעינה…',
    moreActions: 'פעולות נוספות',
    removeFromFavorites: 'הסרה מהמועדפים',
    addToFavorites: 'הוספה למועדפים',
    favorite: 'במועדפים',
    share: 'שיתוף',
    linkCopied: 'הקישור הועתק',
    shareFailed: 'לא הצלחנו לשתף את הכרטיס',
    offlineReason: 'נדרש חיבור לאינטרנט',
    communal: 'קהילתי',
    member: 'חבר/ה',
    addedBy: (name) => `נוסף על ידי \u2068${name}\u2069`,
    characters: (used, max) => `${used} מתוך ${max} תווים`,
    bytes: (used, max) => `${used} מתוך ${max} בתים`,
  },
};
