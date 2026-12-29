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

### PR 2

| File | Key | English | Hebrew |
| --- | --- | --- | --- |
| browse/browse-copy.ts | closeBrowse | Close browse | סגירת העיון |
| browse/browse-copy.ts | categoryChoose | Category: {name}, choose another | קטגוריה: {name}, בחירת קטגוריה אחרת |
| browse/browse-copy.ts | positionOf | {n} of {total} | {n} מתוך {total} |
| browse/browse-copy.ts | cardPosition | Card {position} | כרטיס {position} |
| browse/browse-copy.ts | previousCard | Previous card | הכרטיס הקודם |
| browse/browse-copy.ts | nextCard | Next card | הכרטיס הבא |
| browse/browse-copy.ts | fullView | Full view | תצוגה מלאה |
| browse/browse-copy.ts | closeFullView | Close full view | סגירת התצוגה המלאה |
| browse/browse-copy.ts | firstCard | this is the first card | זה הכרטיס הראשון |
| browse/browse-copy.ts | lastCard | this is the last card | זה הכרטיס האחרון |
| browse/browse-copy.ts | hintTitle | How to browse | איך מעיינים בכרטיסים |
| browse/browse-copy.ts | hintTips | Swipe up and down for cards / Swipe sideways for categories / Tap the category name to jump to another / Hold a card or tap Full view for its details | החליקו מעלה ומטה כדי לעבור בין כרטיסים / החליקו הצידה כדי לעבור בין קטגוריות / הקישו על שם הקטגוריה כדי לעבור לקטגוריה אחרת / לחיצה ארוכה על כרטיס, או הקשה על תצוגה מלאה, מציגות את פרטיו |
| browse/browse-copy.ts | gotIt | Got it | הבנתי |
| browse/browse-copy.ts | endAll | You've seen every card | ראיתם את כל הכרטיסים |
| browse/browse-copy.ts | endIn | That's all in {name} | אלה כל הכרטיסים בקטגוריה {name} |
| browse/browse-copy.ts | continueTo | Continue to {name} | המשיכו אל {name} |
| browse/browse-copy.ts | backToList | Back to the list | חזרה לרשימה |
| browse/browse-copy.ts | loadingCards | Loading cards… | הכרטיסים נטענים… |
| browse/browse-copy.ts | offline | You're offline and these cards aren't saved on this device yet. | אין חיבור לרשת, והכרטיסים האלה עדיין לא נשמרו במכשיר הזה. |
| browse/browse-copy.ts | loadError | Something went wrong loading these cards. | משהו השתבש בטעינת הכרטיסים האלה. |
| browse/browse-copy.ts | notFound | That card isn't available here | הכרטיס הזה לא זמין כאן |
| browse/browse-copy.ts | sourceTitle | Source | מקור |
| browse/browse-copy.ts | detailsTitle | Details | פרטים |
| browse/browse-copy.ts | noDetails | No details found for this card. | לא נמצאו פרטים לכרטיס הזה. |
| browse/browse-copy.ts | categories | Categories | קטגוריות |
| browse/browse-copy.ts | type | Type | סוג |
| browse/browse-copy.ts | none | None | אין |
| browse/browse-copy.ts | browseCategory | Browse {name} | עיון בקטגוריה {name} |
| browse/browse-copy.ts | sourceKinds.manual | Added by hand | נוסף ידנית |
| browse/browse-copy.ts | sourceKinds.link | Saved from a link | נשמר מקישור |
| browse/browse-copy.ts | sourceKinds.share | Shared from another app | שותף מאפליקציה אחרת |
| browse/browse-copy.ts | sourceKinds.email | Sent by email | נשלח בדוא״ל |
| browse/browse-copy.ts | sourceKinds.telegram | Sent from Telegram | נשלח מטלגרם |
| browse/browse-copy.ts | sourceKinds.import | Imported | יובא |
| browse/browse-copy.ts | sourceKinds.mcp | Added by an assistant | נוסף על ידי עוזר |
| browse/browse-copy.ts | types.text | Text | טקסט |
| browse/browse-copy.ts | types.link | Link | קישור |
| browse/browse-copy.ts | types.media | Media | מדיה |
| browse/browse-copy.ts | types.table | Table | טבלה |
| browse/browse-copy.ts | types.calc | Calculator | מחשבון |
| browse/browse-copy.ts | types.reminder | Reminder | תזכורת |
| browse/browse-copy.ts | types.event | Event | אירוע |
| browse/browse-copy.ts | types.survey | Survey | סקר |
| cards/card-copy.ts | categories | Categories | קטגוריות |
| cards/card-copy.ts | cardActions | Card actions | פעולות הכרטיס |
| cards/card-copy.ts | edit | Edit | עריכה |
| cards/card-copy.ts | history | History | היסטוריה |
| cards/card-copy.ts | dismiss | Dismiss | התעלמות |
| cards/card-copy.ts | addToCalendar | Add to calendar | הוספה ליומן |
| cards/card-copy.ts | addToCalendarFailed | Couldn't make the calendar file | לא הצלחנו ליצור את קובץ היומן |
| cards/card-copy.ts | extractedDetails | Extracted details | פרטים שחולצו |
| cards/card-copy.ts | entityPhone | Phone | טלפון |
| cards/card-copy.ts | entityAddress | Address | כתובת |
| cards/card-copy.ts | entityHours | Hours | שעות |
| cards/card-copy.ts | entityPrice | Price | מחיר |
| cards/card-copy.ts | entityDate | Date | תאריך |
| cards/card-copy.ts | entityPerson | Person | אדם |
| cards/card-copy.ts | entityLink | Link | קישור |
| cards/card-copy.ts | removeEntity | Remove {kind} {value} | הסרת {kind} {value} |
| cards/card-copy.ts | imageUnavailable | Image unavailable | התמונה לא זמינה |
| cards/card-copy.ts | table | Table | טבלה |
| cards/card-copy.ts | noRows | No rows | אין שורות |
| cards/card-copy.ts | invalidCard | This card can't be shown. | אי אפשר להציג את הכרטיס הזה. |
| cards/card-copy.ts | loadingCalculator | Loading calculator… | המחשבון בטעינה… |
| cards/card-copy.ts | loadingSurvey | Loading survey… | הסקר בטעינה… |
| cards/card-copy.ts | openLink | Open link | פתיחת הקישור |
| cards/card-copy.ts | everyYear | Every year | כל שנה |
| cards/card-copy.ts | linkDead | Link may be dead | ייתכן שהקישור לא פעיל |
| cards/card-copy.ts | linkChanged | Link may have changed | ייתכן שהקישור השתנה |
| cards/card-copy.ts | checked | Checked {date} | נבדק {date} |
| cards/card-copy.ts | zoomOut | Zoom out | התרחקות |
| cards/card-copy.ts | zoomIn | Zoom in | התקרבות |
| cards/card-copy.ts | atFullWidth | Already at full width | כבר ברוחב מלא |
| cards/card-copy.ts | atClosestZoom | Already at the closest zoom | כבר בהתקרבות המרבית |
| cards/card-copy.ts | openOriginal | Open original | פתיחת המקור |
| cards/card-copy.ts | close | Close | סגירה |
| cards/card-copy.ts | retry | Retry | ניסיון חוזר |
| cards/card-copy.ts | openPhotos | Open {count} photos | פתיחת {count} תמונות |
| cards/card-copy.ts | photoCount | {count} photos | {count} תמונות |
| cards/card-copy.ts | cantOpenPhotos | Couldn't open the photos. | לא הצלחנו לפתוח את התמונות. |
| cards/card-copy.ts | photoPosition | {current} of {total} | {current} מתוך {total} |
| cards/card-copy.ts | photoAlt | {title}, photo {index} of {total} | {title}, תמונה {index} מתוך {total} |
| cards/card-copy.ts | video | Video | וידאו |
| cards/card-copy.ts | audio | Audio | שמע |
| cards/card-copy.ts | read | Read | קריאה |
| cards/card-copy.ts | play | Play | ניגון |
| cards/card-copy.ts | stop | Stop | עצירה |
| cards/card-copy.ts | readingNeedsConnection | Reading needs a connection. | הקריאה דורשת חיבור לאינטרנט. |
| cards/card-copy.ts | playingNeedsConnection | Playing needs a connection. | הניגון דורש חיבור לאינטרנט. |
| cards/card-copy.ts | cantOpen | Couldn't open. | לא הצלחנו לפתוח. |
| cards/card-copy.ts | pagePosition | Page {current} of {total} | עמוד {current} מתוך {total} |
| cards/card-copy.ts | pageAlt | {label}, page {index} | {label}, עמוד {index} |
| cards/card-copy.ts | pdfPages | {pages} pages | {pages} עמודים |
| items/empty-copy.ts | favorites.title | No favorites yet | אין עדיין מועדפים |
| items/empty-copy.ts | favorites.body | Tap the star on a card to keep it here. | הקישו על הכוכב בכרטיס כדי לשמור אותו כאן. |
| items/empty-copy.ts | archived.title | Nothing archived | אין כרטיסים בארכיון |
| items/empty-copy.ts | archived.body | Archived cards show up here. | כרטיסים שהועברו לארכיון יופיעו כאן. |
| items/empty-copy.ts | links.title | No links to check | אין קישורים לבדיקה |
| items/empty-copy.ts | links.body | Links that may be dead or changed show up here. | קישורים שאולי מתים או השתנו יופיעו כאן. |
| items/empty-copy.ts | deleted.title | Nothing deleted | אין כרטיסים שנמחקו |
| items/empty-copy.ts | deleted.body | Deleted cards stay here for 30 days. | כרטיסים שנמחקו נשארים כאן במשך 30 יום. |
| items/empty-copy.ts | upcoming.title | Nothing upcoming | אין תזכורות קרובות |
| items/empty-copy.ts | upcoming.body | Reminders that are not showing yet are listed here. | תזכורות שעדיין לא מוצגות מופיעות כאן. |
| items/empty-copy.ts | category.title | No cards here yet | אין עדיין כרטיסים כאן |
| items/empty-copy.ts | category.body | This category has no cards yet. | בקטגוריה הזו אין עדיין כרטיסים. |
| items/empty-copy.ts | all.title | No cards yet | אין עדיין כרטיסים |
| items/empty-copy.ts | all.body | Cards added to this deck will show up here. | כרטיסים שיתווספו לדק הזה יופיעו כאן. |
| items/items-copy.ts | browse | Browse | עיון |
| items/items-copy.ts | loadMore | Load more | הצגת עוד |
| items/items-copy.ts | loading | Loading… | בטעינה… |
| items/items-copy.ts | loadingCards | Loading cards… | טוענים כרטיסים… |
| items/items-copy.ts | offline | You're offline and these cards aren't saved on this device yet. | אין חיבור לרשת, והכרטיסים האלה עדיין לא נשמרו במכשיר הזה. |
| items/items-copy.ts | loadFailed | Something went wrong loading these cards. | משהו השתבש בטעינת הכרטיסים. |
| items/items-copy.ts | recentlyDeleted | Recently deleted | נמחקו לאחרונה |
| items/items-copy.ts | lessThanDay | Less than a day left | נותר פחות מיום |
| items/items-copy.ts | oneDay | 1 day left | נותר יום אחד |
| items/items-copy.ts | days | {n} days left | נותרו {n} ימים |
| items/items-copy.ts | ownDeck | Your own deck | הדק שלכם |
| items/items-copy.ts | ownDeckBody | Only you see the cards you keep here. Save notes, links and lists for yourself, or start a deck to share with others. | רק אתם רואים את הכרטיסים ששמרתם כאן. אפשר לשמור פתקים, קישורים ורשימות לעצמכם, או להקים דק לשיתוף עם אחרים. |
| items/items-copy.ts | addCard | Add a card | הוספת כרטיס |
| items/items-copy.ts | startDeck | Start a deck to share | הקמת דק לשיתוף |
| items/items-copy.ts | undo | Undo | ביטול |
| items/items-copy.ts | deleteConfirm | Delete this card? You can undo it for 30 days. | למחוק את הכרטיס? אפשר לבטל את המחיקה במשך 30 יום. |
| items/items-copy.ts | lifecycleLabel.archive | Archive | העברה לארכיון |
| items/items-copy.ts | lifecycleLabel.restore | Restore | שחזור |
| items/items-copy.ts | lifecycleLabel.delete | Delete | מחיקה |
| items/items-copy.ts | lifecycleLabel.undelete | Undelete | ביטול מחיקה |
| items/items-copy.ts | lifecycleDone.archive | Card archived | הכרטיס הועבר לארכיון |
| items/items-copy.ts | lifecycleDone.restore | Card restored | הכרטיס שוחזר |
| items/items-copy.ts | lifecycleDone.delete | Card deleted | הכרטיס נמחק |
| items/items-copy.ts | lifecycleDone.undelete | Card restored | הכרטיס שוחזר |
| items/items-copy.ts | lifecycleFailed.archive | Couldn't archive the card. | לא הצלחנו להעביר את הכרטיס לארכיון. |
| items/items-copy.ts | lifecycleFailed.restore | Couldn't restore the card. | לא הצלחנו לשחזר את הכרטיס. |
| items/items-copy.ts | lifecycleFailed.delete | Couldn't delete the card. | לא הצלחנו למחוק את הכרטיס. |
| items/items-copy.ts | lifecycleFailed.undelete | Couldn't undelete the card. | לא הצלחנו לבטל את מחיקת הכרטיס. |
| items/items-copy.ts | linkCheckLabel.check | Check again | בדיקה חוזרת |
| items/items-copy.ts | linkCheckLabel.dismiss | Dismiss | סגירה |
| items/items-copy.ts | linkCheckFailed.check | Couldn't check the link. | לא הצלחנו לבדוק את הקישור. |
| items/items-copy.ts | linkCheckFailed.dismiss | Couldn't dismiss the note. | לא הצלחנו לסגור את ההערה. |
| items/items-copy.ts | linkFine | Link looks fine | הקישור נראה תקין |
| items/items-copy.ts | noteDismissed | Note dismissed | ההערה נסגרה |
| items/items-copy.ts | stillFlagged | Still flagged: {status}. | הקישור עדיין מסומן: {status}. |

