ALTER TABLE "magic_links" DROP CONSTRAINT "magic_links_sets_password_sign_in";
--> statement-breakpoint
ALTER TABLE "magic_links" DROP COLUMN "sets_password";
--> statement-breakpoint
DROP TABLE "password_credentials";
