CREATE TABLE "account_deletions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"closed_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"erase_after" timestamp (3) with time zone NOT NULL,
	"undo_token_hash" text,
	"undone_at" timestamp (3) with time zone,
	"erasing_at" timestamp (3) with time zone,
	"erased_at" timestamp (3) with time zone,
	"decks_handed_over" smallint DEFAULT 0 NOT NULL,
	"decks_waiting" smallint DEFAULT 0 NOT NULL,
	"decks_removed" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "account_deletions_undoTokenHash_unique" UNIQUE("undo_token_hash"),
	CONSTRAINT "account_deletions_window_chk" CHECK ("account_deletions"."erase_after" > "account_deletions"."closed_at"),
	CONSTRAINT "account_deletions_end_chk" CHECK ("account_deletions"."undone_at" IS NULL OR ("account_deletions"."erasing_at" IS NULL AND "account_deletions"."erased_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "deck_owner_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deck_id" uuid,
	"from_user_id" uuid,
	"to_user_id" uuid,
	"actor_user_id" uuid,
	"reason" text NOT NULL,
	"deletion_id" uuid,
	"request_id" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deck_owner_changes_reason_chk" CHECK ("deck_owner_changes"."reason" IN ('owner', 'deletion_default', 'deletion_choice', 'admin', 'waiting'))
);
--> statement-breakpoint
ALTER TABLE "username_holds" DROP CONSTRAINT "username_holds_released_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "decks" ALTER COLUMN "owner_account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "username_holds" ALTER COLUMN "released_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "decks" ADD COLUMN "owner_waiting_since" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "account_deletions" ADD CONSTRAINT "account_deletions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_owner_changes" ADD CONSTRAINT "deck_owner_changes_deck_id_decks_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."decks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_owner_changes" ADD CONSTRAINT "deck_owner_changes_from_user_id_users_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_owner_changes" ADD CONSTRAINT "deck_owner_changes_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_owner_changes" ADD CONSTRAINT "deck_owner_changes_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_owner_changes" ADD CONSTRAINT "deck_owner_changes_deletion_id_account_deletions_id_fk" FOREIGN KEY ("deletion_id") REFERENCES "public"."account_deletions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_deletions_due_idx" ON "account_deletions" USING btree ("erase_after") WHERE "account_deletions"."undone_at" IS NULL AND "account_deletions"."erased_at" IS NULL;--> statement-breakpoint
CREATE INDEX "deck_owner_changes_deck_idx" ON "deck_owner_changes" USING btree ("deck_id","created_at");--> statement-breakpoint
ALTER TABLE "username_holds" ADD CONSTRAINT "username_holds_released_by_users_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "decks" ADD CONSTRAINT "decks_waiting_chk" CHECK (("owner_account_id" IS NULL) = ("owner_waiting_since" IS NOT NULL));
--> statement-breakpoint
ALTER TABLE "decks" ADD CONSTRAINT "decks_personal_owned_chk" CHECK ("kind" <> 'personal' OR "owner_account_id" IS NOT NULL);
--> statement-breakpoint
CREATE INDEX "decks_waiting_idx" ON "decks" USING btree ("owner_waiting_since") WHERE "owner_waiting_since" IS NOT NULL AND "deleted_at" IS NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION deck_owner_changes_to_guard_fn() RETURNS TRIGGER AS $$
BEGIN
  IF (NEW.reason = 'waiting') <> (NEW.to_user_id IS NULL) THEN
    RAISE EXCEPTION 'deck_owner_changes_to_user' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER deck_owner_changes_to_guard BEFORE INSERT ON deck_owner_changes FOR EACH ROW EXECUTE FUNCTION deck_owner_changes_to_guard_fn();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION users_username_hold_guard_fn() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.username IS NOT NULL AND EXISTS (
    SELECT 1 FROM username_holds h
     WHERE h.username_lower = lower(NEW.username)
       AND h.hold_until > now()
       AND h.released_by IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION 'username_held' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
