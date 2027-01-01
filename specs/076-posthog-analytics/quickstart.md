# Quickstart: PostHog analytics for both sites

## Automated

```bash
pnpm test:unit
pnpm test:int            # Docker
pnpm test:e2e            # includes the capture journey through the real Caddy and fake-posthog
pnpm build:web && pnpm budget
```

Nothing in these reaches PostHog.

## Prove the two calls (task T001, or the first step of switching on)

With a throwaway project on PostHog's EU cloud and a key with `person:write`:

1. Post one member and one visitor `CaptureBody` to `https://eu.i.posthog.com/i/v0/e/`. Both appear in Activity; only the member has a person; neither has a location; the session is filled.
2. Send the deletion request of [contracts/analytics.md](contracts/analytics.md) §5 for the member. The answer is 202, and the person and the event go (events can take days).
3. Repeat for an id that never existed. It must be a success.

If one differs, stop: correct the plan, or leave analytics off.

## Switching it on in production (maintainer)

1. Create a PostHog organisation and project in the **EU** region. Accept the data processing agreement.
2. If T001 hasn't been done, do it now in a throwaway project. In the project settings: discard client IP data; leave autocapture, heatmaps, session replay and surveys off. Set a billing limit so the free allowance can't be exceeded.
3. Create a personal API key with only `person:write`, limited to this project.
4. Check that no old answer exists. In production's database:
   `select count(*) from analytics_consent_events where to_value = 'allowed';`
   Expected: 0. If not, set those members' stored answers back to unanswered, so they are asked again.
5. Set `POSTHOG_PROJECT_TOKEN`, `POSTHOG_PROJECT_ID` and `POSTHOG_PERSONAL_API_KEY` in the server's `.env`. Do not set `ANALYTICS_UPSTREAM`. Run the "reload production" workflow. The worker must be healthy.
6. On the main site and on a deck's own domain: press Allow, open three screens, run a search, leave. In PostHog, see the page views with the right `$host` and `deck_id`, `$pageleave` and `search-run`.
7. Press "No thanks" in another browser. Nothing arrives.

To switch it off: empty `POSTHOG_PROJECT_TOKEN` and reload. Keep the other two, so that erasures still reach PostHog.

## Staging

Remove `ANALYTICS_SITE_ID` and `ANALYTICS_UPSTREAM` from its environment. Nobody is asked, nothing is sent.

## Reports to build once in PostHog

| Question | Report |
|----------|--------|
| How many people, per site | `$pageview`, unique users per week, split by `$host` (visitors count per visit) |
| What is used | `$pageview` by `screen_name`, filtered by `$host` |
| Where time goes | **Sum** of `$prev_pageview_duration` on `$pageleave` by `screen_name` (never the average per event, D794) |
| Which features | Unique users of each feature event, by week |
| What works | `search-run` by `found`; `ask-asked` by `outcome` |
| Do people come back | Retention on `$pageview`, signed-in members |
| Which decks | `$pageview` by `deck_id` (the name is in our own database: `select id, name from decks;`) |
