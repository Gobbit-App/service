# Feature Specification: Jobs dashboard

**Feature Branch**: `071-jobs-dashboard`

**Created**: 2026-12-27

**Status**: Draft

**Input**: User description: "A jobs dashboard for monitoring the worker: status and load of every scheduled and on-demand queue and the API/worker heartbeats, as a Jobs section on the existing production dashboard, with a per-queue status table (last success, last result, waiting, failed, scheduled, overdue), load-over-time panels, alerts for overdue or failing jobs, and a CI step that pushes the dashboard and alert rules on merge to main."

## User Scenarios & Testing *(mandatory)*

The only user is the **maintainer**, who runs production. Members and visitors see no change.

### User Story 1 - See every job's state at a glance (Priority: P1)

The maintainer opens the production page and sees one row for every background queue: whether it is healthy, when it last succeeded, what is waiting and what failed.

**Why this priority**: today only reminders and the oldest waiting job are visible; a prune or a check can stop for weeks unnoticed.

**Independent Test**: open the page on a running system and answer "did every job run when it should, and is anything stuck or failing?" without another tool.

**Acceptance Scenarios**:

1. **Given** production is running, **When** the maintainer opens the page, **Then** every one of the 19 queues has a row with last success, last result, waiting, failed, scheduled and overdue.
2. **Given** a job is switched off because its service is not configured, **When** the maintainer reads its row, **Then** it shows as switched off, not as overdue.
3. **Given** the app has just been restarted, **When** the maintainer reads a weekly job's row, **Then** its last success is still shown.
4. **Given** the API or the worker stops completing its heartbeat, **When** the maintainer looks at the page, **Then** the time since that heartbeat keeps rising.

---

### User Story 2 - Told when a job stops or keeps failing (Priority: P1)

A scheduled job that has not succeeded in time, or a queue that keeps failing, raises an email.

**Why this priority**: the page only helps when someone looks at it.

**Independent Test**: make a job fail, and switch one off without unscheduling it; check that an email names the queue.

**Acceptance Scenarios**:

1. **Given** a scheduled job has not succeeded within its allowed time, **When** 10 more minutes pass, **Then** an email names the queue.
2. **Given** a queue fails 3 or more runs within an hour, or a scheduled job's last finished run failed for 15 minutes, **Then** an email names the queue.
3. **Given** a healthy system, a restart or a deploy, **Then** neither alert fires.

---

### User Story 3 - See load over time (Priority: P2)

The maintainer sees, per queue, how many runs succeeded and failed, how long they took and how much was waiting.

**Why this priority**: explains why something is slow or piling up; less urgent than knowing it is broken.

**Independent Test**: run a bulk import and see its queues rise and fall on the page.

**Acceptance Scenarios**:

1. **Given** jobs have run, **When** the maintainer picks a time range, **Then** runs by result, run duration and waiting jobs are shown per queue for that range.

---

### User Story 4 - Page and rules update themselves (Priority: P2)

After a change to the page or the alert rules is merged, it is applied to the monitoring service without anyone running a command.

**Why this priority**: the maintainer asked not to configure boards by hand.

**Independent Test**: merge a changed panel title and see it on the page after the pipeline finishes.

**Acceptance Scenarios**:

1. **Given** the two pipeline settings are present, **When** a change reaches `main`, **Then** the page and the rules are applied after tests pass.
2. **Given** neither setting is present, **Then** the step is skipped with a notice and the pipeline succeeds.
3. **Given** the monitoring service refuses the push, **Then** the step fails visibly and the app's deploy is not blocked.

### Edge Cases

- A scheduled job has never succeeded: it is overdue only once it has been scheduled for longer than its allowed time.
- A job's stored record is deleted by the queue's own clean-up (7 days): the last success is still read from collected history (14 days).
- The queue library's internal queues: not listed.
- A run is retrying or queued: it counts as waiting (running jobs show in the load panel); the last result is that of the last finished job.
- The app in production is older than `main` (production deploys by hand): the new panels are empty and the new alerts stay quiet until it is deployed.
- A change made by hand on the monitoring screen is overwritten at the next merge.
- A newer merge cancels a running pipeline mid-push: the next run applies both again.
- A job that catches its own errors finishes as a success; its problem shows only in its log lines.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The production page MUST have a Jobs section with one status row for each of the app's queues: last success, last result, waiting, failed, scheduled and overdue.
- **FR-002**: Last success, last result, stored failed count and whether a job is scheduled MUST survive an app restart.
- **FR-003**: Each scheduled job MUST have an allowed time between successes: 15 minutes for every-minute jobs, 30 for every 5 or 10 minutes, 45 for every 15 minutes, 3 hours for hourly, 26 hours for daily, 8 days for weekly.
- **FR-004**: The section MUST show per queue, over the chosen time range: runs by result, run duration (95th percentile) and jobs waiting, retrying or active.
- **FR-005**: The section MUST show the time since the last good heartbeat of the API and of the worker.
- **FR-006**: An email alert MUST name a scheduled queue that is overdue for 10 minutes. The reminder job is left out: it already pages.
- **FR-007**: An email alert MUST name a queue with 3 or more failed runs within an hour (the first ones since a restart included), or a scheduled queue whose last finished run failed, for 15 minutes.
- **FR-008**: A deploy, a restart, a switched-off job, or an app that does not yet report the new numbers MUST NOT raise these alerts.
- **FR-009**: Only queue names, counts, times and durations may leave the server for this feature; never job data, outputs or error text.
- **FR-010**: After tests pass on `main`, the pipeline MUST apply the page and the rules. Without its settings it MUST skip with a notice; with only one of the two it MUST fail. A failure MUST NOT block building or deploying the app.
- **FR-011**: The pipeline's credential MUST be readable only by runs of `main`, and MUST never appear in logs or command arguments. The monitoring address MUST not appear in public logs either.
- **FR-012**: The new alerts MUST have tests that show each firing and staying quiet; the runbook MUST say what to do first for each and how to set up, rotate and turn off the automatic push.

### Key Entities

- **Queue status**: queue, last success time, last result, waiting count, failed count, scheduled since, allowed time.
- **Heartbeat**: process, time of last good heartbeat.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The maintainer can tell whether every background job is healthy within 1 minute of opening the page.
- **SC-002**: A scheduled job that stops succeeding is reported by email within its allowed time plus 15 minutes.
- **SC-003**: A merged change to the page or rules is visible within 15 minutes, with no manual command.
- **SC-004**: No false job alert in the first two weeks, deploys included.
- **SC-005**: Monitoring data stays within half of the free allowance (068 SC-006).

## Clarifications

### Session 2026-12-27

- Q: Should the page be able to retry or cancel jobs? / A: No, it only reads. (assumed)
- Q: A separate page? / A: No, a section on the existing production page. (assumed)
- Q: Staging too? / A: No, production only, as in 068. (assumed)
- Q: Do heartbeats need a new alert? / A: No, the outside ping check already raises one (D342). (assumed)
- Q: Email or phone for the new alerts? / A: Email. Urgent cases (reminders, site down) already page. (assumed)
- Q: Push on merge or on production deploy? / A: On merge, as the maintainer asked; new panels stay empty until production is deployed. (assumed)
- Q: Names of the two pipeline settings? / A: `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN`, secrets of a new `Monitoring` pipeline environment limited to `main`. Constitution VII: the maintainer asked for push on merge; the names are confirmed when this spec is reviewed, before implementation. (assumed)

## Assumptions

- 068 is set up (account, server settings); until then the page has no data.
- The app's queues, run counters and waiting numbers from 059 are reused.
- The monitoring service keeps 14 days of history.
