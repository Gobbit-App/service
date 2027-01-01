import type { Language } from '@gobbit/shared/i18n';

export const GENERIC_SAVE_ERROR = "Couldn't save the card.";

/** D131/D132: copy for the lifecycle problem types the API returns. */
export const LIFECYCLE_PROBLEM_COPY: Readonly<Record<string, string>> = {
  '/problems/use-restore': 'Archived cards come back with Restore.',
  '/problems/invalid-transition': "Proposals can't be archived or restored; review them instead.",
  '/problems/undo-expired':
    'This card was deleted more than 30 days ago and can no longer be brought back.',
  '/problems/item-needs-category':
    "This card's categories are gone. Add a category before bringing it back.",
};

/** D524: copy for the survey-response problem types. */
export const SURVEY_PROBLEM_COPY: Readonly<Record<string, string>> = {
  '/problems/survey-not-published': "This survey isn't open for answers.",
  '/problems/survey-closed': 'This survey has closed.',
  '/problems/survey-already-answered': 'You already answered this survey.',
  '/problems/survey-username-required': 'Set a username in your profile to answer a named survey.',
  '/problems/survey-invalid-response': 'Check your answer and try again.',
};

/** D529: why a survey can't be published or merged yet. */
export const SURVEY_PUBLISH_COPY: Readonly<Record<string, string>> = {
  '/problems/survey-deadline-required': 'Set a deadline, or choose No deadline, before publishing.',
  '/problems/survey-deadline-past': 'The deadline has already passed. Pick a later one.',
  '/problems/survey-merge': "A survey can't be merged with another card. Publish it as new.",
};

export type ProblemCopy = {
  generic: string;
  connection: string;
  forbidden: string;
  notFound: string;
  /** 072: the action needs a second step the person has not set up. */
  notSetUp: string;
  types: Record<string, string>;
};

/** D592: the web words every problem in the frame language; server text shows only in English. */
export const PROBLEM_COPY: Record<Language, ProblemCopy> = {
  en: {
    generic: GENERIC_SAVE_ERROR,
    connection: 'Check your connection and try again.',
    forbidden: "You don't have permission to do that.",
    notFound: 'This card is no longer available.',
    notSetUp: 'Set up a second step to do this.',
    types: { ...LIFECYCLE_PROBLEM_COPY, ...SURVEY_PROBLEM_COPY, ...SURVEY_PUBLISH_COPY },
  },
  he: {
    generic: 'לא הצלחנו לשמור את הכרטיס.',
    connection: 'כדאי לבדוק את החיבור ולנסות שוב.',
    forbidden: 'אין לכם הרשאה לבצע את הפעולה הזאת.',
    notFound: 'הכרטיס הזה כבר לא זמין.',
    notSetUp: 'כדי לעשות את זה צריך להגדיר שלב שני.',
    types: {
      '/problems/use-restore': 'כרטיסים בארכיון חוזרים דרך "שחזור".',
      '/problems/invalid-transition':
        'אי אפשר להעביר הצעות לארכיון או לשחזר אותן. אפשר לסקור אותן במקום.',
      '/problems/undo-expired': 'הכרטיס הזה נמחק לפני יותר מ-30 יום ואי אפשר להחזיר אותו.',
      '/problems/item-needs-category':
        'הקטגוריות של הכרטיס הזה נמחקו. יש להוסיף קטגוריה לפני ההחזרה.',
      '/problems/survey-not-published': 'הסקר הזה לא פתוח למענה.',
      '/problems/survey-closed': 'הסקר הזה נסגר.',
      '/problems/survey-already-answered': 'כבר ענו על הסקר הזה.',
      '/problems/survey-username-required': 'כדי לענות על סקר בשם, יש להגדיר שם משתמש בפרופיל.',
      '/problems/survey-invalid-response': 'כדאי לבדוק את התשובה ולנסות שוב.',
      '/problems/survey-deadline-required':
        'לפני הפרסום יש להגדיר מועד אחרון או לבחור "ללא מועד אחרון".',
      '/problems/survey-deadline-past': 'המועד האחרון כבר עבר. יש לבחור מועד מאוחר יותר.',
      '/problems/survey-merge': 'אי אפשר למזג סקר עם כרטיס אחר. יש לפרסם אותו ככרטיס חדש.',
    },
  },
};
