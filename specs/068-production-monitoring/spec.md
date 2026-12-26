# Feature Specification: Production monitoring

**Feature Branch**: `068-production-monitoring`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "production-monitoring: collect production's metrics, host numbers and container logs with Grafana Alloy into Grafana Cloud, a first set of about ten alerts, and one dashboard (Track K2 plus the core of K3)"

## User Scenarios & Testing *(mandatory)*

The only user is the **maintainer**, the person who runs production. Members and visitors notice nothing, except that problems are fixed sooner.

### User Story 1 - Told when production breaks (Priority: P1)

Something in production stops working while the maintainer is not looking. Within minutes their phone or email says what broke, in words that say where to look first.

**Why this priority**: today a crash is noticed only if a whole process stops pinging. Failing requests, stuck reminders, refused mail and a full disk are silent until a member complains.

**Independent Test**: cause each problem on purpose, or lower its limit for a moment, and check that the message arrives on the right channel.

**Acceptance Scenarios**:

1. **Given** the site works, **When** it stops answering from the internet, **Then** the maintainer's phone gets a message within 6 minutes, and another when it answers again.
2. **Given** members are using the site, **When** at least 5 requests and more than 5% of all requests not refused fail within 5 minutes, **Then** the maintainer's phone gets a message.
3. **Given** a mail quota is used up, **When** the provider refuses one mail, **Then** the maintainer's phone gets a message, even if it is the first refusal since the last restart.
4. **Given** reminders are due, **When** no reminder run has succeeded for about 15 minutes, **Then** the maintainer's phone gets a message.
5. **Given** someone guesses passwords or floods the public pages, **When** one kind of refusal passes 50 within an hour, **Then** an email says which kind.
6. **Given** a problem lasts for hours, **When** nothing changes, **Then** the maintainer is not messaged every minute.

---

### User Story 2 - Told before a limit is reached (Priority: P1)

The disk, memory, mail quota or image quota runs low. The maintainer gets an early email with time to act, and a phone message if it becomes urgent.

**Why this priority**: the free quotas are small, and reaching one stops sign-in mail or images for everyone.

**Independent Test**: lower each limit below the current use, apply the rules, and check that the message arrives; then restore it.

**Acceptance Scenarios**:

1. **Given** normal use, **When** the day's mail passes 70% of the quota, **Then** an email arrives; **When** it passes 90%, **Then** a phone message arrives.
2. **Given** normal use, **When** the server disk passes 70%, **Then** an email arrives; **When** it passes 85%, **Then** a phone message arrives.
3. **Given** the hourly reading of quotas has failed for 3 hours, **When** the quota alerts can therefore no longer be trusted, **Then** an email says so, and a phone message follows at 6 hours.

---

### User Story 3 - See where the problem is on one page (Priority: P2)

After a message, or on a weekly look, the maintainer opens one page that shows whether production is up, how close it is to each limit, how background work is doing, and the latest errors.

**Why this priority**: an alert says that something is wrong; the page says what, without signing in to the server.

**Independent Test**: open the page on a phone and answer "is it up, what is closest to its limit, is work piling up, what failed last" without another tool.

**Acceptance Scenarios**:

1. **Given** production is running, **When** the maintainer opens the page, **Then** it shows status, headroom, background work and recent errors.
2. **Given** a request failed, **When** the maintainer reads its line on the page, **Then** the line carries the reference that finds the full record on the server.

---

### Edge Cases

- Collection itself stops: a phone message says that numbers stopped arriving, because every other alert is then blind.
- The monitoring service is unreachable, or its credentials are wrong: production runs and deploys as before.
- Monitoring is not configured on a server: nothing extra runs and nothing fails.
- A deploy restarts everything: no alert fires.
- Very little traffic: one failed request among three does not page.
- A flood of refused requests: it raises its own email and does not hide real failures.
- A log line contains an address, a sign-in link, a query value or a crash text: none of it leaves the server.
- The whole server, or the monitoring service, is down: the existing outside ping check still raises its own alarm (D342).

## Requirements *(mandatory)*

### Functional Requirements

**Collecting**

- **FR-001**: Production MUST send the app's existing metrics, the server's processor, memory and disk numbers, and filtered log lines to one hosted monitoring service, at least once a minute.
- **FR-002**: Monitoring MUST be optional. Without its settings nothing extra runs, and staging, local development and tests are unchanged.
- **FR-003**: A monitoring fault MUST NOT fail a deploy, stop or slow the app, or take more than 256 MB of the server's memory.
- **FR-004**: The collector MUST NOT be able to control other containers, read the server's secrets file, or be reached from the internet.

**Privacy**

- **FR-005**: Only lines at warning level or above from the app's two own processes may leave the server. Lines for refused requests (4xx) stay on the server; they are counted in the metrics.
- **FR-006**: A line that leaves MUST contain only named, allowed fields. Addresses, IP addresses, links, tokens, page paths, query text, card content, error messages and stack traces MUST NOT leave.
- **FR-007**: The full line MUST stay on the server and be findable by the reference in the shortened one.
- **FR-008**: The data MUST be stored in the EU, and the monitoring service MUST be recorded as a processor and named in the privacy notice.

**Alerting**

