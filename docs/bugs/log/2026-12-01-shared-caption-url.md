---
date: 2026-12-01
kind: ux
class: real-input-shape
areas: apps/web/src/share/share-payload.ts
caught_by: unit
guard: apps/web/src/share/share-payload.test.ts
---

# A share of "caption + link" left the link field empty

- **Cause**: only a `text` that was nothing but a URL was treated as the link; some apps send a caption and then the URL.
- **Fix**: `57d1531` moves a trailing URL to the link field and drops a caption that repeats the title.
- **Missed because**: the rule and its test assumed the input shape; the existing test asserted the unwanted result.
- **Next time**: for input from other apps, start from payload shapes real apps send.
