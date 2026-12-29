---
date: 2026-12-30
kind: ui
class: expiring-link
areas: scripts/pr-artifacts.ts
caught_by: review
guard: scripts/pr-artifacts.test.ts
---

# Only the first UI walkthrough on a PR showed its screenshots

- **Cause**: GitHub renders a bare attachment link as a signed link that lives 5 minutes (measured: 200 when fresh, 404 after). A walkthrough opened later than that most likely asks for links that are already dead; the tab itself needs a sign-in and was not inspected.
- **Fix**: after publishing, `pr:artifacts` adds a query to each image link. GitHub then leaves the link alone and signs it again on every load.
- **Missed because**: the published text and every upload were correct, and the images loaded for anyone who looked straight away.
- **Next time**: check a published page again after ten minutes, not only right after publishing.