Curator notes: check the action terms together, since they now come from one table (`items/items-copy.ts`): Dismiss (link note: סגירה; the reminder Dismiss in `card-copy.ts` is התעלמות), Archive (העברה לארכיון), Delete (מחיקה) and Undelete (ביטול מחיקה).

### PR 3

| File | Key | English | Hebrew |
| --- | --- | --- | --- |
| event-cards/event-card-copy.ts | status.ended | Ended · {date} | הסתיים · {date} |
| event-cards/event-card-copy.ts | status.now | Happening now | מתקיים עכשיו |
| event-cards/event-card-copy.ts | status.nowUntil | Happening now · until {until} | מתקיים עכשיו · עד {until} |
| event-cards/event-card-copy.ts | status.today | Today · {when} | היום · {when} |
| event-cards/event-card-copy.ts | status.tomorrow | Tomorrow · {when} | מחר · {when} |
| event-cards/event-card-copy.ts | status.inDays | In {days} days · {when} | בעוד {days} ימים · {when} (2: בעוד יומיים) |
| event-cards/event-card-copy.ts | zoneSuffix | {city} time | לפי שעון {city} |
| event-cards/event-card-copy.ts | mute | Mute notifications | השתקת ההתראות |
| event-cards/event-card-copy.ts | unmute | Unmute notifications | ביטול השתקת ההתראות |
| event-cards/event-card-copy.ts | muted | Notifications muted | ההתראות הושתקו |
| event-cards/event-card-copy.ts | unmuted | Notifications on | ההתראות פעילות |
| event-cards/event-card-copy.ts | muteFailed | Couldn't mute this event. | לא הצלחנו להשתיק את האירוע. |
| event-cards/event-card-copy.ts | unmuteFailed | Couldn't unmute this event. | לא הצלחנו לבטל את השתקת האירוע. |
| reminders/reminder-copy.ts | minutes | 1 minute / 2 minutes / 5 minutes | דקה / שתי דקות / 5 דקות |
| reminders/reminder-copy.ts | hours | 1 hour / 2 hours / 5 hours | שעה / שעתיים / 5 שעות |
| reminders/reminder-copy.ts | days | 1 day / 2 days / 5 days | יום / יומיים / 5 ימים |
| reminders/reminder-copy.ts | dueIn | Due in {duration} · {due} | לביצוע בעוד {duration} · {due} |
| reminders/reminder-copy.ts | overdue | Overdue by {duration} | באיחור של {duration} |
| reminders/reminder-copy.ts | showsOn | Shows on {reveal} · Due {due} | יוצג בתאריך {reveal} · לביצוע עד {due} |
| reminders/reminder-copy.ts | doneBy | Done by {name} | בוצע על ידי {name} (the viewer: בוצע על ידכם) |
| reminders/reminder-copy.ts | dismissedBy | Dismissed by {name} | התעלמות על ידי {name} (the viewer: התעלמות על ידכם) |
| reminders/reminder-copy.ts | withResolution | {line} · {resolution} | {line} · {resolution} |
| reminders/reminder-copy.ts | you | you | אתם |
| reminders/reminder-copy.ts | someone | someone | מישהו |
| reminders/reminder-copy.ts | title | Dismiss “{name}” | התעלמות מהתזכורת “{name}” |
| reminders/reminder-copy.ts | done | Done | בוצע |
| reminders/reminder-copy.ts | whatHappened | What happened? (optional) | מה קרה? (לא חובה) |
| reminders/reminder-copy.ts | offline | Dismissing needs a connection. | התעלמות דורשת חיבור לאינטרנט. |
| reminders/reminder-copy.ts | doneOffReason | turn on Done first | הפעילו קודם את "בוצע" |
| reminders/reminder-copy.ts | markDone | Mark done | סימון כבוצע |
| reminders/reminder-copy.ts | dismissOnly | Dismiss without marking done | התעלמות בלי לסמן כבוצע |
| reminders/reminder-copy.ts | markedDone | Reminder marked done | התזכורת סומנה כבוצעה |
| reminders/reminder-copy.ts | dismissed | Reminder dismissed | התעלמתם מהתזכורת |
| reminders/reminder-copy.ts | failed | Couldn't dismiss the reminder. | לא הצלחנו להתעלם מהתזכורת. |
| reminders/reminder-copy.ts | types: not-a-dismisser | You can't dismiss this reminder. | אין לכם אפשרות להתעלם מהתזכורת הזו. |
| reminders/reminder-copy.ts | types: invalid-transition | Someone already dismissed this reminder. | כבר התעלמו מהתזכורת הזו. |
| surveys/survey-copy.ts | open | Open | פתוח |
| surveys/survey-copy.ts | openUntil | Open · closes {when} | פתוח · נסגר ב-{when} |
| surveys/survey-copy.ts | closed | Closed | סגור |
| surveys/survey-copy.ts | namedNotice | Not anonymous: your username shows with your answer | לא אנונימי: שם המשתמש שלכם יוצג לצד התשובה |
| surveys/survey-copy.ts | member | Member | חבר/ה |
| surveys/survey-copy.ts | youAnswered | You answered: | עניתם: |
| surveys/survey-copy.ts | answered | {n} person / people answered | אדם אחד ענה / {n} אנשים ענו |
| surveys/survey-copy.ts | otherCount | Other: {n} | אחר: {n} |
| surveys/survey-copy.ts | loadFailed | Couldn't load the answers. | לא הצלחנו לטעון את התשובות. |
| surveys/survey-copy.ts | seeWho | See who answered | הצגת העונים |
| surveys/survey-copy.ts | seeOther | See Other answers | הצגת תשובות "אחר" |
| surveys/survey-copy.ts | resultsAtClose | Results show when the survey closes | התוצאות יוצגו כשהסקר ייסגר |
| surveys/survey-copy.ts | resultsHidden | Results are hidden | התוצאות מוסתרות |
| surveys/survey-copy.ts | take | Take survey | מענה על הסקר |
| surveys/survey-copy.ts | needUsername | You need a username to answer this survey. | כדי לענות על הסקר הזה צריך שם משתמש. |
| surveys/survey-copy.ts | setUsername | Set a username | הגדרת שם משתמש |
| surveys/survey-copy.ts | yourAnswer | Your answer | התשובה שלכם |
| surveys/survey-copy.ts | other | Other | אחר |
| surveys/survey-copy.ts | otherAnswer | Other answer | תשובה אחרת |
| surveys/survey-copy.ts | send | Send answer | שליחת התשובה |
| surveys/survey-copy.ts | sendFailed | Couldn't send your answer. | לא הצלחנו לשלוח את התשובה. |
| surveys/survey-copy.ts | unavailable | This survey isn't available. | הסקר הזה לא זמין. |
| surveys/survey-copy.ts | revealConfirm | Show results to everyone now? This can't be undone. | להציג עכשיו את התוצאות לכולם? אי אפשר לבטל את הפעולה. |
| surveys/survey-copy.ts | revealFailed | Couldn't show the results. | לא הצלחנו להציג את התוצאות. |
| surveys/survey-copy.ts | showResults | Show results now | הצגת התוצאות עכשיו |

