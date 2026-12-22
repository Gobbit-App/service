---
paths:
  - "packages/shared/src/rich-text/**"
  - "apps/api/src/rich-text/**"
  - "apps/api/src/public/rich-text-css.ts"
  - "apps/web/src/editor/rich/**"
  - "apps/web/src/cards/TextCard.tsx"
  - "apps/web/src/cards/rich-text.css"
---

Lessons from past bugs (`docs/bugs/`):

- [markdown-roundtrip] Test editor changes by building the document as typed, serialising and parsing it again, not only from Markdown strings.
- [fix-side-effect] A change to body CSS or a remark plugin affects app and public pages: check ordinary multi-line content in both.
- [rtl-layout] List items pick their own direction: keep marker room on both sides, no `dir` on `ul`/`ol`, and screenshot mixed Hebrew/English lists.
