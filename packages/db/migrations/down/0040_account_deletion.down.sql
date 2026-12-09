-- Back to 0039: refuses while a deck waits for an owner or a closed account is still open; no backfill.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM account_deletions WHERE undone_at IS NULL AND erased_at IS NULL) THEN
    RAISE EXCEPTION 'cannot roll back 0040: open account deletions exist';
  END IF;
  IF EXISTS (SELECT 1 FROM decks WHERE owner_account_id IS NULL) THEN
    RAISE EXCEPTION 'cannot roll back 0040: decks without an owner exist';
  END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION users_username_hold_guard_fn() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.username IS NOT NULL AND EXISTS (
    SELECT 1 FROM username_holds h
     WHERE h.username_lower = lower(NEW.username)
       AND h.hold_until > now()
       AND h.released_by <> NEW.id
  ) THEN
    RAISE EXCEPTION 'username_held' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS deck_owner_changes_to_guard ON deck_owner_changes;
--> statement-breakpoint
DROP FUNCTION IF EXISTS deck_owner_changes_to_guard_fn();
--> statement-breakpoint
ALTER TABLE "username_holds" DROP CONSTRAINT "username_holds_released_by_users_id_fk";
--> statement-breakpoint
-- shortcut: holds of erased users are dropped (the old schema cannot store them), so their names become free
DELETE FROM "username_holds" WHERE "released_by" IS NULL;
--> statement-breakpoint
ALTER TABLE "username_holds" ALTER COLUMN "released_by" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "username_holds" ADD CONSTRAINT "username_holds_released_by_users_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
DROP INDEX IF EXISTS "decks_waiting_idx";
--> statement-breakpoint
ALTER TABLE "decks" DROP CONSTRAINT "decks_personal_owned_chk";
--> statement-breakpoint
ALTER TABLE "decks" DROP CONSTRAINT "decks_waiting_chk";
--> statement-breakpoint
ALTER TABLE "decks" DROP COLUMN "owner_waiting_since";
--> statement-breakpoint
ALTER TABLE "decks" ALTER COLUMN "owner_account_id" SET NOT NULL;
--> statement-breakpoint
DROP TABLE "deck_owner_changes";
--> statement-breakpoint
DROP TABLE "account_deletions";
