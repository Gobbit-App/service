-- Back to 0038: the mail-send log (provider-cap gauges) is dropped.
DROP INDEX IF EXISTS "mail_sends_created_idx";
DROP TABLE IF EXISTS "mail_sends";
