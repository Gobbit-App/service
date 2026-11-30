# Implementation notes: 054 Hebrew chrome, part 1

## Gate (T001)

- The three plan amendments (privacy-narrowed Hebrew "not found", English "too many requests", English `/auth/error` and gone invites) are treated as accepted: the owner started implementation after they were listed in the plan and flagged in the tasks PR (#198). The owner may still veto.
- `.specify/feature.json` now points at `specs/054-hebrew-chrome`.

## Hebrew strings for curator review (T065)

- T011 `packages/shared/src/analytics/privacy.ts`: `ANALYTICS_BANNER_COPY.he` and `ANALYTICS_PROMPT_COPY.he` (consent question, allow "מאשרים", decline "לא, תודה", "שומרים…", failure line, date lines with `{date}`).

(Tasks append here.)
- T037 `apps/api/src/mail/copy.ts` (`MAIL_COPY.he`): sign-in subject "קישור ההתחברות שלך ל-Gobbit"; intro "מישהו (כנראה את/ה) ביקש להתחבר ל-Gobbit עם הכתובת {email}."; rules "הקישור תקף לשימוש חד-פעמי ופג אחרי {n} דקות. אם לא ביקשת אותו, אפשר להתעלם מהמייל."; invite floor inviter "חבר/ה ב-Gobbit"; subject "{who} הזמין/ה אותך אל {deck} ב-Gobbit"; intro "{who} הזמין/ה אותך לחפיסה {deck} ב-Gobbit בתפקיד {role}."; accept "כדי להצטרף, לוחצים על הקישור שלמטה."; expires "הקישור תקף למשך {n} ימים."; link "קבלת ההזמנה".

### ROLE_COPY.he (T009, authz/labels.ts)

- owner: בעלים משותף / הכול חוץ ממחיקת החפיסה / אפשר לעשות כאן הכול, חוץ ממחיקת החפיסה.
- maintainer: מנהל תוכן / עריכה, פרסום וניהול קטגוריות / אפשר לקרוא, להוסיף ולערוך כרטיסים, לפרסם אותם ולנהל קטגוריות.
- editor: עורך / הוספה ועריכה של כרטיסים / אפשר לקרוא את החפיסה ולהוסיף ולערוך כרטיסים.
- reader: קורא / קריאה בלבד / אפשר לקרוא את החפיסה.

## Decisions and deviations

- T047: the e2e journey sets `test.setTimeout(60_000)`; under the full parallel run the default 15 s was exceeded (passes in ~4 s alone).
- T064: quickstart scenarios are covered by the automated tests and screenshots (settings select, `/s/invite`, e2e journey, invite-mail units, public-page int, English-unchanged suites); not hand-run end to end.

- T017: the worker also implemented the DeckSection language select (T021 code); T021 now only needs the screenshots and checks.

- T011: `ANALYTICS_PROMPT_COPY` gains a `saving` key (English `Saving…`, today inline in `ConsentPrompt.tsx`) because the contract lists it with the prompt copy.

(Tasks append here.)

- T007: added required language to the validDeckDto fixture in packages/shared/src/schemas/deck.test.ts (deckSchema now requires it); no English assertions changed.

- T022: tests do not pin exact Hebrew wording (Hebrew script range plus deck and inviter names); `<bdi>` around names is not asserted because title and meta text are escaped attribute text (implementation decides, e.g. Unicode isolates).

- T024: tests assume signInEmail/inviteEmail take an optional "language" (en default) and that the Hebrew HTML is wrapped in a root <div lang="he" dir="rtl">. English HTML stays unwrapped (byte-identical, FR-009); D497 says "both mails set lang/dir", read here as both Hebrew mails. The invite test passes the raw role ("editor") and expects the Hebrew label from ROLE_COPY.he. No Hebrew strings added (T037 will).

- T030: tests assume `apps/web/src/ui/sign-in-copy.ts` exports `SIGN_IN_COPY: Record<Language, ...>` and `SignInForm` takes `copy={SIGN_IN_COPY.he}` (default en). Hebrew is asserted by script range only; no frame (lang/dir) on SignInForm itself (the Join root carries it, D498). The static import makes the whole file fail until the module exists. No Hebrew strings added (implementation task will).

- T029: JoinScreen Hebrew tests assert script range, lang/dir, bdi and ROLE_COPY.he labels, not exact wording. Assumes the gone state also reads preview.language and that the Hebrew sign-in form still uses a textbox. No Hebrew strings added.

### SHARE_COPY.he (T036, apps/api/src/share/share-copy.ts)

- joinTitle: להצטרף אל <deck> ב-Gobbit
- invitedAs: <inviter> הזמינו אותך בתור <role label from ROLE_COPY.he>
- goneTitle: הזמנה ל-Gobbit; goneDescription: פותחים ב-Gobbit (unused today, since gone links stay English)
- open: פתיחה ב-Gobbit

- T036: names in the Hebrew title and description are wrapped in U+2068/U+2069 isolates. `ShareMeta` gains optional `dir` and `openLabel`.

- T032: DeckWelcome Hebrew tests assume the frame (lang="he" dir="rtl") sits on the dialog or an ancestor of it (`dialog.closest('[lang]')`), and pin no exact Hebrew wording (Hebrew script check plus ROLE_COPY.he.welcome). No Hebrew strings added.

- T031: the test file's router mock now gives each match a `params` object (`routeState.params`), so an implementation can read the deck slug from the matches; it seeds `queryKeys.deck(slug)` for the Hebrew deck and leaves the query pending for the no-flash test. No Hebrew strings added (uses ANALYTICS_PROMPT_COPY.he).

### SIGN_IN_COPY.he (T044, apps/web/src/ui/sign-in-copy.ts)

- email: אימייל; send: שליחת קישור כניסה; sending: שולחים…
- sentTitle: בדקו את תיבת הדואר; reset: שימוש באימייל אחר
- sentBody: אם יש חשבון Gobbit עבור {email}, קישור כניסה בדרך אליכם. אם אין, שלחנו קישור להצטרפות לרשימת ההמתנה.
- tooMany: יותר מדי בקשות. נסו שוב בעוד כמה דקות.; failed: לא הצלחנו לשלוח את הקישור. בדקו את החיבור ונסו שוב.

### JOIN_COPY.he (T043, apps/web/src/invites/join-copy.ts)

Sentences use `{inviter}`, `{role}`, `{name}` markers; names render in `<bdi>`. Role labels come from `ROLE_COPY.he`.

- invitedAs: `{inviter} הזמינו אתכם בתור {role}.`
- aMember: `חברים` (fallback when the invite has no role)
- signedInAs: `מחוברים בתור {name}`
- join: `הצטרפות`
- joinFailed: `לא הצלחנו להצטרף. נסו שוב.`
- alreadyIn: `אתם כבר בפנים`
- openDeck: `פתיחת החפיסה`

### WELCOME_COPY.he (T046, apps/web/src/deck-header/welcome-copy.ts)

- title: ברוכים הבאים אל {name}; invitedBy: {name} הזמין/ה אותך.; unnamedInviter: חבר/ה
- start: התחלת קריאה; search: חיפוש; categories: קטגוריות

- T046: copy values with names use a `{name}` slot that DeckWelcome splits around a `<bdi>` (same slot idea as SIGN_IN_COPY.sentBody), since a copy .ts cannot hold JSX. English sheet gets no lang/dir (byte-identical); Hebrew sets them on the dialog. Screenshots deferred to the shared pass.

- T048: pages.test.ts assumes `PageContext.language?: Language` (optional, absent = English), `notFoundPage(language?)` and `badRequestPage(language?)` taking a Language (default en; `rateLimitedPage()` unchanged), `<bdi>` around deck and category names on Hebrew pages only, and the Hebrew dialog dropping the English Allow/No thanks buttons. Labels are asserted by script range and absence of the English ones, no exact Hebrew wording. No Hebrew strings added.

- T045: `use-deck-language.ts` reads `m.search?.t` (optional): the ConsentPrompt test mocks router matches without `search`. No new Hebrew strings (ANALYTICS_PROMPT_COPY.he was added earlier).

- T051: tests cover the service only (public-pages.service.test.ts); every 429 is answered in the route/limiter layer, not the service, so it is untested here and stays English by construction until a Hebrew path could reach it. Deck rows are faked with `language: 'he'`. No Hebrew strings added.

- T049: tests assume the language is an optional trailing argument (default `en`): `renderItem(item, imageUrl, mediaUrl?, language?)`, `eventWhenLine(payload, now?, language?)`, `eventSummary(item, now?, language?)`, `consentBanner(language?)`, `consentOpenButton(language?)`. Hebrew wording is not pinned (script range, English strings absent). The banner test puts `lang="he" dir="rtl"` and `data-lang="he"` on the dialog; the contract also puts `data-lang` on the page.js script tag (analytics.ts), which T049 does not cover (analytics.test.ts is not in its file list). English output carries no lang/dir/data-lang. No Hebrew strings added.

- T052: the Hebrew deck is set with a direct `decks.language` update (the `createDeck` factory takes no language); its describe has its own `setupApiTest` with `ANALYTICS_SITE_ID` so the consent banner renders, leaving the existing English describe untouched. Hebrew is asserted by script range and `ANALYTICS_BANNER_COPY.he`, no exact wording. Unknown-card 404 uses a random uuid (a real card under another slug is a 301, not a 404). No Hebrew strings added.

### PAGE_COPY.he (T054, apps/api/src/public/page-copy.ts)

- page: publicViewNote "זה הדף הציבורי. חברים רואים יותר באפליקציה."; openInApp "פתיחה ב-{site}"; searchLabel/searchDescription "חיפוש ב{deck}"; searchPlaceholder/Button/Heading "חיפוש"; searchTitle "חיפוש · {deck}"; categories "קטגוריות"; noCards "עדיין אין כרטיסים."; noMatches "אין כרטיסים ציבוריים שמתאימים."; textMatchesOnly "התאמות טקסט בלבד."; older "ישנים יותר"; categoryDescription "{category} ב{deck}"; notFound "לא נמצא" / "הדף הזה לא קיים או לא ציבורי."; badRequest "בקשה לא תקינה" / "הקישור הזה לא תקין. אפשר לחזור לדף הראשון."
- item: fileUnavailable "הקובץ לא זמין"; downloadVideo "הורדת הסרטון"; downloadAudio "הורדת ההקלטה"; videoCaption "סרטון · {duration}"; audioCaption "שמע · {duration}"; openPdf "פתיחת ה-PDF"; pages "עמוד אחד" / "{n} עמודים"; calcNote "כדי לשנות את הערכים, פותחים את הכרטיס באפליקציה."
- event: everyYear "כל שנה"

- T054: page-copy.ts has the page, item and event sections only; renderers are not rewired yet (T055). `PageContext.language` is optional and set from `deck.language`. The "ב" prefix before {deck} is attached directly; T055 should render the name in bdi after it.

- T055: public renderers take the language as an optional last argument; `PageHead.language` (new, optional) feeds `analyticsTag` and `consentBanner` from `layout`. Hebrew names go in <bdi> on lists, headings and links; the "ב" openInApp sentence is split at a marker so the name sits in <bdi> after its prefix (`sentence()` in pages.ts). Attribute and head copy (aria-label, title, description) stays plain text. `zoneSuffix` is not passed to `formatEventAbsolute`: public pages format in the event's own zone, so the zone note never shows. The consent dialog also carries lang/dir/data-lang (the test pins it). No new Hebrew strings.
