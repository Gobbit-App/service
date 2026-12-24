# Gobbit Constitution

Principles every spec, plan and task in this repository must satisfy. Each rule is already true of the
codebase (Phases 0–5) or was agreed in an ADR; the ADR in brackets holds the rationale. Operational
detail (commands, env vars, layout) lives in `CLAUDE.md`, `README.md`, `docs/architecture.md` (a compact
map) and `docs/design/` (per-area detail).

## Core Principles

### I. Layered API

- Routes parse and validate input, services hold every business rule, repositories hold all SQL
  (Drizzle). A route never queries the database; a repository never decides access.
- Access control runs in services through `authorize()` + `can()` [ADR-017]; a deck the caller
  cannot see answers 404, not 403 [ADR-004].
- Rules that a second client will need (UI, MCP, agents) live in services so every client reuses
  them unchanged.
- Errors are `application/problem+json` (RFC 9457) produced by the central handler only [ADR-010,
  ADR-018].

### II. One source of truth for contracts

- Every request/response DTO is a Zod schema in `@gobbit/shared`; row types come from `@gobbit/db`.
- The web app uses the generated `@gobbit/api-client`; after any route change run `pnpm api:openapi`
  (CI fails on drift) [ADR-035].
- Payloads are validated in `@gobbit/shared` and re-validated on PATCH [ADR-008]; limits reject, they
  do not clamp [ADR-009].

### III. Invariants live in the database

- Card limits (body ≤ 2000 Unicode code points, payload ≤ 8192 UTF-8 bytes), default categories,
  timestamps and other invariants are enforced by CHECK constraints and triggers, not only in code
  [ADR-007].
- Every schema change is a generated migration (`pnpm db:generate`) plus a hand-written down file in
  `packages/db/migrations/down/`, round-trip tested [ADR-011]. Merged migrations are never edited;
  a correction is a new migration.
- snake_case columns, camelCase in TypeScript, `timestamp({ withTimezone: true, precision: 3 })`
  [ADR-001]; soft deletes via `deleted_at` [ADR-005].

### IV. Private by default

- Every read path, search and Ask included, filters by deck membership, item status and
  `visibleCategoriesWhere()` [ADR-029, ADR-041].
- Sessions are opaque and server-side; scoped tokens (e.g. `ing_` ingest tokens) work only on their
  own endpoint [ADR-025, ADR-046].
- Outbound HTTP goes through `fetch/safe-fetch.ts` only [ADR-048].
- Agents and LLMs propose, people publish: no automated path publishes a card on its own [D96].
  The one exception: a share by a member who can publish, on a deck whose owner opted in, after
  the same checks a reviewer would apply. The AI never publishes for anyone who couldn't publish
  the card themselves [D193, ADR-058].
- No personal data in fixtures, specs or docs: `example.test` emails, generic households
  [ADR-023].

### V. Tests at the right tier (NON-NEGOTIABLE)

- Every change with logic ships with tests in the same PR:
  - unit `*.test.ts` next to the code;
  - integration `*.int.test.ts` (Testcontainers) for SQL, migrations, triggers and access rules;
  - search eval `*.search.test.ts` for ranking changes (committed embedding cache) [ADR-043];
  - Playwright e2e for new UI and flows, happy and negative paths, in one of two tiers [ADR-053]:
    `@smoke` (critical journeys; every PR; ≤ 5 min) or `@full` (everything
    else; nightly; ≤ 30 min).
- Choose the e2e tier per change, and record it in the plan ("E2E tier") and the PR:
  - **smoke** if the change touches a critical journey (sign-in, reading a deck, creating or editing
    a card, photo upload, search, share/ingest submit, review publish), if a regression would block
    core use, or if it crosses a deployment boundary (proxy, CSP, env or secret, a third-party call);
  - **full** for secondary paths, role variants, extra negatives and edge cases, async or costly
    third-party work, and cross-browser or offline variants;
  - **none** for pure logic with no new UI or flow (unit and integration tests only), with the reason.
