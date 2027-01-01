# Architecture — Gobbit

A one-page map of the system. Detail lives in [`design/`](design/) (one doc per area) and the full
decision records in [`adr.md`](adr.md). Commands, env vars and setup are in the root `README.md`.

> **Keeping this file compact.** Each area gets a short paragraph of the facts a contributor needs
> to find their way, plus a link. Route tables, field lists, step-by-step flows, bundle numbers and
> "Deviations from the plan" lists go in the area's design doc (or a new one), never here. A feature
> normally changes this file by one or two lines plus one ADR index row. Target: under 250 lines.

## Packages

| Package | Path | Role |
| --- | --- | --- |
| `@gobbit/shared` | `packages/shared` | Zod DTO schemas, enums, limits, authz matrix (`can()`), utils. Single source of truth for domain rules. Web code imports subpaths only (`/search`, `/calc`, `/card-limits`, …) |
| `@gobbit/db` | `packages/db` | Drizzle schema, migrations (+ hand-written `down/`), owner-only seed, test factories (`@gobbit/db/test`) |
| `@gobbit/api` | `apps/api` | Hono REST API (`@hono/zod-openapi`) and the pg-boss worker (`src/worker.ts`), same image |
| `@gobbit/api-client` | `packages/api-client` | `openapi.json` + generated types, `openapi-fetch` client; CI fails on drift (ADR-035) |
| `@gobbit/web` | `apps/web` | Reader PWA: React 19, Vite, TanStack Router/Query, `vite-plugin-pwa`; served by its own Caddy image |
| `e2e` | `e2e/` | Playwright, `@smoke` and `@full` tiers |

All ESM, strict TypeScript, no build step: packages export `.ts`, run with `tsx`, checked with
`tsc --noEmit` (ADR-003, ADR-022). TypeScript stays on 6.0 until typescript-eslint supports 6.1+.

## Runtime topology

```
phone ─▶ Cloudflare tunnel ─▶ Traefik ─▶ web (Caddy: static PWA)
                                           ├─ /api/* (stripped) ─▶ api :3000 ─┐
                                           └─ /s/*, /p/*, /sitemap.xml,       ├─▶ Postgres (shared instance,
                                              /robots.txt ─▶ api              │   pgvector + pg_trgm)
                                                       worker (pg-boss) ──────┘
api / worker ─▶ Cloudinary (images), OpenRouter / OpenAI / Anthropic (optional AI), Resend (mail)
```

One origin everywhere (no CORS in practice): Caddy owns routing, headers and CSP; only `web` faces
Traefik. CI runs `@smoke` against a Compose stack built from the commit (every PR), builds
`ghcr.io/gobbit-app/service/{api,web}` with `GIT_SHA`, a `deploy` job calls the Dokploy webhook,
which deploys `infra/docker-compose.yml` from `main` (ADR-073), and smoke waits for `/health` and `/version.json` to report the commit.
→ [design/deployment.md](design/deployment.md), [`infra/README.md`](../infra/README.md)
(ADR-033, 034, 038, 039). That is staging; production is a manual deploy of the same images to its own
server (ADR-099).

## Data model

Core tables: `accounts` → `users`; `decks` (kind personal/shared/communal, owned by an account) →
`categories` (visibility private/shared/public, one protected default) and `items` (cards: type
text/link/image/table/calc, status proposed/published/archived, `payload` jsonb, `entities` jsonb,
generated `search_text`, `embedding vector(1536)`); `item_categories` (carries `deck_id` for a
composite FK); `favorites`; `memberships`; `sessions`; `magic_links`; `rate_limit_counters`;
`og_images`; `search_queries`; `llm_calls`; `ingest_jobs`; `ingest_tokens`; pg-boss in schema `pgboss`.

Conventions: snake_case columns / camelCase TS; `timestamptz(3)` everywhere (keyset cursors,
ADR-001); soft delete via `deleted_at` (ADR-005); `updated_at` and default-category creation and
protection are DB triggers; card limits (body ≤ 2000 code points, D384, payload ≤ 8192 bytes) are Zod rules
backed by DB CHECKs. Migrations are drizzle-kit generated plus hand-written SQL, each with a
hand-written `down/` file (ADR-011, ADR-019); latest is `0016_import_channel`.
→ [design/data-model.md](design/data-model.md) (ER diagram, invariants table, migration notes)

## API conventions

- **Layering**: route (Zod parse via OpenAPI route) → service (rules, `authorize()`) → repository
  (Drizzle, no logic) → mapper (row → DTO). Services take an `actor` for lifecycle actions (ADR-050).
