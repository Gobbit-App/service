ALTER TYPE "public"."item_type" ADD VALUE IF NOT EXISTS 'survey';--> statement-breakpoint
CREATE TABLE "survey_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"user_id" uuid,
	"choices" smallint[] NOT NULL,
	"other" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "survey_responses_once_uq" UNIQUE("item_id","user_id"),
	CONSTRAINT "survey_responses_other_chk" CHECK ("survey_responses"."other" IS NULL OR char_length("survey_responses"."other") BETWEEN 1 AND 200),
	CONSTRAINT "survey_responses_some_chk" CHECK (cardinality("survey_responses"."choices") > 0 OR "survey_responses"."other" IS NOT NULL),
	CONSTRAINT "survey_responses_index_chk" CHECK ("survey_responses"."choices" <@ ARRAY[0,1,2,3,4,5,6,7,8,9]::smallint[])
);
--> statement-breakpoint
ALTER TABLE "items" DROP CONSTRAINT "items_cover_chk";--> statement-breakpoint
ALTER TABLE "ingest_jobs" DROP CONSTRAINT "ingest_jobs_auto_publish_chk";--> statement-breakpoint
ALTER TABLE "decks" ADD COLUMN "surveys_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decks" ADD CONSTRAINT "decks_surveys_public_chk" CHECK ((NOT "decks"."surveys_public" OR "decks"."kind" = 'communal'));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_survey_payload_chk" CHECK ("items"."type"::text <> 'survey' OR coalesce(jsonb_typeof("items"."payload"->'answers') = 'array' AND jsonb_array_length("items"."payload"->'answers') BETWEEN 2 AND 10 AND jsonb_typeof("items"."payload"->'multi') = 'boolean' AND jsonb_typeof("items"."payload"->'allowOther') = 'boolean' AND jsonb_typeof("items"."payload"->'noDeadline') = 'boolean' AND jsonb_typeof("items"."payload"->'resultsOpen') = 'boolean' AND jsonb_typeof("items"."payload"->'anonymous') = 'boolean' AND jsonb_typeof("items"."payload"->'showToVisitors') = 'boolean' AND (NOT ("items"."payload"->>'noDeadline')::boolean OR (("items"."payload"->>'resultsOpen')::boolean AND ("items"."payload"->>'deadline') IS NULL)), false));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_survey_deadline_chk" CHECK ("items"."type"::text <> 'survey' OR "items"."status" = 'proposed' OR (("items"."payload"->>'deadline') IS NOT NULL) <> ("items"."payload"->>'noDeadline')::boolean);--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_cover_chk" CHECK ("items"."cover" IS NULL OR ("items"."type"::text IN ('text','reminder','event','table','calc','survey') AND jsonb_typeof("items"."cover") = 'object' AND "items"."cover" ? 'publicId' AND jsonb_typeof("items"."cover"->'publicId') = 'string' AND char_length("items"."cover"->>'publicId') BETWEEN 1 AND 255 AND (NOT "items"."cover" ? 'width' OR jsonb_typeof("items"."cover"->'width') = 'number') AND (NOT "items"."cover" ? 'height' OR jsonb_typeof("items"."cover"->'height') = 'number')));--> statement-breakpoint
ALTER TABLE "ingest_jobs" ADD CONSTRAINT "ingest_jobs_auto_publish_chk" CHECK ("ingest_jobs"."auto_publish" IS NULL OR "ingest_jobs"."auto_publish" IN ('published', 'held_not_publisher', 'held_needs_category', 'held_duplicate', 'held_duplicate_check_failed', 'held_publish_failed', 'held_event_unverified', 'held_survey'));
--> statement-breakpoint
-- D515: a survey is found by its answer texts (the deadline and flags add nothing).
CREATE OR REPLACE FUNCTION public.item_search_text(t item_type, title text, body text, payload jsonb, entities jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT public.search_normalize(concat_ws(' ', title, body, (
    SELECT string_agg(v #>> '{}', ' ')
    FROM jsonb_path_query(
      CASE t::text
        WHEN 'media' THEN jsonb_strip_nulls(jsonb_build_object(
          'alts', jsonb_path_query_array(payload, '$.images[*].alt'),
          'alt', payload -> 'alt',
          'fileName', payload -> 'fileName'))
        WHEN 'calc' THEN payload - 'expression'
        WHEN 'link' THEN payload #- '{preview,publicId}'
        WHEN 'reminder' THEN '{}'::jsonb
        WHEN 'event' THEN jsonb_strip_nulls(jsonb_build_object(
          'location', payload -> 'location',
          'url', payload -> 'url',
          'title', payload #> '{preview,title}',
          'description', payload #> '{preview,description}'))
        WHEN 'survey' THEN jsonb_build_object('answers', payload->'answers')
        ELSE payload
      END,
      'strict $.** ? (@.type() == "string")'
    ) AS v
  ), (
    SELECT string_agg(v #>> '{}', ' ')
    FROM jsonb_path_query(coalesce(entities, '{}'::jsonb), 'strict $.** ? (@.type() == "string")') AS v
  )))
$fn$;