- Smoke tests are journeys: a member's task through the UI, with nothing inside Gobbit faked; only
  third-party hosts may be replaced, at the network edge [D149, D151].
- A bug that reached production gets its regression test at the tier and in the environment that
  would have caught it.
- Every reported bug leaves an entry in `docs/bugs/log/`. A spec or plan that touches an area with
  entries says how it avoids repeating them: a requirement, a test or a screenshot. A mistake that
  repeats becomes a lesson or, better, a check.
- Tests build their own data with factories; the seed creates only the owner [ADR-032]. Each e2e
  test creates its own users and data. E2E is self-contained: a run starts its own stack with an
  empty database and removes it; nothing under `e2e/` reads the environment or uses a stored
  credential; every test creates its own users through the real sign-in and invite flows. After a
  deploy, a no-identity probe checks health, the deployed commit and anonymous behaviour.
- Each invariant named in a spec maps to at least one test (traceability table in the plan).

### VI. Lean, offline-first web

- React function components, plain CSS, no UI kit.
- API data is offline through the persisted query cache, never the service worker [ADR-036]; search
  results are not persisted.
- The initial bundle stays within the 150 KB gzip budget (`pnpm budget`); import values from
  `@gobbit/shared` subpaths, never the root.
- One origin everywhere: Caddy serves the PWA and proxies `/api` and `/s` (no CORS) [ADR-034].

### VII. Simple, optional, deployable

- pnpm only, Node ≥ 22, ESM, TypeScript strict, no build step (`.ts` exports, `tsc --noEmit`)
  [ADR-003].
- AI providers are optional: with no key, search falls back to text only and Ask turns off; never
  make a feature hard-require an AI key [ADR-044].
- Prefer an established library over custom code, and an existing dependency over a new one; add a
  new one only with a reason recorded in `research.md`.
- No new environment variable (add, rename, or make required) without the maintainer's explicit
  approval first. A plan that needs one lists it (name, purpose, default, optional or required) under
  "Needs approval" and stops there; implementation starts only after the maintainer approves, and
  the PR links the approval.
- `main` is always deployable: CI builds the images, Dokploy deploys them to staging, and smoke waits
  for `/health` to report the commit [ADR-033, ADR-038]. Production is a manual deploy of an image CI
  already built [ADR-099].

### VIII. Accountable by default (NON-NEGOTIABLE)

Nothing the service decides goes unrecorded. Every decision about a person, their content or what
they experience is traceable, reviewable, and ready to be monitored and alerted on [ADR-060].

- Every decision leaves a record. This covers accepting, refusing, rate-limiting, dropping,
  routing, redirecting, changing state, publishing, inviting and removing.
- A record takes one of two forms:
  - a named structured log event through `childLogger` (`event`, `outcome`, `reason`, and the
    `requestId` or job id; plus the actor id when there is one);
  - for changes to durable data, an audit row written in the same transaction as the change
    (the `item_events` pattern, ADR-057).
- Operator and admin actions always record who acted and when.
- Silence toward the client is never silence in the records. No-enumeration answers, honeypot
  drops, rate-limit refusals, fallbacks (AI off, `preview: null`) and handled errors each record
  their real outcome and reason.
- Records identify people by id or keyed hash. They never contain a raw email, IP address, query
  text or card content (Principle IV).
- Event names are stable and listed in the plan's Accountability table, so each event can be
  watched three ways:
  - per instance, alerting on a single occurrence;
  - in aggregate, as a count per window;
  - as a rate or average against its baseline.
- The plan names which events warrant an alert and the default threshold.
- An operator can change any limit or threshold that shapes a user's experience without a code
  change: an env var with its default in `@gobbit/shared`. The runbook says how.
- Every event in a plan's Accountability table is asserted in a test.
- Code that predates this principle is brought into line when it is next changed, and by the
  retrofit tracked in `PLAN.md`.

### IX. Reuse before writing

New code is the last resort. Before writing any, look for the answer in this order and take the first
that fully works; a plan or PR that writes new code names what it checked and why each earlier
level fell short.

