-- Lossy: link_invite users are mapped to deck_invite.
UPDATE "users" SET "registered_via" = 'deck_invite' WHERE "registered_via" = 'link_invite';
ALTER TYPE "public"."registration_reason" RENAME TO "registration_reason_old";
CREATE TYPE "public"."registration_reason" AS ENUM('deck_invite', 'waitlist_invite', 'open_sign_in');
ALTER TABLE "users" ALTER COLUMN "registered_via" TYPE "public"."registration_reason" USING "registered_via"::text::"public"."registration_reason";
DROP TYPE "public"."registration_reason_old";
