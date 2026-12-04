-- Back to 0036: the own-deck note flag is dropped.
ALTER TABLE "users" DROP COLUMN IF EXISTS "own_deck_note_done_at";
