import type { Language } from '@gobbit/shared/i18n';
import { ROLE_COPY } from '@gobbit/shared/authz';
import type { MemberRole } from '@gobbit/shared';
import { DOMAINS_LINK_LABEL } from '../admin/domains-copy';
import { APP_COPY } from '../app/app-copy';
import { ITEMS_COPY } from '../items/items-copy';
import { PASSWORD_COPY } from './password-copy';

const isolate = (value: string) => `\u2068${value}\u2069`;
const heDays = (n: number) => (n === 1 ? 'יום אחד' : n === 2 ? 'יומיים' : `${n} ימים`);

/** Each language in its own words, the same whatever the reader language (D594). */
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', he: 'עברית' };

const en = {
  title: APP_COPY.en.settings,
  loading: 'Loading settings…',
  offline: "You're offline. Settings need a connection.",
  loadFailed: "Couldn't load your settings.",
  profileTitle: APP_COPY.en.profile,
  editProfile: 'Edit your profile',
  platform: {
    title: 'Platform',
    waitlist: APP_COPY.en.waitlist,
    waitingDecks: 'Waiting decks',
    domains: DOMAINS_LINK_LABEL,
    secondStepReset: 'Second step reset',
  },
  ingestOff: 'Sharing into Gobbit is turned off on this server, so tokens won’t create cards yet.',
  sendIn: {
    title: 'Add cards from other apps',
    intro:
      'A token lets another app, device or email account send links, text and photos to Gobbit. Each one arrives as a draft for review before it becomes a card. Create one token per place you send from, so you can revoke it on its own.',
    ways: 'Ways to use a token',
    iphone: 'iPhone or iPad:',
    shortcut: '{link} and paste a token when it asks. Gobbit then shows up in the share sheet.',
    shortcutLink: 'add the “Share to Gobbit” Shortcut',
    emailLabel: 'Email:',
    email:
      'each token has its own address at {domain}, shown when you create it. Forward anything to it.',
    scripts: 'Scripts and other tools:',
    send: 'send a {post} to {url} with the header {header} and a {urlField}, {textField} or {filesField} field.',
  },
  tokens: {
    title: 'Your tokens',
    empty: 'No tokens yet. Create one below.',
    atMax: (n: number) => `You have ${n} tokens, the most allowed. Revoke one to create another.`,
    revoke: 'Revoke',
    revokeNamed: (name: string) => `Revoke ${name}`,
    revokeForGood: 'Revoke for good',
    keep: 'Keep',
    unbound: 'My personal deck (default)',
    leftDeck: 'A deck you left',
    deckName: (name: string) => name,
    neverUsed: 'Never used',
    lastUsed: (date: string) => `Last used ${date}`,
    name: 'Name',
    namePlaceholder: 'e.g. iPhone Shortcut, work email',
    sharesGoTo: 'Shares go to',
    create: 'Create token',
    creating: 'Creating…',
    // English shows the API's own words; these are for Hebrew (D592).
    createFailed: "Couldn't create the token. Try again.",
    revokeFailed: "Couldn't revoke the token. Try again.",
  },
  secret: {
    copyNow: 'Copy “{name}” now.',
    once: 'It won’t be shown again. Paste it into the Shortcut or tool you’re connecting.',
    forward: 'Or forward emails to this address:',
    copyToken: 'Copy token',
    copyEmail: 'Copy email address',
    done: 'Done',
  },
  copy: { idle: 'Copy', copied: 'Copied', failed: 'Copy failed' },
  language: { title: 'Language', note: 'Saved for you on every device.' },
  appearance: {
    title: 'Appearance',
    theme: 'Theme',
    themes: { system: 'Match device', light: 'Light', dark: 'Dark' },
    order: 'Category order',
    orders: { name: 'A–Z', oldest: 'Oldest first', newest: 'Newest first' },
    note: 'Saved on this device.',
  },
  notifications: {
    title: 'Notifications',
    emailSwitch: 'Email me when a reminder is due',
    emailOffline: 'You’re offline. Changes need a connection.',
    emailFailed: 'Couldn’t save. Try again.',
    pushIntro: 'Get a notification on this device when a reminder is due.',
    enable: 'Turn on notifications on this device',
    disable: 'Turn off',
    test: 'Send a test notification',
    on: 'Notifications are on for this device.',
    support: {
      denied:
        'Notifications are blocked for Gobbit in this browser. Allow them in the browser’s site settings, then come back.',
      unsupported: 'This browser can’t receive notifications. Reminder emails still work.',
      'ios-not-installed':
        'On iPhone and iPad, add Gobbit to your Home Screen (Share, then Add to Home Screen) and open it from there to turn on notifications.',
    },
    notice: {
      enabled: 'Notifications are on.',
      disabled: 'Notifications are off for this device.',
      denied: 'Notifications weren’t allowed.',
      failed: 'Something went wrong. Try again.',
    },
    sent: (n: number) => (n === 1 ? 'Sent to 1 device.' : `Sent to ${n} devices.`),
  },
  privacyTitle: 'Privacy',
  data: {
    title: 'Your data',
    intro: 'Download everything you have in Gobbit as one file.',
    download: 'Download my data',
    deleteAccount: 'Delete my account',
    offline: PASSWORD_COPY.en.offline,
    rateLimited: 'Try again later',
    exportFailed: "Couldn't download your data. Check your connection and try again.",
  },
  deletion: {
    pageTitle: 'Delete account',
    loading: 'Loading what happens to your decks…',
    offline: "You're offline. Deleting your account needs a connection.",
    loadFailed: "Couldn't load what deleting your account does.",
    mailFailed: "We couldn't send the closing email, so nothing changed. Try again.",
    changed: 'Your decks changed while you were here. Check what happens to them now.',
    failed: "Couldn't delete your account. Try again.",
    blocked:
      "You are a Gobbit platform admin, so your account can't be deleted here. The admin list is set in the deployment config.",
    goes: 'Goes: your profile, your personal deck and its cards, your sign-in, your send-in tokens and your place in every deck.',
    stays: (days: number) =>
      `Stays: the cards you made in shared decks, shown with a placeholder name instead of yours. You have ${days} days to undo from the link in the email we send.`,
    decksTitle: 'Your decks',
    decksList: 'Decks you own',
    handover: (name: string) => `Goes to ${name}, who becomes its owner.`,
    handoverUnknown: 'Goes to its new owner, who becomes its owner.',
    waiting: 'Waits for the Gobbit admins to choose an owner among its members.',
    removed: (days: number) =>
      `Goes offline now and is deleted after ${days} days, unless you undo.`,
    newOwner: (deck: string) => `New owner of ${deck}`,
    noOne: 'No one — wait for an admin',
    member: (name: string, role: MemberRole) => `${name} — ${role}`,
    confirmTitle: 'Confirm',
    understood: 'I understand what happens to these decks',
    sheetTitle: 'Delete your account?',
    sheetText: (days: number) =>
      `You will be signed out everywhere now. You have ${days} days to undo it.`,
    keepAccount: 'Keep my account',
    delete: ITEMS_COPY.en.lifecycleLabel.delete,
  },
};

