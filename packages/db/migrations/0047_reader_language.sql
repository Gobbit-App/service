ALTER TABLE "users" ADD COLUMN "reader_language" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_reader_language_known" CHECK ("users"."reader_language" IN ('en','he'));