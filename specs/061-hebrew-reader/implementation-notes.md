# Implementation notes: 061 Hebrew reader

## Curator string table

This is the curator batch list of Hebrew strings to review, appended per PR.

| File                  | Key                                | English                                                                        | Hebrew                                                             |
| --------------------- | ---------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| api/problem-copy.ts   | generic                            | Couldn't save the card.                                                        | לא הצלחנו לשמור את הכרטיס.                                         |
| api/problem-copy.ts   | connection                         | Check your connection and try again.                                           | כדאי לבדוק את החיבור ולנסות שוב.                                   |
| api/problem-copy.ts   | forbidden                          | You don't have permission to do that.                                          | אין לכם הרשאה לבצע את הפעולה הזאת.                                 |
| api/problem-copy.ts   | notFound                           | This card is no longer available.                                              | הכרטיס הזה כבר לא זמין.                                            |
| api/problem-copy.ts   | /problems/use-restore              | Archived cards come back with Restore.                                         | כרטיסים בארכיון חוזרים דרך "שחזור".                                |
| api/problem-copy.ts   | /problems/invalid-transition       | Proposals can't be archived or restored; review them instead.                  | אי אפשר להעביר הצעות לארכיון או לשחזר אותן. אפשר לסקור אותן במקום. |
| api/problem-copy.ts   | /problems/undo-expired             | This card was deleted more than 30 days ago and can no longer be brought back. | הכרטיס הזה נמחק לפני יותר מ-30 יום ואי אפשר להחזיר אותו.           |
| api/problem-copy.ts   | /problems/item-needs-category      | This card's categories are gone. Add a category before bringing it back.       | הקטגוריות של הכרטיס הזה נמחקו. יש להוסיף קטגוריה לפני ההחזרה.      |
| api/problem-copy.ts   | /problems/survey-not-published     | This survey isn't open for answers.                                            | הסקר הזה לא פתוח למענה.                                            |
| api/problem-copy.ts   | /problems/survey-closed            | This survey has closed.                                                        | הסקר הזה נסגר.                                                     |
| api/problem-copy.ts   | /problems/survey-already-answered  | You already answered this survey.                                              | כבר ענו על הסקר הזה.                                               |
| api/problem-copy.ts   | /problems/survey-username-required | Set a username in your profile to answer a named survey.                       | כדי לענות על סקר בשם, יש להגדיר שם משתמש בפרופיל.                  |
| api/problem-copy.ts   | /problems/survey-invalid-response  | Check your answer and try again.                                               | כדאי לבדוק את התשובה ולנסות שוב.                                   |
| api/problem-copy.ts   | /problems/survey-deadline-required | Set a deadline, or choose No deadline, before publishing.                      | לפני הפרסום יש להגדיר מועד אחרון או לבחור "ללא מועד אחרון".        |
| api/problem-copy.ts   | /problems/survey-deadline-past     | The deadline has already passed. Pick a later one.                             | המועד האחרון כבר עבר. יש לבחור מועד מאוחר יותר.                    |
| api/problem-copy.ts   | /problems/survey-merge             | A survey can't be merged with another card. Publish it as new.                 | אי אפשר למזג סקר עם כרטיס אחר. יש לפרסם אותו ככרטיס חדש.           |
| ui/ui-copy.ts         | offline                            | You're offline — showing saved cards.                                          | אתם במצב לא מקוון, מוצגים הכרטיסים השמורים.                        |
| ui/ui-copy.ts         | somethingWrong                     | Something went wrong                                                           | משהו השתבש                                                         |
| ui/ui-copy.ts         | tryAgain                           | Try again                                                                      | נסו שוב                                                            |
| ui/ui-copy.ts         | updateReady                        | New version ready                                                              | גרסה חדשה מוכנה                                                    |
| ui/ui-copy.ts         | reload                             | Reload                                                                         | טעינה מחדש                                                         |
| ui/ui-copy.ts         | later                              | Later                                                                          | אחר כך                                                             |
| ui/ui-copy.ts         | loading                            | Loading…                                                                       | בטעינה…                                                            |
| ui/ui-copy.ts         | moreActions                        | More actions                                                                   | פעולות נוספות                                                      |
| ui/ui-copy.ts         | removeFromFavorites                | Remove from favorites                                                          | הסרה מהמועדפים                                                     |
| ui/ui-copy.ts         | addToFavorites                     | Add to favorites                                                               | הוספה למועדפים                                                     |
| ui/ui-copy.ts         | favorite                           | Favorite                                                                       | במועדפים                                                           |
| ui/ui-copy.ts         | share                              | Share                                                                          | שיתוף                                                              |
| ui/ui-copy.ts         | linkCopied                         | Link copied                                                                    | הקישור הועתק                                                       |
| ui/ui-copy.ts         | shareFailed                        | Couldn't share this card                                                       | לא הצלחנו לשתף את הכרטיס                                           |
| ui/ui-copy.ts         | offlineReason                      | needs a connection                                                             | נדרש חיבור לאינטרנט                                                |
| app/app-copy.ts       | back                               | Back                                                                           | חזרה                                                               |
| app/app-copy.ts       | deckActions                        | Deck actions                                                                   | פעולות הדק                                                         |
| app/app-copy.ts       | actions                            | Actions                                                                        | פעולות                                                             |
| app/app-copy.ts       | menu                               | Menu                                                                           | תפריט                                                              |
| app/app-copy.ts       | add                                | Add                                                                            | הוספה                                                              |
| app/app-copy.ts       | newDeck                            | New deck                                                                       | דק חדש                                                             |
| app/app-copy.ts       | profile                            | Profile                                                                        | פרופיל                                                             |
| app/app-copy.ts       | settings                           | Settings                                                                       | הגדרות                                                             |
| app/app-copy.ts       | upcoming                           | Upcoming                                                                       | בקרוב                                                              |
| app/app-copy.ts       | activity                           | Activity                                                                       | פעילות                                                             |
| app/app-copy.ts       | waitlist                           | Waitlist                                                                       | רשימת המתנה                                                        |
| app/app-copy.ts       | about                              | About                                                                          | אודות                                                              |
| app/app-copy.ts       | update                             | Update Gobbit                                                                  | עדכון Gobbit                                                       |
| app/app-copy.ts       | updateDetail                       | A new version is ready                                                         | גרסה חדשה מוכנה                                                    |
| app/app-copy.ts       | newCard                            | New card                                                                       | כרטיס חדש                                                          |
| app/app-copy.ts       | paste                              | Paste or share                                                                 | הדבקה או שיתוף                                                     |
| app/app-copy.ts       | import                             | Import                                                                         | ייבוא                                                              |
| app/app-copy.ts       | shares                             | Shares                                                                         | שיתופים                                                            |
| app/app-copy.ts       | notFound                           | Page not found                                                                 | הדף לא נמצא                                                        |
| app/app-copy.ts       | goHome                             | Go home                                                                        | לדף הבית                                                           |
| browse/browse-copy.ts | added                              | Added                                                                          | נוסף                                                               |
| browse/browse-copy.ts | edited                             | Edited                                                                         | נערך                                                               |
| browse/browse-copy.ts | published                          | Published                                                                      | פורסם                                                              |

