import type { Language } from '@gobbit/shared/i18n';

// Names (deck, category, person) and "Gobbit" are passed in; renderers wrap them in <bdi>.
const EN = {
  page: {
    publicViewNote: "You're viewing the public page. Members see more in the app.",
    openInApp: (p: { site: string }) => `Open in ${p.site}`,
    searchLabel: (p: { deck: string }) => `Search ${p.deck}`,
    searchPlaceholder: 'Search',
    searchButton: 'Search',
    searchHeading: 'Search',
    searchTitle: (p: { deck: string }) => `Search · ${p.deck}`,
    searchDescription: (p: { deck: string }) => `Search ${p.deck}`,
    categories: 'Categories',
    noCards: 'No cards yet.',
    noMatches: 'No public cards match.',
    textMatchesOnly: 'Text matches only.',
    older: 'Older',
    categoryDescription: (p: { category: string; deck: string }) => `${p.category} in ${p.deck}`,
    notFoundTitle: 'Not found',
    notFoundMessage: "This page doesn't exist or isn't public.",
    badRequestTitle: 'Bad request',
    badRequestMessage: "That link isn't valid. Go back to the first page.",
  },
  item: {
    fileUnavailable: 'File unavailable',
    downloadVideo: 'Download the video',
    downloadAudio: 'Download the audio',
    videoCaption: (p: { duration: string }) => `Video · ${p.duration}`,
    audioCaption: (p: { duration: string }) => `Audio · ${p.duration}`,
    openPdf: 'Open the PDF',
    pages: (p: { count: number }) => (p.count === 1 ? '1 page' : `${p.count} pages`),
    calcNote: 'Open the card in the app to change the values.',
  },
  event: {
    everyYear: 'every year',
  },
  survey: {
    open: 'Open',
    openUntil: (p: { when: string }) => `Open · closes ${p.when}`,
    closed: 'Closed',
    answered: (p: { count: number }) =>
      p.count === 1 ? '1 person answered' : `${p.count} people answered`,
    join: 'Join the deck to take part',
  },
};

const HE: typeof EN = {
  page: {
    publicViewNote: 'זה הדף הציבורי. חברים רואים יותר באפליקציה.',
    openInApp: (p) => `פתיחה ב-${p.site}`,
    searchLabel: (p) => `חיפוש ב${p.deck}`,
    searchPlaceholder: 'חיפוש',
    searchButton: 'חיפוש',
    searchHeading: 'חיפוש',
    searchTitle: (p) => `חיפוש · ${p.deck}`,
    searchDescription: (p) => `חיפוש ב${p.deck}`,
    categories: 'קטגוריות',
    noCards: 'עדיין אין כרטיסים.',
    noMatches: 'אין כרטיסים ציבוריים שמתאימים.',
    textMatchesOnly: 'התאמות טקסט בלבד.',
    older: 'ישנים יותר',
    categoryDescription: (p) => `${p.category} ב${p.deck}`,
    notFoundTitle: 'לא נמצא',
    notFoundMessage: 'הדף הזה לא קיים או לא ציבורי.',
    badRequestTitle: 'בקשה לא תקינה',
    badRequestMessage: 'הקישור הזה לא תקין. אפשר לחזור לדף הראשון.',
  },
  item: {
    fileUnavailable: 'הקובץ לא זמין',
    downloadVideo: 'הורדת הסרטון',
    downloadAudio: 'הורדת ההקלטה',
    videoCaption: (p) => `סרטון · ${p.duration}`,
    audioCaption: (p) => `שמע · ${p.duration}`,
    openPdf: 'פתיחת ה-PDF',
    pages: (p) => (p.count === 1 ? 'עמוד אחד' : `${p.count} עמודים`),
    calcNote: 'כדי לשנות את הערכים, פותחים את הכרטיס באפליקציה.',
  },
  event: {
    everyYear: 'כל שנה',
  },
  survey: {
    open: 'פתוח',
    openUntil: (p) => `פתוח · נסגר ב-${p.when}`,
    closed: 'סגור',
    answered: (p) => (p.count === 1 ? 'אדם אחד ענה' : `${p.count} אנשים ענו`),
    join: 'מצטרפים לחבילה כדי להשתתף',
  },
};

export const PAGE_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
