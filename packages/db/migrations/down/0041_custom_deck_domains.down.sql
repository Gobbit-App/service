-- Back to 0040: refuses while any custom domain exists; remove them first (admin) so no host is orphaned.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM deck_domains) THEN
    RAISE EXCEPTION 'cannot roll back 0041: deck_domains still has rows; remove every custom domain first';
  END IF;
END $$;
--> statement-breakpoint
DELETE FROM "magic_links" WHERE "purpose" = 'handoff';
--> statement-breakpoint
ALTER TABLE "magic_links" DROP CONSTRAINT "magic_links_handoff_domain";
--> statement-breakpoint
ALTER TABLE "magic_links" DROP CONSTRAINT "magic_links_invite_link_sign_in";
--> statement-breakpoint
ALTER TABLE "magic_links" DROP CONSTRAINT "magic_links_deck_invite_invite";
--> statement-breakpoint
ALTER TABLE "magic_links" DROP CONSTRAINT "magic_links_waitlist_sign_in";
--> statement-breakpoint
ALTER TABLE "magic_links" DROP COLUMN "domain_id";
--> statement-breakpoint
ALTER TABLE "sessions" DROP COLUMN "domain_id";
--> statement-breakpoint
ALTER TABLE "push_subscriptions" DROP COLUMN "domain_id";
--> statement-breakpoint
DROP TABLE "deck_domain_changes";
--> statement-breakpoint
DROP TABLE "deck_domains";
--> statement-breakpoint
DROP TYPE "public"."deck_domain_status";
--> statement-breakpoint
ALTER TYPE "public"."magic_link_purpose" RENAME TO "magic_link_purpose_old";
--> statement-breakpoint
CREATE TYPE "public"."magic_link_purpose" AS ENUM('sign_in', 'invite');
--> statement-breakpoint
ALTER TABLE "magic_links" ALTER COLUMN "purpose" TYPE "public"."magic_link_purpose" USING "purpose"::text::"public"."magic_link_purpose";
--> statement-breakpoint
DROP TYPE "public"."magic_link_purpose_old";
--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_invite_link_sign_in" CHECK ("invite_link_id" is null or "purpose" = 'sign_in');
--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_deck_invite_invite" CHECK ("deck_invite_id" is null or "purpose" = 'invite');
--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_waitlist_sign_in" CHECK ("waitlist_entry_id" is null or "purpose" = 'sign_in');