- **Errors**: everything is `application/problem+json` (RFC 9457) from one handler; Zod, pg codes
  (23505 → 409, 23503/23514 → 422, P0001 → named problems) and `HttpError` are mapped there (ADR-010, 018).
- **Pagination**: keyset cursor over `(createdAt, id)`, base64url; limit default 20, > 50 rejected (ADR-009, 013).
- **Logging**: pino JSON lines to stdout with a `component` field; one request line per call, query
  strings never logged. Every decision about a person is a named decision event (`event`, `outcome`,
  `reason`, ids or hashes only) or an audit row (constitution VIII, ADR-060).

→ [design/api-conventions.md](design/api-conventions.md) (error table, route pattern, logging)

## Auth, access and visibility

Magic links (single-use, atomic consume) create server-side sessions: `gobbit_session` cookie or
`Authorization: Bearer` (bearer wins). Every sign-in ensures the account's personal deck, addressed
as `me`. Access is `authorize()` = `resolveRole()` + `can()`: no role → 404, role without the
permission → 403. Account owners are implicit `owner`; co-owner memberships can do everything but
delete the deck. Category visibility is one predicate, `visibleCategoriesWhere(role)`, applied to
every list, get, filter and DTO. Rate limits are Postgres fixed windows. `ing_` ingest tokens work
only on `POST /ingest`.
→ [design/auth.md](design/auth.md) (ADR-004, 017, 025–031, 040, 046)

## Feature areas

