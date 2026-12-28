---
date: 2026-12-28
kind: logic
class: silent-input-loss
areas: packages/shared/src/import/parse-sections.ts, packages/shared/src/import/parse-csv.ts, apps/web/src/import/preview-rows.ts
caught_by: unit
guard: apps/web/src/import/preview-rows.test.ts
---

# Editing an import row with a bad source cleared the error and imported it without the source

- **Cause**: the parser dropped the invalid value and kept only an error string, which the preview's re-check did not know about; the form had no source or as-of input either.
- **Fix**: the value is kept, `rowError` checks it, and the edit form has Source and As of. (#297)
- **Missed because**: preview tests edited only rows whose fault the re-check could see.
- **Next time**: a parser keeps what it rejects, and the same check runs on parse and on edit. Other parser-only errors (unknown or repeated field, bad type) still clear on edit.