### PR 4

| File | Key | English | Hebrew |
| --- | --- | --- | --- |
| browse/browse-copy.ts | closeCategories | Close categories | סגירת הקטגוריות |
| browse/browse-copy.ts | cardCount | 1 card / 2 cards / 5 cards | כרטיס אחד / שני כרטיסים / 5 כרטיסים |
| browse/browse-copy.ts | bannerCategory | {name} · {count} | {name} · {count} |
| browse/browse-copy.ts | categoryWithCount | {name}, {count} | {name}, {count} |
| browse/browse-copy.ts | noNextCategory | No next category | אין קטגוריה הבאה |
| browse/browse-copy.ts | noPreviousCategory | No previous category | אין קטגוריה קודמת |
| browse/browse-copy.ts | detected.email | Email {text} | שליחת דוא״ל אל {text} |
| browse/browse-copy.ts | detected.phone | Call {text} | התקשרות אל {text} |
| browse/browse-copy.ts | detected.url | Open {text} | פתיחת {text} |
| browse/browse-copy.ts | detected.number | Copy {text} | העתקת {text} |
| browse/browse-copy.ts | copied | Copied | הועתק |
| browse/browse-copy.ts | copyFailed | Couldn't copy that number | לא הצלחנו להעתיק את המספר |
| cards/card-copy.ts | showMore | Show more | הצגת עוד |
| cards/card-copy.ts | showLess | Show less | הצגת פחות |
| cards/card-copy.ts | clampToggle | {label}: {title} | {label}: {title} |
| cards/card-copy.ts | source | Source: {host} | מקור: {host} |
| cards/card-copy.ts | fileUnavailable | File unavailable | הקובץ לא זמין |
| cards/card-copy.ts | stillProcessing | Still processing. Try again shortly. | הקובץ עדיין בעיבוד. נסו שוב בעוד רגע. |
| cards/report-copy.ts | privacy | Only the deck's curators see your report. | רק בעלי הדק ומנהלי התוכן רואים את הדיווח. |
| cards/report-copy.ts | alreadyReported | You have already reported this card. | כבר דיווחתם על הכרטיס הזה. |
| cards/report-copy.ts | sent | Report sent. Only the deck's curators see it. | הדיווח נשלח. רק בעלי הדק ומנהלי התוכן רואים אותו. |
| cards/report-copy.ts | updated | Report updated. Only the deck's curators see it. | הדיווח עודכן. רק בעלי הדק ומנהלי התוכן רואים אותו. |
| cards/report-copy.ts | fixedHeading | Your reports | הדיווחים שלכם |
| cards/report-copy.ts | fixedNotice | Your report was fixed | הדיווח שלכם טופל |
| deck-header/deck-header-copy.ts | breadcrumb | Breadcrumb | נתיב ניווט |
| deck-header/deck-header-copy.ts | switchDeck | Switch deck | החלפת דק |
| deck-header/deck-header-copy.ts | allDecks | All decks | כל הדקים |
| deck-header/deck-header-copy.ts | categoryLabel | Category: {name} | קטגוריה: {name} |
| deck-header/deck-header-copy.ts | closeSearch | Close search | סגירת החיפוש |
| deck-header/deck-header-copy.ts | searchPlaceholder | Search cards… | חיפוש כרטיסים… |
| deck-header/deck-header-copy.ts | decks | Decks | דקים |
| deck-header/deck-header-copy.ts | noDecks | No decks yet | עדיין אין דקים |
| deck-header/deck-header-copy.ts | loadingDecks | Loading decks… | הדקים בטעינה… |
| deck-header/deck-header-copy.ts | decksOffline | You're offline and your decks aren't saved on this device yet. | אין חיבור לרשת, והדקים שלכם עדיין לא נשמרו במכשיר הזה. |
| deck-header/deck-header-copy.ts | decksFailed | Couldn't load your decks. | לא הצלחנו לטעון את הדקים שלכם. |
| deck-header/deck-header-copy.ts | deckName | Deck name | שם הדק |
| deck-header/deck-header-copy.ts | createDeck | Create deck | יצירת דק |
| deck-header/deck-header-copy.ts | creating | Creating… | יוצרים… |
| deck-header/deck-header-copy.ts | createFailed | Couldn't create the deck. | לא הצלחנו ליצור את הדק. |
| deck-header/deck-header-copy.ts | cancel | Cancel | ביטול |
| deck-header/deck-header-copy.ts | loadingDeck | Loading deck… | הדק בטעינה… |
| deck-header/deck-header-copy.ts | deckUnavailable | Deck unavailable | הדק לא זמין |
| deck-header/deck-header-copy.ts | loadingCard | Loading card… | הכרטיס בטעינה… |
| deck-header/deck-header-copy.ts | cardUnavailable | Card unavailable | הכרטיס לא זמין |
| deck-header/deck-header-copy.ts | cardDeleted | This card was deleted. | הכרטיס הזה נמחק. |
| deck-header/deck-header-copy.ts | card | Card | כרטיס |
| deck-header/deck-header-copy.ts | moreFrom | More from {name} | עוד מתוך {name} |
| deck-header/deck-header-copy.ts | moreFromThisDeck | More from this deck | עוד מתוך הדק הזה |
| lib/access-copy.ts | noAccess | You don't have access — ask the person who shared it. | אין לכם גישה. בקשו אותה ממי ששיתפו אתכם. |
| lib/access-copy.ts | offline.card | You're offline and this card isn't saved on this device yet. | אין חיבור לרשת, והכרטיס הזה עדיין לא נשמר במכשיר הזה. |
| lib/access-copy.ts | offline.deck | You're offline and this deck isn't saved on this device yet. | אין חיבור לרשת, והדק הזה עדיין לא נשמר במכשיר הזה. |
| lib/access-copy.ts | failed.card | Couldn't load this card. | לא הצלחנו לטעון את הכרטיס הזה. |
| lib/access-copy.ts | failed.deck | Couldn't load this deck. | לא הצלחנו לטעון את הדק הזה. |
| notifications/notifications-copy.ts | title | Notifications | התראות |
| notifications/notifications-copy.ts | bellPending | Notifications, {pending} pending | התראות, {pending} ממתינות |
| notifications/notifications-copy.ts | bellOverdue | Notifications, {pending} pending, {overdue} overdue | התראות, {pending} ממתינות, {overdue} באיחור |
| notifications/notifications-copy.ts | waiting | Waiting on you | ממתין לכם |
| notifications/notifications-copy.ts | nothingWaiting | Nothing waiting on you | שום דבר לא ממתין לכם |
| notifications/notifications-copy.ts | comingUp | Coming up | אירועים קרובים |
| notifications/notifications-copy.ts | upcoming | Upcoming | בקרוב |
| notifications/notifications-copy.ts | loading | Loading notifications… | ההתראות בטעינה… |
| notifications/notifications-copy.ts | offline | You're offline. Notifications need a connection the first time. | אין חיבור לרשת. בפעם הראשונה צריך חיבור כדי לטעון את ההתראות. |
| notifications/notifications-copy.ts | loadFailed | Couldn't load your notifications. | לא הצלחנו לטעון את ההתראות שלכם. |
| notifications/notifications-copy.ts | stale | Showing the last known list | מוצגת הרשימה האחרונה שנשמרה |
| notifications/notifications-copy.ts | withDeck | {deck} · {line} | {deck} · {line} |
| notifications/notifications-copy.ts | shows | Shows {reveal} · Due {due} | יוצג בתאריך {reveal} · לביצוע עד {due} |
| saved/saved-copy.ts | filterGroup | Filter | סינון |
| saved/saved-copy.ts | filters.all.name | All | הכול |
| saved/saved-copy.ts | filters.all.emptyTitle | Nothing saved yet | אין עדיין כרטיסים שמורים |
| saved/saved-copy.ts | filters.all.emptyBody | Tap Favorite, Like or Useful on a card to find it here. | הקישו על הכוכב, על "אהבתי" או על "שימושי" בכרטיס כדי למצוא אותו כאן. |
| saved/saved-copy.ts | filters.favorite.name | Favorites | מועדפים |
| saved/saved-copy.ts | filters.favorite.emptyTitle | Nothing under Favorites yet | אין עדיין מועדפים |
| saved/saved-copy.ts | filters.favorite.emptyBody | Tap Favorite on a card to find it here. | הקישו על הכוכב בכרטיס כדי למצוא אותו כאן. |
| saved/saved-copy.ts | filters.like.name | Liked | אהבתי |
| saved/saved-copy.ts | filters.like.emptyTitle | Nothing under Liked yet | אין עדיין כרטיסים שאהבתם |
| saved/saved-copy.ts | filters.like.emptyBody | Tap Like on a card to find it here. | הקישו על "אהבתי" בכרטיס כדי למצוא אותו כאן. |
| saved/saved-copy.ts | filters.useful.name | Useful | שימושי |
| saved/saved-copy.ts | filters.useful.emptyTitle | Nothing under Useful yet | אין עדיין כרטיסים שסימנתם כשימושיים |
| saved/saved-copy.ts | filters.useful.emptyBody | Tap Useful on a card to find it here. | הקישו על "שימושי" בכרטיס כדי למצוא אותו כאן. |
| saved/saved-copy.ts | marks.favorite | Favorite | במועדפים |
| saved/saved-copy.ts | marks.like | Liked | אהבתי |
| saved/saved-copy.ts | marks.useful | Useful | שימושי |
| saved/saved-copy.ts | loading | Loading Saved… | השמורים בטעינה… |
| saved/saved-copy.ts | offline | You're offline. Saved needs a connection the first time. | אין חיבור לרשת. בפעם הראשונה, מסך השמורים דורש חיבור. |
| saved/saved-copy.ts | loadFailed | Couldn't load Saved. | לא הצלחנו לטעון את השמורים. |
| saved/saved-copy.ts | stale | Showing the last known list | מוצגת הרשימה האחרונה שנשמרה |
| saved/saved-copy.ts | updateFailed | Couldn't update the list. | לא הצלחנו לעדכן את הרשימה. |
| saved/saved-copy.ts | moreFailed | Couldn't load more. | לא הצלחנו לטעון עוד כרטיסים. |
| search/ask-copy.ts | hint | Ask a question and get an answer from the cards in this deck. | שאלו שאלה וקבלו תשובה מהכרטיסים שבדק הזה. |
| search/ask-copy.ts | thinking | Thinking… | בחשיבה… |
| search/ask-copy.ts | failed | Couldn't answer | לא הצלחנו לענות |
| search/ask-copy.ts | nothing | Nothing in this deck answers that | אין בדק הזה תשובה לשאלה |
| search/ask-copy.ts | sources | Sources | מקורות |
| search/ask-copy.ts | rateLimited | You've asked a lot this hour — try again later. | שאלתם הרבה בשעה האחרונה. נסו שוב מאוחר יותר. |
| search/ask-copy.ts | unavailable | Ask is unavailable right now. | אי אפשר לשאול שאלות כרגע. |
| search/ask-copy.ts | timeout | That took too long — try again. | זה לקח יותר מדי זמן. נסו שוב. |
| search/ask-copy.ts | offline | Ask needs a connection. | שאלה דורשת חיבור לאינטרנט. |
| search/ask-copy.ts | generic | Something went wrong asking that. | משהו השתבש בשאלה הזאת. |
| search/search-copy.ts | search | Search | חיפוש |
| search/search-copy.ts | ask | Ask | שאלה |
| search/search-copy.ts | searchMode | Search mode | מצב חיפוש |
| search/search-copy.ts | recentSearches | Recent searches | חיפושים אחרונים |
| search/search-copy.ts | searchThisDeck | Search this deck | חיפוש בדק הזה |
| search/search-copy.ts | typeHint | Type a word, a name or a number. | הקלידו מילה, שם או מספר. |
| search/search-copy.ts | needsConnection | Search needs a connection | החיפוש דורש חיבור לאינטרנט |
| search/search-copy.ts | offlineHint | Recent searches are below; results appear when you're back online. | החיפושים האחרונים מופיעים למטה. התוצאות יופיעו כשהחיבור יחזור. |
| search/search-copy.ts | searching | Searching… | בחיפוש… |
| search/search-copy.ts | searchFailed | Something went wrong searching. | משהו השתבש בחיפוש. |
| search/search-copy.ts | noMatch | No cards match “{q}” | אין כרטיסים שמתאימים ל"{q}" |
| search/search-copy.ts | noMatchHint | Try fewer or different words. | נסו פחות מילים, או מילים אחרות. |
| search/search-copy.ts | tagText | text | מילים |
| search/search-copy.ts | tagMeaning | meaning | משמעות |
| search/search-copy.ts | matchedWords | Matched the words | התאמה לפי המילים |
| search/search-copy.ts | matchedMeaning | Matched the meaning | התאמה לפי המשמעות |
| ui/deck-views-copy.ts | all | All | הכול |
| ui/deck-views-copy.ts | favorites | Favorites | מועדפים |
| ui/deck-views-copy.ts | archived | Archived | בארכיון |
| ui/deck-views-copy.ts | links | Links to check | קישורים לבדיקה |
| ui/deck-views-copy.ts | to-check | Cards to check | כרטיסים לבדיקה |
| ui/ui-copy.ts | member | Member | חבר/ה |
| ui/ui-copy.ts | addedBy | Added by {name} | נוסף על ידי {name} |
| ui/ui-copy.ts | characters | {used} / {max} characters | {used} מתוך {max} תווים |
| ui/ui-copy.ts | bytes | {used} / {max} bytes | {used} מתוך {max} בתים |

