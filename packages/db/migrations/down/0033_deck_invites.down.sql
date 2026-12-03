-- Back to 0032: deck invites are dropped; memberships.expires_at values are lost.
ALTER TABLE "magic_links" DROP CONSTRAINT IF EXISTS "magic_links_deck_invite_invite";
ALTER TABLE "magic_links" DROP COLUMN IF EXISTS "deck_invite_id";
ALTER TABLE "memberships" DROP COLUMN IF EXISTS "expires_at";
DROP TABLE IF EXISTS "deck_invites";
