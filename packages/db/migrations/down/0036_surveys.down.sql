-- Back to 0035: surveys, their responses and the deck flag are dropped.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "items" WHERE "type"::text = 'survey') THEN
    RAISE EXCEPTION 'items still has survey cards; delete them before rolling back 0036_surveys';
  END IF;
  IF EXISTS (SELECT 1 FROM "ingest_jobs" WHERE "auto_publish" = 'held_survey') THEN
    RAISE EXCEPTION 'ingest_jobs still has held_survey rows; clear them before rolling back 0036_surveys';
  END IF;
END $$;
DROP TABLE IF EXISTS "survey_responses";
ALTER TABLE "items" DROP CONSTRAINT IF EXISTS "items_survey_deadline_chk";
ALTER TABLE "items" DROP CONSTRAINT IF EXISTS "items_survey_payload_chk";
ALTER TABLE "decks" DROP CONSTRAINT IF EXISTS "decks_surveys_public_chk";
ALTER TABLE "decks" DROP COLUMN IF EXISTS "surveys_public";
ALTER TABLE "items" DROP CONSTRAINT IF EXISTS "items_cover_chk";
ALTER TABLE "items" ADD CONSTRAINT "items_cover_chk" CHECK ("items"."cover" IS NULL OR ("items"."type"::text IN ('text','reminder','event','table','calc') AND jsonb_typeof("items"."cover") = 'object' AND "items"."cover" ? 'publicId' AND jsonb_typeof("items"."cover"->'publicId') = 'string' AND char_length("items"."cover"->>'publicId') BETWEEN 1 AND 255 AND (NOT "items"."cover" ? 'width' OR jsonb_typeof("items"."cover"->'width') = 'number') AND (NOT "items"."cover" ? 'height' OR jsonb_typeof("items"."cover"->'height') = 'number')));
ALTER TABLE "ingest_jobs" DROP CONSTRAINT IF EXISTS "ingest_jobs_auto_publish_chk";
ALTER TABLE "ingest_jobs" ADD CONSTRAINT "ingest_jobs_auto_publish_chk" CHECK ("ingest_jobs"."auto_publish" IS NULL OR "ingest_jobs"."auto_publish" IN ('published', 'held_not_publisher', 'held_needs_category', 'held_duplicate', 'held_duplicate_check_failed', 'held_publish_failed', 'held_event_unverified'));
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
        ELSE payload
      END,
      'strict $.** ? (@.type() == "string")'
    ) AS v
  ), (
    SELECT string_agg(v #>> '{}', ' ')
    FROM jsonb_path_query(coalesce(entities, '{}'::jsonb), 'strict $.** ? (@.type() == "string")') AS v
  )))
$fn$;
-- The 'survey' value of item_type stays: Postgres can't drop an enum value.
