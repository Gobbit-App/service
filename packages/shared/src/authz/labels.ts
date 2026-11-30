import type { CategoryVisibility, MemberRole } from '../enums';
import type { Language } from '../i18n';

type Label = { label: string; description: string };

/** D185: how the PWA names each role; `owner` reads "Co-owner" (account owners are implicit). */
export const ROLE_LABELS: Readonly<Record<MemberRole, Label>> = {
  owner: { label: 'Co-owner', description: 'Everything except deleting the deck' },
  maintainer: { label: 'Maintainer', description: 'Edit, publish, manage categories' },
  editor: { label: 'Editor', description: 'Add and edit cards' },
  reader: { label: 'Reader', description: 'Read only' },
};

/** 053: one friendly sentence per role for someone who has just joined a deck. */
export const ROLE_WELCOME: Readonly<Record<MemberRole, string>> = {
  owner: 'You can do everything here except delete the deck.',
  maintainer: 'You can read, add and edit cards, publish them and manage categories.',
  editor: 'You can read this deck and add and edit cards.',
  reader: 'You can read this deck.',
};

/** D493: English reuses the constants above; Hebrew welcome lines are whole sentences. */
export const ROLE_COPY: Readonly<
  Record<
    Language,
    {
      labels: Readonly<Record<MemberRole, Label>>;
      welcome: Readonly<Record<MemberRole, string>>;
    }
  >
> = {
  en: { labels: ROLE_LABELS, welcome: ROLE_WELCOME },
  he: {
    labels: {
      owner: { label: 'בעלים משותף', description: 'הכול חוץ ממחיקת החפיסה' },
      maintainer: { label: 'מנהל תוכן', description: 'עריכה, פרסום וניהול קטגוריות' },
      editor: { label: 'עורך', description: 'הוספה ועריכה של כרטיסים' },
      reader: { label: 'קורא', description: 'קריאה בלבד' },
    },
    welcome: {
      owner: 'אפשר לעשות כאן הכול, חוץ ממחיקת החפיסה.',
      maintainer: 'אפשר לקרוא, להוסיף ולערוך כרטיסים, לפרסם אותם ולנהל קטגוריות.',
      editor: 'אפשר לקרוא את החפיסה ולהוסיף ולערוך כרטיסים.',
      reader: 'אפשר לקרוא את החפיסה.',
    },
  },
};

/** D184: the three-way category visibility select. */
export const VISIBILITY_LABELS: Readonly<Record<CategoryVisibility, Label>> = {
  private: { label: 'Admins only', description: 'Owners and maintainers' },
  shared: { label: 'Members', description: 'Everyone in the deck' },
  public: { label: 'Everyone', description: 'Anyone with the link, when the deck is public' },
};
