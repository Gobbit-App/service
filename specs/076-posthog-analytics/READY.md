STATUS: READY

# 076 PostHog analytics — readiness

Spec, plan and tasks are complete, with no open blocking question. The four settings were approved on 2027-01-01. Nothing has been tried against a real PostHog project yet (see "Not confirmed yet").

## Decisions to check

1. **Merging starts nothing for users.** The code ships switched off. Only the maintainer can create the PostHog project and key and switch it on, by the steps in the quickstart. But merging this spec lets a machine start building it.
2. **If the settings for deleting data are missing while analytics is on, the background worker refuses to start.** When the settings were approved, this was described as the whole app refusing. Now the website keeps running, but background work (reminders, imports, mail-in) stops until it is fixed, and the existing alert rings.
3. **Visitors are counted per visit.** Someone who comes back the next day counts as a new visitor, because recognising them would need a lasting identifier. Members are recognised across visits.
4. **No breakdown by country.** People's internet addresses are removed on our server and never reach PostHog.
5. **Accepting an invite is not counted.** People are asked about analytics only after they have accepted, so the number would miss most of them. Our own records already show how each member joined.
6. **Turning analytics off stops collection but deletes nothing.** What was sent stays until it expires (about a year) or the account is erased. PostHog ignores a person after deleting them, so deleting on "off" would break turning it on again. The privacy page says so.
7. **Erasing an account now depends on PostHog.** For a member who once allowed analytics, PostHog is asked to delete their data first. If it is down, the erasure waits a day and the existing alert rings.
8. **Usage data is not part of the personal data export.**
9. **Five features are counted**: searching (found something or not), asking a question (how it ended), favoriting, reacting, and answering a survey. Never the words, answers or which card.
10. **The privacy page stays English only**, as today. The consent question and the settings screen change in English and Hebrew.
11. **Link previews don't say which deck they belong to**, because that would reveal that a private card exists.

## Deviations

- **From the roadmap**: item I6 planned Umami's cloud service. PostHog replaces it, and Umami is removed everywhere, also from the test setup. Staging loses its numbers.
- **From the account deletion feature (060)**: it assumed usage data stays on our own server and can stay there. It now goes to another company, so it is deleted with the account.
- **From the rule that limits can be tuned per server**: the length of a visit, the 30-minute cap on time and the size of an event are fixed in the code. Changing them midway would make the numbers incomparable.
- **From the rule that outside calls use the shared safe client**: the deletion request goes to one fixed address with a small client of its own, as for Google and Cloudflare.

No review findings were skipped.

## Other clarification assumptions

- One PostHog project for both sites; each event says the site and the deck.
- A visit ends after 30 quiet minutes, after 24 hours, when the tab closes, or on signing in or out. Signing in does not connect earlier visitor activity to the member.
- Time counts only while the screen is visible.
- Someone who never allowed analytics is never mentioned to PostHog, not even to delete them.
- Production should have no earlier "allow" answers. This is checked before switching on.
- Only the source, medium and campaign tags of a landing page link are kept, and only when short and plain.
- Do Not Track is treated as today: the person's own answer decides.
- Events that can't be delivered are dropped.

## Not confirmed yet

- That PostHog accepts our events and the deletion request as its documentation says. Checked by task T001 if a project exists, otherwise as the first step of switching on.
- How PostHog shows time on a screen. Its script does it this way, but its documentation doesn't describe it. Time must be summed in reports, not averaged.
- The longer consent text on a small phone, in both languages: screenshots in T028.
- The privacy checklist has 24 open questions for the reviewer. They are not ticked by this run.

## Constrained-Field Coverage (final analyze)

| Field | Tasks | Result |
|-------|-------|--------|
| `Env.POSTHOG_PROJECT_TOKEN` | T007 | covered |
| `Env.ANALYTICS_UPSTREAM` | T009, T010 | covered |
| `Env.POSTHOG_PROJECT_ID` | T007 | covered |
| `Env.POSTHOG_PERSONAL_API_KEY` | T007 | covered |
| `Env.deletionPair` | T007 | covered |
| `AnalyticsConfig.token` | T008 | covered |
| `AnalyticsConfig.host` | T008 | covered |
| `Visit.id` | T003 | covered |
| `Visit.startedAt` | T003 | covered |
| `Visit.lastAt` | T003 | covered |
| `Visit.identity` | T003 | covered |
| `CaptureBody.api_key` | T005 | covered |
| `CaptureBody.event` | T005 | covered |
| `CaptureBody.distinct_id` | T005 | covered |
| `CaptureBody.timestamp` | T005 | covered |
| `CaptureBody.properties.$session_id` | T005 | covered |
| `CaptureBody.properties.$process_person_profile` | T005 | covered |
| `CaptureBody.properties.$geoip_disable` | T005 | covered |
| `CaptureBody.properties.$host` | T005 | covered |
| `CaptureBody.properties.$pathname` | T005 | covered |
| `CaptureBody.properties.$current_url` | T005 | covered |
| `CaptureBody.properties.screen_name` | T005 | covered |
| `CaptureBody.properties.deck_id` | T005 | covered |
| `CaptureBody.properties.$referring_domain` | T005 | covered |
| `CaptureBody.properties.$device_type` | T005 | covered |
| `CaptureBody.properties.$screen_width` | T005 | covered |
| `CaptureBody.properties.$screen_height` | T005 | covered |
| `CaptureBody.properties.$browser_language` | T005 | covered |
| `VisiblePiece.properties.$prev_pageview_pathname` | T005 | covered |
| `VisiblePiece.properties.$prev_pageview_duration` | T005 | covered |
| `Campaign.properties.utm_source` | T005 | covered |
| `Campaign.properties.utm_medium` | T005 | covered |
| `Campaign.properties.utm_campaign` | T005 | covered |
| `DeletionRequest.distinct_ids` | T020 | covered |
| `DeletionRequest.delete_events` | T020 | covered |
| `account.analytics_erase.outcome` | T022 | covered |
| `account.analytics_erase.reason` | T022 | covered |
| `account.analytics_erase.deletionId` | T022 | covered |
| `account.analytics_erase.jobId` | T022 | covered |
| `FeatureEvent.found` | T002, T005, T031 | covered |
| `FeatureEvent.outcome` | T002, T005, T031 | covered |
| `FeatureEvent.type` | T002, T005 | covered |
| `FeatureEvent.reaction` | T002, T005 | covered |

## Review stages

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 9 | 9 | 0 |
| ponytail-review | 1 | 3 | 3 | 0 |
| security-audit | 1 | 2 | 2 | 0 |
| readiness | 1 | 0 | 0 | 0 |