- Order: (1) what already exists in this repo (helpers, services, components, `@gobbit/shared`
  schemas); (2) the language standard library; (3) platform features (browser, Node, PostgreSQL);
  (4) a dependency already installed. A new dependency needs a reason in `research.md` (Principle
  VII).
- Less code never means less safety. Validation at trust boundaries, security, error handling that
  prevents data loss, and accessibility are never cut to keep a change small.
- Code with branches (conditions, loops, parsers, state changes) ships with at least one small test
  that exercises it; this is the minimum, and Principle V decides the tier and the full set.
- Rationale: less code means less to review, secure and maintain, and the repo already holds the
  conventions a duplicate would drift from.

### X. One UI system

New UI extends the system the app already has; it never invents its own layout, spacing or
controls. The rules live in `docs/design/ui-system.md` [ADR-079].

- Every new screen, field or control names an existing sibling it copies (the plan's "UI reference"
  line, and each UI task), and matches its structure, classes and spacing.
- Spacing, type, colour, breakpoints and motion come from the `styles.css` tokens; rhythm comes from
  the parent's `gap` in the D323 steps; every class a component uses has a CSS rule.
- Actions, file picks, images, panels and status views render only through the `ui/` primitives
  listed in the UI system; visible labels are short and the accessible name carries the context.
- jsdom renders no CSS, so passing tests say nothing about layout: a task that changes `.tsx` or
  `.css` is done only with phone- and desktop-width screenshots of the changed screen compared
  against its sibling; without them it is blocked. `ui-system.test.ts` ratchets the rest.
- Rationale: a feature that looks unlike the rest of the app is a bug users see first, and only a
  written system with a check at each step keeps every new feature inside it.

## Constraints

- Stack: Hono + Zod OpenAPI (API), pg-boss worker (separate process) [ADR-042], PostgreSQL 17 with
  pg_trgm and pgvector, Drizzle, React + Vite + TanStack Router/Query (web), Playwright, Vitest.
- Deployment: staging is Docker Compose on Dokploy behind Traefik, with a shared Postgres outside the
  Compose project [ADR-039]; production is plain Docker Compose with its own Postgres [ADR-099].
- The repository is public (MPL-2.0). Everything committed, specs included, is written for outside
  readers [ADR-023, ADR-049].

## Development Workflow

- New work goes through spec-kit: `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` →
  `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement` → `/speckit-converge`. Small fixes
  (one obvious change, no new behaviour) may skip the workflow.
- `PLAN.md` is the roadmap; each phase becomes one or more features under `specs/NNN-name/`.
- Every plan has an Accountability table (Principle VIII): each decision the feature makes, its
  event or audit row, its fields, how it is watched (instance / aggregate / rate) and any alert
  threshold. "None" is acceptable only when the feature makes no decision about a person, their
  content or their experience, with the reason.
- Decisions in `research.md` continue the project-wide `D` numbering; any that will outlive the
  feature become an ADR in `docs/adr.md`, with a one-line row in the `docs/architecture.md` index.
- A plan with UI fills the Technical Context "UI reference" line (Principle X): the sibling each new
  screen, field or control copies, or "none — why".
- Before merge: `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int`
  pass; `README.md` and `docs/` reflect the change. Feature detail and its "Deviations" list (when
  the code departs from the plan) go in `docs/design/<area>.md`; `docs/architecture.md` stays a
  compact map and gains at most a line or two per feature.

## Governance

- This constitution overrides conflicting guidance in templates and generated artifacts. Every
  plan's Constitution Check gates on it, and reviews check against it.
- A plan that must break a principle records it in the plan's Complexity Tracking table with the
  simpler alternative rejected; a recurring exception becomes an amendment instead.
- Amendments are PRs that edit this file and, if needed, the matching ADR. Versioning: MAJOR when a
  principle is removed or redefined, MINOR when one is added or materially expanded, PATCH for wording.

**Version**: 1.9.0 | **Ratified**: 2026-10-20 | **Last Amended**: 2026-12-24
