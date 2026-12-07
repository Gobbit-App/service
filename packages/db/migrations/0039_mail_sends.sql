CREATE TABLE "mail_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"outcome" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_sends_kind_check" CHECK ("mail_sends"."kind" IN ('sign_in', 'invite', 'waitlist', 'reminder', 'other')),
	CONSTRAINT "mail_sends_outcome_check" CHECK ("mail_sends"."outcome" IN ('sent', 'failed', 'quota'))
);
--> statement-breakpoint
CREATE INDEX "mail_sends_created_idx" ON "mail_sends" USING btree ("created_at" DESC NULLS LAST);