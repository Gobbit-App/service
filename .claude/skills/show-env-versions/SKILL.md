---
name: show-env-versions
description: Show which commit is running on staging and on production. Use when asked what is deployed, which version an environment runs, or whether production is behind staging.
---

# Show env versions

Run `bash scripts/show-env-versions.sh` and print its output as is, then one line saying whether both run the same commit. It only reads. "unreachable" means the site did not answer with a version; don't guess one.
