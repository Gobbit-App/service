---
date: 2026-12-27
kind: ux
class: dead-end-page
areas: apps/api/src/public/pages.ts, apps/api/src/services/public-pages.service.ts
caught_by: e2e:full
guard: apps/api/test/host-resolve.int.test.ts, e2e/tests/full/custom-domain-hosts.spec.ts
---

# A signed-out member on a deck's own domain got "Not found" with no way back to the card

- **Cause**: on a deck host a signed-out visitor gets the public pages, so a link to a members-only card (from a reminder mail, for example) answers the shared 404 page. Its only link went to `/`, so the card's address was gone by the time the member signed in.
- **Fix**: on a deck host that page also links to `/sign-in?next=<the requested path>`. It does so for every missing, hidden or foreign address, so the link says nothing about what exists.
- **Missed because**: the spec asked only that the 404 reveal nothing; nobody walked through it as a member who is signed out.
- **Next time**: for each page that hides something from strangers, check what a signed-out member who may see it can do next.
