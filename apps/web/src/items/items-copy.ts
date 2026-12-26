import type { Language } from '@gobbit/shared/i18n';

const en = {
  browse: 'Browse',
  loadMore: 'Load more',
  loading: 'Loading…',
  loadingCards: 'Loading cards…',
  offline: "You're offline and these cards aren't saved on this device yet.",
  loadFailed: 'Something went wrong loading these cards.',
  recentlyDeleted: 'Recently deleted',
  lessThanDay: 'Less than a day left',
  oneDay: '1 day left',
  days: (n: number) => `${n} days left`,
  ownDeck: 'Your own deck',
  ownDeckBody:
    'Only you see the cards you keep here. Save notes, links and lists for yourself, or start a deck to share with others.',
  addCard: 'Add a card',
  startDeck: 'Start a deck to share',
  undo: 'Undo',
  deleteConfirm: 'Delete this card? You can undo it for 30 days.',
  lifecycleLabel: {
    archive: 'Archive',
    restore: 'Restore',
    delete: 'Delete',
    undelete: 'Undelete',
  },
  lifecycleDone: {
    archive: 'Card archived',
    restore: 'Card restored',
    delete: 'Card deleted',
    undelete: 'Card restored',
  },
  lifecycleFailed: {
    archive: "Couldn't archive the card.",
    restore: "Couldn't restore the card.",
    delete: "Couldn't delete the card.",
    undelete: "Couldn't undelete the card.",
  },
  linkCheckLabel: { check: 'Check again', dismiss: 'Dismiss' },
  linkCheckFailed: {
    check: "Couldn't check the link.",
    dismiss: "Couldn't dismiss the note.",
  },
  stillCorrect: 'Still correct',
  stillCorrectDone: 'Marked as still correct',
  stillCorrectFailed: "Couldn't mark the card as still correct.",
  linkFine: 'Link looks fine',
  noteDismissed: 'Note dismissed',
  stillFlagged: (status: string) => `Still flagged: ${status}.`,
};

export type ItemsCopy = typeof en;

export const ITEMS_COPY: Record<Language, ItemsCopy> = {
  en,
  he: {
    browse: 'עיון',
    loadMore: 'הצגת עוד',
    loading: 'בטעינה…',
    loadingCards: 'טוענים כרטיסים…',
    offline: 'אין חיבור לרשת, והכרטיסים האלה עדיין לא נשמרו במכשיר הזה.',
    loadFailed: 'משהו השתבש בטעינת הכרטיסים.',
    recentlyDeleted: 'נמחקו לאחרונה',
    lessThanDay: 'נותר פחות מיום',
    oneDay: 'נותר יום אחד',
    days: (n) => `נותרו ${n} ימים`,
    ownDeck: 'הדק שלכם',
    ownDeckBody:
      'רק אתם רואים את הכרטיסים ששמרתם כאן. אפשר לשמור פתקים, קישורים ורשימות לעצמכם, או להקים דק לשיתוף עם אחרים.',
    addCard: 'הוספת כרטיס',
    startDeck: 'הקמת דק לשיתוף',
    undo: 'ביטול',
    deleteConfirm: 'למחוק את הכרטיס? אפשר לבטל את המחיקה במשך 30 יום.',
    lifecycleLabel: {
      archive: 'העברה לארכיון',
      restore: 'שחזור',
      delete: 'מחיקה',
      undelete: 'ביטול מחיקה',
    },
    lifecycleDone: {
      archive: 'הכרטיס הועבר לארכיון',
      restore: 'הכרטיס שוחזר',
      delete: 'הכרטיס נמחק',
      undelete: 'הכרטיס שוחזר',
    },
    lifecycleFailed: {
      archive: 'לא הצלחנו להעביר את הכרטיס לארכיון.',
      restore: 'לא הצלחנו לשחזר את הכרטיס.',
      delete: 'לא הצלחנו למחוק את הכרטיס.',
      undelete: 'לא הצלחנו לבטל את מחיקת הכרטיס.',
    },
    linkCheckLabel: { check: 'בדיקה חוזרת', dismiss: 'סגירה' },
    linkCheckFailed: {
      check: 'לא הצלחנו לבדוק את הקישור.',
      dismiss: 'לא הצלחנו לסגור את ההערה.',
    },
    stillCorrect: 'עדיין נכון',
    stillCorrectDone: 'הכרטיס סומן כעדיין נכון',
    stillCorrectFailed: 'לא הצלחנו לסמן שהכרטיס עדיין נכון.',
    linkFine: 'הקישור נראה תקין',
    noteDismissed: 'ההערה נסגרה',
    stillFlagged: (status) => `הקישור עדיין מסומן: ${status}.`,
  },
};
