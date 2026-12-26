import type { Language } from '@gobbit/shared/i18n';

const en = {
  back: 'Back',
  deckActions: 'Deck actions',
  actions: 'Actions',
  menu: 'Menu',
  add: 'Add',
  newDeck: 'New deck',
  profile: 'Profile',
  settings: 'Settings',
  saved: 'Saved',
  upcoming: 'Upcoming',
  activity: 'Activity',
  waitlist: 'Waitlist',
  about: 'About',
  update: 'Update Gobbit',
  updateDetail: 'A new version is ready',
  newCard: 'New card',
  paste: 'Paste or share',
  import: 'Import',
  shares: 'Shares',
  notFound: 'Page not found',
  goHome: 'Go home',
};

export type AppCopy = typeof en;

export const APP_COPY: Record<Language, AppCopy> = {
  en,
  he: {
    back: 'חזרה',
    deckActions: 'פעולות הדק',
    actions: 'פעולות',
    menu: 'תפריט',
    add: 'הוספה',
    newDeck: 'דק חדש',
    profile: 'פרופיל',
    settings: 'הגדרות',
    saved: 'שמורים',
    upcoming: 'בקרוב',
    activity: 'פעילות',
    waitlist: 'רשימת המתנה',
    about: 'אודות',
    update: 'עדכון Gobbit',
    updateDetail: 'גרסה חדשה מוכנה',
    newCard: 'כרטיס חדש',
    paste: 'הדבקה או שיתוף',
    import: 'ייבוא',
    shares: 'שיתופים',
    notFound: 'הדף לא נמצא',
    goHome: 'לדף הבית',
  },
};
