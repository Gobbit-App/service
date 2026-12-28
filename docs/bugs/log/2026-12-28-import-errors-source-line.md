---
date: 2026-12-28
kind: ux
class: internal-terms-in-ui
areas: apps/web/src/import/preview-rows.ts, apps/web/src/import/ImportPreviewRow.tsx, apps/web/src/import/ImportResult.tsx, packages/shared/src/import/note-row.ts
caught_by: screenshot
guard: apps/web/src/import/ImportPreview.test.tsx, apps/web/src/import/ImportScreen.test.tsx
---

# Import preview showed "line 7" instead of saying which field was wrong

- **Cause**: the parser's source line numbers, meant for editing a file (CLI), were shown as they are on web cards; two reasons also named no field.
- **Fix**: no line label on a card; reasons lead with the field; failed rows are listed by title. The CLI keeps line numbers. (#297)
- **Missed because**: D190 asked for "failed rows by source line" and tests asserted it.
- **Next time**: an on-screen error names the field to change; positions in a source file belong to file tools.