## Deviations

- T003 (a): the contract lists the personal deck's top-level ids (`/browse`, `/c/$category`, `/favorites`, `/upcoming`, `/archived`, `/search`, `/new`, `/shares`, `/review`, `/import`, `/links`, `/log`), but they are not in `FileRoutesById`; left out of both lists.
- T003 (b): `/account/reopen`, `/admin/decks` and `/settings_/delete` (added by 060) are in `ENGLISH_ROUTES`, since no 061 task gives them Hebrew copy (FR-010).
- T013 (1): `useFrameLanguage` is router-tolerant (try/catch around `useRouterState`, `shortcut:` comment) because existing component tests render without a router, so "existing tests pass unchanged" holds.
- T013 (2): `CardSource.tsx` now uses `useFrameLanguage()` (switched from `useReaderLanguage()`; its existing tests pass).
- T013 (3): `api-error.ts` is unchanged: `ApiError.message` still carries the server title, but the web helpers (`problemMessages`, `lifecycleErrorMessage`) never read it in the Hebrew frame; direct `detail` readers (`use-survey-response.ts`, `RevealDialog.tsx`, `use-dismiss.ts`) are reworked in T022/T023.
- T013 (4): bottom-bar safe-area insets `--safe-left`/`--safe-right` are physical and not swapped under RTL (landscape notch only); left for the switch PR.
- T013 (5): T011 left `reminders/DismissDialog.tsx`'s own `OFFLINE_REASON` literal for T022.
- T013 (6): the problem copy moved verbatim from `problem-messages.ts` to `api/problem-copy.ts` (re-exported), so the ratchet, which exempts `*-copy.ts`, counts honestly.
