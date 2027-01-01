-- Back to 0047: second-step methods, remembered devices and pass times are dropped.
UPDATE "ingest_jobs" SET "auto_publish" = 'held_not_publisher' WHERE "auto_publish" = 'held_second_step';
--> statement-breakpoint
ALTER TABLE "ingest_jobs" DROP CONSTRAINT "ingest_jobs_auto_publish_chk";
--> statement-breakpoint
ALTER TABLE "ingest_jobs" ADD CONSTRAINT "ingest_jobs_auto_publish_chk" CHECK ("ingest_jobs"."auto_publish" IS NULL OR "ingest_jobs"."auto_publish" IN ('published', 'held_not_publisher', 'held_needs_category', 'held_duplicate', 'held_duplicate_check_failed', 'held_publish_failed', 'held_event_unverified', 'held_survey'));
--> statement-breakpoint
ALTER TABLE "magic_links" DROP CONSTRAINT "magic_links_second_step_handoff";
--> statement-breakpoint
ALTER TABLE "magic_links" DROP COLUMN "second_step_at";
--> statement-breakpoint
ALTER TABLE "sessions" DROP COLUMN "second_step_at";
--> statement-breakpoint
ALTER TABLE "ingest_tokens" DROP COLUMN "second_step_at";
--> statement-breakpoint
DROP TABLE "authenticator_apps";
--> statement-breakpoint
DROP TABLE "passkeys";
--> statement-breakpoint
DROP TABLE "recovery_codes";
--> statement-breakpoint
DROP TABLE "passkey_challenges";
--> statement-breakpoint
DROP TABLE "remembered_devices";
