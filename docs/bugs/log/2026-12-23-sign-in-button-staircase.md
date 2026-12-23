---
date: 2026-12-23
kind: ui
class: button-hierarchy
areas: apps/web/src/ui/SignInForm.tsx, apps/web/src/ui/PasswordSignInForm.tsx, apps/web/src/styles.css
caught_by: screenshot
guard: apps/web/src/ui/PasswordSignInForm.test.tsx, apps/web/src/ui/SignInForm.test.tsx
---

# Sign-in showed a staircase of equal outline buttons under the password form

- **Cause**: every extra action was a ghost button in a wrapping row; long labels put one per line, and the centred `.error-state` of the invite gave each its own width.
- **Fix**: one `.sign-in` column with shared edges; reset is a link under the password field, the form switch is a link, Google the only secondary button (PR #264).
- **Missed because**: screenshots of the Hebrew invite with Google on were taken and opened, and already showed centred labels and stacked buttons; they passed because the review compared with the sibling and never asked whether there was one clear primary. A later task added a third button.
- **Next time**: judge a screenshot on its own, not only against the sibling: shared edges, one primary, no staircase. Reshoot when a later task adds to the screen.
