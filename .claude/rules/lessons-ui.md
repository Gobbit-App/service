---
paths:
  - "apps/web/src/**/*.tsx"
  - "apps/web/src/**/*.css"
---

Lessons from past bugs (`docs/bugs/`):

- [button-hierarchy] One primary and at most one secondary button per form; further actions are `variant="link"`, placed by the field they belong to. Three outline buttons wrap into a staircase.
- [button-wrap] Buttons, tabs and tools never wrap or differ in width: two or more text buttons go in `ButtonRow`. Look at the longest language at 320 and 412 px, and reject an ugly screen even if it matches its sibling.
- [second-link-renderer] Anything that renders an internal link itself maps it through `hostHref` (or renders `NavLink`): a raw path breaks on a deck's own domain.