const he: typeof en = {
  title: APP_COPY.he.settings,
  loading: 'ההגדרות בטעינה…',
  offline: 'אין חיבור לרשת. ההגדרות זמינות רק עם חיבור.',
  loadFailed: 'לא הצלחנו לטעון את ההגדרות.',
  profileTitle: APP_COPY.he.profile,
  editProfile: 'עריכת הפרופיל',
  platform: {
    title: 'פלטפורמה',
    waitlist: APP_COPY.he.waitlist,
    waitingDecks: 'דקים ממתינים',
    domains: 'דומיינים',
    secondStepReset: 'איפוס שלב שני',
  },
  ingestOff: 'השיתוף אל Gobbit כבוי בשרת הזה, ולכן אסימונים עדיין לא ייצרו כרטיסים.',
  sendIn: {
    title: 'הוספת כרטיסים מאפליקציות אחרות',
    intro:
      'אסימון מאפשר לאפליקציה, למכשיר או לחשבון אימייל לשלוח אל Gobbit קישורים, טקסט ותמונות. כל פריט מגיע כהצעה לסקירה לפני שהוא הופך לכרטיס. צרו אסימון נפרד לכל מקום שממנו אתם שולחים, כדי שתוכלו לבטל כל אחד בנפרד.',
    ways: 'דרכים להשתמש באסימון',
    iphone: 'iPhone או iPad:',
    shortcut: '{link} והדביקו אסימון כשתתבקשו. מאז Gobbit יופיע בתפריט השיתוף.',
    shortcutLink: 'הוסיפו את קיצור הדרך “Share to Gobbit”',
    emailLabel: 'אימייל:',
    email: 'לכל אסימון יש כתובת משלו תחת {domain}, והיא מוצגת כשיוצרים אותו. העבירו אליה כל דבר.',
    scripts: 'סקריפטים וכלים אחרים:',
    send: 'שלחו בקשת {post} אל {url} עם הכותרת {header} ועם אחד השדות {urlField}, {textField} או {filesField}.',
  },
  tokens: {
    title: 'האסימונים שלכם',
    empty: 'אין עדיין אסימונים. אפשר ליצור אחד למטה.',
    atMax: (n: number) =>
      `${n === 1 ? 'יש לכם אסימון אחד' : n === 2 ? 'יש לכם שני אסימונים' : `יש לכם ${n} אסימונים`}, וזה המרב המותר. בטלו אחד כדי ליצור חדש.`,
    revoke: 'ביטול אסימון',
    revokeNamed: (name: string) => `ביטול האסימון ${isolate(name)}`,
    revokeForGood: 'ביטול לצמיתות',
    keep: 'להשאיר',
    unbound: 'הדק האישי שלי (ברירת מחדל)',
    leftDeck: 'דק שעזבתם',
    deckName: isolate,
    neverUsed: 'לא היה בשימוש',
    lastUsed: (date: string) => `שימוש אחרון: ${isolate(date)}`,
    name: 'שם',
    namePlaceholder: 'למשל: קיצור דרך ב-iPhone, אימייל של העבודה',
    sharesGoTo: 'השיתופים יגיעו אל',
    create: 'יצירת אסימון',
    creating: 'יוצרים…',
    createFailed: 'לא הצלחנו ליצור את האסימון. נסו שוב.',
    revokeFailed: 'לא הצלחנו לבטל את האסימון. נסו שוב.',
  },
  secret: {
    copyNow: 'העתיקו עכשיו את “{name}”.',
    once: 'האסימון לא יוצג שוב. הדביקו אותו בקיצור הדרך או בכלי שאתם מחברים.',
    forward: 'או העבירו הודעות אימייל לכתובת הזאת:',
    copyToken: 'העתקת האסימון',
    copyEmail: 'העתקת כתובת האימייל',
    done: 'סיום',
  },
  copy: { idle: 'העתקה', copied: 'הועתק', failed: 'ההעתקה נכשלה' },
  language: { title: 'שפה', note: 'נשמר בשבילכם בכל המכשירים.' },
  appearance: {
    title: 'מראה',
    theme: 'ערכת נושא',
    themes: { system: 'לפי המכשיר', light: 'בהירה', dark: 'כהה' },
    order: 'סדר הקטגוריות',
    orders: { name: 'א–ת', oldest: 'מהישנה', newest: 'מהחדשה' },
    note: 'נשמר במכשיר הזה.',
  },
  notifications: {
    title: 'התראות',
    emailSwitch: 'שלחו לי אימייל כשמגיע מועד תזכורת',
    emailOffline: 'אין חיבור לרשת. שינויים דורשים חיבור.',
    emailFailed: 'לא הצלחנו לשמור. נסו שוב.',
    pushIntro: 'קבלו התראה במכשיר הזה כשמגיע מועד תזכורת.',
    enable: 'הפעלת התראות במכשיר הזה',
    disable: 'כיבוי',
    test: 'שליחת התראת ניסיון',
    on: 'ההתראות פועלות במכשיר הזה.',
    support: {
      denied: 'ההתראות של Gobbit חסומות בדפדפן הזה. אשרו אותן בהגדרות האתר בדפדפן, ואז חזרו לכאן.',
      unsupported: 'הדפדפן הזה לא יכול לקבל התראות. תזכורות באימייל עדיין פועלות.',
      'ios-not-installed':
        'ב-iPhone וב-iPad, הוסיפו את Gobbit למסך הבית (שיתוף, ואז הוספה למסך הבית) ופתחו אותו משם כדי להפעיל התראות.',
    },
    notice: {
      enabled: 'ההתראות פועלות.',
      disabled: 'ההתראות כבויות במכשיר הזה.',
      denied: 'ההתראות לא אושרו.',
      failed: 'משהו השתבש. נסו שוב.',
    },
    sent: (n: number) =>
      n === 1 ? 'נשלח למכשיר אחד.' : n === 2 ? 'נשלח לשני מכשירים.' : `נשלח ל-${n} מכשירים.`,
  },
  privacyTitle: 'פרטיות',
  data: {
    title: 'המידע שלכם',
    intro: 'הורידו את כל מה שיש לכם ב-Gobbit כקובץ אחד.',
    download: 'הורדת המידע שלי',
    deleteAccount: 'מחיקת החשבון שלי',
    offline: PASSWORD_COPY.he.offline,
    rateLimited: 'נסו שוב מאוחר יותר',
    exportFailed: 'לא הצלחנו להוריד את המידע. בדקו את החיבור ונסו שוב.',
  },
  deletion: {
    pageTitle: 'מחיקת חשבון',
    loading: 'בודקים מה יקרה לדקים שלכם…',
    offline: 'אין חיבור לרשת. מחיקת החשבון דורשת חיבור.',
    loadFailed: 'לא הצלחנו לטעון מה קורה כשמוחקים את החשבון.',
    mailFailed: 'לא הצלחנו לשלוח את הודעת הסגירה, ולכן שום דבר לא השתנה. נסו שוב.',
    changed: 'הדקים שלכם השתנו בזמן שהייתם כאן. בדקו מה יקרה להם עכשיו.',
    failed: 'לא הצלחנו למחוק את החשבון. נסו שוב.',
    blocked:
      'אתם מנהלי פלטפורמה של Gobbit, ולכן אי אפשר למחוק את החשבון כאן. רשימת המנהלים נקבעת בהגדרות הפריסה.',
    goes: 'יימחקו: הפרופיל, הדק האישי והכרטיסים שבו, ההתחברות, אסימוני השליחה והחברות שלכם בכל דק.',
    stays: (days: number) =>
      `יישארו: הכרטיסים שיצרתם בדקים משותפים, עם שם כללי במקום שמכם. יש לכם ${heDays(days)} לבטל את המחיקה דרך הקישור באימייל שנשלח.`,
    decksTitle: 'הדקים שלכם',
    decksList: 'דקים בבעלותכם',
    handover: (name: string) => `הבעלות תעבור אל ${isolate(name)}.`,
    handoverUnknown: 'הבעלות תעבור למישהו אחר.',
    waiting: 'ימתין עד שמנהלי Gobbit יבחרו בעלים מבין החברים בדק.',
    removed: (days: number) =>
      `יורד מהרשת עכשיו ויימחק בעוד ${heDays(days)}, אלא אם תבטלו את המחיקה.`,
    newOwner: (deck: string) => `בעלים חדשים לדק ${isolate(deck)}`,
    noOne: 'אף אחד — להמתין למנהלים',
    member: (name: string, role: MemberRole) =>
      `${isolate(name)} — ${ROLE_COPY.he.labels[role].label}`,
    confirmTitle: 'אישור',
    understood: 'ברור לי מה יקרה לדקים האלה',
    sheetTitle: 'למחוק את החשבון?',
    sheetText: (days: number) =>
      `תנותקו עכשיו מכל המכשירים. יש לכם ${heDays(days)} לבטל את המחיקה.`,
    keepAccount: 'להשאיר את החשבון',
    delete: ITEMS_COPY.he.lifecycleLabel.delete,
  },
};

export const SETTINGS_COPY: Record<Language, typeof en> = { en, he };
