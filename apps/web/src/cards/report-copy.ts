import type { Language } from '@gobbit/shared/i18n';
import type { ReportReason } from '@gobbit/shared/reports';

export interface ReportCopy {
  /** The menu action and the sheet's heading. */
  title: string;
  reasonLegend: string;
  reasons: Record<ReportReason, string>;
  noteOptional: string;
  noteRequired: string;
  noteTooLong: (max: number) => string;
  privacy: string;
  alreadyReported: string;
  send: string;
  update: string;
  withdraw: string;
  cancel: string;
  loading: string;
  chooseReason: string;
  addNote: string;
  offline: string;
  sent: string;
  updated: string;
  withdrawn: string;
  limit: (hours: number) => string;
  gone: string;
  failed: string;
  loadFailed: string;
  /** The reporter's notice on /notifications; the heading is screen chrome, shown in English. */
  fixedHeading: string;
  fixedNotice: string;
}

const en: ReportCopy = {
  title: 'Report a problem',
  reasonLegend: "What's wrong?",
  reasons: {
    wrong: 'Wrong or outdated',
    broken_link: 'Broken link',
    inappropriate: 'Inappropriate',
    other: 'Other',
  },
  noteOptional: 'Note (optional)',
  noteRequired: 'Note (required)',
  noteTooLong: (max) => `Keep the note to ${max} characters.`,
  privacy: "Only the deck's curators see your report.",
  alreadyReported: 'You have already reported this card.',
  send: 'Send',
  update: 'Update',
  withdraw: 'Withdraw',
  cancel: 'Cancel',
  loading: 'Loading…',
  chooseReason: 'choose a reason',
  addNote: 'add a note first',
  offline: 'Reporting needs a connection.',
  sent: "Report sent. Only the deck's curators see it.",
  updated: "Report updated. Only the deck's curators see it.",
  withdrawn: 'Report withdrawn.',
  limit: (hours) =>
    hours <= 1
      ? "You've reached the daily report limit. You can report again within an hour."
      : `You've reached the daily report limit. You can report again in about ${hours} hours.`,
  gone: 'This card or report is no longer available.',
  failed: "Couldn't save your report. Check your connection and try again.",
  loadFailed: "Couldn't load your report. Check your connection and try again.",
  fixedHeading: 'Your reports',
  fixedNotice: 'Your report was fixed',
};

const he: ReportCopy = {
  title: 'דיווח על בעיה',
  reasonLegend: 'מה הבעיה?',
  reasons: {
    wrong: 'שגוי או לא עדכני',
    broken_link: 'קישור שבור',
    inappropriate: 'תוכן לא הולם',
    other: 'אחר',
  },
  noteOptional: 'הערה (לא חובה)',
  noteRequired: 'הערה (חובה)',
  noteTooLong: (max) => `ההערה יכולה להכיל עד ${max} תווים.`,
  privacy: 'רק בעלי החפיסה ומנהלי התוכן רואים את הדיווח.',
  alreadyReported: 'כבר דיווחת על הכרטיס הזה.',
  send: 'שליחה',
  update: 'עדכון',
  withdraw: 'הסרת הדיווח',
  cancel: 'ביטול',
  loading: 'בטעינה…',
  chooseReason: 'יש לבחור סיבה',
  addNote: 'יש להוסיף הערה',
  offline: 'לדיווח נדרש חיבור לאינטרנט.',
  sent: 'הדיווח נשלח. רק בעלי החפיסה ומנהלי התוכן רואים אותו.',
  updated: 'הדיווח עודכן. רק בעלי החפיסה ומנהלי התוכן רואים אותו.',
  withdrawn: 'הדיווח הוסר.',
  limit: (hours) =>
    hours <= 1
      ? 'הגעת למגבלת הדיווחים היומית. אפשר לדווח שוב תוך שעה.'
      : `הגעת למגבלת הדיווחים היומית. אפשר לדווח שוב בעוד ${hours === 2 ? 'שעתיים' : `${hours} שעות`} בערך.`,
  gone: 'הכרטיס או הדיווח כבר לא זמינים.',
  failed: 'לא הצלחנו לשמור את הדיווח. כדאי לבדוק את החיבור ולנסות שוב.',
  loadFailed: 'לא הצלחנו לטעון את הדיווח. כדאי לבדוק את החיבור ולנסות שוב.',
  fixedHeading: 'הדיווחים שלך',
  fixedNotice: 'הדיווח שלך טופל',
};

export const REPORT_COPY: Record<Language, ReportCopy> = { en, he };
