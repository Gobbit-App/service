CREATE TABLE "google_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_identities_user_uq" UNIQUE("user_id"),
	CONSTRAINT "google_identities_subject_uq" UNIQUE("subject")
);
--> statement-breakpoint
CREATE TABLE "google_sign_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"state_hash" text NOT NULL,
	"nonce" text NOT NULL,
	"code_verifier" text NOT NULL,
	"next" text,
	"invite_link_id" uuid,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"used_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_sign_ins_state_hash_uq" UNIQUE("state_hash"),
	CONSTRAINT "google_sign_ins_used_after_created" CHECK ("google_sign_ins"."used_at" is null or "google_sign_ins"."used_at" >= "google_sign_ins"."created_at")
);
--> statement-breakpoint
ALTER TABLE "google_identities" ADD CONSTRAINT "google_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_sign_ins" ADD CONSTRAINT "google_sign_ins_invite_link_id_deck_invite_links_id_fk" FOREIGN KEY ("invite_link_id") REFERENCES "public"."deck_invite_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "google_sign_ins_expires_idx" ON "google_sign_ins" USING btree ("expires_at");