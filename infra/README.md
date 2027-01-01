# infra

| File | Used by | What it is |
| --- | --- | --- |
| `docker-compose.yml` | Dokploy (deployed, cloned from `main`) | `api` + `worker` + `web` (GHCR images; `worker` is the API image with the `worker` entrypoint), no database (the API uses the shared Postgres, D67) and no Umami (the shared one, D341), no host ports, rotated container logs, all non-secret deployed values as defaults; only `web` has Traefik labels and joins `dokploy-network` |
| `docker-compose.production.yml` | `production-deploy.sh` (production server) | Overlay with production addresses, Postgres and `cloudflared` (profile `tunnel`); images by commit; the only host port is Postgres on `127.0.0.1`, for backups |
| `production-deploy.sh` | `deploy-production.yml` and `reload-production.yml` over SSH | Deploys one commit of `main` on the production server, or reloads the running one |
| `docker-compose.local.yml` | `pnpm compose:{up,down}` | Adds the local `db` (pgvector/pg17), builds both images from source, publishes ports on `127.0.0.1` (web on 8080), plain-HTTP defaults, API in `development` mode; a local `umami` only with `--profile analytics` (port 3001, alias `gobbit-umami`) |
| `docker-compose.e2e.yml` | `pnpm test:e2e` only (layered after the two above) | Throwaway e2e stack: `REGISTRATION_MODE=open`, `MAIL_PROVIDER=smtp` to a pinned Mailpit (healthchecked; the mailbox port is published on loopback), the real `umami` on the stack's Postgres with a dummy `ANALYTICS_SITE_ID`, dummy Cloudinary credentials, no host ports except web and the mailbox. No AI, push or email-in keys. Values come from the runner's generated `e2e/.stack/compose.env` (ports, URLs, commit) |
| `db-init/` | local `db` first start | Creates the `vector` and `pg_trgm` extensions |
| `db-init-e2e/` | e2e `db` first start | Creates the `umami` database (`02-umami.sql`); the overlay mounts it and `db-init/01-extensions.sql` as single files |
| `post-deploy-check.ts` | `pnpm post-deploy-check`, `smoke.yml` | No-identity probe of a deployed instance |

## E2E stack and post-deploy probe (047)

`pnpm test:e2e` (`e2e/run.ts`) starts project `gobbit-e2e-<ts>-<rand>` with `-f docker-compose.yml -f docker-compose.local.yml -f docker-compose.e2e.yml`, builds both images with the current commit as `GIT_SHA`, waits for `/api/health` and `/version.json`, runs Playwright and runs `down -v`. It needs Docker with Compose ≥ 2.24 (the overlay uses `!reset` and `!override`), reads no variable and uses no seed or token. `--keep` leaves the stack up (a later run reaps stacks older than 2 hours), `--clean` removes every `gobbit-e2e-*` project. See [docs/design/testing.md](../docs/design/testing.md).

The deployed instance is no longer driven by an authenticated smoke run. After a deploy, `smoke.yml` runs `pnpm post-deploy-check <origin> --sha <commit>`: GET requests only, no identity, no secret. It polls `/health` and `/version.json` until they report the commit, then checks the landing form and an anonymous refusal.

## Deployed layout

```
phone ─HTTPS─▶ Cloudflare ─tunnel─▶ cloudflared (Dokploy compose service)
                                         │  dokploy-network
                                         ▼
                                      Traefik ── Host(gobbit.niranhome.win) ──▶ web:80 (Caddy, apps/web/Caddyfile)
                                                                                  │ default network
 /api/* (strip), /s/*, /p/*, /welcome, /privacy, / w/o session, sitemap, robots ──┤──▶ api:3000 ──▶ shared Postgres (DATABASE_URL)
                                                     everything else ─────────────┘    static files, SPA fallback
                                                                                       worker ──▶ shared Postgres (pg-boss jobs: embeddings, ingestion)
                                                                                         └─▶ shared URLs on the internet (SSRF-guarded), Cloudinary, LLM providers
                               /stats/script.js, /stats/api/send (strip /stats) ──▶ shared Umami (own Dokploy project, dokploy-network; other /stats/* → 404)
```

**The repo drives the deploy (D341, ADR-073):** the Dokploy Compose service is a *Git* source (repository `https://github.com/Gobbit-App/service.git`, branch `main`, Compose path `./infra/docker-compose.yml`, Autodeploy on). Every deploy clones `main` and runs this file as committed, so a merged change (new service, env var, healthcheck) reaches production with nothing to copy, and CI's e2e job has already run the same base file (with the local and e2e overlays) with `up --wait`. Never edit the Compose in Dokploy; change it here. The CI webhook sends `ref: refs/heads/main`, which Dokploy checks against the branch. Dokploy writes its environment to `infra/.env` in the clone, next to the file.

Dokploy environment for this Compose project — secrets only (D52): `DATABASE_URL`, `RESEND_API_KEY`, `CLOUDINARY_URL`, and optionally `OPENROUTER_API_KEY` (embeddings, Ask and ingestion; preferred) or the direct fallbacks `OPENAI_API_KEY` (embeddings) and `ANTHROPIC_API_KEY` (Ask and ingestion), plus `RESEND_WEBHOOK_SECRET` for email-in, `LOG_HASH_KEY` (required: keys the hashes in decision events, ≥ 32 characters) and `SECOND_STEP_KEY` (required: seals authenticator app keys, ≥ 32 characters, not the same as production's). `api` and `worker` share one environment (the `x-api-env` anchor), so every variable reaches both: the worker uploads, fetches and calls the extraction model. Setting up the shared database (role, database, extensions, external port, TLS) is in the root `README.md` → *Shared database*. Everything else (`API_URL`, `APP_URL`, `MAIL_PROVIDER`, `MAIL_FROM`, `CLIENT_IP_HEADER`, …) is a default in `docker-compose.yml`. Optional overrides: `API_IMAGE_TAG` / `WEB_IMAGE_TAG` (default `latest`), `CLOUDINARY_ROOT_FOLDER` (staging: `gobbit/staging`, because it shares the Cloudinary account with production), `PUBLIC_HOST`, `TRAEFIK_ENTRYPOINT`, `ASK_MODEL`, `EMBEDDING_MODEL`, `EXTRACT_MODEL`, `EXTRACT_ESCALATION_MODEL`, `INGEST_DAILY_CAP`, `SENSITIVE_SECOND_CHECK_WINDOW` (hours, 1–24, default 4), `SHORTCUT_URL` (the published Shortcut's iCloud link) and `INGEST_EMAIL_DOMAIN` (email-in, together with `RESEND_WEBHOOK_SECRET` and `RESEND_API_KEY`; see the root `README.md` and `docs/shortcut/README.md`). Email-in also needs MX records for that domain pointing at Resend; the webhook reaches the API through `web` (`/api/webhooks/resend/inbound`), so no extra route is needed. There is no Dokploy "Domains" entry; the router comes from the `web` labels. `COOKIE_SECURE` defaults to `true` and must stay that way.

