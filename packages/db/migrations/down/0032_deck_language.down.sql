-- Back to 0031: the deck language column and its checks are dropped.
ALTER TABLE "decks" DROP CONSTRAINT IF EXISTS "decks_personal_language";
ALTER TABLE "decks" DROP CONSTRAINT IF EXISTS "decks_language_known";
ALTER TABLE "decks" DROP COLUMN IF EXISTS "language";
