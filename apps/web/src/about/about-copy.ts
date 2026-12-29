import type { Language } from '@gobbit/shared/i18n';

const en = {
  tagline: 'Your deck of useful cards',
  version: 'Version',
  developmentBuild: 'Development build',
  released: 'Released',
  server: 'Server',
  updateReady: 'A new version of Gobbit is ready.',
  reload: 'Reload',
  services: 'Services we use',
  trademarks:
    "Product names and logos are trademarks of their owners; Gobbit isn't endorsed by them.",
  openSource: 'Open source',
  /** One sentence around the license link. */
  licenseBefore: 'Gobbit is free software under the ',
  licenseAfter: ', built on open-source packages whose notices ship with the app.',
  privacyNotice: 'Privacy notice',
  sourceCode: 'Source code',
  notices: 'Open-source notices',
  report: 'Report a problem',
  securityPolicy: 'Security policy',
  close: 'Close',
  /** Each reads as one sentence: the name, then the purpose. */
  aiName: 'AI language models',
  videoName: 'YouTube, TikTok and Vimeo',
  pushName: "Your browser's push service",
  purposes: {
    cloudinary: 'stores and delivers card photos',
    ai: 'search by meaning, Ask and turning shared links into proposed cards',
    video: 'titles and thumbnails for links to their videos',
    push: 'delivers notifications you turn on',
    umami: 'self-hosted usage statistics, only after you allow them',
  },
};

export type AboutCopy = typeof en;

export const ABOUT_COPY: Record<Language, AboutCopy> = {
  en,
  he: {
    tagline: 'הדק שלכם לכרטיסים שימושיים',
    version: 'גרסה',
    developmentBuild: 'גרסת פיתוח',
    released: 'תאריך הפצה',
    server: 'שרת',
    updateReady: 'גרסה חדשה של Gobbit מוכנה.',
    reload: 'טעינה מחדש',
    services: 'שירותים שבשימוש',
    trademarks: 'שמות המוצרים והלוגואים הם סימני מסחר של בעליהם; Gobbit אינה פועלת בחסותם.',
    openSource: 'קוד פתוח',
    licenseBefore: 'Gobbit היא תוכנה חופשית ברישיון ',
    licenseAfter: ', ובנויה על חבילות קוד פתוח שההודעות המשפטיות שלהן מצורפות לאפליקציה.',
    privacyNotice: 'הודעת פרטיות',
    sourceCode: 'קוד המקור',
    notices: 'הודעות קוד פתוח',
    report: 'דיווח על בעיה',
    securityPolicy: 'מדיניות אבטחה',
    close: 'סגירה',
    aiName: 'מודלי שפה של בינה מלאכותית',
    videoName: 'YouTube, TikTok ו-Vimeo',
    pushName: 'שירות ההתראות של הדפדפן שלכם',
    purposes: {
      cloudinary: 'לאחסון ולהצגה של תמונות בכרטיסים',
      ai: 'לחיפוש לפי משמעות, למענה על שאלות ולהפיכת קישורים ששותפו לכרטיסים מוצעים',
      video: 'לכותרות ולתמונות ממוזערות של קישורים לסרטונים שלהם',
      push: 'לשליחת התראות שהפעלתם',
      umami: 'לנתוני שימוש בשרת שלנו, רק אחרי שאישרתם',
    },
  },
};
