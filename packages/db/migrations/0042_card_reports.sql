CREATE TYPE "public"."card_report_reason" AS ENUM('wrong', 'broken_link', 'inappropriate', 'other');--> statement-breakpoint
CREATE TYPE "public"."card_report_state" AS ENUM('open', 'fixed', 'dismissed', 'card_removed');--> statement-breakpoint
CREATE TABLE "card_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deck_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"reporter_user_id" uuid,
	"from_visitor" boolean DEFAULT false NOT NULL,
	"reason" "card_report_reason" NOT NULL,
	"note" text,
	"state" "card_report_state" DEFAULT 'open' NOT NULL,
	"closed_by_user_id" uuid,
	"closed_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_reports_note_len_chk" CHECK ("card_reports"."note" IS NULL OR char_length("card_reports"."note") <= 500),
	CONSTRAINT "card_reports_other_note_chk" CHECK ("card_reports"."reason" <> 'other' OR "card_reports"."note" IS NOT NULL),
	CONSTRAINT "card_reports_visitor_chk" CHECK (NOT "card_reports"."from_visitor" OR "card_reports"."reporter_user_id" IS NULL),
	CONSTRAINT "card_reports_closed_chk" CHECK (("card_reports"."state" = 'open') = ("card_reports"."closed_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "card_reports" ADD CONSTRAINT "card_reports_deck_id_decks_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."decks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_reports" ADD CONSTRAINT "card_reports_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_reports" ADD CONSTRAINT "card_reports_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_reports" ADD CONSTRAINT "card_reports_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_reports_open_member_uq" ON "card_reports" USING btree ("item_id","reporter_user_id") WHERE "card_reports"."state" = 'open' AND "card_reports"."reporter_user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "card_reports_deck_open_idx" ON "card_reports" USING btree ("deck_id","item_id") WHERE "card_reports"."state" = 'open';--> statement-breakpoint
CREATE INDEX "card_reports_item_open_idx" ON "card_reports" USING btree ("item_id") WHERE "card_reports"."state" = 'open';--> statement-breakpoint
CREATE INDEX "card_reports_reporter_idx" ON "card_reports" USING btree ("reporter_user_id","created_at");--> statement-breakpoint
CREATE INDEX "card_reports_visitor_deck_idx" ON "card_reports" USING btree ("deck_id","created_at") WHERE "card_reports"."from_visitor";--> statement-breakpoint
CREATE INDEX "card_reports_closed_idx" ON "card_reports" USING btree ("closed_at") WHERE "card_reports"."state" <> 'open';
--> statement-breakpoint
CREATE TRIGGER card_reports_set_updated_at BEFORE UPDATE ON card_reports FOR EACH ROW EXECUTE FUNCTION set_updated_at();
