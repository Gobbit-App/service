---
date: 2026-12-31
kind: logic
class: third-party-default
areas: apps/web/src/editor/rich/milkdown-setup.ts
caught_by: unit
guard: apps/web/src/editor/rich/commands.test.ts, e2e/tests/full/rich-text-authoring.spec.ts
---

# Inline code turned on before typing covered only the first letter, and Ctrl+E did nothing

- **Cause**: Milkdown's commonmark preset makes the code mark non-inclusive, so it does not carry on
  to the next character, and its Mod-e command declines an empty selection. Our other styles work
  both ways, and the toolbar showed code as on.
- **Fix**: the schema is extended to `inclusive: true`, and a second Mod-e binding takes the bare
  cursor.
- **Missed because**: command tests only toggled styles on a selection; no test turned a style on and
  then typed.
- **Next time**: test each editor style the way it is used: on, type several characters, off.
