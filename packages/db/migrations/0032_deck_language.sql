ALTER TABLE "decks" ADD COLUMN "language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "decks" ADD CONSTRAINT "decks_language_known" CHECK ("decks"."language" IN ('en', 'he'));--> statement-breakpoint
ALTER TABLE "decks" ADD CONSTRAINT "decks_personal_language" CHECK (("decks"."kind" <> 'personal' OR "decks"."language" = 'en'));