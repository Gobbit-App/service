CREATE TABLE "deck_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deck_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "member_role" NOT NULL,
	"invited_by" uuid,
	"invited_by_email" boolean DEFAULT false NOT NULL,
	"invited_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"converted_at" timestamp (3) with time zone,
	"membership_id" uuid,
	"cancelled_at" timestamp (3) with time zone,
	"cancelled_by" uuid,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deck_invites_email_lower" CHECK ("deck_invites"."email" = lower("deck_invites"."email")),
	CONSTRAINT "deck_invites_closed_once" CHECK ("deck_invites"."converted_at" is null or "deck_invites"."cancelled_at" is null)
);
--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "expires_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "magic_links" ADD COLUMN "deck_invite_id" uuid;--> statement-breakpoint
ALTER TABLE "deck_invites" ADD CONSTRAINT "deck_invites_deck_id_decks_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."decks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_invites" ADD CONSTRAINT "deck_invites_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_invites" ADD CONSTRAINT "deck_invites_membership_id_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_invites" ADD CONSTRAINT "deck_invites_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deck_invites_deck_email_live_uq" ON "deck_invites" USING btree ("deck_id","email") WHERE converted_at is null and cancelled_at is null;--> statement-breakpoint
CREATE INDEX "deck_invites_email_live_idx" ON "deck_invites" USING btree ("email") WHERE converted_at is null and cancelled_at is null;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_deck_invite_id_deck_invites_id_fk" FOREIGN KEY ("deck_invite_id") REFERENCES "public"."deck_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_deck_invite_invite" CHECK ("magic_links"."deck_invite_id" is null or "magic_links"."purpose" = 'invite');--> statement-breakpoint
CREATE TRIGGER deck_invites_set_updated_at BEFORE UPDATE ON deck_invites FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
UPDATE "memberships" SET "expires_at" = now() + interval '30 days' WHERE "accepted_at" IS NULL AND "deleted_at" IS NULL;
