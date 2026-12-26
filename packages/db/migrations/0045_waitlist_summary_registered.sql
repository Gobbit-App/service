-- Sessions are pruned from now on, so `joined` reads `registered_at`; first keep what the sessions still show.
UPDATE waitlist_entries e
SET registered_at = s.first_at
FROM (SELECT user_id, min(created_at) AS first_at FROM sessions GROUP BY user_id) s
WHERE s.user_id = e.user_id AND e.status = 'invited' AND e.registered_at IS NULL;
--> statement-breakpoint
CREATE OR REPLACE VIEW waitlist_summary AS
SELECT
  date_trunc('week', e.created_at)::date AS week,
  e.kind,
  e.source,
  CASE
    WHEN e.status = 'invited' AND e.registered_at IS NOT NULL THEN 'joined'
    ELSE e.status::text
  END AS status,
  count(*)::int AS entries
FROM waitlist_entries e
GROUP BY 1, 2, 3, 4;
