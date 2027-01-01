import type { Language } from '@gobbit/shared/i18n';

const en = {
  title: 'Second step',
  intro: 'An extra check at sign-in, with an app or a passkey.',
  loading: 'Loading…',
  loadFailed: "Couldn't load your second step settings.",
  failed: "Couldn't do that. Try again.",
  remove: 'Remove',
  cancel: 'Cancel',
  added: (date: string) => `Added ${date}`,
  lastUsed: (date: string) => `Last used ${date}`,
  app: {
    title: 'Authenticator app',
    off: 'Not set up.',
    paused: 'Paused after too many wrong codes. A passkey or a recovery code lifts the pause.',
    setUp: 'Set up app',
    removeName: 'Remove authenticator app',
    removeTitle: 'Remove the authenticator app?',
    removeText: 'Its codes stop working.',
    scan: 'Scan the picture with your authenticator app, or enter the key.',
    qr: 'QR code of the setup key. If you cannot scan it, use the key below.',
    keyCopy: 'Copy key',
    open: 'Open in app',
    code: 'Code from your app',
    turnOn: 'Turn on',
    wrongCode:
      "That code did not work. Enter the current code from your app, and check the phone's clock.",
    tooMany: (time: string) => `Too many tries. Try the code again after ${time}.`,
  },
  passkeys: {
    title: 'Passkeys',
    none: 'No passkeys.',
    unsupported: 'Passkeys are not available in this browser.',
    atMax: (n: number) => `You have ${n} passkeys, the most allowed.`,
    add: 'Add a passkey',
    notAdded: "The passkey wasn't added. Try again.",
    name: (n: number) => `Passkey ${n}`,
    removeName: (n: number) => `Remove passkey ${n}`,
    removeTitle: 'Remove the passkey?',
    removeText: 'It can no longer be used here.',
  },
  last: 'This is your only method, so the second step turns off.',
  lastRequired: 'Deck tools turn off until you set up a method again.',
  recovery: {
    title: 'Recovery codes',
    needMethod: 'Set up an app or a passkey first.',
    left: (n: number) =>
      n === 0 ? 'No codes left.' : n === 1 ? '1 code left.' : `${n} codes left.`,
    make: 'Make new codes',
    makeTitle: 'Make new recovery codes?',
    makeText: 'The codes you have now stop working.',
    yours: 'Your recovery codes',
    once: 'They are shown once. Keep them somewhere safe; each works one time.',
    copy: 'Copy codes',
    saved: 'I saved them',
  },
  devices: {
    title: 'Remembered devices',
    count: (n: number) =>
      n === 1
        ? '1 device is not asked for the second step'
        : `${n} devices are not asked for the second step`,
    forget: 'Forget remembered devices',
  },
};

const he: typeof en = {
  title: 'שלב שני',
  intro: 'בדיקה נוספת בכניסה, באמצעות אפליקציה או מפתח גישה.',
  loading: 'טוען…',
  loadFailed: 'לא ניתן לטעון את הגדרות השלב השני.',
  failed: 'הפעולה לא הצליחה. נסו שוב.',
  remove: 'הסרה',
  cancel: 'ביטול',
  added: (date) => `נוסף ב־\u2068${date}\u2069`,
  lastUsed: (date) => `שימוש אחרון ב־\u2068${date}\u2069`,
  app: {
    title: 'אפליקציית אימות',
    off: 'לא מוגדרת.',
    paused: 'מושהית אחרי יותר מדי קודים שגויים. מפתח גישה או קוד שחזור מבטלים את ההשהיה.',
    setUp: 'הגדרת אפליקציה',
    removeName: 'הסרה של אפליקציית האימות',
    removeTitle: 'להסיר את אפליקציית האימות?',
    removeText: 'הקודים שלה יפסיקו לעבוד.',
    scan: 'סרקו את התמונה באפליקציית האימות, או הזינו את המפתח.',
    qr: 'קוד QR של מפתח ההגדרה. אם אי אפשר לסרוק, השתמשו במפתח שלמטה.',
    keyCopy: 'העתקת המפתח',
    open: 'פתיחה באפליקציה',
    code: 'קוד מהאפליקציה',
    turnOn: 'הפעלה',
    wrongCode: 'הקוד לא התקבל. הזינו את הקוד הנוכחי מהאפליקציה ובדקו את השעון בטלפון.',
    tooMany: (time) => `יותר מדי ניסיונות. נסו את הקוד שוב אחרי ${time}.`,
  },
  passkeys: {
    title: 'מפתחות גישה',
    none: 'אין מפתחות גישה.',
    unsupported: 'מפתחות גישה אינם זמינים בדפדפן הזה.',
    atMax: (n) => `יש לכם ${n} מפתחות גישה, המספר המרבי.`,
    add: 'הוספת מפתח גישה',
    notAdded: 'מפתח הגישה לא נוסף. נסו שוב.',
    name: (n) => `מפתח גישה ${n}`,
    removeName: (n) => `הסרה של מפתח גישה ${n}`,
    removeTitle: 'להסיר את מפתח הגישה?',
    removeText: 'לא יהיה אפשר להשתמש בו כאן.',
  },
  last: 'זו השיטה היחידה שלכם, ולכן השלב השני ייכבה.',
  lastRequired: 'כלי החפיסה ייכבו עד שתגדירו שוב שיטה.',
  recovery: {
    title: 'קודי שחזור',
    needMethod: 'הגדירו קודם אפליקציה או מפתח גישה.',
    left: (n) =>
      n === 0
        ? 'לא נשארו קודים.'
        : n === 1
          ? 'נשאר קוד אחד.'
          : `נשארו ${n === 2 ? 'שני' : n} קודים.`,
    make: 'יצירת קודים חדשים',
    makeTitle: 'ליצור קודי שחזור חדשים?',
    makeText: 'הקודים הנוכחיים יפסיקו לעבוד.',
    yours: 'קודי השחזור שלכם',
    once: 'הם מוצגים פעם אחת. שמרו אותם במקום בטוח; כל קוד עובד פעם אחת.',
    copy: 'העתקת הקודים',
    saved: 'שמרתי אותם',
  },
  devices: {
    title: 'מכשירים זכורים',
    count: (n) =>
      n === 1
        ? 'מכשיר אחד לא מתבקש לבצע את השלב השני'
        : `${n === 2 ? 'שני' : n} מכשירים לא מתבקשים לבצע את השלב השני`,
    forget: 'שכחת המכשירים הזכורים',
  },
};

export const SECOND_STEP_COPY: Record<Language, typeof en> = { en, he };
