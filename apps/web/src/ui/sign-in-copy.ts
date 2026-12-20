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
  },
};
