# Bug log

One short entry per reported bug, so later work learns from it without reading all of it.
The `bugfix` skill (`.claude/skills/bugfix`) writes and reads it.

## Three layers

| Layer | Where | Loaded into a session |
|-------|-------|-----------------------|
| Entries | `docs/bugs/log/YYYY-MM-DD-slug.md` | Never by default; searched when fixing or planning |
| Lessons | `.claude/rules/lessons-<area>.md` | Only when a file matching the rule's `paths` is read or edited |
| Guards | a test, lint rule or CHECK constraint | Never; it just fails |

A lesson should move down this table: once a test or check enforces it, delete the bullet.

## Entry format

At most 40 lines. The repository is public: no personal data, no quotes from private messages, and
nothing about an unfixed security hole (see `SECURITY.md`).

```markdown
---
date: 2026-01-31
kind: ui            # ui | ux | logic
class: rtl-layout   # kind of mistake, kebab-case; reuse an existing one when it fits
areas: apps/web/src/cards/TextCard.tsx, apps/web/src/styles.css
caught_by: screenshot   # cheapest check that would have caught it: unit | int | e2e:smoke | e2e:full | screenshot | review
guard: apps/web/src/x.test.ts   # file(s) that now fail if it returns, or "none: <why>"
---

# What was wrong, in one line

- **Cause**: the real one, not the symptom.
- **Fix**: what changed, and the commit or PR.
- **Missed because**: what the spec, plan or tests did not cover.
- **Next time**: one instruction a future session can act on.
```

## Finding entries

```bash
grep -h '^class:' docs/bugs/log/*.md | sort | uniq -c        # which mistakes repeat
grep -l 'areas:.*apps/web/src/editor' docs/bugs/log/*.md     # history of an area
grep -h -A8 '^class: rtl-layout' docs/bugs/log/*.md          # one class
```

## Limits (checked by `infra/bug-log.test.ts`)

- Every lessons file has `paths`, so none loads in every session, and every glob matches a file.
- A lessons file holds at most 8 bullets and 2000 characters. When full, merge bullets or turn one
  into a guard.
- A class with two or more entries has a lesson tagged `[class]`.
