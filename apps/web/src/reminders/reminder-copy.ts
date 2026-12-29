import type { Language } from '@gobbit/shared/i18n';

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

const en = {
  minutes: (n: number) => plural(n, 'minute'),
  hours: (n: number) => plural(n, 'hour'),
  days: (n: number) => plural(n, 'day'),
  dueIn: (duration: string, due: string) => `Due in ${duration} · ${due}`,
  overdue: (duration: string) => `Overdue by ${duration}`,
  showsOn: (reveal: string, due: string) => `Shows on ${reveal} · Due ${due}`,
  doneBy: (name: string) => `Done by ${name}`,
  dismissedBy: (name: string) => `Dismissed by ${name}`,
  withResolution: (line: string, resolution: string) => `${line} · ${resolution}`,
  you: 'you',
  someone: 'someone',
  // `{name}` is the card title, wrapped in <bdi> by the dialog
  title: 'Dismiss “{name}”',
  done: 'Done',
  whatHappened: 'What happened? (optional)',
  offline: 'Dismissing needs a connection.',
  doneOffReason: 'turn on Done first',
  markDone: 'Mark done',
  dismissOnly: 'Dismiss without marking done',
  markedDone: 'Reminder marked done',
  dismissed: 'Reminder dismissed',
  failed: "Couldn't dismiss the reminder.",
  // D294 problem types, worded for the dismiss dialog
  types: {
    '/problems/not-a-dismisser': "You can't dismiss this reminder.",
    '/problems/invalid-transition': 'Someone already dismissed this reminder.',
  } as Record<string, string>,
};

// stands for the viewer, so "by you" can be one Hebrew word
const HE_YOU = 'אתם';
const byHe = (name: string) => (name === HE_YOU ? 'על ידכם' : `על ידי \u2068${name}\u2069`);

const he: typeof en = {
  minutes: (n) => (n === 1 ? 'דקה' : n === 2 ? 'שתי דקות' : `${n} דקות`),
  hours: (n) => (n === 1 ? 'שעה' : n === 2 ? 'שעתיים' : `${n} שעות`),
  days: (n) => (n === 1 ? 'יום' : n === 2 ? 'יומיים' : `${n} ימים`),
  dueIn: (duration, due) => `לביצוע בעוד ${duration} · ${due}`,
  overdue: (duration) => `באיחור של ${duration}`,
  showsOn: (reveal, due) => `יוצג בתאריך ${reveal} · לביצוע עד ${due}`,
  doneBy: (name) => `בוצע ${byHe(name)}`,
  dismissedBy: (name) => `התעלמות ${byHe(name)}`,
  withResolution: (line, resolution) => `${line} · \u2068${resolution}\u2069`,
  you: HE_YOU,
  someone: 'מישהו',
  title: 'התעלמות מהתזכורת “{name}”',
  done: 'בוצע',
  whatHappened: 'מה קרה? (לא חובה)',
  offline: 'התעלמות דורשת חיבור לאינטרנט.',
  doneOffReason: 'הפעילו קודם את "בוצע"',
  markDone: 'סימון כבוצע',
  dismissOnly: 'התעלמות בלי לסמן כבוצע',
  markedDone: 'התזכורת סומנה כבוצעה',
  dismissed: 'התעלמתם מהתזכורת',
  failed: 'לא הצלחנו להתעלם מהתזכורת.',
  types: {
    '/problems/not-a-dismisser': 'אין לכם אפשרות להתעלם מהתזכורת הזו.',
    '/problems/invalid-transition': 'כבר התעלמו מהתזכורת הזו.',
  },
};

export type ReminderCopy = typeof en;

export const REMINDER_COPY: Record<Language, ReminderCopy> = { en, he };
