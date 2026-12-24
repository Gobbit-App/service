CREATE TABLE "password_credentials" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_credentials_hash_argon2id" CHECK ("password_credentials"."password_hash" like '$argon2id$%')
);
--> statement-breakpoint
ALTER TABLE "magic_links" ADD COLUMN "sets_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "password_credentials" ADD CONSTRAINT "password_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_sets_password_sign_in" CHECK (not "magic_links"."sets_password" or ("magic_links"."purpose" = 'sign_in' and "magic_links"."domain_id" is null));--> statement-breakpoint
CREATE TRIGGER password_credentials_set_updated_at BEFORE UPDATE ON password_credentials FOR EACH ROW EXECUTE FUNCTION set_updated_at();
