# Implementation notes

- Resend quotas (checked at resend.com/docs/knowledge-base/account-quotas-and-limits): the daily quota is a UTC calendar day, resetting at midnight UTC, so UTC day counts match. The monthly quota follows the account's billing cycle, which is not guaranteed to start on the 1st; the UTC calendar month is an approximation of it, so the monthly gauge may differ near cycle boundaries (D565 follow-up if it matters).
- Resend counts each To/CC/BCC recipient and each received email against the quotas; we count one row per send attempt, so the gauges can under-count multi-recipient sends (our mails have one recipient).
- A retried reminder may count twice (idempotency key drops the duplicate at the provider); accepted, an over-count only warns early.
