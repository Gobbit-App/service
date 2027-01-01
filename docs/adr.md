# Architecture Decision Records

Full text of every ADR; the one-line index is in [architecture.md](architecture.md#decisions-adrs). New ADRs go at the end: **Decision** and **Rationale**, a few sentences each.

## ADR-001: Millisecond-precision timestamps for keyset cursors

**Decision**: All `timestamptz` columns use `precision: 3`.

**Rationale**: JavaScript `Date` is millisecond-based. Keyset pagination encodes `(createdAt, id)` in the cursor. If DB precision is microsecond but JS rounds to ms, the cursor may round-trip incorrectly, causing duplicates or gaps. Fixing precision at ms guarantees accurate serialization.

## ADR-002: Vitest test.projects instead of vitest.workspace

**Decision**: Root `vitest.config.ts` defines two test.projects (unit, integration) instead of separate workspace packages.

**Rationale**: 
- Simpler coverage thresholds (one config applies to all)
- Integration tests can safely use globalSetup (Testcontainers) without interfering with unit tests
- Single command `pnpm test` runs all; `pnpm test:unit` or `pnpm test:int` filters by project
- FileParallelism=false for integration tests (sequential DB access); unit tests run in parallel

## ADR-003: TypeScript source exports, no build step

**Decision**: Packages export `.ts` files directly from `src/`, evaluated at runtime via `tsx`.

**Rationale**:
- Faster iteration: change src, tests pick it up immediately
- Single source of truth: no divergence between src and build output
- Simpler tooling: no tsconfig build path mappings, no esbuild config
- Type checking: `tsc --noEmit` validates syntax; runtime safety from Zod at boundaries

**Trade-off**: Slightly slower runtime (tsx transpiles on-the-fly), acceptable for Phase 1 API server; Web frontend (Phase 3) will bundle.

## ADR-004: 404 for foreign decks, not 403

**Decision**: When a user accesses a deck they don't own, return 404 (not found), not 403 (forbidden).

**Rationale**:
- Doesn't leak information about which resources exist
- Consistent with "access control as query filter" pattern (repository only sees user's own data)
- Phase 2 can refine to shared/public decks; 404 still applies to truly private ones

**Implementation**: Phase 1 used `assertDeckAccess()`; since Phase 2 `authorize()` (`access/authorize.ts`) throws `notFound()` when the caller has no role on the deck (D35), and 403 only when a role lacks the permission.

## ADR-005: Soft deletes via `deleted_at` timestamp

**Decision**: Never physically remove rows; set `deleted_at = now()`.

**Rationale**:
- Audit trail: can query deleted items if needed
- Foreign key safety: references don't break if a category is deleted
- Reversible: undelete possible (though not exposed in Phase 1 API)
- Compliance: supports data retention policies

**Query pattern**: All reads include `WHERE deleted_at IS NULL`.

## ADR-006: Denormalized deck_id in item_categories

**Decision**: `item_categories` table includes `deck_id` even though it's redundant (reachable via itemId → items → deckId).

**Rationale**:
- Enables composite foreign key: `FK(itemId, deckId) → items(id, deckId)`
- Prevents a bug where an item_category references an item in a different deck
- Marginal storage cost, significant constraint benefit

## ADR-007: Default category auto-created and protected

**Decision**: Every deck gets an automatic 'general' category on insert. Cannot be deleted or modified to `is_default=false`.

**Rationale**:
- UX: users always have at least one category to tag items
- Safety: avoids "item with no categories and status=published" edge case
- Database enforces via trigger + unique index, not app logic

**Cascade exception**: When deck is deleted, the trigger cleanup is allowed (pg_trigger_depth > 1 check).

## ADR-008: Payload validation in @gobbit/shared, re-validated on PATCH

**Decision**: `payloadSchemaFor(type)` lives in @gobbit/shared. Service re-validates payload on PATCH.

**Rationale**:
- Schema is single source of truth for all consumers (API, tests, migrations)
- PATCH may not provide type (immutable), so service must know which schema applies
- Validation failure → 400, not 422 (matches Zod error convention)

## ADR-009: Limit >50 rejects, doesn't clamp

**Decision**: `limitSchema` rejects values >50 with a validation error, never silently reduces.

**Rationale**:
- Explicit: client knows the constraint
- Prevents accidental large result sets (DoS risk)
- Encourages clients to paginate properly

## ADR-010: RFC 9457 Problem+JSON for all errors

**Decision**: API always returns error responses as `application/problem+json` with type, status, title, detail, errors.

**Rationale**:
- Standardized: clients can parse error details uniformly
- OpenAPI: schema documented in /openapi.json
- Field errors: Zod validation failures list path + message for each field
- Type URL: clients can decide action (409 /conflict ≠ 422 /constraint-violation)

## ADR-011: Migration rollback via .down.sql

**Decision**: Each migration can be rolled back; down file executed in a transaction, then journal entry deleted.

**Rationale**:
- Not every migration is reversible (data loss possible), but metadata changes (add column) are
- Hand-written down files are explicit, not auto-generated (forces thinking)
- Single transaction: either fully rolls back or fails atomically
- Emergency recovery: can revert to prior schema without manual intervention

## ADR-012: Seed with uuid v5 namespace

**Decision**: Deterministic IDs via `v5(key, SEED_NAMESPACE)`.

**Rationale**:
- Reproducible: same seed produces same IDs every run
- Testable: suites assert on stable ids like `fixtureId('deck/family')` (since D49 these come from test factories, not the seed)
- No collisions: different keys hash to different IDs
- Never in production: seed only used in dev/test (guarded by env check)

## ADR-013: Pagination cursor encodes (createdAt, id)

**Decision**: Keyset cursor is base64url-encoded JSON: `{ c: isoString, i: uuid }`.

**Rationale**:
- Immutable sort: createdAt + id is unique, immutable per-row
- Doesn't count results: scales to large tables
- Works with DESC order: clients naturally iterate forwards in time
- Human-readable when decoded

**Alternative considered**: Offset pagination (simple, bad for large tables).

## ADR-014: Calc expression validation with mathjs walk, no evaluation

**Decision**: `validateCalcExpression()` parses expression tree, walks nodes to check allowed functions/symbols. Never evaluates.

**Rationale**:
- Safety: code evaluation is a security risk
- Deterministic: validation is stable (no random number gen affecting outcome)
- Error messages: can report specific disallowed functions
- Phase 2: server-side evaluation can safely use validated expressions

## ADR-015: Item type immutable, idempotent favorites

**Decision**: PATCH rejects if `'type' in patch` (400 bad-request). Favorite add/remove is idempotent.

**Rationale**:
- Type change would require payload migration (complex), so forbid it
- Idempotence: `POST /items/{id}/favorite` twice is safe (onConflictDoNothing), `DELETE` twice is safe (no error on missing)
- Phase 2: if client retries a request, idempotence prevents duplicates

## ADR-016: Dev auth middleware with constant-time comparison

**Status**: Superseded by ADR-025 and ADR-031 (Phase 2).

**Decision**: Dev token validated via `timingSafeEqual`, length checked first. Removed in Phase 2.

**Rationale**:
- Timing attack resistance: attacker can't infer token char-by-char from timing
- Phase 1 scaffold: simple bearer + header, no sessions, no magic links
- Secure default: even in dev, follow crypto best practices
- Bypass list: /health and /openapi.json for liveness/discovery

## ADR-017: Access control in service layer

**Decision**: access is checked in the service layer. Phase 1: `assertDeckAccess(user, deck, action)` (ownership). Phase 2: `authorize(user, deck, permission, memberships)` — `resolveRole()` + `can()` — called by every service method that touches a deck.

**Rationale**:
- Centralized: consistent policy across routes
- Fail-safe: throws 404 not found (doesn't expose existence)
- Extensible: Phase 2 added `can()` granularity via `authorize()` (see Authorization)

## ADR-018: Problem schema with optional field errors, pg error mapping

**Decision**: `Problem` includes optional `errors: ProblemFieldError[]`. `mapPgError()` detects constraint codes and returns mapped Problem.

**Rationale**:
- Field errors: Zod validation can report path + message per field
- Pg error mapping: 23505 (unique) → 409, 23514 (check) → 422, P0001 (custom) → varies
- No SQL leakage: error message sanitized, constraint name omitted from response

## ADR-019: Migration journal↔__drizzle_migrations sync

**Decision**: `migrations/meta/_journal.json` is the source of truth. `__drizzle_migrations` table is drizzle's internal state. `getLatestMigrationTag()` matches `when` (ms) between them.

**Rationale**:
- Drizzle creates __drizzle_migrations; we can't control its schema
- Journal is our integration point: stable, human-readable
- Matching on timestamp: every migration is timestamped, can find it in both places
- Rollback: deletes from __drizzle_migrations, doesn't touch journal (audit trail)

## ADR-020: Testcontainers PostgreSQL with template DB cloning

**Decision**: Global setup creates `template_pb` with all migrations. Each test clones it. Integration tests in isolation, fast.

**Rationale**:
- Parallelizable: tests can run independently (each has own DB)
- Fast: clone is faster than rerunning migrations per-test
- Reliable: clean slate per test (no test-to-test pollution)
- Scalable: CI can use `-j` to run tests in parallel

## ADR-021: Smoke tests with @smoke tag and health wait

**Decision**: E2E tests tagged `@smoke` each work in their own `smoke-<id>` deck (D50). Global setup waits for `/health` ok=true + migration tag match.

**Rationale**:
- Isolation: smoke tests use dedicated deck (don't interfere with other tests)
- Readiness: wait for health ensures DB migrations are done before tests start
- Reproducible: tag makes `pnpm test:e2e --grep @smoke` work

## ADR-022: Toolchain notes from the Phase 1 build

**Decisions**:
- **pnpm 11 build approval** uses the `allowBuilds:` map in `pnpm-workspace.yaml` (esbuild allowed; cpu-features, protobufjs, ssh2 denied). `onlyBuiltDependencies` is not honoured by pnpm 11.
- **Vitest `test.projects`** in the root `vitest.config.ts` replaces the deprecated `vitest.workspace` file.
- **Root devDeps for integration globalSetup**: `@testcontainers/postgresql`, `testcontainers`, `pg`, `drizzle-orm` are also declared at the root. Vitest resolves bare imports in a project's `globalSetup` from the workspace root, not the importing package.
- **`noUncheckedIndexedAccess` off**: it produced ~100 noise errors on array/row access across tests and repos. Row lookups rely on explicit guards (`if (!row) throw notFound()`).
- **HTTP error helpers return** an `HttpError` and callers `throw` them (`throw notFound()`), so control flow is visible to TypeScript.
- **pg pool `error` listener** in `createPool`: idle clients killed server-side (restart, `DROP DATABASE ... WITH (FORCE)`) would otherwise surface as an uncaught exception. `57P01` is ignored, everything else is logged.

## ADR-023: Open-source repository hygiene

**Decisions**:
- **Private notes stay local**: `plans/` (personal planning docs) and `docs/thrifty/` (AI build artifacts: prompts, per-sprint cost manifests) are gitignored. The public roadmap is the neutral `PLAN.md`. (Amended by ADR-049: from Phase 6, feature specs and plans are committed under `specs/`; `plans/` remains for private scratch.)
- **No personal data in fixtures**: seed data and tests use `example.test` emails and generic households only.
- **CI on GitHub-hosted runners**: `ci.yml` runs on `ubuntu-latest` so fork PRs never execute on a private machine. `smoke.yml` (main only, targets the deployed API) picks its runner from the `SMOKE_RUNNER` repo variable, defaulting to `ubuntu-latest`, and is skipped while `API_BASE_URL` is unset. Actions are pinned to their latest major tags (Node 24 runtime); pnpm comes from `packageManager`, Node from `.nvmrc`.
- **E2E env resolution** (`e2e/lib/env.ts`): GitHub passes unset vars/secrets as empty strings, so blank values are treated as unset; `BASE_URL` must be an http(s) URL, and a missing one fails fast under `CI`.
- **Standard community files**: `CONTRIBUTING.md`, `SECURITY.md` (GitHub private vulnerability reporting, no personal email), `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1), issue templates. No PR template, so a new PR takes its title and body from the commit.
- **License: MPL-2.0** (file-level copyleft): changes to project files are shared back, while the code can still be combined with proprietary code. Root `LICENSE` holds the full text; every `package.json` declares `"license": "MPL-2.0"`.
- **`"private": true` stays** in every `package.json`: it only blocks accidental npm publishing of this app monorepo.

## ADR-024: Rename pocketbook → deck, rewrite migrations in place, owner-only seed (D48–D50)

**Decisions**:
- The domain noun is **deck** everywhere: tables (`decks`, `deck_id`, enum `deck_kind`), constraint names, schemas, routes (`/decks…`) and docs. The product is **Gobbit**; the repository name is unchanged.
- **Migrations were rewritten in place** (`0001_core`, `0002_invariants`, `0003_card_limits` and their `down/` files) with the same tags, rather than adding a rename migration. This was safe because no deployed database held user data at the time: Phase 1 only ever ran against disposable dev, CI and seeded smoke databases, all of which are recreated from scratch. Any existing local database must be dropped and re-migrated.
- **Seed reset**: the seed creates only the owner user (see Seeding). Fake users and sample cards moved to test fixtures, so the deployed database contains no fabricated people.
- **`DELETE /decks/:id`** (soft delete; the partial unique index frees the slug) was added so the smoke suite can create a `smoke-<runId>` deck per test and remove it afterwards, leaving the deployed database as found.

## ADR-025: Opaque server-side sessions over JWT (D22, D27)

**Decision**: Sessions are random 32-byte tokens; only their sha256 is stored. Cookie and bearer sessions are both rows in `sessions`.

**Rationale**: Logout and "log out everywhere" are one `UPDATE`; no signing-key rotation or token blacklist; a DB leak yields no usable tokens. The cost (one indexed lookup per request) is negligible at this scale.

## ADR-026: Atomic single-use magic links (D23)

**Decision**: Consumption is a single conditional `UPDATE … RETURNING`; the failure reason is computed only afterwards.

**Rationale**: Two concurrent clicks can't both succeed, and there is no read-then-write race window.

## ADR-027: An invite creates the user (D25, D37)

> Superseded by ADR-088 for addresses with no account: a mail invite now writes a `deck_invites` row and the account is made when the mail is opened.

**Decision**: `POST /decks/:id/invites` creates the user (`register(email, 'deck_invite')` since ADR-061; originally `findOrCreateByEmail()`), so a pending membership always has a non-null `user_id`.

**Rationale**: One code path creates users (Phase 9 can gate registration there); memberships stay simple FKs; the invite link only has to accept.

## ADR-028: Implicit owner via the account (D33)

**Decision**: Users of a deck's `owner_account_id` are `owner` without a membership row; a trigger forbids giving them one.

**Rationale**: Personal decks need no membership bookkeeping, and there is exactly one source of truth per user–deck pair.

## ADR-029: DTO category filtering (D38)

**Decision**: The item DTO's `categoryIds` is filtered by the same visibility predicate as the queries.

**Rationale**: A card shared with a reader must not leak the ids of private categories it is also filed under.

## ADR-030: Postgres rate limiting (D39)

**Decision**: Fixed-window counters in `rate_limit_counters`, no Redis.

**Rationale**: One fewer service to run; the atomic upsert is correct under concurrency; volumes are tiny. pg-boss (Phase 4) can take over the cleanup.

## ADR-031: Dev auth deleted, not flagged off (D43)

**Decision**: The dev-token flag, token variable, user header and middleware are removed. The smoke suite authenticates with a real owner bearer session (`SMOKE_SESSION_TOKEN`): seeded locally, minted with `/auth/token-exchange` on the deployed instance.

**Rationale**: A dormant bypass is a latent vulnerability; the smoke suite now exercises the real session path end to end.

## ADR-032: Owner-only seed with test factories (D49)

**Decision**: The seed creates only the owner (plus the optional smoke session); integration and smoke tests build their own data with `@gobbit/db/test` factories or per-test `smoke-<id>` decks.

**Rationale**: The deployed database contains no fabricated people or cards, and tests don't depend on shared mutable state.

**Update (Oct 1)**: the seed is local-only and refuses production; the deployed database is never seeded.

## ADR-033: Deploy the CI-built image; `/health` reports the commit

**Decision**: CI builds the API image once (with `GIT_SHA`), pushes it to GHCR and calls the Dokploy deploy webhook; Dokploy runs that image (`infra/docker-compose.yml`, `pull_policy: always`) on Dokploy's `dokploy-network`, behind the shared `cloudflared` → Traefik route. `/health` returns `commit`, and the smoke workflow waits for the commit it was triggered by before testing.

**Rationale**: The image that passed CI is the one that runs (no second build on the box), the same pattern as the owner's other Dokploy apps, and smoke can't pass against the previous container.

## ADR-034: The web image owns static files and routing (D51, D54)

**Decision**: The PWA is built to static files in a `node:22-slim` stage and served by `caddy:2-alpine`. Its `Caddyfile` routes `/api/*` (stripped) and `/s/*` to `api:3000`, serves files with the cache headers and CSP from D54, and falls back to `index.html`.

**Rationale**: The API never serves UI, routing is versioned with the code, and Traefik needs one router. Caddy gives compression, headers and SPA fallback in a few lines.

## ADR-035: Generated API client from the OpenAPI document (D53)

**Decision**: `pnpm api:openapi` builds the app with stub dependencies, writes `packages/api-client/openapi.json` and generates `schema.d.ts` with `openapi-typescript`. The web app uses `openapi-fetch` and `openapi-react-query`. CI regenerates and fails on any diff.

**Rationale**: Types come from the contract the API actually serves, at a few KB of runtime, and a future native app can reuse the package.

## ADR-036: Offline through the query cache, not the service worker (D56)

**Decision**: The service worker precaches the shell and caches Cloudinary images only. API data persists through TanStack Query to IndexedDB (7 days, busted by commit) and is removed on sign-out.

**Rationale**: The query layer knows freshness and failures, so the offline banner is accurate. No cookie-scoped responses sit in a cache that outlives the session. This replaces the master plan's Workbox stale-while-revalidate for API `GET`s.

## ADR-037: Share previews: one URL, public or private, lazily rendered images (D58–D61)

**Decision**: `/s/:itemId` always returns 200. Public items (published, public deck, a public category) get real title, excerpt and image; anything else gets the same generic page. Card images are rendered on the first request (Satori + resvg), uploaded to Cloudinary under a content-hashed public id and recorded in `og_images`. The private image is static and committed.

**Rationale**: Existence never leaks (ADR-004). The content hash in the image URL busts WhatsApp and Telegram caches after an edit. One render per share needs no job queue before Phase 4.

## ADR-038: Minimal Dokploy configuration (D52)

**Decision**: Every non-secret deployed value is a default in `infra/docker-compose.yml`; `docker-compose.local.yml` overrides them for localhost. Dokploy holds only the Compose source, the secrets (`DATABASE_URL`, `RESEND_API_KEY`, `CLOUDINARY_URL`), the deploy webhook and backups. Traefik gets one router from labels on `web`.

**Rationale**: The repo decides what runs where. A redeploy can't drift from what's reviewed.

## ADR-039: Shared Postgres outside the Compose project (D67)

**Decision**: The deployed Compose project has no database. The API connects with `DATABASE_URL` (a Dokploy secret) to a shared pgvector Postgres used by several services, each with its own database and least-privilege owner role (`gobbit`). Today it is a Dokploy-managed database reached over the LAN on its external port. A later move to a cloud provider changes only the URL (`sslmode=verify-full` off the LAN). Extensions are created once by the instance's superuser; migration 0000's `CREATE EXTENSION IF NOT EXISTS` is then a no-op. `docker-compose.local.yml` adds a local `db` service for `pnpm compose:up`, and `docker-entrypoint.sh` refuses to start without `DATABASE_URL`. `api` stays off `dokploy-network`, where another project's `api` service could shadow Caddy's `api:3000` upstream.

**Rationale**: One instance for many small services saves memory and maintenance. Dokploy's database backups work on managed databases, not on Postgres inside a Compose project. A URL is also the portable boundary for moving to the cloud. The cost: Gobbit shares the instance's Postgres major version and its failures, so local and integration tests (pg17) should track the shared instance's major version.

## ADR-040: Personal deck ensured on every sign-in, addressed as `me` (Phase 3B)

**Decision**: Each account has exactly one personal deck, marked `decks.is_default` and protected by a partial unique index, a trigger and CHECKs. `usersService.ensurePersonalDeck()` runs inside the magic-link callback transaction on every sign-in and invite, before the session opens. Its public address is `me`: a reserved slug that the API resolves and the PWA shows as `/d/me`. The stored slug is `personal-<accountId>` and is never shown. There is no backfill migration.

**Rationale**: "Ensure" on every callback covers new users, invitees and accounts created before this phase without a data migration. It sits next to the user creation point (`register()` since ADR-061), so the registration gate covers it too. Running it in the callback transaction means no user reaches the app without a deck, and a failure leaves no session behind. Finding the deck by `is_default` rather than `kind` stays correct when other personal decks exist. A fixed alias keeps URLs stable across renames and asks the user for no slug.

## ADR-041: Hybrid search in one repository call, fused in TypeScript (D68–D71)

**Decision**: Search uses Postgres only, with two arms on a generated `search_text` column:
- a trigram and substring arm;
- a pgvector cosine arm.

`searchRepo.hybrid()` runs both arms under the same deck, status and category-visibility filters. `lib/rrf.ts` fuses them with reciprocal rank fusion (k = 60).

**Rationale**: Family decks are small (hundreds of cards), so a separate search engine would add operations work without better results. The two arms cover each other's gaps:
- Trigrams catch phone numbers, typos and mixed scripts that embeddings miss.
- Vectors catch meaning and cross-lingual queries that trigrams miss.

Filtering inside each arm means a hidden category can never rank or leak. Fusing in TypeScript keeps the SQL simple and the ranking testable without a database.

## ADR-042: pg-boss worker as a separate process (D72, D73)

**Decision**: A worker process computes the embeddings. It runs from the same image with the `worker` entrypoint and uses pg-boss queues in the app database. Writes enqueue after commit, and a sweep every 10 minutes re-queues anything stale. Both provider keys are optional:
- Without an embedding key (`OPENROUTER_API_KEY`/`OPENAI_API_KEY`), search is text-only.
- Without an Ask key (`OPENROUTER_API_KEY`/`ANTHROPIC_API_KEY`), Ask is off.

**Rationale**: Provider latency and outages must not affect card writes. pg-boss needs no new infrastructure (no Redis), and its singleton keys deduplicate bursts of edits. Because the sweep catches whatever enqueueing misses, a failed enqueue or a model change fixes itself. Optional keys keep local development, CI and forks working without provider accounts.

## ADR-043: Committed embedding cache for the search eval (D81)

**Decision**: The search eval reads vectors from `packages/db/test/fixtures/search-embeddings.json`, keyed by `sha256(model + text)`. Only `pnpm test:search:update` (with `OPENROUTER_API_KEY` or `OPENAI_API_KEY`) calls the API and rewrites the file. If the cache lacks any vector the eval needs, the hybrid assertion is skipped and only the text arm is gated.

**Rationale**: CI stays deterministic, free and keyless, while the eval still measures the real model. A change to a fixture, a query or the model shows up as missing cache entries, so results can't drift silently.

## ADR-044: OpenRouter as the preferred provider gateway

**Decision**: `ai/providers.ts` builds the embedder and the asker from env. `OPENROUTER_API_KEY` wins and serves both features through OpenRouter's OpenAI-compatible API (`https://openrouter.ai/api/v1`). `OPENAI_API_KEY` (embeddings) and `ANTHROPIC_API_KEY` (Ask) remain as direct fallbacks.
- Embeddings use the OpenAI SDK with a `baseURL`. The stored model stays the bare `EMBEDDING_MODEL` (`text-embedding-3-small`) and the wire model is `openai/<id>`. The vectors are identical, so switching provider re-embeds nothing and the eval cache keys stay valid.
- Ask over OpenRouter uses chat completions with a forced `answer` function call (`ai/openai-chat-asker.ts`). It shares the prompt, schema and citation checks with the Anthropic asker. `ASK_MODEL` is provider-specific; unset, it is `anthropic/claude-haiku-5.5` on OpenRouter or `claude-haiku-5-5` on Anthropic.
- Compose passes `ASK_MODEL` (api) and `EMBEDDING_MODEL` (api + worker) through, so models switch per environment without a code change. `llm_calls` prices by the id sent to the provider (`LLM_PRICES_PER_MTOK`); an unlisted model is logged at cost 0.

**Rationale**: One key and one bill cover both features, and the models can be changed without new provider accounts. The direct keys keep existing setups working.

## ADR-045: Share target in a hand-written service worker (D98)

**Decision**: `vite-plugin-pwa` switches from `generateSW` to `injectManifest` with `src/sw.ts`. The generated worker's rules are ported 1:1 (precache, navigation fallback and denylist, Cloudinary CacheFirst, `SKIP_WAITING`), and a `fetch` handler takes the manifest `share_target` POST to `/share`, stores it in IndexedDB and redirects to the confirm screen. The SW and the share chunk import `@gobbit/shared/ingest-constants` (zod-free).

**Rationale**: `generateSW` can't answer a POST. A server-side `action: /api/...` would skip the deck picker and the sign-in hand-off. One SW file keeps offline behaviour in one place.

## ADR-046: Ingest tokens separate from sessions (D99)

**Decision**: `ingest_tokens` hold sha256 hashes of `ing_` + 32 random bytes, shown once, at most 5 live per user, optionally bound to a deck. They are accepted only by `POST /ingest` (and as the email-in local part); every other route treats them as invalid credentials. Shares made with a token are always `channel = shortcut`. Every non-session token prefix is registered in `lib/token-prefixes.ts`; `session-auth` refuses such bearers off their routes without a database lookup.

**Rationale**: A token lives in a Shortcut or an email address book, so it leaks more easily than a session. Least privilege limits a leak to adding proposals that a publisher still has to approve. `deck_id` lets Phase 12's deck-scoped hosts mint deck-bound tokens.

## ADR-047: Entities as a column in the search text (D97)

**Decision**: `items.entities jsonb` holds cross-type facts (phones, addresses, hours, prices, dates, people, urls), validated by `entitiesSchema` and capped at 2 KB. `item_search_text()` takes them as a fifth argument; the generated column and its GIN index were rebuilt, and every item re-embedded through the sweep.

**Rationale**: `payload` is strict and per type; entities apply to any card and are what people search for ("plumber phone"). A separate column keeps payload validation unchanged.

## ADR-048: SSRF-guarded fetching at connect time (D102)

**Decision**: The worker fetches shared URLs through an undici `Agent` whose `connect.lookup` resolves the host and rejects private, loopback, link-local, CGNAT, multicast and metadata addresses (`ipaddr.js`, IPv4-mapped IPv6 included). Only http(s) on 80/443, ≤ 3 redirects (each re-checked), 10 s, 3 MB, HTML only.

**Rationale**: This is the first outbound fetch, from a process on the same network as Postgres and the API. Checking at connect time, not before the request, closes DNS rebinding; checking each redirect closes open-redirect hops.

## ADR-049: Spec-driven development with spec-kit, specs committed

**Decisions**:
- **spec-kit 1.2.2** (Claude integration, `sh` scripts) drives planning and implementation from Phase 6 on: `/speckit-specify` → `clarify` → `plan` → `tasks` → `analyze` → `implement` → `converge`. Pinned in `.specify/init-options.json`; run with `uvx --from specify-cli==<version> specify …`, upgrades are deliberate PRs.
- **Constitution** (`.specify/memory/constitution.md`): the existing ground rules and ADRs as seven principles, so every plan's Constitution Check gates on rules that are already true. Versioned (semver); amendments are PRs.
- **Project templates in `.specify/templates/overrides/`** (plan, tasks): the real monorepo layout, a decisions table continuing the `D` series, invariant → test traceability, rollout, risks and a close-out phase (docs, `PLAN.md`, converge). Core templates stay untouched so `specify` upgrades apply cleanly.
- **Specs are committed and public** under `specs/NNN-name/`, numbered sequentially from `006`; `specs/005-phases-0-5` records that Phases 0–5 predate spec-kit. A feature folder is a working contract until its PR merges, then a historical record; durable truth stays in this document, `README.md` and the constitution.
- **`PLAN.md` stays the roadmap**; a phase can span several features. Decisions continue the `D` series (Phase 6 reserves D129–D147); durable ones become the next ADR. Deviations are logged in the feature's `implementation-notes.md` and summarised here at close-out, as before.
- **No spec-kit git extension**: branches and worktrees stay as they are; the active feature is the local `.specify/feature.json`.

**Rationale**: The private phase plans worked, but reviewers could not see them and nothing checked the code against them. Committed specs travel with the PR, and `analyze` and `converge` check them against the code. Building the constitution only from existing rules keeps the gates meaningful rather than aspirational.

## ADR-050: Lifecycle rules in services, called with an actor (D130)

**Decision**: Archive, restore, delete and undelete live only in `items.service`. Each method takes `actor: { user, via }` as its first argument; HTTP routes build it with `getActor(c)` (`via: 'session'`, whether the session came from the cookie or a bearer). Routes only parse and map; transition rules, permissions and problem types are decided once, in the service.

**Rationale**: Phase 8 records history in `item_events` from these same methods, storing `actor.user` and `actor.via`. Phase 13's MCP server calls them with `via: 'mcp'` plus the connection id. Every client gets the same rules and the same audit trail, without duplicating checks per transport.

## ADR-051: Signed direct uploads from the browser (D133)

**Decision**: The editor uploads photos straight from the browser to Cloudinary with a short-lived signature from `POST /decks/{id}/media/sign`. The API signs only for members who may create cards in that deck, and the signature fixes the folder (`gobbit/items/<deckId>`), the tags (`editor`, `deck:<deckId>`) and the allowed formats. The card stores `{ publicId, alt }`. No unsigned preset and no proxying through the API.

**Rationale**: Photos from a phone are several MB; proxying them would tie up the API and its memory for no benefit, and an unsigned preset would let anyone with the cloud name upload. Signing keeps the secret on the server and scopes every upload to a deck, so Phase 7's `assets` table and orphan sweep can find uploads by tag without a schema change now. The size cap is checked in the browser, with Cloudinary's account limit as the backstop; a signed preset can add a server-side cap later without changing the client.

## ADR-052: Browse: native scroll-snap + use-gesture (D139, D140, D144)

**Decision**: Browse pages cards with native CSS scroll-snap and one IntersectionObserver. `@use-gesture/react` (`useDrag`) is used only for horizontal swipes on the header and footer bands, with `touch-action: pan-y` and a 24 px edge guard. Only the current card ±1 is mounted. The gesture library lives only in the lazy Browse route chunk, and `pnpm budget` enforces that.

**Rationale**:
- Native snapping keeps vertical paging on the compositor, with platform physics and no JS per frame, and it works with keyboard and assistive tech.
- A small drag library for the two bands covers what CSS can't do (tap filtering, axis locking) without a carousel framework.
- The edge guard leaves the OS back gestures alone.
- Mounting ±1 bounds the DOM and image decoding regardless of category size.
- The cost is about 8.5 KB gzip, and only for readers who open Browse.

## ADR-053: Two e2e tiers; smoke tests are journeys (D148, D149, D155)

**Decision**: Playwright tests carry one tier tag. `@smoke` holds a few critical journeys (a member's task through the UI, nothing inside Gobbit faked, only third-party hosts replaced at the network edge) and runs on every PR and after every deploy within 5 minutes. `@full` holds everything else that needs a browser or a running stack and runs nightly within 30 minutes. Every plan and PR records its tier (smoke / full / none, with a reason) by the rule in constitution V, and a bug that reached production gets its regression test at the tier that would have caught it. CI retries once; a test flaky twice in a week is fixed or tagged `@quarantine` within a week; no fixed sleeps.

**Rationale**: The feature-level smoke checks stubbed the API's own `media/sign` and passed while every production photo upload failed. Journeys can't stub inside the product, and a separate nightly tier keeps breadth without slowing the PR gate. Details and rejected alternatives: [`specs/010-e2e-journeys/research.md`](../specs/010-e2e-journeys/research.md).

## ADR-054: Asset registry with a database-driven orphan sweep (D156, D158)

**Decision**: Every image Gobbit stores in Cloudinary gets an `assets` row (deck, public id, source, dimensions, uploader). An editor upload is recorded through `POST /decks/{id}/media/assets`: the browser sends Cloudinary's signed upload answer, and the API checks it against the secret and the deck's folder. Ingest and server-side downloads record their rows directly. A card may only reference an image recorded for its deck (D160). A daily `media-sweep` job deletes images that are older than 7 days and that no item references, in any status, from Cloudinary and then from `assets`. Deleting a deck deletes its three Cloudinary folders.

**Rationale**: Without a registry, an upload whose card is never saved stays in Cloudinary forever, and a card could point at any public id, including another deck's. Driving the sweep from the database keeps it to one indexed query plus batched deletes. It never lists Cloudinary, so it doesn't use up Admin API quota and doesn't depend on tags being right. Recording dimensions at upload time gives 013 its aspect-ratio placeholders without a lookup. The 7-day grace covers drafts in progress, and deleted-in-window cards keep their images until the purge.

## ADR-055: Link snapshots and monthly link checks (D163, D164)

**Decision**: A link card's preview image is copied into Cloudinary by a `link-snapshot` job, enqueued after commit whenever a live link card has a remote `preview.image` and no stored copy (or no preview at all). The job fills an empty preview through `safe-fetch`, copies the image with `media.uploadFromUrl` (an `assets` row with source `link_snapshot`), and writes the server-owned `preview.publicId`/`width`/`height` only if the card's `updated_at` is unchanged. A daily `link-check-sweep` probes up to 100 published link cards whose check is due, about once every 30 days, one request per host at a time, through `safe-fetch` in `accept: 'any'` mode. State lives in a separate `link_checks` table: two consecutive definite failures (404, 410, DNS, refused, blocked) make a link `dead`, temporary errors never count, and a different page title makes it `changed`. Flags reach every member as `Item.linkHealth`; editors can check again or dismiss.

**Rationale**: Remote preview images leak readers' IPs to third parties, break with hotlink protection or redesigns, and don't work offline; a copy behind our CDN fixes all three, and copying it in a job keeps outbound I/O out of the request, the same way embeddings work. Copying through `uploadFromUrl` rather than Cloudinary's remote fetch keeps every outbound request behind the IP guard (ADR-048). Monthly, host-serialized checks keep traffic polite; two strikes avoid flagging a page for one bad night; title comparison catches "the domain now sells something else" without the false positives of content hashing. A separate table keeps check churn out of `items`, so `updated_at`, search text and embeddings never move because of a check. Details: [`docs/design/links.md`](design/links.md).

## ADR-056: A separate anonymous read surface for public decks (D174, D175)

**Decision**: Strangers read public decks only through `/public/{slug}` routes served by `public-deck.service`. A deck is public when it is live, `is_public` and not personal; anything else, including an unknown slug, gets the same 404 as the member routes. The service reads through the existing repositories with `role = null`, so `visibleCategoriesWhere(null)` keeps only `public` categories, and it always asks for published, live cards. Answers go through an allow-list DTO (`toPublicItem`: no author, favourite, status, deck id, link health or review/ingest fields; only public categories). The routes never read the caller's session: a member gets the stranger's answer, which keeps it cacheable (`Cache-Control: public, max-age=60`). A stale cookie is ignored on `/public/*`. Anonymous reads are limited by an in-process LRU of per-IP fixed one-hour windows (`PUBLIC_READ_PER_HOUR` = 600; 429 with `Retry-After`) that never touches the database; 017's pages and 018's search share it.

**Pages (017, D177–D181)**: Strangers and crawlers get server-rendered HTML at `/p/{slug}`, `/p/{slug}/c/{category}` and `/p/{slug}/i/{itemId}`, rendered by the API with `hono/html` (escaped by default; card markdown through `micromark` with raw HTML off), no JavaScript and outside OpenAPI. Caddy routes `/p/*`, `/sitemap.xml` and `/robots.txt` to the API. Pages read through `public-deck.service`, so they follow the same deck rule and allow-list as `/public/*`, and every "not public" case answers one identical 404 page. A signed-in member (any role on the deck) gets a 302 to the app route with `private, no-store`, unless they add `?view=public`; every page sends `Vary: Cookie`. Communal public decks are indexable and listed in `/sitemap.xml`; shared public decks are reachable but `noindex`. Anonymous pages are cached in-process (`public/page-cache.ts`, LRU 500 entries, 5 minutes) under a per-deck generation key that `purgeDeck(deckId)` bumps after every write that can change public content; HTTP caching is `public, max-age=300`. `/s/{id}` for a public card answers 302 to its `/p/` page; private shares are unchanged. Every public URL comes from `publicUrl()`. Pages share the anonymous limiter with `/public/*` and answer an HTML 429.

**Search (018, D182, D183)**: `GET /public/{slug}/search?q=&limit=` (≤ 20) and the `/p/{slug}/search?q=` page run `search.retrievePublic`, the same hybrid retrieval as member search with `role = null`, mapped through `toPublicItem`. There is no public Ask. Query embeddings for strangers are paid from anonymous budgets in the existing DB rate limiter (30/hour per IP, then 300/hour across all strangers); over either, search answers text-only (`semantic: false`). The query-embedding cache is shared, so a cached query costs nothing. Searches also count in their own in-process per-IP bucket (120/hour) on top of the read bucket. Queries are logged with `mode = 'public'` and no user. The search page is always `noindex`, `public, max-age=60` and never in the page cache; members get a 302 to `/d/{slug}/search?q=`.

**Rationale**: Reusing the member routes with an optional user would put a "no user" branch in every service method, and one mistake would expose member data. The `role = null` branch reuses the one tested visibility filter instead of a second public query, and an allow-list is the safe default for the first anonymous surface. The DB-backed limiter writes a row per counted request, which suits sign-in and paid calls but would turn every anonymous page view into a write. One API instance runs today, so an in-process counter is exact; the limit is per instance and Phase 11 revisits it with burst limits at the edge. Details: [`docs/design/public.md`](design/public.md).

## ADR-057: Item events written in the same transaction as the card (D186, D187)

**Decision**: Every user-made card change appends a line to `item_events` (deck, item, actor, `via` = `session` | `ingest`, `kind`, title snapshot, changed field names). Repository writes take the event inputs and insert them inside the card's own transaction, so a line exists exactly when the change committed. Services build the inputs from the `Actor`; updates name changed fields with `diffFields` and log nothing when nothing changed; system writes (link checks, snapshots, embeddings, sweeps) log nothing. `changes` holds field names, never values. The deck FK cascades; the item and actor FKs set null, so lines outlive purged cards and deleted accounts ("Former member"). Owners and maintainers read the log through `GET /decks/{id}/events` (`event.list`, keyset cursor, optional `itemId`, D188).

**Rationale**: A same-transaction insert gives "one line iff committed" without an outbox. A Postgres trigger can't see the actor or the client without per-connection session variables, which are fragile with pooling; fire-and-forget logging or a job loses lines on a crash, which is fine for analytics but not for an audit log. Field names are enough to investigate without copying private content into a second store. Details: [`docs/design/activity-log.md`](design/activity-log.md).


## ADR-058: Publishers' shares may skip review, per deck (D192, D193)

**Decision**: A deck has an owner-only switch, `auto_publish_shares` (default off; on for personal decks). When it is on, the worker tries to publish a share (channels `pwa`, `shortcut`, `paste`, `email`) right after the proposal and dedup steps, through the same `publishProposal()` routine that review uses. It publishes only when all of these hold, checked in order: the sharer's role **at processing time** has `item.publish`; the extraction chose at least one existing category (the default-category fallback and a suggested new category don't count); and the dedup verdict exists and says `new`. Otherwise the card stays in review and `ingest_jobs.auto_publish` records why (`held_not_publisher`, `held_needs_category`, `held_duplicate`, `held_duplicate_check_failed`, `held_publish_failed`); review shows that reason. The `published` event has the sharer as actor with `via: 'ingest'`. MCP and import channels never auto-publish. Constitution IV (1.2.0) names this as the one exception to "agents propose, people publish" (D96).

**Rationale**: For a household admin sharing into their own deck, review was a second step that only got in the way: in production a share "went to review" that the admin, who was its only reviewer, could not find. The gates are the reasons a reviewer would stop: rights, category and duplicate. One publish routine means nothing downstream can tell an auto-published card from a reviewed one, and a failed auto-publish falls back to review rather than failing the share. The AI still never publishes for someone who couldn't publish the card themselves. Trade-off: the worker can't purge the API's in-process public page cache (D180), so on a public deck a directly published card appears on `/p/` pages within the 5-minute cache TTL. Details: [`docs/design/ingestion.md`](design/ingestion.md#auto-publish-022-d192d193).

## ADR-059: One inline icon set and shared action primitives (D210–D212)

**Decision**: Every action in the web app is drawn from one hand-drawn inline SVG set. It uses a 24 × 24 grid, a 1.75 stroke and `currentColor` (`ui/icons/icon-paths.ts`). There is no icon library, sprite, icon font or Unicode glyph. Actions render only through the `ui/buttons/` primitives:
- `IconButton` and `IconLink`: 44 × 44 hit area, accessible name = label, `data-tip` tooltip;
- `Button` and `ButtonLink`: icon + label, with the label visually hidden below 480 px and the name unchanged.

Unavailable actions use `aria-disabled` with a reason in the tooltip, never a silent `disabled`. Tooltips are CSS on `[data-tip]`: hover on pointer devices, focus, and a 500 ms still press via `ui/tooltip-press.ts`. There are no `title` attributes. A card's own actions sit inside it (`CardActionBar` + `MoreMenu`). Selection controls (tabs, chips, toggles) keep their text.

**Rationale**: Path strings are the smallest form (the whole set is about 2 KB gzip) and need no request or build step. One renderer and one set of primitives make the stroke, the hit area, the names and the narrow-screen rule properties of a component, not of a hundred call sites, and unit tests cover them once. A CSS tooltip with one delegated touch listener needs no library and never blocks swipes. Details: [`docs/design/icons-and-actions.md`](design/icons-and-actions.md).

## ADR-060: Accountable by default — every decision is recorded and watchable (constitution VIII)

**Decision**: Every decision the service makes about a person, their content or their experience leaves a record that can be traced, reviewed, monitored and alerted on. Constitution v1.3.0 adds this as principle VIII.

- **Records**:
  - A **decision event** is one pino line with `event` (stable, dot-separated `<area>.<decision>`, e.g. `waitlist.join`, `auth.magic_link`, `rate_limit.refused`), `outcome` (a closed set per event, e.g. `accepted | refused | dropped`), `reason` (a closed set, e.g. `per_ip | per_email | honeypot`), `requestId` or `jobId`, and `actorId` when there is one.
  - A change to durable data also writes an **audit row** in the same transaction (the `item_events` pattern, ADR-057).
  - Operator and admin actions always carry who and when.
- **Privacy**: people appear only as ids or keyed hashes. A raw email, IP address, query text or card content never enters a record. This keeps principle IV.
- **Silent answers are still recorded**: answers kept identical for the client (no enumeration), honeypot drops, rate-limit refusals, AI-off fallbacks and handled errors log their real outcome.
- **Watchable three ways**: each plan lists its events, fields, levels and how each is watched:
  - per instance (alert on one occurrence);
  - aggregate (count per window, by outcome and reason);
  - rate or average (ratio to baseline, duration).

  The plan names the alert thresholds with their defaults. Because events are named and their values come from closed sets, log-based metrics and alerts can be built without parsing free text.
- **Operator control**: limits and thresholds that shape the user's experience are env-tunable with defaults in `@gobbit/shared`, and documented in a runbook.
- **Tests**: each event in a plan is asserted in a test.
- **Existing code**: code that predates the principle is brought into line when it is next changed, and through a retrofit feature tracked in `PLAN.md`. Today, rate-limit refusals, for example, appear only as a generic request line with status 429.

**Rationale**: A service that refuses, drops or changes things for people without a trace can't be debugged, defended or tuned. Several paths already answer clients identically on purpose (D22, the honeypot), so the client-facing answer can't be where accountability lives. Named events with closed-set fields are the cheapest form that serves all three uses: reading one occurrence, counting over a window and watching a rate. They are also enough for any log-based monitoring backend. Choosing that backend (collection, dashboards, alert routing) is a separate operational decision. Until then, records are JSON lines on stdout, readable with `jq` (`docs/design/api-conventions.md`). Details: [`docs/design/api-conventions.md#decision-events`](design/api-conventions.md#decision-events).

## ADR-061: Registration gate and waitlist (D217–D219, D222–D224, D240, D241)

**Decision**: Registration is closed by default; people ask for an invite through a double opt-in waitlist that never reveals whether an address is known.

- **One service**: `waitlist.service.join()` holds every rule; the JSON API, the landing form (030) and the sign-in gate (029) call it. Entries live in `waitlist_entries` (one live entry per email, status `pending | confirmed | invited | removed`, CHECKs tie timestamps to status).
- **No enumeration**: every well-formed request answers `202 { ok: true }`; the cases differ only in the mail (confirm, existing-user sign-in link, or none). A confirm link is a `GET` with an atomic `UPDATE`, single use, valid 7 days, stored as sha256.
- **Spam controls**: a honeypot field (silent drop), a per-IP in-memory bucket and a per-email Postgres counter checked before any lookup; both limits are env vars. No CAPTCHA.
- **Accountability (constitution VIII)**: each outcome is a named decision event with keyed hashes (`LOG_HASH_KEY`), and each state change writes a `waitlist_events` row in the same transaction; those rows outlive the weekly prune of unconfirmed and removed entries.
- **Registration gate**: `REGISTRATION_MODE` is `waitlist` (default) or `open`. The gate acts when a sign-in link is requested: with it closed, an unknown address is put on the waitlist (source `sign_in`) and gets the waitlist mail instead of a link, with the same answer as a known one. A stale sign-in link for an address without a user fails as `closed` and leaves nothing behind.
- **One creation point**: `users.service.register(email, reason)` is the only path to `createWithAccount`; `deck_invite` and `waitlist_invite` create in any mode, `open_sign_in` only when open. Every new user records `registered_via` and `registered_by`, and every gate decision is a named event (`auth.magic_link`, `auth.callback`, `users.register`, `registration.mode`).

**Rationale**: a closed door with a waitlist lets the owner pace growth without new admin tooling; gating at request time means no link is ever minted for a sign-up that would be refused, and one creation point keeps any future path behind the same rule. Double opt-in keeps invites to addresses someone controls and stops signing up other people; identical answers extend D22 so the waitlist is no "is this a Gobbit user?" oracle; one service keeps the API, the form and the gate identical. Details: [`docs/design/waitlist.md`](design/waitlist.md), [`docs/design/auth.md`](design/auth.md#registration-gate-d222d224-d241).

## ADR-062: Landing analytics: self-hosted, same-origin, landing only (D231–D232)

**Decision**: Landing-page visits are counted by a self-hosted Umami, loaded from the app's own origin, on the landing page only and only when configured.

- **Service**: an `umami` service in the deck's Compose project (official image, pinned), with its own `umami` database on the shared Postgres; its dashboard is on its own hostname behind Umami's login, never on the app origin.
- **Same origin**: Caddy proxies exactly `/stats/script.js` and `/stats/api/send` to Umami (prefix stripped); any other `/stats/*` is 404. The CSP stays `'self'`.
- **Landing only, off by default**: the public `layout()` renders the tracker only when the page head carries `analytics`, which only the landing renderer sets, and only when `ANALYTICS_SITE_ID` is set. Public deck pages, error pages and the SPA shell never carry it; tests assert each.
- **Checked, never the record (D243)**: the API logs `analytics.config` at start-up; Umami's visitors are compared with `landing.render` and sign-ups with `waitlist_summary`.

**Rationale**: a cookieless, MIT-licensed tool on infrastructure we already run gives a dashboard (visitors, referrers, UTM, funnels) without building one, a cookie banner or a third party in the visitor's browser. Same origin keeps the CSP unchanged and the tracker off most blocklists; an explicit opt-in per page keeps "landing only" reviewable. Hosted Plausible, self-hosted Plausible (ClickHouse), GoatCounter, Cloudflare Web Analytics and an own counter table were rejected (D231). Details: [`docs/design/waitlist.md`](design/waitlist.md#landing-analytics-031-d231d233-d243-adr-062), [`infra/README.md`](../infra/README.md#landing-analytics).

## ADR-063: Landing page at the root for cookieless requests (D226–D227)

**Decision**: The API renders the landing page at `/welcome` (no JavaScript, 017's layout and escaping), and the root URL shows it to anyone without a session cookie.

- **Routing at the edge**: Caddy rewrites `/` to `/welcome` (query kept, `X-Gobbit-Via: root`) only when the request has no `gobbit_session` cookie; with the cookie, `/` stays the SPA. `/welcome` and `/welcome/joined` always go to the API. Answers send `Vary: Cookie`; canonical and `og:url` are the root.
- **Signed-out app home**: the SPA sends a 401 on `/` to `/welcome?from=app` with a full page load, and the service worker never serves `/welcome` from the shell. Deep links keep `/sign-in?next=…`. A valid session on `/welcome` gets an "Open Gobbit" variant without the form.
- **Form**: post/redirect/get through `waitlist.join` only (ADR-061), so the page keeps the no-enumeration rule and the limits.

**Rationale**: link previews and first visits never carry a cookie, so they get real HTML with preview tags at the root, while members (who always have the cookie) keep the app at `/` with no change to `start_url`, bookmarks or the 401 logic. An installed app serves `/` from the service worker, so the SPA has to route its own signed-out users. Rendering in the API reuses the public-page code and lets the form reach the service that enforces the waitlist rules. Moving the app off `/`, a static page in the web image, a landing route inside the SPA and forward auth in Caddy were rejected (D226). Details: [`docs/design/waitlist.md`](design/waitlist.md#landing-page-030-d226d230-d242-adr-063).

## ADR-064: Platform admins from an env list (D234)

**Decision**: Operator-only surfaces live under `/admin/*` and are open only to platform admins, the emails listed in `PLATFORM_ADMINS` (comma-separated, trimmed, lower-cased, empty by default).

- **Guard**: one middleware on `/admin/*` (`access/platform-admin.ts`) runs after session auth and before request validation. Signed-out callers get the usual 401; everyone else gets `404 /problems/not-found` for every admin URL, valid or not, so the surface is invisible (ADR-004). Admin services accept only the branded `PlatformAdmin` it returns.
- **Accountability (constitution VIII)**: each refusal records `admin.denied` (`not_admin` with the actor id, or `signed_out`; the route label, never the path or body); start-up records `admin.config` with the number of admins, never the emails, at `warn` when production has none. Admin actions record their own events with the admin as actor (032: `waitlist.admin`, `waitlist.admin_list` and `waitlist_events` rows).
- **Clients**: `GET /me` carries `isPlatformAdmin`, so the PWA shows admin links only to admins; admin data is never persisted offline.

**Rationale**: one or two operators need no grant UI or migration, and an env list can't be widened by a compromised session or a stray DB write. A 404 doesn't advertise the surface. Phase 12 reuses the same guard for `/admin/domains`. Alternatives considered: a `users.is_platform_admin` column (needs a bootstrap path and widens what a DB write grants), owning a "system" deck (overloads deck roles), 403 (reveals the surface). Details: [`docs/design/auth.md`](design/auth.md#platform-admins-d234), [`docs/design/waitlist.md`](design/waitlist.md#admin-032-d234d238-adr-064).

## ADR-065: Browse pages sideways on a native track; no gesture library (D244–D251)

**Decision**: Browse (034) pages cards on a native horizontal scroll-snap track (`x mandatory`, `scroll-snap-stop: always`, `overscroll-behavior-x: contain`). Each page scrolls vertically on its own, with the card's details and source under its content. A top bar (close, category chip rail, "n / total" with a progress bar) and a floating dock (Previous card · card actions · Next card) replace the swipe zones, pane tabs and position menu. An end page follows the last card. ←/→ and PageUp/PageDown move cards; ↑/↓ stay native. Depth while paging is scroll-driven CSS (`animation-timeline: view(inline)`), progressive and off under reduced motion. `@use-gesture/react` is removed. This supersedes the zone, pane and vertical-paging parts of ADR-052; its native snapping, ±1 mounting and lazy chunk still hold.

**Rationale**:
- 009 nested a vertical card scroller inside a vertical pager, so tall cards fought the pager and swipes felt broken. Separating the axes (x pages, y reads) removes the conflict.
- Native scrolling gives finger tracking, momentum and rubber-banding with no JS on the gesture path. It needs no edge guard: the OS back gestures win before page scrolling.
- Sections in the scroll and a chip rail are patterns modern app users already know, and every move keeps a button and a key.
- Alternatives considered: keeping vertical paging (D139's same-axis problem), a JS pager with `@use-gesture` and transforms (more code, worse momentum, main-thread work per frame). Details: [`docs/design/browse-mode.md`](design/browse-mode.md).

## ADR-066: App analytics: route patterns, member id, four content events (D252–D258)

**Decision**: When `ANALYTICS_SITE_ID` is set, the same self-hosted Umami (ADR-062) also measures the app, the public pages and share previews. What leaves the browser is a route pattern, a fixed screen name, the referrer's origin, the member's Gobbit user id and four content events with ids and fixed labels only. This supersedes ADR-062's "landing page only" rule.

- **SPA**: `GET /config` carries `analytics: { siteId, host } | null`. After the first route resolves and a member is known, the app loads the tracker chunk on idle (`data-auto-track="false"`); page views come from the router, one per real path change. `index.html` stays tracker-free; sign-in and auth errors are never tracked.
- **One choke point**: every payload passes Umami's `data-before-send` hook, which runs the pure `sanitizePayload` from `@gobbit/shared/analytics`: `url` = pattern from a catalogue typed against the router's generated route ids (a new route without an entry fails `tsc`), `title` = screen name, referrer reduced to an origin, event data kept to an allow-list (UUID ids, enum labels, positive count); offline sends, unknown events and identify without a member are cancelled. Nothing is queued.
- **Identity**: `id` = the user id from the `me` cache at send time; any member change calls `identify`, which clears Umami's session token.
- **Events**: `card-created`, `card-edited`, `card-deleted`, `card-shared`, sent from mutation success paths only (bulk = one event with a count).
- **Public pages and share previews**: the API renderers set a pattern and screen on the page head; the tag is preceded by the first-party `/analytics/page.js` (page views only, no id, no events). Error pages, the sitemap and robots never carry it. The CSP is unchanged.
- **Checked, never the record (D258)**: `analytics.config` lists the surfaces; Umami's `card-created` is compared with `item_events` creations, app views with session creations. The landing page and Settings tell members what is measured.

**Rationale**: the owner wants to know which screens and content flows members use, joined to Gobbit data, without names, slugs, titles or search terms in any recorded address. Typing the catalogue against the router keeps patterns from drifting; one sanitiser covers payloads the tracker builds itself. Server-side events, regex rewriting of the real path, a hashed id and a build-time site id were rejected (D252–D256). Details: [`docs/design/web-pwa.md`](design/web-pwa.md#app-analytics-033-d252d258-adr-066), [`docs/design/public.md`](design/public.md#analytics-on-public-pages-033-d257).

## ADR-067: One fixed bottom bar for deck actions; one Settings page (D274–D280)

**Decision**: Signed-in pages (deck pages, the deck list, `/settings`) share one fixed bottom bar: a ⋯ menu (Settings, Activity, Waitlist, Sign out with the email), Browse and Review, and a + at the end. The + is the D213 menu button: a short press lists the create actions for the role, a long press (pointer events, 500 ms) opens a new card. The header keeps back, title and page actions only. Deck settings and account settings become one Settings page inside a deck ("This deck", then "Your account").

**Rationale**: the header and the inline action row mixed navigation, creation and account actions, and two Settings icons were hard to tell apart. Family members on phones need the main actions within thumb reach on every scroll position. Reusing `MoreMenu` keeps one accessible menu pattern; a hand-written long press follows ADR-065 (no gesture library). Alternatives considered: a hide-on-scroll bar, a floating action button with a speed dial, and keeping separate Settings pages with distinct icons (D274–D278). Details: [`docs/design/web-pwa.md`](design/web-pwa.md#bottom-bar-and-one-settings-page-036-d274d280-adr-067).

**Amended (D717)**: the merged Settings page put app and account settings under every deck, so people read them as the deck's. Deck, app and profile settings are separate pages again, told apart in the ⋯ menu by name and icon (Deck settings: list; Settings: gear).

## ADR-068: Analytics consent replaces Do Not Track: on unless declined (D259–D266)

**Decision**: Whether analytics sends anything is an explicit choice, not the browser's Do Not Track or Global Privacy Control signals (no longer consulted; `data-do-not-track` is removed from every tag). It is on unless declined. This amends ADR-062's and ADR-066's "Do Not Track honoured" and supersedes the DNT parts of 031 FR-004 and 033 FR-008/FR-013.

- **Members**: one choice per account on `users` (`analytics_consent` `allowed | declined`, null = not answered, with `_at` and `_source` `prompt | settings`). Each change writes an `analytics_consent_events` row in the same transaction with the user row locked; saving the same value writes nothing. `GET /me` carries `analyticsConsent`, and `PUT /me/analytics-consent` changes it for the session's own user only.
- **One rule**: `analyticsAllowed(member, device)` in `@gobbit/shared/analytics`. An account answer wins. When the account hasn't answered, a declined device stops sending. With no member (anonymous pages), only the device choice counts. The SPA facade checks it on every view and event. The before-send hook cancels every payload while it says no, and an "allowed" answer loads the tracker without a reload.
- **Asking**: members see an in-flow prompt in the app shell. It is never shown on the editor, new-card, Browse or untracked screens. Settings → Privacy has a "Usage analytics" switch. Visitors to API-rendered pages get a hidden server-rendered banner and an "Analytics" button that `/analytics/page.js` reveals. The device choice lives only in `localStorage` (`gobbit.analytics.consent`) and is never sent.
- **Loader**: API pages render only the `page.js` tag. It injects Umami's tracker unless the device declined, so a visitor who said no never loads the tracker. Without JS nothing loads and nothing appears.
- **Accountability**: `analytics.consent` (`changed`/`unchanged`) on every PUT, and `analytics.config` gains `consent: 'opt_out'` (`'opt_in'` since D281). Counts by choice and the cross-check net of declined members are queries in `infra/README.md`.

**Rationale**: DNT is deprecated and inconsistently sent, so it neither gave members a real choice nor a stable measure. An explicit answer that follows the account across devices does both, and the audit table records who changed what and when. The rejected alternatives were: a cookie banner (the spec forbids cookies), keeping the server tag and cancelling in the hook (the tracker would still load), a key/value settings table, and setting `umami.disabled` on decline (mixes the visitor's switch with the operator's). Details: [`docs/design/web-pwa.md`](design/web-pwa.md#analytics-consent-035-d259d266-adr-068), [`docs/design/public.md`](design/public.md#analytics-on-public-pages-033-d257).

**Amendment (D281, 2026-11-03): opt-in with a modal question.** "On unless declined" is an opt-out, which EU/UK rules (ePrivacy art. 5(3), GDPR consent) don't accept for analytics that reads the device or links to an account. Nothing is sent until the person allows it. `analyticsAllowed` is now: a member counts only with an account `allowed`; with no member, only a device `allowed`. A visitor's device Allow never covers member analytics, because those are linked to the account. Asking is a modal `<dialog>`, with Allow and No thanks given equal weight. Escape doesn't dismiss it, but No thanks always lets the person in. It is shown on the member's first tracked screen (online only; still never on the editor, new-card or Browse screens) and on the visitor's first API page. Settings shows the switch off until allowed. The copy claims only what is true: the member text says the data is linked to the account and lists what is never sent. `analytics.config` logs `consent: 'opt_in'`. This replaces the "on unless declined" rule above, along with the "in-flow prompt" and "hidden banner" bullets.

## ADR-069: Rich-text bodies: Markdown with generic directives, one shared grammar (D282–D290)

**Decision**: A card body stays a Markdown string in `items.body` (same 600-point limit, no migration), and gains the styles Markdown lacks through CommonMark **generic text directives**: `:u[…]`, `:small[…]`, `:large[…]` and `:color[…]{.red|orange|green|blue|purple|grey}`. A single newline is a line break everywhere.

- **One grammar**: `@gobbit/shared/rich-text` holds the vocabulary, the palette (light and dark values, WCAG-checked) and two remark plugins. `remarkNormalizeStyles` keeps only known, well-formed directives and turns everything else into its text. `remarkStylesToHast` maps them to `<u>` / `rt-*` classes. The reader (react-markdown), the public pages (unified → rehype-sanitize) and the editor (Milkdown, whose parser is remark) all run `remark-directive` with these plugins. Nobody writes a parser of their own, and raw HTML never renders.
- **Editor**: Milkdown 7 (`@milkdown/kit`) with three marks of our own mapped to directives, our own toolbar (`ui/buttons`, `ui/icons`, roving focus), loaded as a lazy chunk kept out of the 150 KB initial budget. An unedited body is reported back byte-for-byte, so it is never a write. Pastes keep only what the schema represents.
- **Plain text**: excerpts, OG text, list summaries and language detection read the Markdown tree (`toPlainText`). Ask, the extract examples and agent output keep standard Markdown with the style directives cut out (`stripStyleDirectives`). Search keeps indexing the stored Markdown (D289).

**Rationale**: Generic directives are the only published Markdown extension syntax that has maintained remark/micromark parsers for every surface, nests and takes attributes. They also degrade to readable text in plain Markdown viewers. Inline HTML would need a sanitiser everywhere and break the no-raw-HTML rule. Pandoc spans and markdown-it plugins would need a second parser. Milkdown is chosen over TipTap, Lexical/MDXEditor and Milkdown Crepe because its parser *is* remark, so the editor and the reader can't disagree. Details: [`docs/design/card-editor.md`](design/card-editor.md#rich-text-body-038-specs038-rich-text-body-d282d290-adr-069), [`docs/design/public.md`](design/public.md#rich-text-on-public-pages-038-d285-adr-069), `specs/038-rich-text-body/research.md`.

## ADR-070: Reminders: a card type hidden until reveal, dismissed once, notified once (D291–D299)

**Decision**: A reminder is an item type (`type = 'reminder'`) whose payload holds the deadline, a show-before period, who may dismiss it (`me` / `writers` / `people`) and the creator's time zone.

- **Derived in the DB**: triggers derive `items.reveal_at` and a `reminders` row. Outcome, dismissal and `notified_deadline` are server-owned and live only in `reminders`.
- **Hidden until reveal**: one predicate, `itemRevealedWhere()`, sits next to `itemHasVisibleCategory()` on every member read. Anonymous paths exclude the type entirely. A hidden reminder opens by id only for its creator and roles that see private categories; `status=upcoming` lists the hidden ones.
- **Dismissing**: `POST /items/{id}/dismiss` records the outcome, archives the card and logs an activity event in one transaction. Eligibility comes from one pure function, `reminderDismissers()` in `@gobbit/shared/reminders`, that dismiss, the DTO, the deadline sweep and the pending list all share.
- **Notified once**: restoring, undeleting or publishing after the deadline marks the deadline as notified, so the reminder is overdue in the app only and never sends a late notification.
- **Delivery at most once**: the worker's `reminder-sweep` plans one `notification_deliveries` row per recipient and channel in the same transaction that marks the deadline notified, then claims and sends each row (email through the mailer, web push only through `createSafePush`). A row stuck in `sending` is marked `interrupted`, never resent (D295–D297).
- **Pending list**: `GET /me/pending` lists, across the member's decks, what they may dismiss now and their own hidden reminders, with a `kind` per entry so other actionable things can join; the web bell and `/notifications` read only it (D298).

**Rationale**: Making it a card type reuses decks, categories, visibility, the editor, the activity log and the card lifecycle. Taking the reveal and the derived state from the payload in the DB means they can't drift from what the editor stores. One SQL predicate (with `now()`) repeats the D38 pattern, which is hard to miss on a new path. Details: [`docs/design/reminders.md`](design/reminders.md), `specs/037-reminders/research.md`.

## ADR-071: The composer is its own frame; one sheet on the native dialog (D300–D313)

**Decision**: Creating and editing a card happen in a composer frame outside the deck chrome (no deck search, chip rail or bottom bar): a sticky top bar with Close, the title, a Preview toggle on phones and Save, over one writing canvas. A bare `/new` starts with a type chooser; the composer has a type control that confirms before a switch drops content.

- **Sheets**: every modal in the composer (leave guard, type picker, type-switch confirm) is `ui/sheet/Sheet`, a wrapper on `<dialog>` + `showModal()`: bottom sheet below 600 px, centred dialog above, one elevation, motion removed under `prefers-reduced-motion`.
- **Save**: stays focusable with its reason (`aria-disabled`, ADR-059); a blocked or refused Save focuses the first invalid field.
- **Preview**: a toggle below 768 px, a sticky second column from 768 px; the old editor tabs are gone.
- **Keyboard**: the on-screen keyboard is measured with `visualViewport` (`--kb-inset`), and a dock with Save and the 038 toolbar sits on it on touch phones.

**Rationale**: Writing a card is a task you finish or abandon, so it gets the screen, as in mail and notes apps. The native dialog gives a focus trap, inert background, Escape and top-layer stacking without a library. `visualViewport` works on iOS and Android without changing the viewport meta for the whole app. No API or data change. Details: [`docs/design/card-editor.md`](design/card-editor.md#composer-039-specs039-editor-experience-d300d313-adr-071), `specs/039-editor-experience/research.md`.

## ADR-072: Browse: vertical cards, sideways categories, layered full view (D325–D340)

Amends ADR-065 (the axes and the chrome; native scroll-snap and no gesture library stay).

**Decision**: Browse nests two native scroll-snap tracks. An outer x track holds one section per category (All first, then the chip-row order), and each section holds a y track of one card per screen.

- **Tracks**: a tall card is one oversized snap area that scrolls inside and snaps at its edges. 24 px edge strips (`touch-action: pan-y`) keep OS back gestures from changing category. Only the current category ±1 mount, and each remembers its card.
- **Ends**: there is no wrap-around. A pull past the first or last category, or an arrow key there, shows a short "No next/previous category" banner. A category change shows "<name> · N cards" for 2 s, also announced.
- **Layers**: the category list (a `ui/sheet/Sheet` from the top bar's category button) and the full view (dock button, `f`, or a long press) are layers in history state, so system back closes them without leaving Browse. The full view holds the card's details and source; its categories jump there on the same card; swiping past its end closes it.
- **Chrome and keys**: pages show content first. The dock has Previous card · the card's actions · Full view · Next card. Keys: ArrowUp/ArrowDown and PageUp/PageDown for cards, ArrowLeft/ArrowRight for categories, `f`, Escape.
- **Detected text**: in Browse only, phones become `tel:` links, emails `mailto:` links and standalone numbers (not years) copy buttons, through a `linkify-it` + remark plugin kept in the lazy Browse chunk.

**Rationale**: Readers scroll down feeds and swipe sideways between sections, so cards on y and categories on x match both platforms and free the sideways gesture for the thing readers switch least often. Keeping the details in a full view lets a page show the card itself. History-state layers make system back do what readers expect on Android. Native scroll-snap on both axes keeps momentum, accessibility and zero per-frame JS without a gesture library. Details: [`docs/design/browse-mode.md`](design/browse-mode.md#040-rework-d325d340-adr-072), `specs/040-browse-swipe-categories/research.md`.

## ADR-073: The repo drives the deployed Compose (D341)

**Decision**: Dokploy's Compose service is a *Git* source: this public repo, branch `main`, Compose path `./infra/docker-compose.yml`, Autodeploy on. Every deploy (the CI `deploy` job's webhook, `ref: refs/heads/main`) clones `main` and runs the committed file; nothing about the service list, entrypoints, healthchecks or defaults lives in Dokploy. The Dokploy environment holds only secrets and rare overrides (D52). Umami, shared by several projects, stays in its own Dokploy project; the Gobbit Compose only points `ANALYTICS_UPSTREAM` at it, and the local overlay runs its own. Container logs rotate through an `x-logging` anchor.

**Rationale**: With a pasted `raw` copy, the file CI tests and the file production runs were two files. The `@pb/*` → `@gobbit/*` rename updated the repo, not the copy, and the worker crash-looped in production for hours while every check stayed green. A git source makes drift impossible instead of something to remember, and keeps changes reviewed in PRs. The repo is public and the file holds no secrets, so Dokploy clones it without credentials.

## ADR-074: Dead man's switches for the API and the worker (D342)

Covers part of Phase 11 item 2 (process liveness). Alerting on decision-event thresholds is still open there.

**Decision**: The API and the worker each ping their own Healthchecks.io check (`HEALTHCHECK_API_URL`, `HEALTHCHECK_WORKER_URL`; https only, optional). Each heartbeat runs a database check and then pings the base URL; a failed check pings `<url>/fail` with a short reason. Success pings are throttled to one a minute. The checks run with period 1 min and grace 3 min and notify by push and email, recovery included.

- **Placement**: `monitoring/dead-man-ping.ts` sends the pings and `monitoring/heartbeat.ts` runs a check and reports it. Both processes use them; the worker keeps writing its heartbeat file for Docker's healthcheck.
- **Never in the way**: pings time out after 10 s, never throw, and log `monitor.ping` only when reachability changes.
- **Fetch**: plain `fetch`, not `safe-fetch`. The URL is operator configuration, not something a member shared (ADR-048 guards the latter).

**Rationale**: The worker crash-looped for hours (D341) and nothing told anyone. Docker healthchecks restart containers but can't report a dead host, and an in-process alert can't report its own death. Only an outside monitor that expects pings and notices silence covers all of these. Healthchecks.io is free at this size, needs no agent or open port, and is open source, so it can be self-hosted later. Uptime checks of `/health` from outside would cover the API but not the worker, which serves no HTTP.

## ADR-075: Honest crawler identity and one preview builder (D343–D353)

Revises D167/D168 (015's locked-host rules).

**Decision**: Page fetches for previews and shares, oEmbed lookups and preview image downloads identify as `GobbitBot/1.0`, with a public page at `docs/crawler.md`. Link checks keep the browser-like identity, so sites that refuse crawlers don't get their links flagged dead. The identity is a `SafeFetchOptions.identity` option on the one guarded client (ADR-048).

- **One builder**: ingest, the `link-snapshot` job and the editor's "Fetch preview" use `buildLinkPreview`. It fetches once, collects up to five image candidates in a fixed order (OG, secure OG, Twitter, JSON-LD, `image_src`, video poster, one article image with a stated size), and asks a key-free oEmbed endpoint (YouTube, TikTok, Vimeo) only when the page left a gap. A failed lookup only means less preview.
- **Locked hosts**: a generic preview is discarded whole, title, description and image together. Generic means the title only names the site, is a login wall, or is a known "unavailable" page. A real one is used like any host's. The member's caption wins over the page description. With no real title and no caption, the code titles the card `<Site> link` and says its content couldn't be read; the model is not trusted to fill that gap.
- **Snapshots**: the job tries up to `LINK_IMAGE_TRIES` candidates. Image-level failures move to the next one, and storage failures stop the job. When every candidate fails, the remote image is dropped.
- **Markers**: server-owned `imageLookup` (rules version) and `imageRemoved` on `LinkPayload.preview` (jsonb, no migration) make "look once per card" and "never re-add a removed photo" checkable.
- **Backfill**: a one-time `pnpm links:image-backfill` spaces the jobs per host.

**Rationale**: Locked hosts answer a self-identified previewer with real Open Graph tags and a browser-like client with an empty shell. Impersonating another company's crawler would be dishonest and against the hosts' rules. Today three callers build previews three ways; one builder gives one set of rules and one decision event (`link_preview.built`). Its per-host discard rate shows when a host starts walling the crawler. Details: [`docs/design/links.md`](design/links.md#share-visuals-041-d343d353-adr-075), `specs/041-share-visuals/research.md`.

## ADR-076: Event cards: a trigger-synced schedule, one notice row per moment, on the shared notify tick (D358–D361)

**Decision**: An event is a card type (`type = 'event'`) whose payload holds the date or instants, the IANA zone, an optional location and link (the link card's fields at the top level) and the notify-before times with their audience.

- **Schedule in the DB**: the `items_event_sync` trigger keeps `event_cards (item_id, deck_id, all_day, starts_at, ends_at, time_zone)` in step with the payload. `ends_at` is the effective, exclusive end: 1 hour after a timed start without an end, the next midnight in the zone for all-day events.
- **Notices**: `event_notices` holds one row per notify moment per start, unique on `(item_id, starts_at, before_amount, before_unit)`. The service computes the moments with a pure shared function (DST-safe days, the env all-day hour) and writes them in the item's transaction. A moment already past is stored `skipped` with the lifecycle step (`past_at_save | past_at_publish | past_at_restore`), and a planned moment is never inserted again.
- **One tick**: events join the existing `reminder-sweep` queue (`planReminders` → `planEvents` → `deliver`). A notice is planned only while the item is published and live, its start unchanged and the sweep within `EVENT_NOTICE_GRACE_MINUTES` of `greatest(starts_at, fire_at)`; otherwise it is skipped with a reason.
- **Deliveries**: `notification_deliveries` gains `kind` (`reminder | event`) and `notice_id`, with the unique key `(item_id, kind, notice_id, deadline, user_id, channel, target) NULLS NOT DISTINCT`. Events send push only, re-checking lifecycle, start, audience, access and mute before each send.

**Rationale**: Real timestamps make Coming up, the sweep and status queries indexable, and a trigger keeps them right whatever writes the item (the ADR-070 pattern). Notice moments depend on env and on "now", which a trigger can't read, so they stay a tested pure function written in the same transaction. One row per moment gives at-most-once planning and a record of every skip. Sharing the reminder tick and delivery loop reuses retries, `gone`/`interrupted` handling and the push host allow-list; `kind` is the extension point other notifying card types use. Details: [`docs/design/events.md`](design/events.md), `specs/042-events/research.md`.

## ADR-078: Card cover image: its own column, opt-in by type (D406, D407)

**Decision**: A card's cover image is `items.cover`, a nullable `jsonb` `{ publicId, width?, height? }`, not a payload key. Card-level attributes that aren't content live in columns. `@gobbit/shared/card-cover` exports `coverItemTypes` (`text`, `reminder`, `event`, `table`, `calc`) and `supportsCover(type)`; the DB CHECK `items_cover_chk` lists the same types, and a new type opts in by adding itself to both. A cover on `link` or `media` is refused with a 422 on field `cover`, never dropped.

**Rationale**: Payload strings feed `item_search_text()` and the embedding hash, so a payload key would put a Cloudinary id into trigram search and re-embed a card on every cover change. A column stays off public pages and search under the `toPublicItem` allow-list, and ingestion and bulk import never see it because they build payloads from `payloadSchemas`. Writes are checked like image cards (D160) and the media sweep counts the reference. Details: `specs/044-card-avatar/research.md`.

## ADR-079: One UI system, enforced at plan, task and test (D416)

**Decision**: The web app's existing tokens, `ui/` primitives and the D323 form rhythm are written down as one rule set, `docs/design/ui-system.md`, and constitution X makes it a gate. Every plan with UI fills a "UI reference" line naming the existing sibling each new screen, field or control copies; every UI task names that sibling and is done only with phone- and desktop-width screenshots compared against it (without them it is blocked). `apps/web/src/ui-system.test.ts` reads the sources and fails on a class used in a component with no CSS rule, on more raw px spacing or raw font sizes than the committed baselines, and on a breakpoint outside 480/600/768 (plus the listed legacy ones). Baselines only go down; a fixed offender must leave the list.

**Rationale**: The 044 cover field passed every test and still shipped as a full-width image with two stacked, misaligned buttons: its wrapper had no CSS, its labels ignored the task's wording, and nothing in the pipeline looked at the page. jsdom renders no CSS, so only a written system checked at each step (plan line, task screenshots, source ratchet) keeps new features inside it. Stylelint was not added (constitution VII): the ratchet follows the existing lint-as-unit-test pattern (`no-glyphs.test.ts`, `styles.test.ts`). The existing 193 raw spacing values, 69 raw font sizes and 39 unstyled classes are baselined, not migrated here.

## ADR-080: Member profile and creator avatar (D417, D418, D420, D421, D423, D424)

**Decision**: A member's profile is five nullable columns on `users` (`username`, `first_name`, `last_name`, `location`, `avatar`), not a second table; `users.display_name` stays the email-derived fallback and a name is only built by `displayNameSql` / `displayNameOf` (D417, D419).

- **Username**: a CHECK on format, a unique index on `lower(username)` over all rows, reserved names in code (`@gobbit/shared/username`). Releasing a name inserts a `username_holds` row for `USERNAME_HOLD_DAYS` (default 30) and the trigger `users_username_hold_guard` refuses anyone but the releaser until it expires. Taken and held answer the same `unavailable` (D418).
- **Creator**: `itemSchema.creator` is attached by `createItemDtoMapper` in one batched query: `null` in personal decks, a placeholder for a removed member, never an email or location, never on public DTOs (D421). The avatar label is username, else profile name, else "Member", never the email-derived name (D422). Initials and a ten-colour palette come from one shared function, so every surface agrees (D420).
- **Photo**: a profile asset (`assets.scope = 'profile'`, `owner_user_id`) goes through the signed flow under `/me/avatar/*`, folder `gobbit/profiles/<userId>`, cropped to a 512 px square in the browser; the media sweep counts `users.avatar` as a reference (D423).
- **Lookup**: `POST /members/lookup` matches a username exactly, or an email only for members who share a deck with the caller; a miss never says why, no answer carries an email, and it is rate limited per member (D424). Invite by username resolves the address inside the service, and members with a username show no email in the members list.

**Rationale**: A profile is one-to-one with the member and read on every card list, so a column avoids a join per read. Invariants that two concurrent requests could break (unique name, held name) belong in SQL, and a rename must reach past activity without a data migration, so the name is computed, not rewritten. An email preview for strangers, or a distinct "held" answer, would turn lookup and the username check into a "who is registered" oracle. The email-derived name is most of the address and avatars appear in communal decks whose readers never see a members list. Reusing the signed upload and sweep avoids a second storage path. Details: [`docs/design/profile.md`](design/profile.md), `specs/046-user-profile/research.md`.

## ADR-081: Self-contained e2e: a runner-owned disposable stack, users from the real front door (D430–D433, D435, D438, D442)

**Decision**: `pnpm test:e2e` runs `e2e/run.ts`, which owns the stack lifecycle; Playwright's `webServer` is not used (D430).

- **Stack**: Compose project `gobbit-e2e-<id>` (own volume and network), base + local + `docker-compose.e2e.yml`, two free loopback ports chosen by the runner before `up`, `down -v` in `finally` and on `SIGINT`/`SIGTERM`, and an age-based reaper (2 hours) for stacks a hard kill left behind (D431). The runner hands addresses to Playwright through a gitignored `e2e/.stack/stack.json` read by one module (`e2e/lib/stack.ts`); nothing under `e2e/` reads the environment or holds a stored credential (D432).
- **Mail**: `MAIL_PROVIDER=smtp` (`SMTP_URL`, `nodemailer`) is a normal transport; the overlay points it at a pinned Mailpit that `e2e/lib/mailbox.ts` reads over its REST API. It reconciles 010 D150, which was never built (D433).
- **Users**: `REGISTRATION_MODE=open`; every test signs up its own `<tag>-<random>@example.test` user through the real magic-link and invite flows. Per-IP sign-in limits are env-tunable (`MAGIC_LINK_PER_IP_PER_HOUR`, `CALLBACK_PER_IP_PER_HOUR`, defaults unchanged) and only the overlay raises them, as it does the per-IP waitlist join limit (`WAITLIST_JOIN_PER_IP_PER_HOUR`, 100000; every e2e request comes from one loopback address); per-email and per-user limits keep production values (D435).
- **Analytics**: the stack runs the real Umami on the stack's Postgres with a dummy `ANALYTICS_SITE_ID`, so the landing tracker is real. Because a site id is set, members see the consent wall: default test users answer it through `PUT /me/analytics-consent`, and `newUser(tag, { consent: 'unanswered' })` keeps the first-visit state for the analytics specs.
- **Post-deploy**: `pnpm post-deploy-check <url> --sha <sha>` (no identity, no writes) replaces the authenticated smoke: the commit is live, `/welcome` renders, and `/api/decks` and `/api/me` answer 401 problem+json (D438).
- **Constitution**: principle V is amended to 1.6.0: smoke runs on every PR, e2e is self-contained, and the post-deploy check is a probe (D442).

**Rationale**: The API's public URL (magic links, CSRF origin check) must contain the final port, so ports are chosen before Compose starts, and teardown has to survive failure and interruption; a runner with `try/finally` guarantees both and is unit-testable. Concurrent runs get distinct names, ports and volumes, and the reaper never removes a live one. A user per test removes shared state, the seed and every stored token, and exercises the real front door; raising only the per-IP limits fixes a property of a one-address environment without hiding limit regressions. A real mailbox keeps the mail host the only replaced boundary, for the API and the worker alike. An authenticated post-deploy smoke is gone because real journeys are proven on the disposable stack before the image is pushed. Accepted loss: "unknown address joins the waitlist" cannot run on an open stack and stays covered by unit and integration tests. Details: `docs/design/testing.md`, `specs/047-e2e-isolation/research.md`.

## ADR-082: Import v2: card-per-section files, fields, strict categories, a tunable daily cap, media from the CLI (D443–D447, D449, D450)

**Decision**: Bulk import grows to carry a whole hand-written seed, still through `POST /decks/{id}/imports` and the shared `@gobbit/shared/import` parser.

- **Format**: a Markdown file with a `##` heading outside a fence is parsed card-per-section: `#` sets the category, each `##` opens a card whose body is the raw Markdown below it (D443). Files without one keep the line-based path untouched.
- **Fields**: the lines directly under the `##` (`source`, `categories`, `type`, `cover`, `image`) are `key: value` fields; a blank line ends them. Row-level errors name the field's line (D444).
- **Categories**: a card may name several; the address of a category name that slugs to nothing (Hebrew) is `c-` plus 8 hex of SHA-256 over the NFC, lower-cased name, used by create and by publishing a suggestion; an explicit slug still wins (D445).
- **Strict mode**: `strict` on the request makes the server refuse any row whose names the client could not match, with a decision event; without it one unmatched name becomes `newCategory` (D446).
- **Cap**: `INGEST_IMPORT_DAILY_CAP` (default 500, per person, rolling 24 h) replaces the constant for the `import` channel; the per-request cap is unchanged (D447).
- **Bulk discard**: `POST /decks/{id}/review/discard` `{ source }` loops the existing `discard` over a label's pending proposals, so each keeps its event and upload release (D449).
- **Media**: `cover` and `image` files are resolved by the CLI only, inside the file's folder: sign, upload to Cloudinary, record through the editor's `media/sign` and `media/assets` routes, and the server resolves the recorded asset for the deck (D160). The app preview refuses such rows (D450).

**Rationale**: The line parser, fence toggle and Markdown card bodies already exist, so one extra rule avoids a parse tree in the lazy chunk. Hashing gives non-Latin names a stable address with no dependency or new address syntax. Strict checking belongs on the server so a refusal is recorded, not trusted to the client. A tunable cap follows constitution VIII without a role exemption. Reusing `discard` and the editor's upload routes keeps access, size and sweep rules in one place, and an injected uploader keeps tests off Cloudinary. Details: `specs/049-import-v2/research.md`.

## ADR-083: Model extraction is a per-person setting, gated at processing time (D452–D454)

**Decision**: `users.smart_share boolean NOT NULL DEFAULT false` says whether a person's shares may use the model; an operator flips it with SQL, and platform admins (`createPlatformAdmins.is`) count as on in code (D452).

- **Gate**: `jobs/ingest.ts` asks the required `deps.smartShare(job.userId)` right after the role check and the file branch. Off means `proposeBestEffort`, on means the existing `runExtraction` path, unchanged. The setting is read when the job runs, so retries follow its current value (D453).
- **Best effort**: a small builder returns a `ProposeCardInput` plus its `ValidateContext` (link, media or text card; no categories) and the handler runs the same `validateProposal` and `proposeItem` as for an extracted answer, so card limits, style stripping and locked-site rules apply by construction (D454).

**Rationale**: The setting belongs to the person and holds on every deck, and a column is the simplest thing an operator can change by hand. Admins come from an env list a migration cannot read, so code makes them on. The handler is the only place that calls the model for share channels, and checking at processing time rather than at submit keeps retries honest and leaves the model path untouched. Reusing the validator avoids a second payload builder. Details: `specs/050-model-spend-guard/research.md`.

## ADR-084: Member names never come from the address; typed-invite addresses show only to their inviter (D459, D461, D462)

**Decision**: One name chain, profile name, else username, else "Member" (`MEMBER_NAME`), built by `displayNameSql`; the floor applies only when the user row exists, so a deleted user stays null (D459). `users.display_name` is no longer read.

- **Address**: `memberships.invited_by_email` records a typed-address invite. A member answer carries the invitee's address only on a pending row with the flag set, to the viewer who is `invited_by`; every other answer has `email: null` (D461).
- **Anonymous row**: a pending typed-address row shows no profile (`"Member"`, no username, no photo, empty initials) to everyone, inviter included, so an address cannot be turned into a profile. Residual: `userId` stays on the row, so an inviter holding a candidate profile can confirm a guess by comparing ids; accepted until an opaque per-row id is worth it (D462).

**Rationale**: The email-derived name was most of the address and appeared in every members list. A flag suffices because `users.email` already holds the address; inferring "typed" from a missing username would leak when a username is cleared. Details: `docs/design/profile.md`, `specs/051-member-email-privacy/research.md`.


## ADR-085: Invite by link: one table, a stored single-use token, joined at sign-in or by tap (D466–D468, D472)

**Decision**: An owner shares a single-use link that adds one person to a deck at a role below owner, with no address typed.

- **Table**: `deck_invite_links`, one row per link; state (waiting, accepted, revoked, expired) is derived from `accepted_at`, `revoked_at` and `expires_at`, never stored. `CHECK (role <> 'owner')` and `CHECK (num_nonnulls(accepted_at, revoked_at) <= 1)` are enforced by the database (D466).
- **Token**: 32 random bytes, base64url, stored as is with a unique index. This is a recorded departure from hash-only tokens (D23), limited to this table: an owner must be able to share the same waiting link again, and the token is single use, never grants owner and signs no one in (D467).
- **Transport**: the token travels only in a query string or a body (`/s/invite?t=`, `/join?t=`, `GET /invites/preview?t=`, `POST /invite-links/accept`), never in a path, because request logs keep the path and drop the query (D468).
- **Joining**: `POST /auth/magic-link` takes an optional `invite`. An address with an account gets a plain sign-in link to `/join` and taps Join on return. A brand-new address with a waiting link gets a link carrying `magic_links.invite_link_id`, in any registration mode, and is registered (`deck_invite`) and joined inside the `consume` transaction; the answer is the same in every case (D472).

**Rationale**: A link has no person behind it, and `memberships.user_id` is NOT NULL, so a separate table keeps the one-membership-per-person index intact. Derived state cannot drift from the timestamps. A third `magic_links` purpose would mix an address-bound sign-in with an unbound invite. Details: `specs/052-invite-by-link/research.md`.

## ADR-086: First-run welcome: dismissal on the membership, the welcome on the deck read, an offline pending set, one Sheet close rule (D478, D479, D481, D487)

**Decision**: A member who joins a deck by any invite path sees a one-time welcome there.

- **State**: `memberships.welcome_dismissed_at` (null = not yet dismissed), backfilled from `accepted_at` so no existing member sees it. Dismissal belongs to the membership, so it holds on every device and a removed-then-reinvited person is welcomed again (D478).
- **Read**: `GET /decks/{id}` returns `welcome: { membershipId, inviter }` or null (null for the owning account, deck creator, personal deck and pending rows); no extra request, no email in the inviter summary (D479).
- **Write**: `DELETE /decks/{id}/welcome` is idempotent (204) and logs `deck.welcome_dismiss` (D480).
- **Offline**: the sheet closes at once and the membership id waits in `gobbit:welcome-dismissed:v1` until the DELETE succeeds or answers 404 (D481).
- **Sheet**: `Sheet` closes by swipe on phones and a corner button from 600 px where `closeLabel` is set (D487).

**Rationale**: a column on the membership is the smallest durable "once"; riding on the deck read avoids a new query on every deck open. Details: `specs/053-invited-first-run/research.md`.

## ADR-087: Deck language and the privacy-narrowed localized answers (D490, D491, D494)

**Decision**: A deck has a language, English or Hebrew, chosen by its owners; public pages and consent copy follow it.

- **Column**: `decks.language text NOT NULL DEFAULT 'en'` with `CHECK (language IN ('en','he'))` and `CHECK (kind <> 'personal' OR language = 'en')`, so every deck is English with no backfill and personal decks have none (D490).
- **Change**: `language` on `PATCH /decks/{id}`; owners only (`ownerRequired()`, as `isPublic`), 409 on a personal deck by `deck.kind`, not `isDefault`; `purgeDeck` already runs on every PATCH (D491).
- **Public pages**: `he` sets `lang`/`dir` and labels from `PAGE_COPY`; `en` keeps today's script-derived head, so a Hebrew-named English deck still opens RTL with English labels (D494).
- **Narrowed answers**: unknown slug, private deck, a missing or non-public card and the rate limiter stay in uniform English, because a localized 404 would reveal that a private address exists and its language (D174). A Hebrew not-found or bad-request appears only after the deck is known public (unknown category, bad cursor).

**Rationale**: The language belongs to the deck, and a defaulted column with CHECKs is the smallest durable form. The existing PATCH and purge path need no new route. Localizing only answers that already depend on a known public deck keeps the existence of private decks unobservable. Details: `specs/054-hebrew-chrome/research.md`.

## ADR-088: One registration flow: invites to unregistered addresses are rows, not accounts (D503, D504, D512, D531, D533)

**Decision**: A mail invite to an address with no account creates no user. It writes a `deck_invites` row, and registration happens when the invite is opened.

- **Table** (D503): `deck_invites` (deck, address, role, inviter, typed-address flag, expiry, `membership_id`, `converted_at`, `cancelled_at`). Invites to existing accounts stay pending `memberships` rows.
- **Conversion** (D504): `users.service.register()` turns the address's open invites on live decks into pending memberships in its own transaction, so every door (invite mail, link invite, waitlist invite, sign-in link, open sign-in) behaves alike. Every registering door takes the address lock first.
- **Sign-in link** (D512): an unknown address with a waiting invite gets a sign-in link in any registration mode; the newest invite is the door and nothing is accepted.
- **Inviter authority** (D531): an invite works only while its inviter is a live user who is still an owner (`inviterStillOwner`); a waitlist invite needs its admin to still be a platform admin. Otherwise the open is refused (`inviter_gone`).
- **Links** (D533): conversion re-points the invite's unused links to the new membership (`magic_links.membership_id`), so the membership door decides afterwards.
- **Reason**: `link_invite` is a new `registration_reason`, recorded from now on with no backfill (D513).

**Rationale**: A pending row grants nothing, so only the not-yet-a-person case needed a new home. Converting inside `register()` puts the rule in the one place every account is created. Details: `specs/055-one-registration-flow/research.md`, `docs/design/auth.md`.

## ADR-089: A waitlist invite registers on opening; its deck rides as a deck invite (D510, D511, D515, D532)

**Decision**: A waitlist invite creates no account. It mails a sign-in link, and `register()` runs when the link is opened.

- **Entry** (D510): `invite_expires_at`, `deck_invite_id`, `invite_mailed_at`, `registered_at`. The callback takes the address lock, refuses an expired entry or one whose admin is no longer a platform admin (D531), registers, accepts the entry's own ride-along and lands on its deck, else the personal deck.
- **Registered** (D511): a timestamp on the invited entry set by `register()` through any door, not a new status (a pgEnum change would touch every CHECK and tab).
- **Picker** (D515): `GET /admin/decks` lists communal decks for the invite form.
- **Ride-along** (D532): reader or editor only (409 `invite-role` otherwise), only to an address with no account and never to a platform admin's; otherwise the invite goes plain with `deckSkipped`. Owners see it as the admin's pending invite, never the address, and their re-invite takes it over.

**Rationale**: one mechanism for the deck whichever door brings the person in, and least privilege for a role granted without an owner's say. Details: `specs/055-one-registration-flow/research.md`, `docs/design/waitlist.md`.

## ADR-090: Survey cards: one response row per member, edit locks, one reveal rule, visitors by deck and card flag (D519–D525, D529)

**Decision**: A `survey` card asks one question with 2–10 answers; members answer once, and results follow one visibility rule.

- **Responses**: side table `survey_responses`, one row per member per survey, with `UNIQUE (item_id, user_id)` so once-only holds under concurrency (a unique violation answers 409 `survey-already-answered`). `user_id` points at `users`, not `memberships`, so leaving and rejoining does not allow a second answer. Rows cascade with the item (D519).
- **Edit lock**: the response transaction takes `FOR SHARE` on the item row, an edit takes `FOR UPDATE`, so they serialise. Once a response exists, `answers`, `multi`, `allowOther`, `anonymous` and `noDeadline` cannot change and `resultsOpen` can only go false to true. A published survey has exactly one of a deadline or No deadline, enforced by `items_survey_deadline_chk` on every publish path (D519, D521).
- **Answering**: only through `surveys.respond`, reached by `POST /items/{id}/survey-response`. No generic `PATCH` writes a response, and every other survey write needs `survey.manage` (D520, D524).
- **Results**: `surveyResultsVisible` is true for `survey.manage`, when `resultsOpen` is set, or when the deadline has passed (computed at read time, no sweep). "Show results now" is a payload PATCH that is permanent; there is no `revealed_at`, the activity log and the `survey.reveal` decision event record it (D522).
- **Visitors**: only on a communal deck with the deck flag `decks.surveys_public` (`CHECK NOT surveys_public OR kind = 'communal'`, owner-only) and the card's `showToVisitors`. Both live in `itemRevealedWhere(null)`, so every anonymous surface (public list, permalink, search, sitemap, counts) and the `/s` share preview, through `shareMode()`, follow one rule. Visitors get counts only, never Other texts, names or their own answer, and cannot answer (D525).
- **Ingestion**: a shared poll becomes a survey proposal only when the sharer has `survey.manage` in a non-personal deck and the shape is valid; otherwise it falls back to a text card (`survey_fallback`). Auto-publish always holds it (`held_survey`). Dedup compares only with surveys (same question and answer set), and best-effort shares never propose one (D529).

**Rationale**: The unique key makes "once" a database invariant, and an explicit row lock is needed because a plain `UPDATE items` does not conflict with the key-share lock the foreign key takes. One predicate is the existing seam that keeps hidden card types off every public surface. Details: `docs/design/surveys.md`, `specs/056-survey-cards/research.md`.

## ADR-091: Google sign-in: authorization-code flow with PKCE, claims validated without an ID-token signature check, identity by `sub` then verified address, mail stays (D544–D548, D555)

**Decision**: "Continue with Google" is an additional way to prove an address; the sign-in link by mail stays and is unchanged.

- **Flow**: authorization code with PKCE (S256), `state` and `nonce`. `GET /auth/google/start` stores one `google_sign_ins` row per trip (hash of `state`, `nonce`, `code_verifier`, safe `next`, optional invite-link id, ten-minute expiry) and sets an HttpOnly `SameSite=Lax` cookie with the state; `GET /auth/google/callback` needs the cookie (same browser) and consumes the row with one atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now()` (once). The code exchange and claim checks run outside any database transaction (D544).
- **No ID-token signature check**: the payload is decoded with `Buffer` and `JSON.parse`, and `iss`, `aud` (our client id), `exp`, `nonce`, `sub`, `email` and `email_verified === true` are still validated. This is safe only because the token arrives straight from the token endpoint, in the response to our own client-secret-authenticated request over TLS, where OIDC Core §3.1.3.7 allows the signature check to be skipped. The issuer is operator configuration, never user input. Any feature that accepts an ID token from the browser or any other path must verify signatures (D545).
- **Identity**: `google_identities(user_id, subject unique)`, no email, name or photo stored. A known `sub` (user not deleted) signs in that user, even if the address changed; otherwise a verified address matching an account links and signs in that account only when it has no identity yet (a different `sub` is refused as `identity_conflict`, so a recycled address cannot take over a linked account); otherwise the address is unknown and goes through the existing registration gate, which is the same code as the mail path (D547, D548).
- **Registration and waitlist**: unknown addresses use `signInUser` / `users.service.register` under `REGISTRATION_MODE`; Google does not open a new door. A closed registration joins the waitlist as already proven (D548, D549).
- **Plain `fetch`** to the configured issuer with a timeout and cached discovery; no new dependency (D546).

**Rationale**: the code flow keeps tokens out of the browser and needs no third-party script; the single-use row mirrors `magic_links`. Skipping the signature check removes a JWT dependency and key-rotation code at no loss, given the premise above. `sub` is stable where addresses are not, and one gate keeps the doors from drifting. Details: `specs/058-google-sign-in/research.md`.

## ADR-092: App metrics: one registry per process on an internal port, decisions counted in `decisionLogger`, mail recorded in `mail_sends` (D561, D565)

**Decision**: the api and the worker each expose Prometheus metrics for the K2 scraper (Alloy); the numbers a person cannot see from logs (request rates, queue age, vendor and mail quotas) become gauges and counters.

- **One registry, one internal port**: each process holds one `prom-client` registry (default process metrics off) and a separate `node:http` listener on `METRICS_PORT` that answers only `GET /metrics`; with the variable unset nothing listens. The deployed Compose file uses `expose`, never `ports`, and Caddy has no route to it, so the counts are never public (a unit test on the Compose file and the `metrics-not-public` post-deploy check guard it). No auth: the network is the boundary (D561, D569).
- **Fixed label sets**: labels are route patterns (unmatched is `unmatched`), status classes, queue names, outcomes and resources, never a deck, user, address or IP; anything outside a set becomes `other` and raises `gobbit_label_overflow_total`. Every decision event is counted by `decisionLogger.record` as `gobbit_decisions_total{event,outcome}` (no `reason`), so new events need no call-site work (D562, D563).
- **Mail is recorded**: there was no mail record, and an in-memory counter restarts at zero on every deploy while the daily cap is what stops sign-in. A recording mailer around the real one (Resend and SMTP) writes `mail_sends(kind, outcome, created_at)` with CHECKs on `kind` and `outcome` and no address or hash; `MailMessage` gains a required `kind`, and Resend's 429 or `*_quota_exceeded` is the outcome `quota`. The gauges read day and month totals (UTC) from the table; rows older than 62 days are deleted by the hourly poll after it counts (D565).
- **Vendor calls**: the `usage-poll` job calls Cloudinary and OpenRouter only through `safe-fetch`, one at a time with a 10 s timeout, each a decision event; a failed source keeps its old value and its timestamp ages (D566, D567).

**Rationale**: a pull model with fixed labels keeps series under the free-tier cap and leaks nothing, a table survives restarts where a counter does not, and hooking the one decision logger counts every event, present and future. Details: `docs/design/metrics.md`, `specs/059-app-metrics/research.md`.

## ADR-093: Account deletion: close now, erase later; deck hand-over; waiting decks have no owner account (D570, D576, D577)

**Decision**: deleting an account closes it at once and erases it after an undo window, and a deck never ends with its owner.

- **Close, then erase**: closing sets `users.deleted_at` (which every member read already honours), ends sessions and writes an `account_deletions` row with a hashed undo token mailed to the person. After `ACCOUNT_UNDO_DAYS` (7, a code constant) the daily `erase-accounts` job hard-deletes the `accounts` row. The existing FKs cascade the person's own records and set null on what stays, so cards in shared decks show "Member" and there is no per-column scrub code to drift. Undo and erasure claim the same row with opposite conditions, so only one wins (D570).
- **Hand-over moves `decks.owner_account_id`**: one transaction moves ownership to an accepted member, keeps the former owner as a co-owner (unless an admin assigns a waiting deck), and writes a `deck_owner_changes` row that survives both the deck and the people. The right is an account-owner rule next to D50's delete, not a `can()` entry (D576).
- **A waiting deck has no owning account**: a shared or communal deck whose owner closes with no co-owner gets `owner_account_id` null and `owner_waiting_since` set, enforced by CHECKs. Nobody holds the implicit owner role until a platform admin assigns one of its members; memberships keep working (D577).

**Rationale**: reads already treat `deleted_at` users as gone, so closing is one column and undo is clearing it; deleting the account row lets the schema's FKs define what goes and what stays; "no owner" stated as null cannot be faked by code, where a placeholder platform account would make every admin an implicit owner. Details: `docs/design/privacy.md`, `specs/060-export-and-delete/research.md`.

## ADR-094: A person's reader language for the signed-in app (D585, D587, D588)

**Decision**: the signed-in reading screens and Settings follow a language chosen by the person, not the deck's. This amends ADR-087, which keeps deciding the way in (invite, Join, sign-in, mails, consent, welcome) and public pages.

- **Column** (D585): `users.reader_language`, null, `en` or `he`. Null means never set and reads as English, so nobody was switched when it shipped.
- **Set by the person or by an invite** (D587): Settings writes it. Joining a Hebrew deck through an invite sets Hebrew only while the value is null, in the same transaction as the membership; a choice is never overwritten, and a deck changing its language later changes nobody.
- **One language per screen** (D588): `reader-frame.ts` lists every route as reader or English, and a test fails on a route in neither list. The app root sets `lang` and `dir` from it, so an English screen (editor, review, deck settings, admin) is English as a whole.

**Rationale**: a member of a Hebrew and an English deck would otherwise see the app's own bars and menus change language, and the layout change direction, when moving between decks. Null against set is all the "never overwrite a choice" rule needs. The browser's language is still not used for words, only for dates (D591). Details: `docs/design/i18n.md`, `specs/061-hebrew-reader/research.md`

## ADR-095: Custom deck domains: host resolved first, sessions and sign-in links bound to a domain, deny-by-default route scopes, Cloudflare decides, one zone per environment (D597–D601, D603, D614–D616)

**Decision**: an admin can give a deck its own hostname, served by the same API and SPA, without letting that host reach anything beyond its deck.

- **Host first, never trusted**: one `host-resolve` middleware classifies `Host` once per request as main, deck, not connected (503) or misdirected (421). The lookup is uncached, so removal and failure apply on the next request. Every deck URL is built from the stored hostname and the scheme and port of `APP_URL` (`deckOrigin()`), never from the request, `X-Forwarded-Host`, `APP_URL` or `API_URL` (D597).
- **Sessions bound to a domain**: `sessions.domain_id` (null = main); a session whose domain differs from the request's host is no session. On a deck host the cookie is `__Host-gobbit_session` (a sibling subdomain cannot set it) and the plain cookie is ignored. Failure of a domain revokes its sessions, sign-in links and invite links in the same transaction; restoring brings none back (D598).
- **Deny by default**: `apps/api/src/access/route-scope.ts` classifies every route; a scoped session reaches only routes marked scoped-ok, narrowed to its deck, and a test fails on an unclassified route (D599).
- **Sign-in tokens bound to a domain**: `magic_links.domain_id`; `consume` refuses a link opened on another host, and callback redirects are relative. A hand-off from the main app is a 60-second single-use magic link with purpose `handoff`; nothing on a deck host can create a main-domain session (D600, D601).
- **Cloudflare's status decides**: no DNS lookup of our own. Pending becomes active only on `active` plus `ssl.active`; active fails only on a definitive `moved`, `deleted`, `blocked` or 404; errors and 5xx change nothing. Failed is never promoted by a check, and the orphan sweep deletes only ids this database recorded (D603).
- **Exact-origin CSRF**: on a deck host exactly that deck's origin passes, `same-site` is refused, because SameSite=Lax treats sibling subdomains as one site (D614).
- **Only a platform admin restores a failed domain**, since it may have changed hands (D615).
- **One Cloudflare zone and one scoped token per environment**, never shared or copied, so no staging bug or production dump can reach production hostnames (D616).

**Residual risks accepted**: whoever controls a domain's DNS can repoint it and, until the next hourly check sees `moved`, read cookies and tokens sent to it (bounded by the hourly check, the one-deck session without account actions and failure revoking everything); deck data persisted in a member's browser for the deck origin is readable by whoever serves the hostname later; a deck host reveals that its deck exists even when private (an exception to D35, made when an admin assigns the domain at the community's request); login CSRF through sign-in links and the hand-off, as magic links already allow.

**Rationale**: the host is attacker-influenced input and a custom domain is outside our control, so every trust decision (cookie, token, route, URL) is tied to the resolved domain row and fails closed. Details: `docs/design/custom-domains.md`, `specs/062-custom-deck-domains/research.md`.

## ADR-097: Card reports: own table, routed to curators in the review area, closed per card (D631, D632, D634, D638, D639)

**Decision**: a problem report is private feedback to the people who curate the deck.

- **Own table** (D631): `card_reports`, not `item_events`. At most one open report per member per card; reporting again updates it and withdrawing deletes the row. States are open, fixed, dismissed and card_removed; a closed report never reopens.
- **Who reports** (D632): members in any role on shared and communal decks, visitors only on public communal decks. Never on personal decks.
- **Routing** (D634): owners and maintainers see open reports grouped by card in the review screen; the Review count adds cards with open reports. No push or mail.
- **Visitor form** (D638): no-JS pages beside the public card page, visible only through `public-deck.service` with `role = null`; honeypot, per-IP and per-deck daily limits; the POST ignores credentials and no address, user agent or device is stored.
- **Notice** (D639): a Fixed close shows in the reporter's `GET /me/pending` for 14 days, derived at read time with no table, seen marker or bell count.

**Rationale**: reports are not changes to the card, and they must stay out of every public and search read; one table with its own reads keeps that true. The review screen is where curators already act. Details: `docs/design/card-lifecycle.md`, `specs/064-report-a-problem/research.md`.

## ADR-098: Passwords beside the mail link: written only with a mailed link, Argon2id, one refusal (D646–D649, D651–D653)

**Decision**: a password is a third way in; the mail link and Google are unchanged.

- **One way to write it** (D646–D648): joining, a first password and a reset all go through a mailed `sign_in` link flagged `sets_password`, used by `POST /auth/password` through the same consume path as the sign-in callback. No route writes a password on the strength of a session.
- **Storage** (D649): `password_credentials`, one Argon2id PHC string per user through `@node-rs/argon2`; described in the export, never included.
- **Sign-in** (D651, D652): address or username; per-IP then per-identifier limits, one verification always, one refusal for every failure; no account lock.
- **Reset** (D653): ends the person's sessions, hand-off links and other password links in the same transaction.

**Rationale**: one path keeps every registration rule, limit and event without a copy, stores nothing for an unproven address, and means a stolen session cannot take an account over for good. Details: `docs/design/auth.md`, `specs/065-password-sign-in/research.md`.

## ADR-099: Two deployed environments: staging on Dokploy, production on plain Compose over SSH

**Decision**: every merge to `main` still deploys to staging (the Dokploy instance, ADR-073). Production is a separate server whose code changes only when someone runs the **Deploy production** workflow. **Reload production** re-applies the server's `.env` to the commit already running (no pull, no new code, no deployment record).

- **Same images**: production runs the images staging ran, by full SHA: what staging serves now by default, or an earlier commit with a successful `Staging` deployment record. No rebuild, never `latest`. GitHub deployment records name the commit in each environment. Rolling back is deploying an older commit; it does not undo migrations.
- **Plain Compose**: `infra/docker-compose.yml` plus `infra/docker-compose.production.yml` (Postgres and `cloudflared`). No Dokploy and no Traefik there: the tunnel reaches `web:80` directly. The only host port is the database on `127.0.0.1:5432`, which the backup job reaches through an SSH tunnel; nothing is published on a public address.
- **Deploy key**: the workflow's SSH key can only run `infra/production-deploy.sh` with a commit or `reload`, and the script refuses a commit that is not on `main`. The Compose files come from the server's own clone at that commit.
- **Private images**: the run's short-lived `GITHUB_TOKEN` is passed on stdin for the pull; no registry credential stays on the server.
- **Separate data**: each environment has its own database and secrets.

**Rationale**: one app on a small server does not need a second control plane, and production must not depend on the machine staging runs on. Updates ADR-038, ADR-039 and ADR-073, which now describe staging. Steps: `infra/README.md` § Production.

## ADR-100: Like and Useful: members only, one table with derived totals, the DTO field as the eligibility rule (D659–D661, D663)

**Decision**: a reaction is a light thank-you from a member, shown only as totals.

- **Who and where** (D659): any member, in any role, on a published and revealed card of a shared or communal deck. Never personal decks, visitors or public surfaces.
- **Own table** (D660): `item_reactions`, primary key (item, user, kind); totals are counted for the page of cards read, never stored.
- **One eligibility rule** (D661): the item DTO carries `reactions` only for a card that takes them; the write route and the web both rely on that.
- **Totals only** (D663): no answer names anyone. Rows stay when a member leaves or closes their account, and cascade at erasure.

**Rationale**: members only needs no per-device identity or abuse defence; the key makes double counting impossible and counted rows cannot drift; names would add social pressure to a thank-you. Details: `docs/design/card-lifecycle.md`, `specs/066-like-and-useful/research.md`.

## ADR-101: Production monitoring: a hosted service, a separate step, journald and an allow-list (D677–D679)

**Decision**: production sends its numbers and some log lines to one hosted place, through a collector that cannot get in the app's way.

- **Hosted service** (D677): Grafana Alloy on the production server sends metrics and log lines to Grafana Cloud (EU region), where the alerts and the outside check live. Healthchecks.io stays independent (D342).
- **Separate step** (D678): `alloy` is behind the Compose profile `monitoring`; `production-deploy.sh` starts it after the app is healthy, only when a token is set, and a failure is only a warning.
- **Journald and allow-list** (D679): in production `api` and `worker` log to the system journal, read by Alloy read-only; each line is rebuilt from named fields. Database, web server and tunnel lines are not sent.

**Rationale**: monitoring on the same server dies with it, and an app cannot report its own death; `up --wait` would let an unhealthy collector fail a deploy; container logs need the Docker socket or every container's files, and removing known fields leaks the ones nobody thought of. Details: `infra/README.md` § Production monitoring, `specs/068-production-monitoring/research.md`.

## ADR-102: Native mobile apps: React Native, conditional on a right-to-left spike on Android and iOS (D696–D698)

**Status**: conditional until the spike is run.

**Decision**: Android and iOS apps are meant to become the main member interface.

- **Target** (D696): React Native with Expo, in this monorepo, reusing `@gobbit/shared` and `@gobbit/api-client`.
- **Condition** (D697): a detailed right-to-left spike passes every item on a real Android phone and on the iOS Simulator. A failure on either platform means checking the failing screens in Flutter, and building in Flutter if they pass there.
- **Release gate** (D698): no public iOS release until the app has run on a real iPhone.

**Rationale**: React Native keeps one language and one copy of the shared rules. Deck language is per deck (ADR-087), while React Native's main right-to-left switch applies to the whole app, so that is the risk to settle first. Swift plus Kotlin would build every feature twice; wrapping the web app would not make it native. Details: `specs/070-native-mobile-framework/spec.md`.

## ADR-103: The monitoring page and rules ship with the production deploy (D705, D706)

**Decision**: the dashboard and alert rules in `infra/monitoring/` are applied by the pipeline, from the commit that production runs.

- **With the deploy** (D705): a `monitoring-push` job in `deploy-production.yml`, after `deploy`, checks out the deployed commit and runs its `push.sh`. A job of its own, so a refused push leaves the deployment recorded as successful. A merge alone changes nothing.
- **Credential** (D706): a Grafana service account token with the smallest role that can write dashboards and alert rules (Editor on the free plan, which can also read the stored numbers and shortened log lines). `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN` are optional secrets of the `Production` environment (`main` only). No expiry or regular rotation for now; a leaked token is deleted and replaced.

**Rationale**: page and rules always match the running app, also after deploying an older commit, so a renamed or removed number cannot blind a rule or fire it falsely while production waits for a deploy. Pushing on merge would run the rules ahead of the app. Anyone who can merge to `main` can change what runs with the token: accepted, as for the deploy secrets. Details: `infra/README.md` § Production monitoring, `specs/071-jobs-dashboard/research.md`.

## ADR-104: Second step: the role in force, a pending session, the sealed app key, remembered devices (D718–D720, D723, D730, D733, D734)

**Decision**: a second step (authenticator app, passkey, recovery code) follows every way of signing in. Anyone may turn it on; running a shared or communal deck and administering the platform require it.

- **Role in force** (D718): the stored role never changes. Without a passed step, owner and maintainer of a non-personal deck are resolved as `editor` by the one function every access check uses.
- **One timestamp** (D719, D720): `sessions.second_step_at`; pending is derived, and one middleware refuses a pending session by default.
- **Key at rest** (D723): app keys are sealed with `SECOND_STEP_KEY`, so a database copy cannot make codes.
- **Administrators** (D730): need the step, and can reset another person's.
- **Remembered device** (D733): 14 days, a random token stored hashed, never extended, keeping the time of the real pass.
- **Sensitive changes** (D734): need a pass within `SENSITIVE_SECOND_CHECK_WINDOW` (default 4 hours).

**Rationale**: lowering the role covers every present and future permission in one place and punishes no one for reading. Refusing promotions would leave existing maintainers unenforced and block hand-over; a check in each way of signing in would be missed by the next one. Details: `specs/072-second-factor/research.md`, [design/auth.md](design/auth.md#second-step-072-adr-104).