| Area | Summary | Detail |
| --- | --- | --- |
| Reader PWA | File routes, persisted TanStack Query cache for offline (never the SW for API data), share target in a hand-written SW, share previews at `/s/:id` with lazily rendered OG images, 150 KB gzip initial-JS budget; 60/30/10 palette with brushed-glass panels and a per-device light/dark choice (D383) | [web-pwa](design/web-pwa.md) · ADR-036, 037, 045 |
| Search & Ask | `searchRepo.hybrid()`: trigram + pgvector arms, both filtered by deck, status and visibility, fused with RRF (`lib/rrf.ts`). Optional cited Ask answer. Provider keys optional (text-only / Ask off) | [search](design/search.md) · ADR-041–044 |
| Worker | pg-boss: `embed-item` (+ 10-minute sweep), `ingest`, `media-sweep` (daily orphan images), `link-snapshot`, `link-check-sweep` (daily), prune jobs. Writes enqueue after commit, sweeps heal misses. Heartbeat file for health | [search](design/search.md#embeddings-worker-appsapisrcworkerts), [ingestion](design/ingestion.md#worker-pipeline-jobsingestts) |
| Ingestion | Shares (Android, Shortcut, paste, email-in) and bulk imports (paste/file/CLI → `POST /decks/{id}/imports`, no LLM; bulk publish from review) → `ingest_jobs` → SSRF-guarded fetch → LLM extract (a failed extraction with a page preview still proposes a link card, D355) → **proposed** card → dedup → publisher review queue. The agent never publishes, except a publisher's share on a deck that opted in (gated). Sharers follow their shares at `/d/$slug/shares` (state, failure reason, retry) | [ingestion](design/ingestion.md) · ADR-046–048, 058 |
| Card lifecycle | archive / restore / delete / undelete (30 days, weekly purge) in `items.service`, optimistic Undo in the web | [card-lifecycle](design/card-lifecycle.md) · ADR-050 |
| Card editor | All types, live preview through the list renderer, zod-free client checks, IndexedDB drafts, inline category create; header back one level up and an unsaved-changes guard (022); `https://` prefill on URL inputs, optional image alt, instant category saves with Undo (023); rich-text body: Markdown + four style directives, lazy Milkdown editor with a formatting toolbar, one shared remark grammar for reader, public pages and editor (038); composer frame outside the deck chrome with a type chooser, sheets on `<dialog>`, Preview toggle / side by side, keyboard dock (039) | [card-editor](design/card-editor.md#composer-039-specs039-editor-experience-d300d313-adr-071) · ADR-069 · ADR-071 |
| Card media | Signed browser → Cloudinary uploads confirmed into the `assets` registry; cards reference only recorded assets; daily orphan sweep; every stored image renders through `CloudImage` (measured `sizes`, reserved box, blurred placeholder); link preview via `safe-fetch` | [card-media](design/card-media.md) · ADR-051, 054 |
| Links | Preview images copied to Cloudinary by a `link-snapshot` job; daily `link-check-sweep` flags dead or changed links (`Item.linkHealth`), editors check again or dismiss; locked social hosts use the shared caption and image; previews fetched as `GobbitBot` through one builder (image candidates, oEmbed lookups, snapshot tries) (041) | [links](design/links.md) · ADR-055, 075 |
| Browse mode | One card per screen: cards on native vertical scroll-snap tracks nested in a sideways category track (banner, category list), a layered full view with details, detected phones/emails/numbers, floating dock, no gesture library | [browse-mode](design/browse-mode.md) · ADR-052, 065, 072 |
| Brand | One parametric SVG mark (`apps/api/src/brand/`) renders the favicon, PWA and Apple icons, header logo and OG lockups via `pnpm og:static` (D321) | [web-pwa](design/web-pwa.md#logo-d321) |
| About | ⋯ → About: version linked to its commit, build time as the release date, the outside services `/config` says this server uses, MPL-2.0 and source links, third-party notices generated at build (`/licenses.txt`, D354) | [web-pwa](design/web-pwa.md#about-d354) |
| Icons & actions | One inline SVG icon set and `ui/buttons/` primitives (44 px, tooltip, labels hidden below 480 px); each card's actions sit in its own bar with a "More actions" menu (024) | [icons-and-actions](design/icons-and-actions.md) · ADR-059 |
| Public decks | Anonymous `/public/{slug}` reads through `public-deck.service` with `role = null` and an allow-list DTO; per-IP in-process limit; server-rendered `/p/` pages (members → app), sitemap for communal decks, page cache purged per deck; anonymous search with its own embedding budgets | [public](design/public.md) · ADR-056 |
| Deck admin | `/d/$slug/settings`: name, public switch, publish-shares-directly switch, category visibility, invites, member roles (`PATCH /decks/{id}/members/{userId}`, last-owner guard) | [web-pwa](design/web-pwa.md#deck-settings-phase-8-d184d185), [auth](design/auth.md#authorization-d33d35) |
| Activity log | Card writes append `item_events` lines (actor, client, kind, changed field names) in the same transaction; owners and maintainers read them per deck or per card | [activity-log](design/activity-log.md) · ADR-057 |
| Waitlist | `REGISTRATION_MODE` (default `waitlist`) gates sign-up at link request; users are created only by `users.service.register(reason)`. Double opt-in requests (`POST /waitlist`, `GET /waitlist/confirm`) through `waitlist.service.join` only; same 202 for every case (no enumeration); honeypot, per-IP and per-email limits (env-tunable); `waitlist_events` audit rows; weekly prune; `waitlist_summary` view. Platform admins (`PLATFORM_ADMINS`, `/admin/*` 404 otherwise) list, invite and remove entries at `/admin/waitlist` | [waitlist](design/waitlist.md), [auth](design/auth.md#platform-admins-d234) · ADR-061, ADR-064 |
| Landing page | No-JS `/welcome` page rendered by the API; Caddy serves it at `/` when there is no session cookie, the SPA sends signed-out users of `/` there; the form posts through `waitlist.join` (303/400/429). `/privacy` is a static page beside it | [waitlist](design/waitlist.md#landing-page-030-d226d230-d242-adr-063) · ADR-063 |
| Analytics | Self-hosted Umami behind `ANALYTICS_SITE_ID`; Caddy proxies only the tracker and collect paths. Landing, public pages and share previews carry the same-origin tag; the SPA loads it lazily for members. Route patterns, screen names, the member id and four content events only, through one before-send sanitiser. Opt-in (D281): nothing is sent until a modal question is answered Allow — members in the app or Settings (`users` + audit rows), visitors in a `<dialog>` opened by `/analytics/page.js`; one `analyticsAllowed` rule | [waitlist](design/waitlist.md#landing-analytics-031-d231d233-d243-adr-062), [web-pwa](design/web-pwa.md#app-analytics-033-d252d258-adr-066), [consent](design/web-pwa.md#analytics-consent-035-d259d266-adr-068) · ADR-062, ADR-066, ADR-068 |
| Reminders | `reminder` card type: deadline, show-before, who can dismiss; hidden until reveal (`itemRevealedWhere()` on every member read, never public), Upcoming list, dismiss archives with an outcome and activity event; due notifications by email and web push (at most once), `GET /me/pending` with the bottom-bar bell and `/notifications` (037) | [reminders](design/reminders.md) · ADR-070 |
| Events | `event` card type: date or time in an IANA zone, location, link (link plumbing by type set); trigger-synced `event_cards`, one `event_notices` row per notify moment, push to an audience on the shared notify tick; mute, Coming up in `GET /me/pending`, client-built calendar file; shares become events from schema.org data first (042); yearly repeats roll forward (D402–D405, `event-roll-sweep`) | [events](design/events.md) · ADR-076 |
| Surveys | `survey` card type: one question, 2–10 answers, one response per member (`survey_responses`, unique key), edits lock after the first response, results by one reveal rule; visitors of a communal deck only with the deck flag and the card flag; shares become survey proposals for `survey.manage` sharers (056) | [surveys](design/surveys.md) · ADR-090 |
| Google sign-in | `/auth/google/start` and `/callback`: code flow with PKCE, ID-token claims validated (no signature check, token comes from the token endpoint), identity by `sub` then verified address, unknown addresses through the one registration gate; mail sign-in stays (058) | [auth](design/auth.md) · ADR-091 |
| Password sign-in | Address or username and a password on the main host; a password is written only with a mailed link (`POST /auth/password`), Argon2id, one refusal for every failed sign-in (065) | [auth](design/auth.md) · ADR-098 |
| App metrics | Per-process `prom-client` registry on an internal `METRICS_PORT` (never public), fixed label sets, decisions counted in `decisionLogger`, `mail_sends` for mail quotas, hourly `usage-poll` for vendor usage (059) | [metrics](design/metrics.md) · ADR-092 |
| Export and delete | `GET /me/export` (allow-list JSON); account deletion closes at once (`users.deleted_at`, undo mail) and the daily `erase-accounts` job deletes the account row after 7 days; owner hand-over; a deck with no co-owner waits with a null owner until an admin assigns one; every table classified in a personal-data registry (060) | [privacy](design/privacy.md) · ADR-093 |
| Custom deck domains | An admin gives a deck its own hostname (Cloudflare for SaaS): the host is resolved first and never trusted, sessions and sign-in links are bound to `domain_id`, every route is classified in `route-scope.ts`, one zone and token per environment (062) | [custom-domains](design/custom-domains.md) · ADR-095 |
| Card cover | Optional image on text, reminder, event, table and calc cards: own `items.cover` column (not payload), D160-style reference check, counted by the media sweep, bar below the title in lists, Browse and share previews; never on public pages or ingestion (044) | [card-media](design/card-media.md) · ADR-078 |
| Reports | Members and public-page visitors report a card; owners and maintainers close reports in review; `card_reports`, never public (064) | [card-lifecycle](design/card-lifecycle.md) · ADR-097 |
| Reactions | Members of shared and communal decks give a card Like or Useful; totals only, counted from `item_reactions`, never public (066) | [card-lifecycle](design/card-lifecycle.md) · ADR-100 |
| Saved | One page of the member's own favorites, likes and useful marks across decks, read from the marks that exist; nothing stored (067) | [card-lifecycle](design/card-lifecycle.md) |

## Testing

| Tier | Files | Runs on |
| --- | --- | --- |
| Unit | `*.test.ts` next to code | Node, mocked deps |
| Integration | `*.int.test.ts` | Testcontainers Postgres, template DB cloned per file (ADR-020); data from `@gobbit/db/test` factories |
| Search eval | `*.search.test.ts` | recall@5 ≥ 0.9 against a committed embedding cache (ADR-043) |
| E2E | `e2e/tests/{smoke,full}` | `@smoke` journeys on every PR and deploy, `@full` nightly (ADR-053); each test owns a `smoke-<id>` deck |

The seed creates only the owner (local only); tests build their own data (ADR-032).
→ [design/testing.md](design/testing.md)

## Decisions (ADRs)

Full text in [adr.md](adr.md). Decisions in specs continue the `D` series; durable ones become the next ADR.

| ADR | Decision |
| --- | --- |
| [001](adr.md#adr-001-millisecond-precision-timestamps-for-keyset-cursors) | Millisecond timestamps for keyset cursors |
| [002](adr.md#adr-002-vitest-testprojects-instead-of-vitestworkspace) | Vitest `test.projects` |
| [003](adr.md#adr-003-typescript-source-exports-no-build-step) | TypeScript source exports, no build step |
| [004](adr.md#adr-004-404-for-foreign-decks-not-403) | 404 for decks you can't see, not 403 |
| [005](adr.md#adr-005-soft-deletes-via-deleted_at-timestamp) | Soft deletes via `deleted_at` |
| [006](adr.md#adr-006-denormalized-deck_id-in-item_categories) | `deck_id` in `item_categories` for a composite FK |
| [007](adr.md#adr-007-default-category-auto-created-and-protected) | Default category auto-created and protected |
| [008](adr.md#adr-008-payload-validation-in-pbshared-re-validated-on-patch) | Payload schemas in `@gobbit/shared`, re-validated on PATCH |
| [009](adr.md#adr-009-limit-50-rejects-doesnt-clamp) | Limit > 50 rejects |
| [010](adr.md#adr-010-rfc-9457-problemjson-for-all-errors) | RFC 9457 problem+json for all errors |
| [011](adr.md#adr-011-migration-rollback-via-downsql) | Rollback via hand-written `.down.sql` |
| [012](adr.md#adr-012-seed-with-uuid-v5-namespace) | Deterministic uuid v5 ids |
| [013](adr.md#adr-013-pagination-cursor-encodes-createdat-id) | Cursor encodes `(createdAt, id)` |
| [014](adr.md#adr-014-calc-expression-validation-with-mathjs-walk-no-evaluation) | Calc validated by mathjs AST walk, never evaluated server-side |
| [015](adr.md#adr-015-item-type-immutable-idempotent-favorites) | Item type immutable; idempotent favorites |
| [016](adr.md#adr-016-dev-auth-middleware-with-constant-time-comparison) | Dev auth (superseded by 025, 031) |
| [017](adr.md#adr-017-access-control-in-service-layer) | Access control in services |
| [018](adr.md#adr-018-problem-schema-with-optional-field-errors-pg-error-mapping) | Field errors + pg error mapping |
| [019](adr.md#adr-019-migration-journal__drizzle_migrations-sync) | Journal ↔ `__drizzle_migrations` sync |
| [020](adr.md#adr-020-testcontainers-postgresql-with-template-db-cloning) | Testcontainers with template DB cloning |
| [021](adr.md#adr-021-smoke-tests-with-smoke-tag-and-health-wait) | Smoke tests wait for `/health` |
| [022](adr.md#adr-022-toolchain-notes-from-the-phase-1-build) | Toolchain notes (pnpm 11 builds, `noUncheckedIndexedAccess` off, …) |
| [023](adr.md#adr-023-open-source-repository-hygiene) | Open-source hygiene, MPL-2.0 |
| [024](adr.md#adr-024-rename-pocketbook--deck-rewrite-migrations-in-place-owner-only-seed-d48d50) | Rename pocketbook → deck |
| [025](adr.md#adr-025-opaque-server-side-sessions-over-jwt-d22-d27) | Opaque server-side sessions, not JWT |
| [026](adr.md#adr-026-atomic-single-use-magic-links-d23) | Atomic single-use magic links |
| [027](adr.md#adr-027-an-invite-creates-the-user-d25-d37) | An invite creates the user |
| [028](adr.md#adr-028-implicit-owner-via-the-account-d33) | Implicit owner via the account |
| [029](adr.md#adr-029-dto-category-filtering-d38) | DTO `categoryIds` filtered by visibility |
| [030](adr.md#adr-030-postgres-rate-limiting-d39) | Postgres rate limiting, no Redis |
| [031](adr.md#adr-031-dev-auth-deleted-not-flagged-off-d43) | Dev auth deleted, not flagged off |
| [032](adr.md#adr-032-owner-only-seed-with-test-factories-d49) | Owner-only seed, test factories |
| [033](adr.md#adr-033-deploy-the-ci-built-image-health-reports-the-commit) | Deploy the CI-built image; `/health` reports the commit |
| [034](adr.md#adr-034-the-web-image-owns-static-files-and-routing-d51-d54) | Web (Caddy) image owns static files and routing |
| [035](adr.md#adr-035-generated-api-client-from-the-openapi-document-d53) | Generated API client from OpenAPI |
| [036](adr.md#adr-036-offline-through-the-query-cache-not-the-service-worker-d56) | Offline through the query cache, not the SW |
| [037](adr.md#adr-037-share-previews-one-url-public-or-private-lazily-rendered-images-d58d61) | Share previews: one URL, lazily rendered OG images |
| [038](adr.md#adr-038-minimal-dokploy-configuration-d52) | Minimal Dokploy configuration |
| [039](adr.md#adr-039-shared-postgres-outside-the-compose-project-d67) | Shared Postgres outside the Compose project |
| [040](adr.md#adr-040-personal-deck-ensured-on-every-sign-in-addressed-as-me-phase-3b) | Personal deck ensured on sign-in, addressed as `me` |
| [041](adr.md#adr-041-hybrid-search-in-one-repository-call-fused-in-typescript-d68d71) | Hybrid search, RRF fused in TypeScript |
| [042](adr.md#adr-042-pg-boss-worker-as-a-separate-process-d72-d73) | pg-boss worker as a separate process |
| [043](adr.md#adr-043-committed-embedding-cache-for-the-search-eval-d81) | Committed embedding cache for the search eval |
| [044](adr.md#adr-044-openrouter-as-the-preferred-provider-gateway) | OpenRouter as the preferred AI gateway |
| [045](adr.md#adr-045-share-target-in-a-hand-written-service-worker-d98) | Share target in a hand-written SW |
| [046](adr.md#adr-046-ingest-tokens-separate-from-sessions-d99) | Ingest tokens separate from sessions |
| [047](adr.md#adr-047-entities-as-a-column-in-the-search-text-d97) | Entities column in the search text |
| [048](adr.md#adr-048-ssrf-guarded-fetching-at-connect-time-d102) | SSRF guard at connect time |
| [049](adr.md#adr-049-spec-driven-development-with-spec-kit-specs-committed) | spec-kit, specs committed |
| [050](adr.md#adr-050-lifecycle-rules-in-services-called-with-an-actor-d130) | Lifecycle rules in services, called with an actor |
| [051](adr.md#adr-051-signed-direct-uploads-from-the-browser-d133) | Signed direct browser uploads |
| [052](adr.md#adr-052-browse-native-scroll-snap--use-gesture-d139-d140-d144) | Browse: native scroll-snap + use-gesture |
| [053](adr.md#adr-053-two-e2e-tiers-smoke-tests-are-journeys-d148-d149-d155) | Two e2e tiers; smoke tests are journeys |
| [054](adr.md#adr-054-asset-registry-with-a-database-driven-orphan-sweep-d156-d158) | Asset registry, database-driven orphan sweep |
| [055](adr.md#adr-055-link-snapshots-and-monthly-link-checks-d163-d164) | Link preview snapshots; monthly link checks in `link_checks` |
| [056](adr.md#adr-056-a-separate-anonymous-read-surface-for-public-decks-d174-d175) | Separate anonymous read surface for public decks, in-process limiter |
| [057](adr.md#adr-057-item-events-written-in-the-same-transaction-as-the-card-d186-d187) | Item events written in the card transaction |
| [058](adr.md#adr-058-publishers-shares-may-skip-review-per-deck-d192-d193) | Publishers' shares may skip review, per deck, behind owner opt-in and reviewer gates |
| [059](adr.md#adr-059-one-inline-icon-set-and-shared-action-primitives-d210d212) | One inline SVG icon set and shared action primitives |
| [060](adr.md#adr-060-accountable-by-default--every-decision-is-recorded-and-watchable-constitution-viii) | Accountable by default: every decision about a person is a named event or audit row, watchable per instance, aggregate and rate |
| [061](adr.md#adr-061-registration-gate-and-waitlist-d217d219-d222d224-d240-d241) | Registration closed by default (`REGISTRATION_MODE`), one user creation point; waitlist: double opt-in, one service, no enumeration, decision events and audit rows |
| [062](adr.md#adr-062-landing-analytics-self-hosted-same-origin-landing-only-d231d232) | Landing analytics: self-hosted Umami, same-origin proxy of two paths, tag on the landing page only and only when configured |
| [063](adr.md#adr-063-landing-page-at-the-root-for-cookieless-requests-d226d227) | Landing page API-rendered at `/welcome`; Caddy routes `/` there without a `gobbit_session` cookie; the SPA's signed-out home follows |
| [064](adr.md#adr-064-platform-admins-from-an-env-list-d234) | Platform admins come from `PLATFORM_ADMINS`; `/admin/*` answers 404 to everyone else and records each refusal |
| [065](adr.md#adr-065-browse-pages-sideways-on-a-native-track-no-gesture-library-d244d251) | Browse pages sideways on a native track; details and source in the scroll; chip rail, dock, end page; no gesture library |
| [066](adr.md#adr-066-app-analytics-route-patterns-member-id-four-content-events-d252d258) | App analytics: SPA, public pages and share previews send route patterns, the member id and four content events through one sanitiser; supersedes 062's landing-only rule |
| [067](adr.md#adr-067-one-fixed-bottom-bar-for-deck-actions-one-settings-page-d274d280) | One fixed bottom bar (⋯, Browse, Review, + with long press); one Settings page inside a deck |
| [068](adr.md#adr-068-analytics-consent-replaces-do-not-track-on-unless-declined-d259d266) | Analytics consent replaces Do Not Track: on unless declined, made opt-in with a modal question by D281; account choice on `users` with audit rows, device choice in `localStorage`, one `analyticsAllowed` rule; `page.js` loads the tracker on anonymous pages |
| [069](adr.md#adr-069-rich-text-bodies-markdown-with-generic-directives-one-shared-grammar-d282d290) | Rich-text bodies: Markdown + generic text directives (`:u`, `:small`, `:large`, `:color`), one shared remark grammar, Milkdown editor in a lazy chunk |
| [070](adr.md#adr-070-reminders-a-card-type-hidden-until-reveal-dismissed-once-notified-once-d291d299) | Reminders: a card type hidden until `deadline − showBefore`, one reveal predicate on member reads, one dismissers rule, dismiss archives in one transaction, notified once |
| [071](adr.md#adr-071-the-composer-is-its-own-frame-one-sheet-on-the-native-dialog-d300d313) | The composer is its own frame (top bar, type chooser, one canvas); modals are one `Sheet` on `<dialog>`; Preview toggle on phones; keyboard dock from `visualViewport` |
| [072](adr.md#adr-072-browse-vertical-cards-sideways-categories-layered-full-view-d325d340) | Browse: cards on y, categories on x (nested scroll-snap, edge strips, no wrap), category list and full view as history-state layers, detected text in Browse only (amends 065) |
| [073](adr.md#adr-073-the-repo-drives-the-deployed-compose-d341) | Dokploy deploys `infra/docker-compose.yml` from `main` (git source), never a pasted copy; shared Umami stays outside the project |
| [074](adr.md#adr-074-dead-mans-switches-for-the-api-and-the-worker-d342) | API and worker ping their own Healthchecks.io check each heartbeat (`/fail` when the DB check fails); silence or a failure alerts by push and email |
| [075](adr.md#adr-075-honest-crawler-identity-and-one-preview-builder-d343d353) | Previews fetched as `GobbitBot` (link checks stay browser-like); one preview builder with ordered image candidates, key-free oEmbed lookups, whole-preview discard of generic locked-host pages, snapshot tries; revises D167/D168 |
| [076](adr.md#adr-076-event-cards-a-trigger-synced-schedule-one-notice-row-per-moment-on-the-shared-notify-tick-d358d361) | Event cards: trigger-synced `event_cards` span, one `event_notices` row per moment written in the item's transaction, events on the reminder tick with `notification_deliveries.kind` |
| [079](adr.md#adr-079-one-ui-system-enforced-at-plan-task-and-test-d416) | One UI system: new UI copies a named sibling, tokens and `ui/` primitives only, screenshots per UI task, `ui-system.test.ts` ratchet |
| [080](adr.md#adr-080-member-profile-and-creator-avatar-d417-d418-d420-d421-d423-d424) | Member profile on `users`, computed display name, held usernames, creator avatar on card DTOs, uniform-miss lookup |
| [081](adr.md#adr-081-self-contained-e2e-a-runner-owned-disposable-stack-users-from-the-real-front-door-d430d433-d435-d438-d442) | Self-contained e2e: `pnpm test:e2e` runner owns a disposable Compose stack, Mailpit over SMTP, a fresh real-sign-in user per test, no env or stored credentials; post-deploy is a no-identity probe |
| [082](adr.md#adr-082-import-v2-card-per-section-files-fields-strict-categories-a-tunable-daily-cap-media-from-the-cli-d443d447-d449-d450) | Import v2: `##` card-per-section files with field lines, hashed `c-` address for non-Latin categories, strict mode, `INGEST_IMPORT_DAILY_CAP`, bulk discard, media via the CLI only |
| [083](adr.md#adr-083-model-extraction-is-a-per-person-setting-gated-at-processing-time-d452d454) | Model extraction only for `users.smart_share` or platform admins, checked when the ingest job runs; others get a best-effort proposal through `validateProposal` |
| [084](adr.md#adr-084-member-names-never-come-from-the-address-typed-invite-addresses-show-only-to-their-inviter-d459-d461-d462) | Name chain profile name, else username, else "Member"; `memberships.invited_by_email` shows a typed address only to its pending inviter, whose row is otherwise anonymous |
| [085](adr.md#adr-085-invite-by-link-one-table-a-stored-single-use-token-joined-at-sign-in-or-by-tap-d466d468-d472) | Invite by link: `deck_invite_links` with derived state, stored single-use token (recorded hash-only departure), token only in query or body, new people join at sign-in via `magic_links.invite_link_id` |
| [086](adr.md#adr-086-first-run-welcome-dismissal-on-the-membership-the-welcome-on-the-deck-read-an-offline-pending-set-one-sheet-close-rule-d478-d479-d481-d487) | First-run welcome: `memberships.welcome_dismissed_at`, `welcome` on `GET /decks/{id}`, offline pending set, one `Sheet` close rule; 057 adds a once-per-person own-deck note (`users.own_deck_note_done_at`, [profile](design/profile.md#own-deck-note-057-d534d543)) |
| [087](adr.md#adr-087-deck-language-and-the-privacy-narrowed-localized-answers-d490-d491-d494) | Deck language: `decks.language` (en/he, personal always en), owner PATCH, public pages follow it; not-found stays English until the deck is known public |
| [088](adr.md#adr-088-one-registration-flow-invites-to-unregistered-addresses-are-rows-not-accounts-d503-d504-d512-d531-d533) | One registration flow: `deck_invites` rows for unregistered addresses, converted in `register()`, sign-in link through a waiting invite, invites die with their inviter |
| [089](adr.md#adr-089-a-waitlist-invite-registers-on-opening-its-deck-rides-as-a-deck-invite-d510-d511-d515-d532) | Waitlist invite registers on opening; its deck rides as a `deck_invites` row (reader/editor, no account, never an admin) |
| [090](adr.md#adr-090-survey-cards-one-response-row-per-member-edit-locks-one-reveal-rule-visitors-by-deck-and-card-flag-d519d525-d529) | Survey cards: one `survey_responses` row per member, edit locks after the first response, one reveal rule, visitors need deck and card flags |
| [092](adr.md#adr-092-app-metrics-one-registry-per-process-on-an-internal-port-decisions-counted-in-decisionlogger-mail-recorded-in-mail_sends-d561-d565) | App metrics: one registry per process on an internal port, decisions counted in `decisionLogger`, mail recorded in `mail_sends` |
| [094](adr.md#adr-094-a-persons-reader-language-for-the-signed-in-app-d585-d587-d588) | Reader language: `users.reader_language` (null = English), set in Settings or by joining a Hebrew deck by invite; one language per screen, by route |
| [097](adr.md#adr-097-card-reports-own-table-routed-to-curators-in-the-review-area-closed-per-card-d631-d632-d634-d638-d639) | Card reports: own table, routed to curators in the review area, closed per card |
| [098](adr.md#adr-098-passwords-beside-the-mail-link-written-only-with-a-mailed-link-argon2id-one-refusal-d646d649-d651d653) | Passwords are written only with a mailed link; Argon2id, one refusal |
| [099](adr.md#adr-099-two-deployed-environments-staging-on-dokploy-production-on-plain-compose-over-ssh) | Staging on Dokploy from every merge; production on plain Compose, deployed by hand from the same images |
| [100](adr.md#adr-100-like-and-useful-members-only-one-table-with-derived-totals-the-dto-field-as-the-eligibility-rule-d659d661-d663) | Like and Useful: members only, totals only, one table with derived totals (066) |
| [101](adr.md#adr-101-production-monitoring-a-hosted-service-a-separate-step-journald-and-an-allow-list-d677d679) | Production monitoring: Alloy to Grafana Cloud, started after the app and never failing a deploy, logs through journald with an allow-list (068) |
| [102](adr.md#adr-102-native-mobile-apps-react-native-conditional-on-a-right-to-left-spike-on-android-and-ios-d696d698) | Native apps target React Native, approved only if a right-to-left spike passes on Android and iOS; else Flutter |
| [103](adr.md#adr-103-the-monitoring-page-and-rules-ship-with-the-production-deploy-d705-d706) | The monitoring dashboard and alert rules are pushed by the production deploy, from the deployed commit (071) |
| [104](adr.md#adr-104-second-step-the-role-in-force-a-pending-session-the-sealed-app-key-remembered-devices-d718d720-d723-d730-d733-d734) | Second step at sign-in: the role in force is lowered until it is passed, pending sessions are refused by default, app keys are sealed, devices can be remembered (072) |
