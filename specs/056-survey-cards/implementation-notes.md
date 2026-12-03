# 056 implementation notes

- Migration number is 0036_surveys (rebased over main's 0033–0035 deck-invite and waitlist-invite migrations; it was 0033 when written).
- Shape rules (answer count/length/duplicates, noDeadline combos) answer 400 via the shared zod validation hook, not 422 as tasks.md T017 says; service rules (personal deck, deadline past/too far, locks) are 422/409.
- T052 (named-survey API) landed inside T037/T046; verified by T049.