**Telling staging apart**: the images are the same in both environments, so the host `gobbit.niranhome.win` adds " (staging)" to the Gobbit title (`<title>`, install name, About), and the signed-in app and its sign-in screens use a mango accent instead of mint (`styles.css`, `data-env`). It is named in `packages/shared/src/environment.ts` and `apps/web/Caddyfile`; change both if staging moves. An app installed before this may need reinstalling to show the new name.

## Production (ADR-099)

A second, separate instance: plain Docker Compose on its own server, no Dokploy and no Traefik.

```
visitor ─HTTPS─▶ Cloudflare ─tunnel─▶ cloudflared ──▶ web:80 (Caddy) ──▶ api:3000 ──▶ db (own Postgres, volume gobbit_pgdata)
Actions → Deploy production ─SSH (forced command)─▶ gobbit-deploy <commit> ──▶ docker compose pull, up --wait
```

**Deploy or roll back:** Actions → **Deploy production** → **Run workflow** on `main`. Leave the commit empty to ship what staging runs now, or give the full SHA of a commit that ran on staging (any other is refused). Going back to an older commit does not undo migrations.

**Apply a `.env` change:** edit `/opt/gobbit/.env`, then Actions → **Reload production** → **Run workflow** on `main` (or, on the server, `sudo gobbit-deploy reload`). It recreates the containers whose settings changed, on the commit already running: no pull, no new code, no deployment record.

**Which version is where:** the repo's [Deployments page](https://github.com/Gobbit-App/service/deployments) lists the commit and history of `Staging` and `Production`; `/version.json` on each site is what it serves right now. CI records a staging deploy only after staging reports the commit.

**Server setup** (once, as root; Ubuntu with `docker.io`, `docker-compose-v2` and `git`):

```bash
docker network inspect dokploy-network >/dev/null 2>&1 || docker network create dokploy-network  # the base file expects it
mkdir -p /opt/gobbit && git clone https://github.com/Gobbit-App/service.git /opt/gobbit/repo
install -m 755 /opt/gobbit/repo/infra/production-deploy.sh /usr/local/sbin/gobbit-deploy
adduser --disabled-password --gecos '' deploy
echo 'deploy ALL=(root) NOPASSWD: /usr/local/sbin/gobbit-deploy' > /etc/sudoers.d/gobbit-deploy
chmod 440 /etc/sudoers.d/gobbit-deploy && visudo -c
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo 'restrict,command="sudo /usr/local/sbin/gobbit-deploy \"$SSH_ORIGINAL_COMMAND\"" <deploy public key>' > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys
```

The installed script is a copy: after a change to `production-deploy.sh` (monitoring, 068, is one), update the clone and run the `install` line again:

```bash
git -C /opt/gobbit/repo fetch origin main
git -C /opt/gobbit/repo show origin/main:infra/production-deploy.sh | install -m 755 /dev/stdin /usr/local/sbin/gobbit-deploy
```

