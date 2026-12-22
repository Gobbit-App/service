---
date: 2026-12-12
kind: logic
class: markdown-roundtrip
areas: apps/web/src/editor/rich/milkdown-setup.ts, apps/web/src/cards/rich-text.css, apps/api/src/public/rich-text-css.ts
caught_by: unit
guard: apps/web/src/editor/rich/milkdown-setup.test.ts
---

# Bold across a line break and typed spaces were lost after saving

- **Cause**: a mark around a line break serialises to Markdown that never parses back; leading spaces are stripped on parse.
- **Fix**: `239627a`: breaks carry no marks, indents become no-break spaces, paragraphs use `pre-wrap` in app and public CSS.
- **Missed because**: round-trip tests started from Markdown strings, not from documents as a person types them.
- **Next time**: for editor changes, build the document in the editor, serialise, and parse it again.
