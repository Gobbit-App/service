import type { Language } from '@gobbit/shared/i18n';

// Unicode isolates keep a name from reordering the Hebrew around it
const iso = (name: string) => `\u2068${name}\u2069`;

const en = {
  title: 'Notifications',
  bellPending: (pending: number) => `Notifications, ${pending} pending`,
  bellOverdue: (pending: number, overdue: number) =>
    `Notifications, ${pending} pending, ${overdue} overdue`,
  waiting: 'Waiting on you',
  nothingWaiting: 'Nothing waiting on you',
  comingUp: 'Coming up',
  upcoming: 'Upcoming',
  loading: 'Loading notifications…',
  offline: "You're offline. Notifications need a connection the first time.",
  loadFailed: "Couldn't load your notifications.",
  stale: 'Showing the last known list',
  withDeck: (deck: string, line: string) => `${deck} · ${line}`,
  shows: (reveal: string, due: string) => `Shows ${reveal} · Due ${due}`,
};

const heWaiting = (n: number) =>
  n === 1 ? 'אחת ממתינה' : n === 2 ? 'שתיים ממתינות' : `${n} ממתינות`;
const heOverdue = (n: number) => (n === 1 ? 'אחת' : n === 2 ? 'שתיים' : `${n}`) + ' באיחור';

const he: typeof en = {
  title: 'התראות',
  bellPending: (pending) => `התראות, ${heWaiting(pending)}`,
  bellOverdue: (pending, overdue) => `התראות, ${heWaiting(pending)}, ${heOverdue(overdue)}`,
  waiting: 'ממתין לכם',
  nothingWaiting: 'שום דבר לא ממתין לכם',
  comingUp: 'אירועים קרובים',
  upcoming: 'בקרוב',
  loading: 'ההתראות בטעינה…',
  offline: 'אין חיבור לרשת. בפעם הראשונה צריך חיבור כדי לטעון את ההתראות.',
  loadFailed: 'לא הצלחנו לטעון את ההתראות שלכם.',
  stale: 'מוצגת הרשימה האחרונה שנשמרה',
  withDeck: (deck, line) => `${iso(deck)} · ${line}`,
  shows: (reveal, due) => `יוצג בתאריך ${reveal} · לביצוע עד ${due}`,
};

export type NotificationsCopy = typeof en;

export const NOTIFICATIONS_COPY: Record<Language, NotificationsCopy> = { en, he };
