-- Back to 0034: invite expiry, deck link and registration timestamps are lost.
ALTER TABLE "waitlist_entries" DROP CONSTRAINT IF EXISTS "waitlist_registered_is_invited";
ALTER TABLE "magic_links" DROP CONSTRAINT IF EXISTS "magic_links_waitlist_sign_in";
ALTER TABLE "magic_links" DROP COLUMN IF EXISTS "waitlist_entry_id";
ALTER TABLE "waitlist_entries" DROP COLUMN IF EXISTS "registered_at";
ALTER TABLE "waitlist_entries" DROP COLUMN IF EXISTS "invite_mailed_at";
ALTER TABLE "waitlist_entries" DROP COLUMN IF EXISTS "deck_invite_id";
ALTER TABLE "waitlist_entries" DROP COLUMN IF EXISTS "invite_expires_at";
