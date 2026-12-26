import type { Language } from '@gobbit/shared/i18n';

export interface SignInCopy {
  email: string;
  send: string;
  sending: string;
  sentTitle: string;
  /** `{email}` marks where the bold address goes. */
  sentBody: string;
  reset: string;
  tooMany: string;
  failed: string;
  google: string;
  /** The line under the logo on a deck host; `{deck}` marks where the deck name goes. */
  hostLead: string;
  /** 065: the password form behind the mail form. */
  usePassword: string;
  identifier: string;
  password: string;
  signIn: string;
  signingIn: string;
  refused: string;
  paused: string;
  passwordFailed: string;
  emailInstead: string;
  setPassword: string;
  sendPassword: string;
  /** Like `sentBody`, for a password link. */
  passwordSentBody: string;
  privacy: string;
}

export const SIGN_IN_COPY: Record<Language, SignInCopy> = {
  en: {
    email: 'Email',
    send: 'Send sign-in link',
    sending: 'Sending…',
    sentTitle: 'Check your inbox',
    sentBody:
      "If {email} has a Gobbit account, a sign-in link is on its way. If it doesn't, we've sent a link to join the waitlist.",
    reset: 'Use a different email',
    tooMany: 'Too many requests. Try again in a few minutes.',
    failed: "Couldn't send the link. Check your connection and try again.",
    google: 'Continue with Google',
    hostLead: 'Sign in to {deck}',
    usePassword: 'Use a password',
    identifier: 'Email or username',
    password: 'Password',
    signIn: 'Sign in',
    signingIn: 'Signing in…',
    refused:
      "That email or username and password don't match. Email yourself a link instead, or set a new password.",
    paused: 'Too many tries. Email yourself a link instead, or try again later.',
    passwordFailed: "Couldn't sign in. Check your connection and try again.",
    emailInstead: 'Email me a link instead',
    setPassword: 'Set or reset password',
    sendPassword: 'Send password link',
    passwordSentBody:
      "If {email} has a Gobbit account, a link to set a password is on its way. If it doesn't, we've sent a link to join the waitlist.",
    privacy: 'Privacy notice',
  },
  he: {
    email: 'אימייל',
    send: 'שליחת קישור כניסה',
    sending: 'שולחים…',
    sentTitle: 'בדקו את תיבת הדואר',
    sentBody:
      'אם יש חשבון Gobbit עבור {email}, קישור כניסה בדרך אליכם. אם אין, שלחנו קישור להצטרפות לרשימת ההמתנה.',
    reset: 'שימוש באימייל אחר',
    tooMany: 'יותר מדי בקשות. נסו שוב בעוד כמה דקות.',
    failed: 'לא הצלחנו לשלוח את הקישור. בדקו את החיבור ונסו שוב.',
    google: 'המשך עם Google',
    hostLead: 'כניסה אל {deck}',
    usePassword: 'כניסה עם סיסמה',
    identifier: 'אימייל או שם משתמש',
    password: 'סיסמה',
    signIn: 'כניסה',
    signingIn: 'נכנסים…',
    refused: 'האימייל או שם המשתמש והסיסמה אינם תואמים. בקשו קישור באימייל, או הגדירו סיסמה חדשה.',
    paused: 'יותר מדי ניסיונות. בקשו קישור באימייל, או נסו שוב מאוחר יותר.',
    passwordFailed: 'הכניסה לא הצליחה. בדקו את החיבור ונסו שוב.',
    emailInstead: 'שלחו לי קישור במקום',
    setPassword: 'הגדרה או איפוס של סיסמה',
    sendPassword: 'שליחת קישור לסיסמה',
    passwordSentBody:
      'אם יש חשבון Gobbit עבור {email}, קישור להגדרת סיסמה בדרך אליכם. אם אין, שלחנו קישור להצטרפות לרשימת ההמתנה.',
    privacy: 'הודעת פרטיות',
  },
};
