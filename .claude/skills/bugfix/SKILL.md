---
name: "bugfix"
description: "Fix a reported bug (UI, UX or logic) and record what it teaches. Use whenever the user reports that something is broken, wrong, confusing or looks off in the app, even in passing or with only a screenshot."
argument-hint: "<what is wrong>"
---

# Bugfix

Format, layers and limits are in `docs/bugs/README.md`; read it once before writing.

1. **Recall**. Search `docs/bugs/log/` for the area and symptom (commands in the README). Read only the entries that match. If an earlier entry covers this, say so: the earlier guard or lesson failed.
2. **Reproduce**. Write the failing test first, at the cheapest tier that can see the bug (constitution V; a production bug at the tier that would have caught it). For layout, take before screenshots.
3. **Fix the cause**. Check the other places that share it (every caller, both renderers, both directions) and fix them too.
4. **Verify**. The test passes; for UI, after screenshots at phone and desktop width. Also check ordinary content near the change.
5. **Record** one entry per bug in `docs/bugs/log/`, committed with the fix. Several reports at once get one entry each.
6. **Learn**. Pick the strongest that fits:
   - a check that catches the whole class (a ratchet like `ui-system.test.ts`, a lint rule, a CHECK constraint);
   - otherwise, if the class repeats or the lesson surprised you, one tagged bullet in `.claude/rules/lessons-<area>.md`;
   - otherwise nothing beyond the entry.
   If the bug shows a spec, template or constitution gap, propose the edit to the user rather than making it.
7. Run `pnpm test:unit`; report the cause, fix, guard and lesson in a few lines.

A request for different behaviour is a feature, not a bug: say so and follow Planning instead.