**`/opt/gobbit/.env`** (root, mode 600) holds the secrets: `POSTGRES_PASSWORD` (`openssl rand -hex 32`; hex because it goes into a URL, and Postgres reads it only on first start), `LOG_HASH_KEY`, `SECOND_STEP_KEY` (`openssl rand -hex 32`, not the same as staging's), `CLOUDINARY_URL`, `RESEND_API_KEY`, and `CLOUDFLARE_TUNNEL_TOKEN` with `COMPOSE_PROFILES=tunnel`. Before Resend is set up, `MAIL_PROVIDER=console` and `ALLOW_CONSOLE_MAIL=true` print mail, sign-in links included, to the API log. `SENSITIVE_SECOND_CHECK_WINDOW` (hours, 1–24, default 4) is optional. `CLOUDINARY_ROOT_FOLDER` is `gobbit/prod` in the overlay, so production's uploads stay apart from staging's in the shared Cloudinary account.

**GitHub `Production` environment** (deployable from `main` only): secrets `DEPLOY_HOST`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, and optionally `GRAFANA_URL`, `GRAFANA_PUSH_TOKEN` (§ Production monitoring); variable `API_BASE_URL` turns on the post-deploy check.

**Tunnel:** the public hostname points at `http://web:80`. `cloudflared` uses HTTP/2 over TCP, so the firewall needs no inbound rule for it; only SSH is open.

**Backups:** Databasus in the home lab takes the dumps, and Cloudflare R2 is the primary place they are stored; the first one succeeded on 2026-12-26. A restore into an empty Postgres 17.12 succeeded the same day, with the same row counts as production. Postgres listens on the server's `127.0.0.1:5432` only, so Databasus signs in over SSH and dumps through the tunnel. Its SSH user can do nothing else. Create it once, as root:

```bash
adduser --disabled-password --gecos '' --shell /usr/sbin/nologin dbbackup
install -d -m 700 -o dbbackup -g dbbackup /home/dbbackup/.ssh
echo 'restrict,port-forwarding,permitopen="127.0.0.1:5432" <backup public key>' > /home/dbbackup/.ssh/authorized_keys
chown dbbackup:dbbackup /home/dbbackup/.ssh/authorized_keys && chmod 600 /home/dbbackup/.ssh/authorized_keys
```

The tool signs in to Postgres with a read-only role, never `gobbit`. Keep a copy of every dump outside the home lab, and keep Databasus's `secret.key` in a password manager: encrypted dumps cannot be read without it.

**Restore rehearsal:** `docker pull pgvector/pgvector:pg17` first, then `pg_restore --no-owner --no-acl --exit-on-error` into an empty database in it, and compare row counts with production. The restoring Postgres must not be an older minor than production's: a 17.12 database dumped by an older `pg_dump` carries a `pg_attver` column option that 17.11 refuses.

## Privacy and take-down requests

`/privacy` says database backups are kept for 30 days. That period is set in Databasus, so change it and `BACKUP_RETENTION_DAYS` in `apps/api/src/public/privacy.ts` together.

The privacy notice (`/privacy`) gives two addresses: `admin@thegobbit.app` for personal data and `takedown@thegobbit.app` for content. Both are Cloudflare Email Routing addresses that forward to the operator. If one changes, change it in `apps/api/src/public/privacy.ts` too.

**Personal data: answer within one month.** First make sure the person controls the address they ask about: the request comes from it, or they reply to a mail sent to it. Never say whether another address has an account.

| Request | What to do |
| --- | --- |
| A copy | They download it: Settings → Your data |
| A correction | They edit it: Settings, or the card itself |
| Deletion, with an account | They delete it: Settings → Your data → Delete my account. It closes at once and is erased after 7 days ([`docs/design/privacy.md`](../docs/design/privacy.md)) |
| Deletion, no account | Delete what is kept under the address (below) |

An address without an account can still have sign-in links, a waitlist request or deck invites. On the production server, `docker exec -it gobbit-db-1 psql -U gobbit gobbit`, then with the address in lower case:

```sql
BEGIN;
SELECT id FROM users WHERE email = '<address>';  -- a row here means there is an account: ROLLBACK
DELETE FROM magic_links WHERE email = '<address>';
DELETE FROM deck_invites WHERE email = '<address>';
DELETE FROM waitlist_entries WHERE email = '<address>';
COMMIT;
```

**Take-down: same day.**

1. Open the reported card or deck and decide. If in doubt, take it offline first and decide after.
2. Archive the card, which needs the owner, maintainer or editor role in that deck, or have an owner turn off the deck's public switch. Without a role in the deck, ask an owner to do it. Use the app, not SQL: it also clears the page from the server's cache. Browsers and Cloudflare can keep a copy for up to 5 minutes; to clear Cloudflare's at once, purge the URL (§ Edge cache).
3. Open the public URL signed out and check that it is gone.
4. If the content must not be kept at all, delete the card. It is erased for good after 30 days. Until then, and until the media sweep that follows, anyone who has an image's direct Cloudinary link can still open it; for a photo that cannot wait, also delete the image in the Cloudinary console.
5. Answer the sender, and tell the deck's owner what was removed and why.

## Waitlist

Decision events are JSON lines on the `api` / `worker` stdout (constitution VIII, ADR-060, `docs/design/waitlist.md`). People appear only as `emailHash` / `ipHash` (HMAC with `LOG_HASH_KEY`). Until a monitoring backend exists (PLAN.md Phase 11), read them with `jq`:

| Event | Query | Alert when (default) |
| --- | --- | --- |
| Joins by outcome | `jq -c 'select(.event=="waitlist.join") \| [.outcome,.reason,.source]' \| sort \| uniq -c` | volume baseline only |
| Honeypot drops | `jq 'select(.event=="waitlist.join" and .outcome=="dropped")'` | > 50 per hour, or > 50% of joins over 6 hours |
| Per-email refusals | `jq 'select(.event=="waitlist.join" and .reason=="per_email") \| .emailHash'` | > 20 per hour, or one hash in 3 windows in a day |
| Per-IP refusals | `jq 'select(.event=="rate_limit.refused" and .bucket=="waitlist") \| .ipHash'` | > 30 per hour, or one hash in 3 windows in a day |
| Confirms | `jq -c 'select(.event=="waitlist.confirm") \| [.outcome,.reason]'` | confirmed ÷ created < 30% over 7 days; `invalid` > 20 per hour |
| Mail | `jq 'select(.event=="waitlist.mail" and .outcome=="failed")'` | any failure; > 5% per hour |
| Prune | `jq 'select(.event=="waitlist.prune")'` (worker) | no event for 8 days |

To follow one address, hash it with the same key: `node -e "const c=require('crypto');console.log(c.createHmac('sha256',process.env.LOG_HASH_KEY).update(process.argv[1].trim().toLowerCase()).digest('hex').slice(0,16))" someone@example.test`, then `jq 'select(.emailHash=="<hash>")'`.

**Raising a limit for a launch event**: set `WAITLIST_JOIN_PER_IP_PER_HOUR` (default 10) or `WAITLIST_JOIN_PER_EMAIL_PER_HOUR` (default 3) in the Dokploy environment and redeploy; remove it afterwards. An invalid value stops the API from starting.

**Clearing one address's counter** (the per-IP bucket is in memory and resets within the hour or on restart):

```sql
DELETE FROM rate_limit_counters
WHERE key = 'waitlist:email:' || encode(sha256(convert_to(lower(trim('someone@example.test')), 'UTF8')), 'hex');
```

**One entry's history** (rows outlive the prune and hold no email):

```sql
SELECT action, source, actor_id, created_at FROM waitlist_events
WHERE entry_id = (SELECT id FROM waitlist_entries WHERE email = lower('someone@example.test'))
ORDER BY created_at;
```

### Landing page

`apps/web/Caddyfile` sends `/` to the API's landing page (rewritten to `/welcome`, header `X-Gobbit-Via: root`) only when the request carries no `gobbit_session` cookie; `/welcome`, `/welcome/joined` and `/privacy` always go to the API with any client `X-Gobbit-Via` removed. If the rule breaks, members land on the waitlist page or strangers on an empty app shell; the `via` counts show it:

| Event | Query | Alert when (default) |
| --- | --- | --- |
| Landing renders by route | `jq -c 'select(.event=="landing.render") \| [.state,.via]' \| sort \| uniq -c` | `via` `root` drops to 0 for an hour while `direct` continues; `signed_in` share jumps |
| Form outcomes | `jq -c 'select(.event=="landing.form") \| [.outcome,.reason,.fields]' \| sort \| uniq -c` | `refused` > 30 per hour; `invalid` > 50% of posts over 6 hours |

## Waitlist admin

Platform admins are the emails in `PLATFORM_ADMINS` (Dokploy environment, comma-separated; redeploy to change). They invite and remove entries at `/admin/waitlist` in the PWA; `/admin/*` answers 404 to everyone else (`docs/design/auth.md#platform-admins-d234`). Invite links stay valid `WAITLIST_INVITE_TTL_DAYS` (default 7).

| Event | Query | Alert when (default) |
| --- | --- | --- |
| Admins configured | `jq 'select(.event=="admin.config") \| [.level,.count]'` | any `warn` (no admins in production); `count` differs from the previous start |
| Admin actions | `jq -c 'select(.event=="waitlist.admin") \| [.action,.outcome,.reason,.actorId]' \| sort \| uniq -c` | > 50 invites per admin per hour; > 20 removals per hour |
| Who read the list | `jq -c 'select(.event=="waitlist.admin_list") \| [.actorId,.status,.returned,.page]'` | volume baseline only |
| Refused admin requests | `jq -c 'select(.event=="admin.denied") \| [.reason,.actorId,.route]'` | ≥ 5 per actor per hour |
| Invite mail | `jq 'select(.event=="waitlist.mail" and .template=="invite" and .outcome=="failed")'` | any failure (resend from the Invited tab) |

**Actions by one admin** (rows outlive the prune and hold no email):

```sql
SELECT action, entry_id, created_at FROM waitlist_events
WHERE actor_id = (SELECT id FROM users WHERE email = lower('admin@example.test'))
ORDER BY created_at DESC LIMIT 100;
```

The history of one entry is the `waitlist_events` query in § Waitlist.

## Registration gate

`REGISTRATION_MODE` (default `waitlist`) closes sign-up: unknown addresses asking for a sign-in link are put on the waitlist instead (`docs/design/auth.md#registration-gate-d222d224-d241`). Set `REGISTRATION_MODE=open` in the Dokploy environment and redeploy to open it; any other value stops the API from starting.

| Event | Query | Alert when (default) |
| --- | --- | --- |
| Mode in effect | `jq 'select(.event=="registration.mode") \| [.level,.mode]'` | any `warn` (production running `open`) |
| Sign-in requests | `jq -c 'select(.event=="auth.magic_link") \| [.outcome,.reason]' \| sort \| uniq -c` | `refused` > 30 per hour; `waitlisted` share > 3× its 7-day average |
| Callbacks | `jq -c 'select(.event=="auth.callback") \| [.outcome,.reason]' \| sort \| uniq -c` | `failed` > 25% over 1 hour with ≥ 20 callbacks; `closed` > 10 per day |
| Sign-in link and session prune | `jq 'select(.event=="auth.prune")'` (worker, daily) | no event for 2 days |
| Registrations | `jq -c 'select(.event=="users.register") \| [.outcome,.via]' \| sort \| uniq -c` | any `created` with `via` `open_sign_in` while production runs `waitlist` (must be impossible) |
| Waitlist door refusals | `jq -c 'select(.event=="waitlist.registered" and .outcome=="refused") \| [.reason,.via]' \| sort \| uniq -c` | &gt; 20 per hour |
| Ride-along deck not attached | `jq -c 'select(.event=="waitlist.admin" and .outcome=="deck_skipped") \| [.reason,.actorId]' \| sort \| uniq -c` | any `admin_address` (an admin tried to seat an admin) |

How users came in (rows from before the gate show `NULL`):

```sql
SELECT registered_via, count(*) FROM users GROUP BY 1;
```

### Registration (055)

| Event | Query | Alert when (default) |
| --- | --- | --- |
| Invite opened | `jq -c 'select(.event=="deck_invite.open") \| [.outcome,.reason]' \| sort \| uniq -c` | `refused` > 20 per hour |

### Google sign-in (058)

Google is on only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are both set; unsetting the id turns it off with no code change. Start and return share `MAGIC_LINK_PER_IP_PER_HOUR` and `CALLBACK_PER_IP_PER_HOUR`. Records carry ids and hashes only.

| Event | Query | Alert when (default) |
| --- | --- | --- |
| Trips started or refused | `jq -c 'select(.event=="auth.google_start") \| [.outcome,.reason,.surface]' \| sort \| uniq -c` | `refused` with `per_ip` > 20 per hour; any `provider_error` (discovery or attempt write failed); any `off` while Google is meant to be on |
| Returns | `jq -c 'select(.event=="auth.google_callback") \| [.outcome,.reason]' \| sort \| uniq -c` | see the next rows |
| Probes | `jq -c 'select(.event=="auth.google_callback" and .outcome=="failed" and (.reason=="state_mismatch" or .reason=="replayed" or .reason=="invalid_query"))' \| wc -l` (per hour) | > 20 per hour |
| Provider trouble | `jq -c 'select(.event=="auth.google_callback" and .reason=="provider_error")' \| wc -l` (per hour) | > 10 per hour |
| Finished vs started | finished = `signed_in`, `registered` or `waitlisted` on `auth.google_callback`; started = `auth.google_start` with `outcome=="started"`; compare per hour | finished ÷ started < 50% over 1 hour with ≥ 10 starts |
| Callback refusals | `jq -c 'select(.event=="auth.google_callback" and .outcome=="failed" and (.reason=="per_ip" or .reason=="off"))' \| wc -l` | any `off`; `per_ip` > 20 per hour |
| Identity mismatch | `jq -c 'select(.event=="auth.google_callback" and .outcome=="signed_in" and .identity=="mismatch") \| [.requestId,.userId]'` | any; investigate the instance |
| Identity conflict | `jq -c 'select(.event=="auth.google_callback" and .reason=="identity_conflict") \| [.requestId,.userId]'` | any |
| Registrations | `jq -c 'select(.event=="users.register" and .method=="google") \| [.outcome,.via]' \| sort \| uniq -c` | the existing registration alerts |

### Password sign-in (065)

Always on, on the main address only; no env var of its own. Setting a password and signing in are limited per IP with `CALLBACK_PER_IP_PER_HOUR` (each under its own key), asking for a password link shares `MAGIC_LINK_PER_IP_PER_HOUR` and the per-address limit with sign-in links, and a link lives `MAGIC_LINK_TTL_MINUTES`. Change a value in the Dokploy environment and redeploy. The 10 password tries per identifier per hour are a code constant (`RATE_PASSWORD_PER_IDENTIFIER`). Records carry ids and keyed hashes only.

| Event | Query | Alert when (default) |
| --- | --- | --- |
| Password links asked for | `jq -c 'select(.event=="auth.magic_link" and .intent=="password") \| [.outcome,.reason]' \| sort \| uniq -c` | the existing sign-in request alerts |
| Passwords set or refused | `jq -c 'select(.event=="auth.password_set") \| [.outcome,.reason,.created,.replaced]' \| sort \| uniq -c` | `failed` > 20 per hour |
| Address mismatch | `jq -c 'select(.event=="auth.password_set" and .reason=="address_mismatch") \| [.requestId,.ipHash]'` | any; a doctored link, investigate the instance |
| Sign-ins | `jq -c 'select(.event=="auth.password_sign_in") \| [.outcome,.reason,.by]' \| sort \| uniq -c` | `refused` > 100 per hour; watch `refused` ÷ all per hour |
| One identifier guessed | `jq -c 'select(.event=="auth.password_sign_in" and .reason=="per_identifier") \| [.identifierHash,.ipHash]' \| sort \| uniq -c` | `per_identifier` > 10 per hour |

### Second step (072)

A person's second step (authenticator app, passkey, recovery codes) belongs to the account. `SECOND_STEP_KEY` seals the app keys in the database; `SENSITIVE_SECOND_CHECK_WINDOW` (hours, 1–24, default 4) is read at the start and a new value counts at once for every open session. Records carry ids only.

| Alert | What it means | What to do |
| --- | --- | --- |
| `SecondStepUnreadable` (page) | A stored app key could not be opened: the key changed, or the row is damaged | `jq -c 'select(.event=="auth.second_step" and .outcome=="unreadable") \| [.requestId,.userId]'`. Many people, starting with a deploy or reload: put the previous key back (below). One person: they use a passkey or recovery code, remove the app and add it again |
| `SecondStepReset` (warn) | An administrator took the second step off an account | `jq -c 'select(.event=="auth.second_step_reset") \| [.outcome,.actorId,.userId,.sessionsRevoked]'`, and ask that administrator who asked and how it was checked. Not meant: treat the administrator's account as taken over (remove the address from `PLATFORM_ADMINS`) and tell the person |
| `RefusalsHigh` on `auth.second_step` or `auth.second_step_change` | Codes are being guessed, or something is broken | `jq -c 'select(.event=="auth.second_step" and .outcome=="refused") \| [.reason,.userId]' \| sort \| uniq -c`. One person: someone has their first step, so tell them to change their password and check their mailbox. Many people with `wrong_code`: check the server clock |

**Before a reset, check who is asking** (`POST /admin/second-step-reset`, in the administration). A reset gives whoever holds the mailbox the account without a second step. Never act on a mail or message alone, even from the account's own address: reach the person over a channel you already knew (a call to a known number, in person, or a video call with someone who knows them), and have them say that they asked. A person who still has a recovery code or a passkey needs no reset. If in doubt, do not reset.

**The last administrator** (no other administrator can reset them). If another trusted person can be added to `PLATFORM_ADMINS`, do that: they set up their own second step and reset in the app, which records it and mails the person. Otherwise, after the same check of who is asking, run this on the database (production: `docker exec -it gobbit-db-1 psql -U gobbit gobbit`; staging: `psql` with its `DATABASE_URL`), with the address in lower case:

```sql
\set ON_ERROR_STOP on
\set email 'person@example.test'
BEGIN;
SELECT id FROM users WHERE email = :'email' FOR UPDATE;  -- no row: ROLLBACK
DELETE FROM authenticator_apps WHERE user_id = (SELECT id FROM users WHERE email = :'email');
DELETE FROM passkeys WHERE user_id = (SELECT id FROM users WHERE email = :'email');
DELETE FROM recovery_codes WHERE user_id = (SELECT id FROM users WHERE email = :'email');
DELETE FROM remembered_devices WHERE user_id = (SELECT id FROM users WHERE email = :'email');
DELETE FROM push_subscriptions WHERE user_id = (SELECT id FROM users WHERE email = :'email');
UPDATE ingest_tokens SET second_step_at = NULL WHERE user_id = (SELECT id FROM users WHERE email = :'email');
UPDATE magic_links SET used_at = now(), expires_at = 'epoch'
  WHERE email = :'email' AND purpose = 'handoff' AND used_at IS NULL;
UPDATE sessions SET revoked_at = now()
  WHERE user_id = (SELECT id FROM users WHERE email = :'email') AND revoked_at IS NULL;
COMMIT;
```

Nothing records or mails this by itself: note who asked, how it was checked and when, and tell the person that they are signed out everywhere, should set up a second step again at once, and should look over their share tokens and mail-in address (those can now only propose).

**A changed `SECOND_STEP_KEY`**: every stored app key becomes unreadable, and app codes stop working for everyone. Passkeys and recovery codes keep working, and no role or session changes. Changed by mistake: put the previous value back (Dokploy environment and redeploy; production `/opt/gobbit/.env` and **Reload production**); apps set up while the other key was in use then stop working, so those people sign in with a passkey or recovery code and add the app again. Changed on purpose (the key leaked) or lost: tell people beforehand; each signs in with a passkey or recovery code, removes the app and adds it again. Anyone with neither is reset as above.

## Edge cache (L1)

Public pages send `Cache-Control: public, max-age=300` to strangers (search and not-found pages 60 s) and `private, no-store` to members and on the report form. Cloudflare still caches no HTML until a rule makes it eligible. Add one by hand per environment, under Caching → Cache Rules of the app host's zone:

- **When** (custom expression, with the environment's own host):

  ```
  (http.host eq "<app host>" and starts_with(http.request.uri.path, "/p/") and not http.cookie contains "gobbit_session")
  ```

- **Then**: Eligible for cache. Edge TTL: use the `Cache-Control` header if present, bypass the cache if not. Browser TTL: respect the origin.

Leave out `/api`, and `/` and `/welcome`: Umami's landing numbers are checked against `landing.render`, which a cached page would not write.

Check it signed out, with a public deck's slug; the second answer says `HIT`, and the one with a session cookie does not:

```bash
url=https://<app host>/p/<slug>
curl -s -o /dev/null -D - "$url" | grep -i '^cf-cache-status'
curl -s -o /dev/null -D - "$url" | grep -i '^cf-cache-status'
curl -s -o /dev/null -D - -H 'Cookie: gobbit_session=x' "$url" | grep -i '^cf-cache-status'
```

An edited or taken-down page can be served from Cloudflare for up to 5 minutes. When that is too long, purge its URL under Caching → Configuration → Custom Purge.

## Custom deck domains (062)

Off until `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` are both set (Dokploy secrets; `CLOUDFLARE_API_URL` defaults to Cloudflare's). Behaviour and decisions: [docs/design/custom-domains.md](../docs/design/custom-domains.md). Steps:

1. **One Cloudflare for SaaS zone and one token per environment.** The token is scoped to that zone only ("SSL and Certificates: Edit") and never leaves the environment's secrets. No cache rule for `/api`; one for HTML must skip requests with a session cookie (§ Edge cache).
2. **Tunnel**: add a catch-all ingress rule as the last entry of the `cloudflared` configuration, to `web`, so a custom host reaches Traefik with its `Host`. The Compose file already has the matching low-priority Traefik router (`gobbit-domains`, no certificate resolver; the label is Traefik v3 syntax).
3. **Cookies**: no environment sits under another's `COOKIE_DOMAIN`.
4. **Assign** a hostname on `/admin/domains` (platform admin) and give the community the CNAME target shown. `domain-check-pending` runs every 10 minutes; the domain turns active when Cloudflare's hostname and certificate are both active. Check `curl -sI https://<host>/` answers 200 (a 421 means the tunnel rule or the row is missing).
5. **Check now**: the button, or `pnpm job:run domain-check-pending` / `domain-check-active` / `domain-sweep`.
6. **Restore** a failed domain only after confirming with the community, out of band, that they still control the DNS; members sign in again.
7. **Remove** on the same screen; the host then answers 421.

The CLI and other bearer sessions from the main domain cannot reach a deck whose domain is active; use the web import there.

## Landing analytics

Self-hosted [Umami](https://umami.is) (v3, PostgreSQL only, pinned in `docker-compose.yml`) counts landing-page visitors (D231–D233, ADR-062). The browser loads `/stats/script.js` and posts to `/stats/api/send` on the app origin; Caddy proxies only those two paths to `ANALYTICS_UPSTREAM`, by default the container of the Umami that several projects share (`services-umami-4viuzs-umami-1:3000`, its own Dokploy project, reached over `dokploy-network`; D341). That project owns Umami's image, database, secrets and dashboard hostname; this Compose only points at it. If the shared container is renamed, change the default in `docker-compose.yml`. Nothing carries the tag unless `ANALYTICS_SITE_ID` is set. Then the landing page, public pages and share previews carry it, and the SPA loads it for signed-in members; every payload is reduced to route patterns, screen names, the member id and four content events (033, ADR-066).

Setup (once):

1. Deploy with `ANALYTICS_SITE_ID` still empty (the API logs `analytics.config` `disabled`).
2. In the shared Umami's dashboard, add a website for the public host (e.g. `gobbit.niranhome.win`).
3. Set `ANALYTICS_SITE_ID` to the website's id in Dokploy and redeploy. `/welcome`, `/p/…`, `/s/…` and the app now send views (`analytics.config` lists `surfaces`); sign-in, error pages, the sitemap and robots never do.
4. In your own browsers run `localStorage.setItem('umami.disabled', '1')` on the app origin so you are not counted (smoke tests do the same).

Conversion for a period (D233): an Umami funnel `/` or `/welcome` → `/welcome/joined`. Umami undercounts (blockers, visitors and members who declined); the record of sign-ups is `waitlist_summary`, and the record of landing views is `landing.render` (D243):

| Check | Query | Alert when (default) |
| --- | --- | --- |
| Tag on/off | `jq -c 'select(.event=="analytics.config") \| [.outcome,.host]'` | `disabled` in production after rollout |
| Record of views | `jq -c 'select(.event=="landing.render" and .state=="default" and .via!="app")' \| wc -l` (per day) | — |
| Umami vs record | Umami's daily visitors for the website vs the count above | renders > 0 and Umami 0 for 24 hours while `enabled`; Umami < 20% of renders over 7 days |
| Collect endpoint | Caddy access log for `/stats/api/send` | 5xx > 5% over 1 hour |
| Consent mode | `jq -c 'select(.event=="analytics.config") \| .consent'` | anything but `opt_in` while `enabled` |
| Consent changes | `jq -c 'select(.event=="analytics.consent" and .outcome=="changed") \| [.from,.value,.source]'` | more than 5 changes to `declined` in 24 hours |
| App vs record | Umami's `card-created` events vs `item_events` creations by members who allowed it (query below) | Umami < 50% of that count over 7 days |

Analytics consent (035, D265, D281, ADR-068) is opt-in: nothing is sent until someone allows it. Members answer in the app (prompt or Settings → Privacy; one value per account, every change is an `analytics_consent_events` row); visitors answer in the banner on API pages, and that choice stays in their browser. Read the declined count before the cross-check:

```sql
SELECT coalesce(analytics_consent::text, 'unanswered') AS choice, count(*) FROM users GROUP BY 1;
-- who changed what, when (latest first)
SELECT user_id, from_value, to_value, source, created_at FROM analytics_consent_events ORDER BY created_at DESC LIMIT 50;
-- card creations by members who allowed analytics (last 7 days), for the cross-check
SELECT count(*) FROM item_events e JOIN users u ON u.id = e.actor_user_id
WHERE e.kind = 'created' AND e.created_at > now() - interval '7 days'
  AND u.analytics_consent = 'allowed';
```

## Monitoring (D342, ADR-074)

Docker's healthchecks restart a stuck container but tell nobody, and they die with the host. So each process also reports to a dead man's switch outside the host ([Healthchecks.io](https://healthchecks.io)). It rings when the pings stop: process, container, host, network or Dokploy down. A `/fail` ping, sent when the process is up but can't reach its database, rings it at once.

| Variable | Process | Pinged |
| --- | --- | --- |
| `HEALTHCHECK_API_URL` | `api` | every 60 s after `select 1` |
| `HEALTHCHECK_WORKER_URL` | `worker` | after each 30 s heartbeat (`select 1` + heartbeat file), at most once a minute |

Unset → no pings (local, CI, e2e). Each process logs `monitor.config` (`enabled`/`disabled`) at start, and `monitor.ping` `failed`/`recovered` when the monitor becomes unreachable or reachable again. A failed ping never affects the request or job path.

Setup (once):

1. In Healthchecks.io, create a project `gobbit` with two checks, `gobbit-api` and `gobbit-worker`: schedule *Simple*, period **1 minute**, grace **3 minutes**. A dead process alarms within about 4 minutes.
2. Under *Integrations*, add a channel that reaches you fast. Email is on by default; add a phone push channel too (the Healthchecks mobile-friendly options: Pushover, ntfy, Telegram or Signal). Enable it for both checks. "Up" (recovery) notifications are on by default; keep them.
3. Copy each check's ping URL (`https://hc-ping.com/<uuid>`) into the Dokploy environment as `HEALTHCHECK_API_URL` and `HEALTHCHECK_WORKER_URL`. The URL is the credential: anyone with it can ping, so treat it as a secret. Redeploy.
4. Both checks turn green within a minute. Then test the alarm: `docker stop apps-gobbit-jpcgbr-worker-1` → an alert within ~5 minutes; `docker start` it → a recovery notice. Repeat for the API once.

### Production monitoring (068, ADR-101)

On the production server a collector (Grafana Alloy, `gobbit-alloy-1`) sends app and server numbers, and filtered `warn` and `error` lines of `api` and `worker`, to Grafana Cloud. The alert rules are in [monitoring/alerts.yml](monitoring/alerts.yml). Healthchecks.io stays independent.

**Before the first deploy with this** (`api` and `worker` now log to the system journal, and do not start without it). On the server, as root: `docker run --rm --log-driver journald alpine true` succeeds and `/var/log/journal` exists (if not, `mkdir -p /var/log/journal`, and after the restart below `journalctl --flush`). `docker compose version` is 2.24.4 or newer (older cannot read the Compose file, and the deploy stops). Set `SystemMaxUse=1G` under `[Journal]` in `/etc/systemd/journald.conf`, then `systemctl restart systemd-journald`. `docker logs` keeps working.

**Setup (once):**

1. Create the Grafana Cloud account in an **EU region**, and an access policy token with `metrics:write` and `logs:write` only.
2. Add to `/opt/gobbit/.env`: `GRAFANA_METRICS_URL`, `GRAFANA_METRICS_USER`, `GRAFANA_LOGS_URL`, `GRAFANA_LOGS_USER` and `GRAFANA_CLOUD_TOKEN` (the on switch). Both URLs start with `https://`. The collector reads port 9464, so don't change `METRICS_PORT`.
3. Reinstall the deploy script (§ Production), then deploy. A collector that fails prints `warning: monitoring did not start` and does not fail the deploy.
4. Within 3 minutes numbers from `gobbit-api`, `gobbit-worker` and the server arrive; compare the disk number with `df /`. `journalctl CONTAINER_NAME=gobbit-api-1 -n 1` (and `gobbit-worker-1`) shows a line of the app. Then send a test line for each, as root; both show up in Grafana within a minute with their `service` and reference:

   ```bash
   for s in api worker; do
     printf 'CONTAINER_NAME=gobbit-%s-1\nMESSAGE={"level":"warn","component":"test","msg":"monitoring test","requestId":"test-%s"}\n' "$s" "$s" | logger --journald
   done
   ```

**Contact points and routing** (by hand, in Grafana): a phone contact point and an email one. `severity=page` goes to both, `severity=warn` to email; first message at once, repeat every 4 hours, recovery messages on.

**Outside check** (by hand): job name `gobbit-production` (the `SiteDown` rule matches it), `https://thegobbit.app/api/health`, every minute, from two places. If the plan has none, use a separate uptime service with its own phone message and remove `SiteDown`.

**Automatic push** (071): after a successful **Deploy production**, the `monitoring-push` job applies `alerts.yml` and the page from the deployed commit, so a rollback takes them back too. A merge alone changes nothing. A failed push fails the run but not the recorded deployment.

Turn it on (once): in Grafana create a service account for the pipeline (role **Editor**) with one token, then add the secrets `GRAFANA_URL` (`https://<stack>.grafana.net`) and `GRAFANA_PUSH_TOKEN` to the GitHub `Production` environment. With neither set the job prints a notice and skips; with only one it fails. Turn it off: delete both secrets.

The token can change dashboards and alert rules and, as Editor, also read the stored numbers and shortened log lines. Only runs of `main` can read the secret, so anyone who can merge to `main` can change what runs with it. It has no expiry or regular rotation for now.

**Pushing by hand** (for first setup, after two hours of numbers since the quota reading is hourly, and for limit tests), from a checkout on your own machine:

```bash
infra/monitoring/push.sh https://<stack>.grafana.net
```

Paste a Grafana service account token (Editor) that expires within a day. A second run changes nothing. Edits made in the browser to these rules or the page are lost on the next push, and so is a push by hand on the next production deploy. The script expects the metrics data source id `grafanacloud-prom`; if the plan lacks the rule import endpoint, load `alerts.yml` with `mimirtool`.

**Changing a limit**: edit `alerts.yml` (and `alerts.test.yml`), run `pnpm test:int`, merge. The next production deploy applies it; to apply it sooner, push by hand (until it is deployed, a deploy of an older commit puts the old limit back).

**Firing each alert once**:

1. Point the outside check at a path that answers 404: a phone message within 6 minutes. Restore it: a recovery message.
2. `docker stop gobbit-alloy-1` for 20 minutes: `MetricsMissing` on the phone after about 15. Start it again.
3. The rest: in a scratch copy of the `infra/monitoring` folder, change each remaining limit so that today's value is over it, and run the copy's `push.sh`. Tick off each message, then push the real one. Don't deploy production meanwhile: it would replace the test limits. Never commit the copy.

**Finding a full line** by the `requestId` or `jobId` shown in Grafana, on the server: `journalctl CONTAINER_NAME=gobbit-api-1 CONTAINER_NAME=gobbit-worker-1 | grep <reference>`. Docker splits a line over 16 KB (a large failed database write can be one) into pieces: such a line never reaches Grafana, though its failure is still counted and alerted. Look for it on the server by time.

**Turning off**: empty `GRAFANA_CLOUD_TOKEN` in `/opt/gobbit/.env` and `docker rm -f gobbit-alloy-1` (emptying the token alone leaves a running collector). Silence the rules in Grafana, or `MetricsMissing` rings.

**Replacing a leaked token**: create a new token on the access policy, revoke the old one, put the new one in `/opt/gobbit/.env` and run **Reload production**. A leaked push token: delete it in the pipeline's service account, create another, and update the `GRAFANA_PUSH_TOKEN` secret.

**What to do first**, by alert:

| Alert | Do first |
| --- | --- |
| `SiteDown` | Open the site. On the server `docker ps -a` and `docker logs gobbit-cloudflared-1`; if the site is fine, look at the outside check itself. |
| `ServerErrors` | `docker logs --since 15m gobbit-api-1`; if it began with a deploy, deploy the previous commit. |
| `RefusalsHigh` | Read the lines of the named event: one source (abuse) or many people (a limit too low, or something broken). For `rate_limit.refused` with reason `per_user`, count by `bucket` and `actorId`: `jq -c 'select(.event=="rate_limit.refused" and .reason=="per_user") \| [.bucket,.actorId]' \| sort \| uniq -c`; the limits are `ITEM_CREATE_PER_*` and `WRITE_PER_USER_PER_MINUTE`; `user_read` is the constant `READ_PER_USER_PER_MINUTE`. |
| `SecondStepUnreadable` | Was `SECOND_STEP_KEY` changed? See § Second step (072). |
| `SecondStepReset` | Check that the reset was asked for and meant; see § Second step (072). |
| `MailRefused` | Sign-in links are not going out. Check the usage page at Resend; wait for the reset or raise the plan. |
| `LimitNear` | See which resource (mail: Resend; `cloudinary_credits`: Cloudinary) and whether the growth is expected. |
| `LimitAlmostReached` | The same, today: raise the plan or stop what is using it. |
| `DiskFilling` | `df -h /`, `docker system df`, `journalctl --disk-usage`: find what grew. |
| `DiskAlmostFull` | Free space now: `docker image prune -af`, `journalctl --vacuum-size=500M`. Never prune volumes. |
| `MemoryHigh` | `docker stats --no-stream`; restart the container that grew. |
| `JobsWaiting` | `docker logs --since 15m gobbit-worker-1` for the named queue; restart the worker if it is stuck. |
| `RemindersStuck` | `docker logs --since 15m gobbit-worker-1`, then `docker restart gobbit-worker-1`. |
| `JobOverdue` | On the page's Jobs row, find the queue and its last success; then `docker logs --since 1h gobbit-worker-1`. If the worker is stuck, `docker restart gobbit-worker-1`; a daily or weekly job can be run now with `docker exec gobbit-worker-1 pnpm job:run <queue>`. |
| `JobFailing` | Find the named queue's error in `docker logs --since 1h gobbit-worker-1`; if it began with a deploy, deploy the previous commit. Once fixed, a scheduled job stays failed until its next good run: `docker exec gobbit-worker-1 pnpm job:run <queue>`. |
| `UsageReadingStale` | Look for `usage_poll.run` failures in the worker log: a vendor outage or a bad key. |
| `UsageReadingLost` | The same, and check mail and Cloudinary usage by hand until it reads again. |
| `MetricsMissing` | `docker ps -a`: are `api`, `worker` and `alloy` running? Then `docker logs gobbit-alloy-1` (a rejected token shows there). |

## Backups (Phase 0 step 7)

Nightly logical dump of the `gobbit` database to the S3-compatible store on the NAS, using the same Dokploy S3 destination the other services already back up to. The database lives on the shared Dokploy-managed Postgres (D67), so this uses Dokploy's built-in database backups.

1. In Dokploy, open the shared Postgres database service → **Backups** → add a schedule: database `gobbit`, destination = the NAS bucket, prefix `gobbit/`, daily at 03:00, keep 30. Every other database on that instance gets its own schedule with its own prefix, including `umami` (prefix `umami/`, weekly is enough: analytics only).
2. Run it once by hand and check the object appears on the NAS.
3. If the shared database moves to a cloud provider, use the provider's backups (or keep this schedule pointed at the new host) and update this section.

Card images live on Cloudinary and are not part of this backup.

### Restore (rehearse once, then quarterly)

Into a throwaway database on any machine with Docker:

```bash
# 1. fetch the latest dump from the NAS bucket (mc / aws s3 cp / the NAS UI)
# 2. start an empty pgvector Postgres
docker run -d --name gobbit-restore -e POSTGRES_USER=gobbit -e POSTGRES_PASSWORD=gobbit -e POSTGRES_DB=gobbit \
  -p 127.0.0.1:55432:5432 pgvector/pgvector:pg17
# 3a. plain SQL dump (.sql or .sql.gz)
gunzip -c <dump>.sql.gz | psql postgres://gobbit:gobbit@127.0.0.1:55432/gobbit
# 3b. custom-format dump (.dump)
pg_restore --no-owner -d postgres://gobbit:gobbit@127.0.0.1:55432/gobbit <dump>.dump
# 4. check: the latest migration and a row count
psql postgres://gobbit:gobbit@127.0.0.1:55432/gobbit -c "select status from health" -c "select count(*) from decks"
```

Demo for PLAN.md Phase 0 step 7: the restored database shows the health row (and, once there are any, the decks). Write the date and the time it took here:

- _not yet rehearsed_
