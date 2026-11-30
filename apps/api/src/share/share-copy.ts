import type { Language } from '@gobbit/shared/i18n';
import { PRIVATE_SHARE_DESCRIPTION } from './share-page';

// Names sit in <title>/meta, where <bdi> cannot go, so they get Unicode isolates in Hebrew.
const iso = (s: string) => `\u{2068}${s}\u{2069}`;

const EN = {
  joinTitle: (p: { deck: string }) => `Join ${p.deck} on Gobbit`,
  invitedAs: (p: { inviter: string; role: string }) => `${p.inviter} invited you as ${p.role}`,
  goneTitle: 'A Gobbit invite',
  goneDescription: PRIVATE_SHARE_DESCRIPTION,
  open: 'Open in Gobbit',
};

const HE: typeof EN = {
  joinTitle: (p) => `להצטרף אל ${iso(p.deck)} ב-Gobbit`,
  invitedAs: (p) => `${iso(p.inviter)} הזמינו אותך בתור ${p.role}`,
  goneTitle: 'הזמנה ל-Gobbit',
  goneDescription: 'פותחים ב-Gobbit',
  open: 'פתיחה ב-Gobbit',
};

export const SHARE_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
