CREATE OR REPLACE VIEW waitlist_summary AS
SELECT
  date_trunc('week', e.created_at)::date AS week,
  e.kind,
  e.source,
  CASE
    WHEN e.status = 'invited' AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = e.user_id)
      THEN 'joined'
    ELSE e.status::text
  END AS status,
  count(*)::int AS entries
FROM waitlist_entries e
GROUP BY 1, 2, 3, 4;
