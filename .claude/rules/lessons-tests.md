---
paths:
  - "**/*.test.{ts,tsx}"
  - "e2e/**"
---

Lessons from past bugs (`docs/bugs/`):

- [flaky-test] Await every element that can render later (`findBy*`), even after another awaited query; lazy chunks need longer timeouts.