Curator notes: "Ask" is שאלה (the mode and the messages); "Thinking…" and "Searching…" use the "ב…" form (בחשיבה…, בחיפוש…); the bell reads "{pending} ממתינות" for one as well, as the English does; the `report-copy.ts` rows are 064 strings reworded to the plural address and to "דק", and the same "חפיסה" → "דק" change was made in `lib/auth-error-host-copy.ts` and in the API's `middleware/host-resolve.ts` and `public/page-copy.ts`.

## Deviations

- T003 (a): the contract lists the personal deck's top-level ids (`/browse`, `/c/$category`, `/favorites`, `/upcoming`, `/archived`, `/search`, `/new`, `/shares`, `/review`, `/import`, `/links`, `/log`), but they are not in `FileRoutesById`; left out of both lists.
- T003 (b): `/account/reopen`, `/admin/decks` and `/settings_/delete` (added by 060) are in `ENGLISH_ROUTES`, since no 061 task gives them Hebrew copy (FR-010).
- T013 (1): `useFrameLanguage` is router-tolerant (try/catch around `useRouterState`, `shortcut:` comment) because existing component tests render without a router, so "existing tests pass unchanged" holds.
- T013 (2): `CardSource.tsx` now uses `useFrameLanguage()` (switched from `useReaderLanguage()`; its existing tests pass).
- T013 (3): `api-error.ts` is unchanged: `ApiError.message` still carries the server title, but the web helpers (`problemMessages`, `lifecycleErrorMessage`) never read it in the Hebrew frame; direct `detail` readers (`use-survey-response.ts`, `RevealDialog.tsx`, `use-dismiss.ts`) are reworked in T022/T023.
- T013 (4): bottom-bar safe-area insets `--safe-left`/`--safe-right` are physical and not swapped under RTL (landscape notch only); left for the switch PR.
- T013 (5): T011 left `reminders/DismissDialog.tsx`'s own `OFFLINE_REASON` literal for T022.
- T013 (6): the problem copy moved verbatim from `problem-messages.ts` to `api/problem-copy.ts` (re-exported), so the ratchet, which exempts `*-copy.ts`, counts honestly.
- T017 (1): `items/items-copy.ts` is the single source for the lifecycle and link-check labels; `CardActionBar` reads it and `card-copy.ts` no longer has archive/restore/delete/undelete/checkAgain (the reminder Dismiss stays in `card-copy.ts`).
- T017 (2): `stillFlagged(status)` still embeds the English `LINK_HEALTH_COPY` status inside the Hebrew sentence (fix in a later task).
- T017 (3): still English: `CardSourceLink`, `CoverBar`, `CreatorAvatar` and `MediaUnavailable` (later reader tasks, inside the cards folder; they stay in the counted baselines), and `mute.label` (`event-cards/use-event-mute-toggle`) and `SHOW_RESULTS_LABEL` (`surveys/RevealDialog`), owned by the events and surveys tasks.
- T017 (4): added `browse-copy.cardPosition` ("Card {position}") so the Browse live region reads in the frame language.
- PR 2 screenshots: the Browse "All" stop was an English literal in `browse/category-cycle.ts` that the ratchet cannot see (it counts only strings with a space, so single words slip through). `categoryCycle` now takes the label and `BROWSE_COPY.allCategories` ("All" / "הכול") supplies it. The same single-word literals remain in `ui/deck-views.ts` `FIXED_LABELS` (All, Favorites, Archived, Links to check), used by the deck header and switcher: they belong to T027 (PR 4), and every PR's screenshots should be checked for other single-word English the ratchet misses.
- The relative time ("1 minute ago") follows the browser's locale (D591), so a Hebrew frame in an English browser shows a mixed line such as "נוסף 1 minute ago"; the word order reads correctly once PR 6 sets `dir`.
- Amendment 2026-12-29 ([plan.md](plan.md#amendment-2026-12-29)): facts that main overtook (migration number, route ids) were corrected in place; `/saved` and `/settings_/delete` join the reader, which supersedes T003 (b) for the latter; the activity log leaves the reader ratchet because its only route is English (FR-010).
- T021 (1): `formatEventWhen` shortened a same-month all-day range by dropping the last word, which broke month-first locales now that `EventCard` passes the device locale; it drops the month only when it comes last.
- T021 (2): the city in the time-zone note stays in Latin letters (it comes from the zone id), in both languages.
- T021 (3): the card menu renders in a portal outside `.app`, so PR 6 (T054) must set its `dir` too; the dismiss and reveal dialogs sit inside `.app` and inherit it.
- T022 (1): dismiss errors now fall back to `lifecycleErrorMessage`; one English text changes: a 403 without a dismiss type reads "You don't have permission to do that." instead of the server's detail.
- T022 (2): the Hebrew copy stands for the viewer with `אתם` and turns it into `על ידכם`, so a member whose name is exactly `אתם` would read as the viewer.
- T022 (3): `use-card-lifecycle.ts` and `use-link-check-run.ts` (PR 2) called `lifecycleErrorMessage` without the language, so a Hebrew toast could end in English; both pass it now.
- T022 (4): the Hebrew dialog title keeps curly quotes while other Hebrew copy uses straight ones; for the curator.
- T023 (1): the lines of a named survey ("{answer}: {names}") are single strings, isolated in Hebrew with Unicode marks instead of `<bdi>`, and in Hebrew they follow the frame's direction rather than `dir="auto"`.
- T023 (2): reveal errors now go through `lifecycleErrorMessage`, so in English a lost connection adds "Check your connection and try again." and 403/404 use the shared wording.
- T023 (3): the character counter in the survey's "Other" field (`editor/fields/LimitMeter`) is still English past 80% of the limit; added to T066.
- T024 (1): `lifecycleErrorMessage` and `surveyResponseErrorMessage` now require the language, so a caller that forgets it fails typecheck (the T022 (3) mistake). `problemMessages` keeps its English default: its other callers are English screens.
- T024 (2): the public survey line (`apps/api/src/public/page-copy.ts`, 054) said `חבילה` for deck; changed to `דק`, the word used everywhere else.
- T025 (1): the answer is `dir="auto"` and citations, recent searches and the not-grounded answer sit in `<bdi>`; this also applies in the English frame, so a Hebrew answer there is now right-aligned.
- T025 (2): the send icon is not mirrored; T056 decides on directional icons.
- T026 (1): the "Your report was fixed" row and the report sheet follow the reader's language, not the deck's (FR-005; they were the deck's in 064, D639 and D644). Until the Hebrew switch (D595, PR 6) members of Hebrew decks therefore see both in English. `docs/design/card-lifecycle.md` says so.
- T026 (2): the Hebrew report strings of 064 were singular and said "חפיסה" for deck; now plural address and "דק" like the rest, here and in the sign-in error host copy, `host-resolve.ts` and the public page copy.
- T027 (1): in Hebrew a failed "Create deck" shows one general sentence, because the server's reason arrives as English text; the reason is lost there. English is unchanged.
- T027 (2): found, not fixed (predates 061): a deck whose name has no Latin letters or digits can't be created. `decks.service.ts` `create` derives the slug from the name, gets an empty one and answers 400; categories have a fallback (D445). To fix before Hebrew is switched on.
- T028: what the ratchet still counts in `ui`, `lib`, `api`, `items`, `event-cards`, `cards` and `browse` is code (selectors, log lines, templates, `Promise`) or used only by the editor (`pageCount`), not reader words; T033's parser scan replaces it. The two `routes` are the settings and profile titles (PR 5).
- PR 4 screenshots, for T064: in the right-to-left frame a Latin category name ("General") sits on the left of the category list, because the row button is `dir="auto"`, and a bare URL on a link card shows its last slash on the wrong side.
