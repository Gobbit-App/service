# Contract: copy and frames

## `@gobbit/shared/i18n`

New subpath: `"./i18n": "./src/i18n.ts"` in `packages/shared/package.json` `exports`.

```ts
export const LANGUAGES = ['en', 'he'] as const;
export type Language = (typeof LANGUAGES)[number];
export interface Frame { lang: string; dir: 'ltr' | 'rtl'; locale: string; dateLocale: string }
export function frameOf(language: Language): Frame;
// en → { lang: 'en', dir: 'ltr', locale: 'en_US', dateLocale: 'en-GB' }
// he → { lang: 'he', dir: 'rtl', locale: 'he_IL', dateLocale: 'he-IL' }
```

## Copy modules (D492)

Every copy module follows the same shape:

```ts
const EN = { title: 'Join', invitedAs: (p: { inviter: string; role: string }) => `…` };
const HE: typeof EN = { … };
export const JOIN_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
```

Rules:

- Whole sentences. A value that carries names is a function with named parameters returning the full sentence. Never concatenate fragments across entries.
- Names (deck, category, card, person) and "Gobbit" are passed in, never translated. Each renderer wraps them in `<bdi>`.
- Accessible names (`aria-label`), placeholders, `<title>`, OG text and mail subjects are copy too.
- English values are today's strings exactly, so English output stays byte-identical (FR-009). An English value that already exists as a shared constant is referenced, not retyped.
- Each module has a `*-copy.test.ts` asserting that every Hebrew string, including function results with sample names, is non-empty and contains a Hebrew letter.

## Surfaces → copy module → language source

| Surface (FR-008) | Copy module | Language from |
| --- | --- | --- |
| Public deck/category/card/search pages, their 404/400 | `apps/api/src/public/page-copy.ts` | `PageContext.language` (deck row) |
| Item renderer lines (file, video, audio, PDF, calc note) | `page-copy.ts` (`item` section) | same |
| Event date line on public pages | `page-copy.ts` (`event` suffixes) + `frameOf().dateLocale` | same |
| Consent banner on public pages | `ANALYTICS_BANNER_COPY` (`@gobbit/shared/analytics`) | same; `data-lang` on the script tag for Hebrew only |
| `/s/invite` page | `apps/api/src/share/share-copy.ts` + `ROLE_COPY` | `InvitePreview.language` |
| Sign-in mail | `apps/api/src/mail/copy.ts` (`signIn`) | invite token → deck (D496), else `en` |
| Invite mails (address, username) | `mail/copy.ts` (`invite`) + `ROLE_COPY` (Hebrew only) | `deck.language` |
| Join screen | `apps/web/src/invites/join-copy.ts` + `ROLE_COPY` | `preview.language` |
| Sign-in form (check your mail, errors) embedded in Join | `apps/web/src/ui/sign-in-copy.ts` | `SignInForm` `copy` prop (default `en`) |
| In-app consent question | `ANALYTICS_PROMPT_COPY` + its "Saving…" | `useDeckLanguage()` (D499) |
| 053 welcome | `apps/web/src/deck-header/welcome-copy.ts` + `ROLE_COPY.welcome` | `deck.language` |

Not in scope, unchanged: plain `/sign-in` page text, `/auth/error`, `/s/:itemId`, landing, waitlist, reminder and push mails, deck settings labels, the reader.

## Frames

- API HTML puts `frameOf()` into `PageHead` (`lang`, `dir`, `locale`). English public pages keep `languageOf(content)`.
- Mails put `lang` and `dir` on the root element of the HTML part. The text part has no markup.
- SPA surfaces put `lang` and `dir` on their own root element (`<main>`, `<dialog>`), never on `<html>` (D498).
