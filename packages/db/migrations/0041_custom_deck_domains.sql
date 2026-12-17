-- The CHECK casts purpose to text: a value added in this same transaction cannot be used (55P04).
CREATE TYPE "public"."deck_domain_status" AS ENUM('pending', 'active', 'failed');--> statement-breakpoint
ALTER TYPE "public"."magic_link_purpose" ADD VALUE 'handoff';--> statement-breakpoint
CREATE TABLE "deck_domains" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deck_id" uuid NOT NULL,
	"hostname" text NOT NULL,
	"status" "deck_domain_status" DEFAULT 'pending' NOT NULL,
	"provider_id" text NOT NULL,
	"assigned_by" uuid,
	"checked_at" timestamp (3) with time zone,
	"status_changed_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deck_domains_deck_id_uq" UNIQUE("deck_id"),
	CONSTRAINT "deck_domains_hostname_uq" UNIQUE("hostname"),
	CONSTRAINT "deck_domains_hostname_lower" CHECK ("deck_domains"."hostname" = lower("deck_domains"."hostname"))
);
--> statement-breakpoint
CREATE TABLE "deck_domain_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deck_id" uuid,
	"domain_id" uuid,
	"hostname" text NOT NULL,
	"from_status" "deck_domain_status",
	"to_status" "deck_domain_status",
	"provider_id" text NOT NULL,
	"reason" text NOT NULL,
	"actor_id" uuid,
	"sessions_ended" integer DEFAULT 0 NOT NULL,
	"links_expired" integer DEFAULT 0 NOT NULL,
	"invite_links_revoked" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deck_domain_changes_reason_chk" CHECK ("deck_domain_changes"."reason" IN ('assigned', 'activated', 'failed', 'restored', 'removed', 'deck_deleted'))
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "domain_id" uuid;--> statement-breakpoint
ALTER TABLE "magic_links" ADD COLUMN "domain_id" uuid;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "domain_id" uuid;--> statement-breakpoint
ALTER TABLE "deck_domains" ADD CONSTRAINT "deck_domains_deck_id_decks_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."decks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_domains" ADD CONSTRAINT "deck_domains_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_domain_changes" ADD CONSTRAINT "deck_domain_changes_deck_id_decks_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."decks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_domain_changes" ADD CONSTRAINT "deck_domain_changes_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deck_domain_changes_deck_idx" ON "deck_domain_changes" USING btree ("deck_id","created_at");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_domain_id_deck_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."deck_domains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_domain_id_deck_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."deck_domains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_domain_id_deck_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."deck_domains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_domain_id_idx" ON "sessions" USING btree ("domain_id");--> statement-breakpoint
CREATE INDEX "magic_links_domain_id_idx" ON "magic_links" USING btree ("domain_id");--> statement-breakpoint
CREATE INDEX "push_subscriptions_domain_id_idx" ON "push_subscriptions" USING btree ("domain_id");--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_handoff_domain" CHECK ("magic_links"."purpose"::text <> 'handoff' or "magic_links"."domain_id" is not null);
--> statement-breakpoint
CREATE TRIGGER deck_domains_set_updated_at BEFORE UPDATE ON deck_domains FOR EACH ROW EXECUTE FUNCTION set_updated_at();
