ALTER TABLE "magic_links" ADD COLUMN "waitlist_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD COLUMN "invite_expires_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD COLUMN "deck_invite_id" uuid;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD COLUMN "invite_mailed_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD COLUMN "registered_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_waitlist_entry_id_waitlist_entries_id_fk" FOREIGN KEY ("waitlist_entry_id") REFERENCES "public"."waitlist_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_deck_invite_id_deck_invites_id_fk" FOREIGN KEY ("deck_invite_id") REFERENCES "public"."deck_invites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_waitlist_sign_in" CHECK ("magic_links"."waitlist_entry_id" is null or "magic_links"."purpose" = 'sign_in');--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_registered_is_invited" CHECK ("waitlist_entries"."registered_at" IS NULL OR "waitlist_entries"."status" = 'invited');--> statement-breakpoint
UPDATE "waitlist_entries" SET "invite_expires_at" = "invited_at" + interval '7 days' WHERE "status" = 'invited';--> statement-breakpoint
UPDATE "waitlist_entries" w SET "registered_at" = m.first_used FROM (SELECT "email", min("used_at") AS first_used FROM "magic_links" WHERE "used_at" IS NOT NULL GROUP BY "email") m WHERE w."status" = 'invited' AND m."email" = w."email";
