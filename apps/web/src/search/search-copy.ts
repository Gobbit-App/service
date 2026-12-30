import type { Language } from '@gobbit/shared/i18n';

const en = {
  search: 'Search',
  ask: 'Ask',
  searchMode: 'Search mode',
  recentSearches: 'Recent searches',
  searchThisDeck: 'Search this deck',
  typeHint: 'Type a word, a name or a number.',
  needsConnection: 'Search needs a connection',
  offlineHint: "Recent searches are below; results appear when you're back online.",
  searching: 'Searching…',
  searchFailed: 'Something went wrong searching.',
  noMatch: (q: string) => `No cards match “${q}”`,
  noMatchHint: 'Try fewer or different words.',
  tagText: 'text',
  tagMeaning: 'meaning',
  matchedWords: 'Matched the words',
  matchedMeaning: 'Matched the meaning',
};

const he: typeof en = {
  search: 'חיפוש',
  ask: 'שאלה',
  searchMode: 'מצב חיפוש',
  recentSearches: 'חיפושים אחרונים',
  searchThisDeck: 'חיפוש בדק הזה',
  typeHint: 'הקלידו מילה, שם או מספר.',
  needsConnection: 'החיפוש דורש חיבור לאינטרנט',
  offlineHint: 'החיפושים האחרונים מופיעים למטה. התוצאות יופיעו כשהחיבור יחזור.',
  searching: 'בחיפוש…',
  searchFailed: 'משהו השתבש בחיפוש.',
  noMatch: (q) => `אין כרטיסים שמתאימים ל"\u2068${q}\u2069"`,
  noMatchHint: 'נסו פחות מילים, או מילים אחרות.',
  tagText: 'מילים',
  tagMeaning: 'משמעות',
  matchedWords: 'התאמה לפי המילים',
  matchedMeaning: 'התאמה לפי המשמעות',
};

export const SEARCH_COPY: Record<Language, typeof en> = { en, he };
