---
date: 2026-12-23
kind: ui
class: button-hierarchy
areas: apps/web/src/ui/SignInForm.tsx, apps/web/src/ui/PasswordSignInForm.tsx, apps/web/src/styles.css
caught_by: screenshot
guard: apps/web/src/ui/PasswordSignInForm.test.tsx
---

# Sign-in showed a staircase of equal outline buttons under the password form

- **Cause**: every extra action was a ghost button in a wrapping row; long labels put one per line, and the centred `.error-state` of the invite gave each its own width.
- **Fix**: one `.sign-in` column with shared edges; reset is a link under the password field, the form switch is a link, Google the only secondary button (PR #264).
- **Missed because**: the UI tasks were marked done without the screenshots they required, so the layout was never looked at.
- **Next time**: screenshot every host of a shared form (page and invite), Google on, in Hebrew, before calling it done.