- **FR-009**: These situations MUST raise an alert, at the severity shown. A failed request is one the server could not answer (5xx), not one it refused (4xx). Refused requests are left out of both sides of the share and are watched on their own, because many of them can mean misuse or an attack:

  | Situation | Email | Phone and email |
  |---|---|---|
  | Site does not answer from outside for 3 minutes | | yes |
  | At least 5 failed requests and more than 5% of all not refused within 5 minutes | | yes |
  | One kind of refusal (over a rate limit, or a refused or failed sign-in, for example) within an hour | more than 50 | |
  | A mail refused because a quota is used up | | yes |
  | Mail (day or month) or image quota used | above 70% | above 90% |
  | Server disk used for 10 minutes | above 70% | above 85% |
  | Server memory used for 15 minutes | above 80% | |
  | Oldest waiting import or search-index job | older than 5 minutes | |
  | No successful reminder run | | about 15 minutes |
  | Quotas not read | 3 hours | 6 hours |
  | Numbers stop arriving | | about 15 minutes |

- **FR-010**: Alerts MUST NOT travel through Gobbit's own mail or server.
- **FR-011**: A message MUST say in plain words what is wrong, say when it is over, and repeat at most every 4 hours while it lasts.
- **FR-012**: A deploy or a restart MUST NOT raise an alert.

**Seeing**

- **FR-013**: One page MUST show: up or down, failed requests, use of each limit, server disk and memory, waiting jobs and reminder runs, refusals by kind, and recent error lines. It MUST be readable on a phone.

**Keeping it right**

- **FR-014**: The alert rules, the page and the collector's configuration MUST live in the repository. A deploy applies the configuration; one command applies the rules and the page. Applying twice changes nothing.
- **FR-015**: Every alert rule MUST have an automated test that shows it firing, and a test that a healthy system, restart included, stays quiet.
- **FR-016**: The log filter MUST have an automated test with the kinds of line that carry personal data.
- **FR-017**: The runbook MUST say how to set up, test, change a limit, turn off, and what to do first for each alert.

### Key Entities

- **Alert rule**: a situation, how long it must last, its severity and its message.
- **Shortened log line**: time, process, level, component, event, outcome, reason, reference, status, and error type and code.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every alert in FR-009 has been raised once on purpose and reached the maintainer on its channel.
- **SC-002**: The maintainer learns that the site is down within 6 minutes.
- **SC-003**: Lines from both parts of the app arrive during the first week, and no personal data is found in them.
- **SC-004**: A deploy with wrong monitoring credentials succeeds as usual.
- **SC-005**: No false phone message in the first two weeks, deploys included.
- **SC-006**: Numbers and log lines use less than half of the monitoring service's free allowance, and the outside checks stay within theirs.

## Clarifications

### Session 2026-12-26

- Q: What part of Track K is in? / A: Collecting, the first alerts and one page. Database internals (slow queries, connections), web-analytics and edge numbers, model spend, response times, container restart loops, database backups, the monitoring service's own use, forecasts, 90-day growth, warnings compared with the usual rate, and the weekly-look checklist (K4) come later. (assumed)
- Q: Staging too? / A: No, production only. (assumed)
- Q: Which logs are sent? / A: Only the app's two processes. Database, web server and tunnel lines carry values, IP addresses or links with tokens, so they stay on the server. (assumed)
- Q: How does the phone get the message? / A: Through the phone channel the outside ping check already uses, if the monitoring service supports it, otherwise Telegram or Pushover. The maintainer connects it by hand. (assumed)
- Q: Does this replace the outside ping check? / A: No. It stays as an independent alarm. (assumed)
- Q: Are backups watched? / A: Not yet. The backup alert ships with the backups (I5). (assumed)
- Q: What about very low traffic? / A: The failed-request alert also needs at least 5 failures, so one failure never pages. (assumed)
- Q: Are refused requests watched? / A: Yes, apart from failures, by email (maintainer, 2026-12-26). The limit of 50 an hour for each kind is a starting value, reviewed after two weeks of real traffic. (assumed)
- Q: How long is data kept? / A: 14 days, the free allowance. (assumed)
- Q: Are limits changed by a setting on the server? / A: No. They are values in the rules file, applied with the same command and without a deploy. (assumed)

## Resolved Questions

1. **Five new optional settings on the production server**: approved by the maintainer on 2026-12-26 (constitution VII). They live only in the server's own settings file; empty means no monitoring.

   | Name | Purpose | Default |
   |---|---|---|
   | `GRAFANA_METRICS_URL` | where metrics are sent | empty |
   | `GRAFANA_METRICS_USER` | account number for metrics | empty |
   | `GRAFANA_LOGS_URL` | where log lines are sent | empty |
   | `GRAFANA_LOGS_USER` | account number for logs | empty |
   | `GRAFANA_CLOUD_TOKEN` | secret, write-only: can add metrics and logs, can read nothing | empty |

## Assumptions

- Grafana Cloud's free plan is the hosted service, as the go-list already names it, and the maintainer creates the account.
- The app's metrics (059) already cover requests, jobs, mail and quotas; this feature adds no new metric and changes no app code.
- Production runs on one server with one disk.
- One maintainer, so there is no on-call schedule or escalation.
