---
date: 2026-12-29
kind: ux
class: mixed-scope-page
areas: apps/web/src/routes/d.$slug.settings.tsx, apps/web/src/settings/SettingsScreen.tsx, apps/web/src/profile/ProfilePage.tsx, apps/web/src/app/deck-menu-actions.ts
caught_by: screenshot
guard: apps/web/src/settings/SettingsScreen.test.tsx, apps/web/src/app/deck-menu-actions.test.ts, e2e/tests/full/deck-admin.spec.ts
---

# Deck settings also showed app and account settings, and app settings held password and account data

- **Cause**: D278 merged two pages to remove two look-alike icons; later features (password, export, deletion) were added to whatever "Settings" was.
- **Fix**: three pages, one scope each (deck, app, profile), and two named menu entries (D717), PR #311.
- **Missed because**: the merge was judged by navigation, not by whether each section belongs to the page's subject.
- **Next time**: put a new setting on the page of the thing it changes: the deck, this app or device, or the person.
