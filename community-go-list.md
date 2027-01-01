# Community go-list

Everything needed to launch the first communal deck: a public, Hebrew-first knowledge deck for a community living abroad, seeded from a curated Markdown file (plus media) through bulk import and reviewed card by card.

Status: draft, Nov 15. Read against `origin/main` at `dd8fe4f`; roles and registration re-read Nov 16 at `0fbc4a5`; Track I target decided Nov 16; monitoring (Track K) and early wins (Track L) added Nov 16; launch order by importance, alpha first, decided Nov 16 (see Order). This is a checklist that feeds `PLAN.md` and `/speckit-specify`; it takes no D numbers and decides nothing durable. Items marked **(verify)** were not confirmed in code.

## Build order

Every work item in this file, in the order it is built (from the Order section below; stage rows separate the stages). "Done" mirrors the tick in its track. Items split across stages (E2b, L4) have one row per part. Type: `spec` a spec-kit feature, `small fix` code without a spec, `setup` configuration or data in the running app, `infra` hosting, backups and monitoring work, `decision` a choice to settle, `content` writing or preparing cards and notices, `process` an operational step, `check` a verification or demo run, `docs` documentation only.

| Track | Item | Type | Description | Done |
|---|---|---|---|---|
| **Now, alongside everything** | | | | |
| B | B2 | decision | Agree the taxonomy: 10–15 categories, Hebrew names, Latin slugs, visibility | yes |
| B | B3 | decision | Decide how location is expressed (second category on a card) | yes |
| C | C1 | content | Authoring template for cards | no |
| C | C2 | content | Remove personal data from the content | no |
| C | C3 | content | Rights: link and summarise, own or cleared media only | no |
| C | C4 | content | Convert raw chat exports to the template, by hand | no |
| C | C5 | content | File layout: one Markdown file per category, media folders | no |
| C | C6 | decision | Decide which categories stay members-only | yes |
| H | H1 | decision | Settle the open decisions (incl. whether deck invites skip the waitlist) | yes |
| A | A7 | small fix | Bulk publish keeps going past a card it cannot publish | yes |
| L | L1 | setup | Cache public HTML at Cloudflare | no |
| L | L2 | small fix | Embedding sweep every 10 minutes | yes |
| L | L3 | small fix | Job polling per queue type | yes |
| L | L5 | small fix | Daily pruning of old sign-in links and sessions | yes |
| **Stage 3 — Alpha** | | | | |
| A | A1 | spec | Card-per-section Markdown import | yes |
| A | A2 | spec | Per-card fields in the import file | yes |
| A | A3 | spec | Several categories per card | yes |
| A | A5 | spec | Hebrew-safe category slugs | yes |
| A | A6 | spec | Strict category mode | yes |
| A | A8 | spec | Import cap | yes |
| A | A9 | spec | Bulk discard by import label | yes |
| A | A10 | spec | Dry-run lint output | yes |
| A | A4 | spec | Media from the CLI | yes |
| A | A11 | spec | Import docs | yes |
| B | B1 | setup | Create the communal deck | yes |
| B | B6 | spec | Location field on cards | no |
| B | B4 | setup | Roles: co-owner and curators as maintainers | no |
| B | B5 | setup | Embeddings key set in production | no |
| H | H2 | decision | Choose the owning user | yes |
| H | H3 | setup | Curators as maintainers | no |
| D | D1 | process | Rehearsal import on a throwaway deck | no |
| D | D2 | process | Lint every file with `--dry-run` | no |
| D | D3 | process | Import one file at a time | no |
| D | D4 | process | Review and publish per label | no |
| D | D5 | check | Spot-check search with 20 real questions | no |
| D | D7 | check | Alpha walkthrough on iPhone and Android | no |
| E | E2a | small fix | Right to left reads right (small fixes found in D7) | no |
| E | E4 | small fix | Show "last verified" on cards and public pages | yes |
| I | I1 | decision | Record the infrastructure target as an ADR | no |
| I | I2 | setup | Register the product domain | yes |
| I | I3 | check | Size the VM from production numbers | no |
| I | I4 | infra | VM and Dokploy remote server, staging host | yes |
| I | I5 | infra | Nightly backups with a rehearsed restore | yes |
| I | I6 | setup | Move analytics to Umami Cloud | no |
| I | I7 | setup | Host-bound settings for the new host | no |
| I | I8 | check | Check launch estimates against free tiers | no |
| I | I9 | infra | Cut-over to the VM | no |
| I | I10 | infra | Fallback deploy by hand | yes |
| K | K2 | infra | Collector (Alloy) and Postgres monitoring | no |
| K | K3 | infra | Dashboard and alerts | no |
| K | K4 | process | Weekly monitoring checklist | no |
| E | E8 | infra | Monitoring thresholds on decision events (via Track K) | no |
| K | K5 | docs | Monitoring docs and ADR | yes |
| H | H11 | spec | Model spend guard (050) | yes |
| H | H6 | spec | No email addresses in member data (051) | yes |
| H | H12 | spec | Invite by link (052) | yes |
| H | H8a | spec | First run for invited users (053) | yes |
| E | E5 | infra | Backups that restore (via I5) | yes |
| I | I13 | setup | Contact address on the product domain (Cloudflare Email Routing) | yes |
| E | E7a | content | Privacy notice and requests by contact | yes |
| E | E9 | process | Take-down path | yes |
| E | E3a | small fix | Feedback link in the app menu | no |
| H | H4 | process | Invite the testers; later the cohort by hand | no |
| **Stage 4 — Waitlist cohort** | | | | |
| I | I11 | infra | Decommission the home-lab deployment | dropped |
| I | I12 | docs | Infrastructure docs | no |
| E | E2b | spec | Hebrew chrome, part 1: the surfaces new people meet first (054) | yes |
| H | H7 | plan | One registration flow, invites ride along (055) | no |
| H | H8 | spec | Onboarding: invited people learn they are full users (057) | no |
| L | L4 | spec | Sign-in without magic links, part 1: Google | yes |
| K | K1 | spec | App metrics endpoint and usage poll (spec) | yes |
| **Stage 5 — Public** | | | | |
| E | E1 | check | Phase 8 demos 1–6 against production | no |
| E | E6 | check | Abuse controls on public routes | no |
| D | D6 | check | Check the public pages on a phone | no |
| E | E7b | tasks | Self-serve export and delete (060) | yes |
| E | E2b | spec | Hebrew chrome, part 2: the rest of the reader (061) | yes |
| J | J1 | spec | Custom domain: spec and plan (062) | yes |
| J | J2 | decision | Choose and register the community domain | yes |
| J | J3 | spec | Assign a domain to the deck (062) | no |
| J | J4 | spec | Strangers on the custom domain (062) | no |
| H | H10 | spec | Custom host and members: reaching the personal deck (062) | no |
| J | J5 | spec | Members on the custom domain (062) | no |
| J | J6 | spec | Links follow the deck (062) | no |
| J | J7 | spec | Install and offline on the custom domain (062) | no |
| J | J8 | spec | Removal and dangling DNS (062) | no |
| J | J9 | spec | White-label finish (062) | no |
| J | J10 | process | Launch order: share custom-domain links only | no |
| **After launch — improve and expand** | | | | |
| H | H5 | spec | Suggesting on communal decks (063) | no |
| E | E3b | spec | Report a problem, stored and routed | yes |
| L | L4 | spec | Sign-in without magic links, part 2: passwords | yes |
| F | — | spec | Staleness watcher and gap detection | no |
| F | — | spec | Like and useful | yes |
| F | — | spec | Saved: favorite, liked and useful cards across decks (067) | yes |
| F | — | spec | Copy a card into your own deck | no |
| H | H13 | spec | Finish your profile | no |
| H | H14 | spec | Back office for platform admin tools | no |
| H | H9 | decision | Crawler policy (deferred) | no |
| F | — | spec | Suggest a card without an invite (G12) | no |

## Tracking

This file is the launch tracker. Keep it current as work lands:

- **Starts**: when an item is specified or picked up, add `→ <spec or PR>` to the track's intro line or the item.
- **Done**: tick `[x]` an item only when its PR is merged and its Verify step has passed, and add the PR, e.g. `- [x] **A1. …** (049, #170)`, and set its row in the Build order table to `yes`.
- **Deviations**: when the built thing differs from the item (a different choice, a dropped part, a moved item), add a row to the log below and link the spec's `implementation-notes.md`. Edit the item text only to point at the row; keep the original wording.
- **Additions**: work the list did not foresee (a new gap, a new item, a finding that makes an item stale) gets a log row and, if it is work, a new item in the matching track with the next free number.

### Progress log

| Date | Item | Kind | What | Where |
|---|---|---|---|---|
| 2026-11-18 | A1–A6, A8–A11 | start | Track A specified as one feature, `049-import-v2`; A7 stays a separate small fix ahead of it. A5 and A8 open for `/speckit-clarify`. | [`specs/049-import-v2`](specs/049-import-v2/spec.md), #169 |
| 2026-11-18 | A1 | deviation | A note that uses `##` as a group heading now imports as one card, not one card per list item (the `##` trigger changes 021 behaviour); such notes use `#` for groups. | `049` spec, Edge Cases |
| 2026-11-18 | A2 | deviation | Reading to confirm in clarify: `cover` sets a cover on any card, `image` names the file of a media card (`type: media`). The parser recognises both everywhere; only the CLI acts on them. | `049` spec, FR-004, Assumptions |
| 2026-11-18 | H6 | addition | Stale: `046-user-profile` has merged (usernames, exact-match member lookup), so "an amendment to 046" no longer applies. Re-read H6 against main; likely its own small spec. | Stage 3 item 5 |
| 2026-11-19 | A7 | done | Bulk publish reports a card it cannot publish as skipped and continues; regression in `review.int.test.ts`. | #174 |
| 2026-11-19 | A5, A8 | decision | Planned for 049: a non-Latin category name gets an automatic `c-` + hash address, a typed address wins (D445); the import limit is an operator-tunable daily limit, default 500, no role exemption (D447). | [`049` research](specs/049-import-v2/research.md) |
| 2026-11-19 | H11 | start | Specified as `050-model-spend-guard`; best effort per share kind settled in the spec (FR-005). | [`specs/050-model-spend-guard`](specs/050-model-spend-guard/spec.md) |
| 2026-11-19 | H11 | deviation | Verify reads "no extraction call", not "no `llm_calls` row": the duplicate-check embedding is saved as the card's own embedding, which stays open under H11. | `050` spec, Assumptions |
| 2026-11-20 | H11 | plan | Planned for 050: `users.smart_share` column, a gate in the ingest handler, best effort through the existing `validateProposal`; D452–D458; the deploy needs the curators switched on by hand (Action required). | [`specs/050-model-spend-guard/plan.md`](specs/050-model-spend-guard/plan.md) |
| 2026-11-19 | H11 | deviation | Platform admins count as switched on in code instead of a migration setting it: the admin list is deployment config a migration cannot read. | `050` spec, FR-003 |
| 2026-11-20 | H11 | deviation | Implementing 050: a share that builds no best-effort card fails `best_effort_empty` (retryable `unknown`); the "saved as you sent it" line shows only when a card exists; Docker was unavailable, so the int and e2e tests are written but unrun and the T022 screenshots are outstanding. | [`specs/050-model-spend-guard/implementation-notes.md`](specs/050-model-spend-guard/implementation-notes.md) |
| 2026-11-21 | H6 | start | Specified as `051-member-email-privacy`. Settled in the spec: the typed address shows to the inviter only, while the invite is pending; lookup limits and events stay as 046 made them (D424); same-name members differ by avatar colour, username, role and date. Members with no name show as "Member". | [`specs/051-member-email-privacy`](specs/051-member-email-privacy/spec.md), #183 |
| 2026-11-21 | H6 | deviation | A new feature, not an amendment to `046`: 046 merged first, and merged specs are not edited (`specs/README.md`). Avatar initials no longer come from the address either (they did under D420). | `051` spec, Assumptions |
| 2026-11-21 | H6 | addition | The H6 note "Spec `046` as drafted has no username…" is stale: 046 shipped usernames and hid addresses for members who have one. Also added in 051: the username comes before "Member" as a shown name, and owners see who sent each pending invite. | `051` spec, Assumptions |
| 2026-11-21 | H6 | decision | Clarified: nothing goes on top of "Member" in 051. A gamified "finish your profile" call to action (multi-step, with a percentage: names and location, username, first card, shared deck, …) will nudge people to set a name; new item H13, `PLAN.md` Phase 16 item 6. | `051` spec, Clarifications |
| 2026-11-22 | H6 | plan | Planned: one name chain (profile name, else username, else "Member") changed at its two builders; initials from the same name; a flag on the membership records a typed-address invite, whose address shows only to the current inviter while pending; such a pending row shows no profile to anyone, so typing an address does not hand over its owner's profile; owners see "invited by". One migration, no env var, E2E tier full (D459–D465, ADR-084). | [`051` plan](specs/051-member-email-privacy/plan.md), #183 |
| 2026-11-21 | A4 | start | 049 PR 3 of 049, number pending: media from the CLI (`pnpm import:notes` uploads images and sends a media row or a cover). | [`specs/049-import-v2`](specs/049-import-v2/spec.md) |
| 2026-11-21 | A4 | deviation | A cover is allowed on text cards only: a link card cannot carry a cover. | [`049` implementation notes](specs/049-import-v2/implementation-notes.md) |
| 2026-11-21 | A4 | deviation | A failed upload skips only that row; the rest of the import continues. | [`049` implementation notes](specs/049-import-v2/implementation-notes.md) |
| 2026-11-22 | A1–A6, A8–A11 | done | 049 merged in four PRs: card-per-section and fields (#178, #179), strict categories and Hebrew-safe slugs (#179), dry run, daily cap and bulk discard (#182), media from the CLI and close-out (#184). All 78 tasks ticked; int suite green on main CI. The `@full` journey `import-sections` ran only locally (PR not labelled `e2e:full`). | [`specs/049-import-v2`](specs/049-import-v2/spec.md), [`049` implementation notes](specs/049-import-v2/implementation-notes.md) |
| 2026-11-22 | H11 | done | 050 merged; Verify integration test `ingest-spend-guard.int.test.ts` passes in main CI. Open in `tasks.md`: T022 screenshots, T019/T027 `@full` shares spec never run (PR not labelled `e2e:full`), T032 quickstart run, T033 converge and ponytail review. T002, T006, T011, T015 and T024 ticked 2026-11-23: their suites pass in main CI. Deploy needs curators switched on by hand (CHANGELOG, Action required). | #177, [`050` implementation notes](specs/050-model-spend-guard/implementation-notes.md) |
| 2026-11-23 | H6, G17 | deviation | Built per plan with three small deviations: `displayNameOf` unchanged (only the SQL builder changes; its callers already receive the SQL name); item `creator` name stays null for a nameless member (the avatar shows "Member"); no web change in `MembersSection`. Not ticked yet: tick H6 and G17 when the PR merges and Verify passes. `users.display_name` is now unread; dropping it is an open follow-up. | [`051` implementation notes](specs/051-member-email-privacy/implementation-notes.md), ADR-084 |
| 2026-11-23 | H6, G17 | done | 051 merged; Verify integration test `member-email-privacy.int.test.ts` and the `@full` `member-privacy.spec.ts` pass in PR CI. Correction to the row above: `MembersSection` did change (secondary line shows `@username · Invited by …`, T034). Pending invites sent before deploy lose their address for the inviter (CHANGELOG, no action required). Open follow-ups: drop `users.display_name`; H13 "Finish your profile". | #187, [`051` implementation notes](specs/051-member-email-privacy/implementation-notes.md) |
| 2026-11-23 | H12 | start | Specified as `052-invite-by-link`, its own feature (not folded into H7, which is stage 4). Added in the spec: a link registers at most one person, and none once it has stopped working; a waiting link stops working when its inviter is no longer an owner; joining through a link closes any earlier pending invite for that person. Open for `/speckit-clarify`: may a link grant the owner role (FR-002); a brand-new person still gets one sign-in mail until L4 (FR-012). | [`specs/052-invite-by-link`](specs/052-invite-by-link/spec.md) |
| 2026-11-24 | H12 | decision | Clarified: a link never grants the owner role (owners are invited by address or username); a brand-new person still gets one sign-in mail until L4, so the link saves the invite mail only. | [`052` spec](specs/052-invite-by-link/spec.md), Clarifications |
| 2026-11-24 | H12 | plan | Planned: one `deck_invite_links` table (token stored as is so a link can be shared again, never in a path), a no-JS preview at `/s/invite`, Join in one locked transaction; a brand-new person joins when they open the sign-in mail (spec refined), existing accounts tap Join. D466–D476, ADR-085. | [`052` plan](specs/052-invite-by-link/plan.md) |
| 2026-11-24 | H12 | start | Implementing 052 on branch `feat/052-invite-by-link`; in progress, not merged, Verify not run. Deviations so far are in the notes (e.g. `/join` catalogue entry; `problemSchema` gains optional `deck.slug`). Tick H12 when the PR merges and Verify passes. | [`052` implementation notes](specs/052-invite-by-link/implementation-notes.md) |
| 2026-11-25 | H14 | addition | Platform admin tools (the Settings "Platform → Waitlist" section, later `/admin/domains`) live inside the member app; move them to a dedicated back office. New item H14, `PLAN.md` Phase 18 stub. | `PLAN.md` Phase 18 |
| 2026-11-25 | H12 | done | 052 merged; Verify (the `@smoke` journey: an owner creates a link, a second user joins and lands on the deck, a second use is refused) passes in PR CI. | #190, [`052` implementation notes](specs/052-invite-by-link/implementation-notes.md) |
| 2026-11-25 | H8a | start | Specified as `053-invited-first-run`. Every invite path already lands on the deck; the gap is the welcome. Added in the spec: shown per accepted invite (existing users joining a new deck too), never to members from before release, deck creators or the personal deck; one overlay at a time (consent question, then welcome, then "How to browse"); categories entry point left out when none is visible. Open for `/speckit-clarify`: "once" across devices (assumed) or per device. | [`specs/053-invited-first-run`](specs/053-invited-first-run/spec.md) |
| 2026-11-27 | H8a | progress | 053 implemented in #196 (tick on merge). Deviations: Sheet closes by swipe on phones and a corner button on dialogs (D487), dialogs are 32rem (D489), friendlier role copy (D488). | [`specs/053-invited-first-run`](specs/053-invited-first-run/spec.md) |
| 2026-11-27 | E2b | start | Part 1 specified as `054-hebrew-chrome`. Added in the spec: the consent question and the invite and sign-in mails (a Hebrew way in with an English step fails); Hebrew dates on those surfaces; English decks unchanged. Open for `/speckit-clarify`: deck language as an owner setting (assumed) or inferred from the deck name; whether the landing page and waitlist mails join part 1 (assumed not, depends on how H7 lets the cohort in). | [`specs/054-hebrew-chrome`](specs/054-hebrew-chrome/spec.md) |
| 2026-11-28 | E2b | decision | Clarified 054: the deck language is an owner setting, English by default (never guessed from the name); the landing page, waitlist and pages with no deck stay English (no browser-language rule) until users push for a change. | [`054` spec](specs/054-hebrew-chrome/spec.md), Clarifications |
| 2026-11-28 | H8a | done | 053 merged; the welcome, its offline close and the second-device check pass in the `@smoke` invite journey and the `@full` welcome specs. | #196, [`053` implementation notes](specs/053-invited-first-run/implementation-notes.md) |
| 2026-11-29 | E2b | plan | Planned 054: a `decks.language` column (owners set it), typed per-surface copy with Hebrew checked by typecheck, the frame on each surface; a Hebrew "not found" only under a public deck and "too many requests" stays English (no private deck revealed); deck setting changes now log `deck.update`. | [`054` plan](specs/054-hebrew-chrome/plan.md) |
| 2026-11-29 | E2b | progress | 054 implementation in progress on branch `054-hebrew-chrome` (tick on merge). | [`specs/054-hebrew-chrome`](specs/054-hebrew-chrome/spec.md) |
| 2026-11-29 | H7 | start | Specified as `055-one-registration-flow`. Added in the spec: a person with a waiting invite who asks for a sign-in link registers through it instead of joining the waitlist; their other waiting deck invites wait for them, never accepted on their behalf; attaching a deck to a waitlist invite needs the admin to own that deck (never the owner role); the cohort size has an operator maximum. Open for `/speckit-clarify`: deck invites skip waitlist approval (assumed yes, as today); accounts created by invites before this feature are left alone (assumed). | [`specs/055-one-registration-flow`](specs/055-one-registration-flow/spec.md) |
| 2026-11-30 | H7 | decision | Clarified 055: deck invites skip waitlist approval (as today); invites to existing accounts now expire too, on their own TTL setting (pending ones count from the release); accounts created by invites before 055 are left alone and SC-001 covers only new invites; a sign-in link asked for from the sign-in form registers the account but accepts no invite and lands on the personal deck; any platform admin may attach any communal deck to a waitlist invite or cohort (personal and shared refused). | [`specs/055-one-registration-flow`](specs/055-one-registration-flow/spec.md) |
| 2026-11-30 | H7 | plan | Planned 055: only an invite to an address with no account gets its own row (`deck_invites`); invites to existing accounts stay pending memberships, now with an expiry (`MEMBER_INVITE_TTL_DAYS`, 30). Registering through any door turns the address's waiting invites into pending memberships in the same step; opening a deck-invite mail registers and joins at once. A waitlist invite registers on opening and its deck rides as a deck invite; "registered" is a timestamp, not a new status. Cohorts take the oldest confirmed entries under row locks, capped by `WAITLIST_COHORT_MAX` (30), mails after commit. New `link_invite` registration reason. Three PRs. | [`055` plan](specs/055-one-registration-flow/plan.md) |
| 2026-12-01 | H7 | tasks | Broke 055 into 68 tasks by user story, each tagged with its PR: PR 1 = no account before an invite mail is opened, existing-account invite expiry, cancel, the sign-in link through a waiting invite and the `link_invite` door (MVP, e2e smoke); PR 2 = waitlist invite with a deck, Registered; PR 3 = cohorts (both e2e full). | [`055` tasks](specs/055-one-registration-flow/tasks.md) |
| 2026-12-01 | H7 | analyze | Security review of 055 fixed in the artifacts: an invite works only while its inviter can still invite (D531, as 052 links), a waitlist ride-along deck is reader/editor for an address with no account and never an admin's (D532), conversion re-points an invite's links to its membership (D533), soft-deleted decks excluded, no address-derived initials, rate-limit and alert coverage. | [`055` research](specs/055-one-registration-flow/research.md) |
| 2026-12-02 | H8 | start | Specified as `057-full-user-onboarding`. A one-time, non-blocking note on the invited deck (in the deck's language) says the person has a deck of their own, with "Open my deck"; once per person on every device; only for people registered through an invite who have no card in their personal deck and own no deck; an empty personal deck now explains itself (add a card, start a deck to share). H10 answered as far as the note's link: it always leads to the main app, Track J keeps it so. Open for `/speckit-clarify`: the note from a later day (assumed) or right after the welcome; alpha accounts invited before release included (assumed); people whose registration opened the personal deck included (assumed). | [`specs/057-full-user-onboarding`](specs/057-full-user-onboarding/spec.md) |
| 2026-12-02 | H8 | decision | Clarified 057: the own-deck note shows from a later day, never on the welcome's day; accounts invited before release count; people whose sign-up opened their personal deck get it too once they accept an invite, so its copy is an inviting offer of what your own deck gives you, never a "you missed this" reminder. | [`057` spec](specs/057-full-user-onboarding/spec.md), Clarifications |
| 2026-12-02 | H8 | plan | Planned 057 (D534–D543): the server marks the deck detail when an invited person is due (no card in their own deck, owns no deck); the app shows the note once per visit, from a later local day and after the first-run sheets, as a strip above Browse or the card list that covers nothing; done is `users.own_deck_note_done_at` via `PUT /me/own-deck-note` with offline retry; the empty personal deck offers "Add a card" and "Start a deck to share" in place. E2E tier full. | [`057` plan](specs/057-full-user-onboarding/plan.md) |
| 2026-12-04 | L4 | start | Part 1 specified as `058-google-sign-in` (passwords stay part 2). Clarified 2026-12-04: mail sign-in stays for everyone; a different Google address never accepts an address invite; a Google-proven waitlist entry counts as confirmed; no unlink screen. | [`specs/058-google-sign-in`](specs/058-google-sign-in/spec.md) |
| 2026-12-04 | L4 | plan | Planned 058 (D544–D555, ADR-091): authorization-code flow with PKCE, `state` and `nonce` through two API routes; a single-use `google_sign_ins` row and a `google_identities(subject)` table; unknown addresses go through the existing `signInUser` (waiting invite is the door, nothing accepted, gate applied); no new dependency and no ID-token signature check (token comes from the token endpoint over TLS); `/config` flag shows the button; failures reuse `/auth/error`. E2E tier smoke (stand-in Google service in the e2e stack). **Needs the maintainer's approval first:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ISSUER_URL`. MCP's `/connect` does not exist yet, so the spec no longer names it. Env vars approved 2026-12-04. |  [`058` plan](specs/058-google-sign-in/plan.md) |
| 2026-12-04 | L4 | decision | Ponytail review of the 058 plan changed it: a stranger on a link invite is registered and joined in one locked step (as the mail does) so one single-use link admits one person, not "register, then tap Join"; identities are linked by address only to accounts with none, and soft-deleted users' identities are ignored; the Google call runs outside the DB transaction; no https check on the issuer (the e2e stack runs the production image over http). | [`058` plan](specs/058-google-sign-in/plan.md), spec FR-011 |
| 2026-12-05 | L4 | progress | 058 implemented, not merged (tick L4 part 1 on merge). Deviations: identity mismatch is a field on the `signed_in` event, not a level; `replayed` covers unknown, used and expired attempts; callback refusals record `failed` (`per_ip`, `off`), only start records `refused`; the waitlisted screen reuses the single "Try again" action; the issuer URL is passed to the claim check; the service worker denylist became an exported constant. | [`058` implementation notes](specs/058-google-sign-in/implementation-notes.md) |
| 2026-12-01 | E2b | progress | 054 merged (part 1, the way in; `e2e:full` green in PR CI). Not ticked in Build order: 054 `tasks.md` still has T063 (Hebrew-reader walkthrough), T064 (quickstart) and T065 (converge, curator review of the Hebrew copy) open. Part 2, the rest of the reader, is not started. | #199, [`054` tasks](specs/054-hebrew-chrome/tasks.md) |
| 2026-12-02 | H7 | progress | 055 PR 1 merged: invites to an address with no account register on open, existing-account invites expire, the sign-in link through a waiting invite, the `link_invite` door. Tick H7 when PR 3 (cohorts) merges and Verify passes. | #207, [`055` tasks](specs/055-one-registration-flow/tasks.md) |
| 2026-12-03 | H7 | progress | 055 PR 2 merged: a waitlist invite with a deck registers on open and its deck rides as a deck invite; the waitlist shows Registered. PR 3 (cohorts, `WAITLIST_COHORT_MAX`) is still to build; open convergence task T073 (missing T045 screenshots). | #212, [`055` tasks](specs/055-one-registration-flow/tasks.md) |
| 2026-12-04 | — | addition | `056-survey-cards` (survey card type: backend, web, visitors, ingestion) merged in four PRs. It is not a go-list item: nothing here depends on it. | #206, #208, #213, [`056`](specs/056-survey-cards/spec.md) |
| 2026-12-05 | H8 | progress | 057 merged (#216; `e2e` job green, `@full` own-deck-note journey not run in CI: PR not labelled `e2e:full`). Not ticked: the `@full` journey, the owner's check of the "Your cards" label (T019) and the live offline run of quickstart step 6 are outstanding. Tick H8 once they pass. | #216, [`057` implementation notes](specs/057-full-user-onboarding/implementation-notes.md) |
| 2026-12-04 | H8 | progress | 057 implemented on branch `feat/057-full-user-onboarding` (tick on merge). Deviations: the region label "Your cards" was written during implementation, the contract had none (owner to confirm); the strip uses the existing banner tokens; e2e does not enter Browse, so the Browse placement is covered by screenshots and a unit test only. | [`057` implementation notes](specs/057-full-user-onboarding/implementation-notes.md) |
| 2026-12-05 | K1 | start | Specified and planned as `059-app-metrics` (D561–D569, ADR-092 proposed). Six optional env vars approved by the maintainer. Deviation: no mail record existed, so a small `mail_sends` table (kind, outcome, time; no address) is added so the mail day and month counts survive restarts; the anonymous query budget is read in the api process, not by the worker poll; public page views are included only if a counter already exists. | [`059` plan](specs/059-app-metrics/plan.md) |
| 2026-12-07 | K1 | progress | 059 implemented on branch `worktree-spec-059-app-metrics` (tick on merge, after `pnpm post-deploy-check` passes). Deviations: the anonymous query budget is DB-backed, so its gauge is a per-process count; `safe-fetch` gained request headers for the vendor calls; the usage-poll relies on the queue's singleton policy. Detail in [`docs/design/metrics.md`](docs/design/metrics.md). | [`059`](specs/059-app-metrics/spec.md) |
| 2026-12-09 | E7b | progress | 060 implemented on branch `worktree-060-export-and-delete` (tick on merge, and PLAN 11.4's demo only after it runs on the deployed instance). Deviations: export has no `smartShare` (050 guard); a personal deck's hand-over answers 409; the closing mail is sent inside the close transaction and a failed send answers 503; undo restores a solo deck under a fresh slug when its slug was taken; migration is `0040`; no env vars. The Hebrew copy of the Ownership section needs a native read. | [`060` privacy design](docs/design/privacy.md) |
| 2026-12-06 | E7b | start | Specified as `060-export-and-delete`: export from Settings as one machine-readable file of the person's own records (no other member's data, no credentials); delete closes the account at once, removes the personal deck, keeps cards in shared decks under the "Member" placeholder (PLAN's "deleted user"), erases identifying data rather than only marking the user, and every kind of personal record is classified (export, erase, keep unlinked) with a test that fails on an unclassified one. Open for `/speckit-clarify`: owned shared or communal decks with other members (FR-007, no transfer exists) and whether erasure waits for an undo window (FR-010). | [`specs/060-export-and-delete`](specs/060-export-and-delete/spec.md) |
| 2026-12-06 | E7b | decision | Clarified 060 FR-007: deck hand-over added as its own dangerous action (owner hands a shared or communal deck to an accepted member, stays co-owner). On account deletion a co-owner takes each owned deck (longest-standing by default, the person may choose); with no co-owner the deck waits for an owner and platform admins assign one of its members. FR-010 (undo window) still open. | [`060` spec](specs/060-export-and-delete/spec.md), Clarifications |
| 2026-12-06 | E7b | decision | Clarified 060 FR-010: account deletion closes at once and erases after an undo window (operator-tunable, 7 days by default); the closing mail carries an undo link that reopens the account (no sessions, tokens or push come back; handed-over decks stay handed over); the address cannot register again until erasure. Spec ready for `/speckit-plan`. | [`060` spec](specs/060-export-and-delete/spec.md), Clarifications |
| 2026-12-06 | E7b | plan | Planned 060 (D570–D584, ADR-093 pending): close sets `users.deleted_at` and erasure deletes the account row after the window (FKs cascade or unlink); hand-over moves `decks.owner_account_id`; a deck with no co-owner waits with no owner until an admin assigns one (`/admin/decks`); export is one synchronous allow-list JSON; a per-table personal-data registry with a failing test. Needs approval: `ACCOUNT_UNDO_DAYS`, `EXPORT_RATE_PER_HOUR`. Open: access after undo to handed-over decks, proposals during the window. | [`060` plan](specs/060-export-and-delete/plan.md) |
| 2026-12-06 | E7b | tasks | Tasks for 060 (T000–T063): Foundational holds the migration, DTOs, a waiting-safe owner audit and the shared hand-over service; then export (MVP), close/undo/erase, owned decks and the admin screen, owner hand-over, close-out. Limits settled as code constants (`ACCOUNT_UNDO_DAYS` = 7, `EXPORT_PER_HOUR` = 2). Still open in T000: access after undo (and to waiting decks), proposals during the window, solo public deck during the window, and the export contract gaining event mutes and invite links (FR-002). | [`060` tasks](specs/060-export-and-delete/tasks.md) |
| 2026-12-07 | E2b | start | Part 2 specified as `061-hebrew-reader`: every signed-in screen, sheet and notice (reading, search and Ask, Settings, the editor, shares, review, import, links, log, deck settings) and reminder and event notifications in Hebrew, right to left, with Hebrew dates. Added beyond the go-list line: the editor, deck settings labels and notifications (054 excluded them). Platform admin, landing, waitlist, the plain sign-in and the installed app name stay English. Open for `/speckit-clarify`: the language rule — a per-person reader language kept with the person on every device, set in Settings (assumed), which amends 054's "the deck decides" rule for signed-in surfaces only (the way in and public pages keep it); and the default before a person chooses — English, Hebrew for someone who joins a Hebrew deck by invite, existing members keep English (assumed). | [`specs/061-hebrew-reader`](specs/061-hebrew-reader/spec.md) |
| 2026-12-07 | E7b | decision | Settled 060 T000: after undo the person is back as co-owner of decks handed over or waiting at close (a hidden `owner` membership kept only during the 7-day window); proposals stay until erasure; any accepted member can be named heir (a co-owner must inherit when there is one), and closing with a deck that waits or goes offline needs an explicit "I understand" (new FR-023, refused without it); a deck with no other member goes offline at close and is removed at erasure; the export leaves out invite links. Ready for `/speckit-analyze`. | [`060` tasks](specs/060-export-and-delete/tasks.md), T000 |
| 2026-12-08 | E2b | decision | Clarified `061-hebrew-reader`: a per-person reader language, set in Settings and the same on every device (amends 054's deck rule for signed-in surfaces; the way in and public pages keep it); default English, Hebrew for someone who joins a Hebrew deck by invite, existing members keep English; scope narrowed to the reading screens and Settings. The editor and sharing, reminder and event notifications, and the curator and owner tools are deferred to a later spec. | [`specs/061-hebrew-reader`](specs/061-hebrew-reader/spec.md) |
| 2026-12-09 | E2b | decision | Planned `061-hebrew-reader` (D585–D596, ADR-094): `users.reader_language` (null = English), `PUT /me/reader-language`, Hebrew adopted at the five invite doors with a decision event; one frame per screen from the route (reader screens follow the person, the rest stay English); a device copy for an offline first render; Browse follows the direction. Shipped as five copy PRs pinned to English, then one switch PR. E2E tier: full. No env vars. | [`specs/061-hebrew-reader`](specs/061-hebrew-reader/plan.md) |
| 2026-12-10 | J1 | start | Specified as `062-custom-deck-domains`: one spec for Track J, J3–J8 as its stories (demos 1–6) and J9 as white-label requirements; H10 answered by 057 FR-011 (account actions and "Open my deck" lead to the main domain, signed in separately, no single sign-on). Added beyond PLAN Phase 12 for features built since: no Google on a custom domain (058 FR-017), the registration gate and deck language there (054, 055), invite links follow the domain (052), a hand-over or waiting deck keeps its domain while an offline, deleted or erased deck stops answering (060); push, the share target and send-in tokens stay with the main app. Open for `/speckit-clarify`: the exact set a custom-domain session may do beyond reading, deck admin included (FR-010); whether a shared non-public deck may have a domain (assumed yes); whether a failed domain ends its sessions (assumed yes, FR-005). Notifications keep main-domain links; waitlist mails stay on the main domain. Hosting (Cloudflare for SaaS against the Track I target, its free allowance) left to the plan to verify. | [`specs/062-custom-deck-domains`](specs/062-custom-deck-domains/spec.md) |
| 2026-12-10 | J1 | decision | Clarified `062-custom-deck-domains` (4 questions). A custom domain is a white-labelled Gobbit narrowed to one deck: every deck-level action works there (deck admin included) and only account-wide actions go to the main domain. The custom domain gets the full experience (notifications link there, push for that deck), and while it is active nothing works for the deck on the main domain except platform admin work and account-wide features (export, deletion, send-in tokens still sending into it); this amends PLAN Phase 12's "main-domain `/d/<slug>` keeps working". Sign-in carries over one way (main domain → custom domain, single-use hand-off to a deck-only session); one account across domains. Supersedes the start row's "no single sign-on", "push and share target stay with the main app" and "notifications keep main-domain links". | [`specs/062-custom-deck-domains`](specs/062-custom-deck-domains/spec.md) |
| 2026-12-10 | J1 | plan | Planned `062-custom-deck-domains` (D597–D613, ADR-095 pending): Cloudflare for SaaS custom hostnames (free plan includes 100; Cloudflare's status is authoritative, checked every 10 min while pending, daily once active); the host is resolved once per request (main, active deck, 503 not connected, 421 misdirected); `domain_id` on sessions, magic links and push subscriptions binds them to a host; every route classified, with the scope check in `authorize()`; the hand-off is a 60 s `handoff` magic link; one SPA with a router rewrite; Caddy `forward_auth` + Traefik catch-all. New dependency `tldts`. Needs approval: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_URL` (all optional, feature off without them). Open: tunnel routing of custom hostnames, bearer/CLI access to a deck on a domain, `POST /members/lookup` and `GET /me` on a deck host, limits as constants. Four PRs. | [`062` plan](specs/062-custom-deck-domains/plan.md) |
| 2026-12-10 | F | addition | New Track F item "Copy a card into your own deck" (after launch; may ship with its deck setting earlier, on by default). Settled before the spec: personal decks you own as the only target, a deck setting plus a per-card override by anyone who can edit, reminders and surveys never copied, the copier lands on the copy, no duplicate guard and no limit. Open: notifications on an event copy. | Track F |
| 2026-12-12 | J1 | decision | Settled 062 plan items: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_URL` approved (optional, feature off without them); CLI/bearer access to a deck on a domain accepted as a known limit; `POST /members/lookup` allowed on a deck host; hand-off TTL and check cadence stay code constants; ADR-095. Open: tunnel routing spike (Host must survive the tunnel), `GET /me` without `location` on a deck host. | [`062` plan](specs/062-custom-deck-domains/plan.md), Settle before starting |
| 2026-12-12 | J1 | decision | 062 tunnel spike passed: a custom hostname (HTTP validation, active within minutes) reached an echo container through the SaaS fallback origin and a locally managed tunnel with a catch-all ingress rule, with the original `Host` intact. Production's `cloudflared` needs that catch-all to `web` as its last rule (dashboard-managed tunnels 404 unlisted hosts), folded into I4. `GET /me` on a deck host omits `location` (settled). Plan unblocked for `/speckit-tasks`. | [`062` research](specs/062-custom-deck-domains/research.md), Tunnel spike |
| 2026-12-12 | J1 | decision | 062 security review applied (D597–D616): host normalisation fails closed and runs before CORS/CSRF; every non-deck route classed, scoped-ok ones narrowed to the deck (other deck → 404), webhooks/Google/MCP main-only; `__Host-` session cookie and exact-origin CSRF per host; a failed or removed domain also ends its unconsumed sign-in links and recent invite links; checks never restore a failed domain, only an admin does (`POST /admin/domains/{id}/restore`); environments fully isolated (one zone and token each, the sweep touches only recorded ids, FR-025); active domains checked hourly (was daily); deck-host surface review table in the plan. Residual risks accepted in ADR-095: DNS repoint window, browser storage, deck-host existence, login CSRF. No new env vars. | [`062` plan](specs/062-custom-deck-domains/plan.md), Deck-host surface review |
| 2026-12-13 | H5 | start | Specified as `063-communal-suggestions`: an owner-only "members can suggest" setting on communal decks, off by default; readers then suggest through a short "Suggest a card" form (link, text, photos, as the paste box), the paste box and the share target, always as proposals reviewed like any other; a per-person, per-deck daily limit below the share caps; the suggester sees their own suggestions and states; smart share (H11) decides model use; switching off stops new suggestions and keeps waiting ones. Added beyond the go-list line: the suggester's path in the reader language (061). Open for `/speckit-clarify` (assumed): send-in tokens (iPhone Shortcut, email-in) stay out for suggesters; the suggester's path follows the reader language although 061 left sharing English; the suggester's name shows on a published suggestion. No outcome notifications, no edit or withdraw of a waiting suggestion. | [`specs/063-communal-suggestions`](specs/063-communal-suggestions/spec.md) |
| 2026-12-14 | H5 | decision | Clarified `063-communal-suggestions`: send-in tokens (iPhone Shortcut, email-in) stay out for suggesters; the whole suggester path (suggest form, share and paste when suggesting, confirmation, "Your suggestions") follows the reader language, Hebrew included (narrows 061 FR-010 for that path); a published suggestion shows the suggester as creator to members, never on public pages, and the form says so; publishing gives the suggester one in-app notice in Notifications, a dropped suggestion none, and no push or mail about suggestions until people ask for it. | [`specs/063-communal-suggestions`](specs/063-communal-suggestions/spec.md) |
| 2026-12-16 | J3–J9, H10 | start | Building `062-custom-deck-domains` in four PRs, none merged: #240 (PR 1: assign, check, restore; J3), #243 (PR 2: host core, strangers, members, removal; J4, J5, J8, H10), #244 (PR 3: links follow the deck; J6) and PR 4 (install and offline, white-label, docs; J7, J9; open). Nothing is ticked: items tick on merge once their demo has run on the deployed instance. | [`062` tasks](specs/062-custom-deck-domains/tasks.md) |
| 2026-12-16 | J6 | deviation | #244 is partial (T072, T076): reminder mail links still use the main origin, because the reminder delivery context carries no deck id; `APP_URL` also stays for admin and account-reopen mails, the DTO origin, the invite preview page, the static OG image, waitlist and auth mails. Invites to a deck with an active domain from the main host answer 404 by design (FR-015). | [`062` notes](specs/062-custom-deck-domains/implementation-notes.md), T076 |
| 2026-12-16 | J4, J5 | deviation | Local e2e hosts differ from the plan (`recipes.localhost` cannot be assigned: no public suffix): main host `gobbit-e2e.localhost`, deck hosts `r<hex>.recipes.localhost`. A scoped session may use `PATCH`/`DELETE /decks/{id}` and `PUT /decks/{id}/owner` (the plan lists no exception); a typed account URL on a deck host shows "Page not found" instead of the main-site screen. | [`062` notes](specs/062-custom-deck-domains/implementation-notes.md), PR 2 |
| 2026-12-16 | J9 | deviation | The privacy notice and take-down links in the deck-host footer both point at `<main>/welcome` (`MAIN_SITE_PATH`) until E7a and E9 give them real pages; error and not-found pages on a deck host carry no footer. | [`062` notes](specs/062-custom-deck-domains/implementation-notes.md), PR 4 notes |
| 2026-12-16 | J7 | addition | The service worker learns it is on a deck host from `host` in `/api/config` (kept in the `gobbit-host` cache for offline starts); on a deck host navigations are network-first and the precached `/index.html` is the only offline shell. `main.tsx` still awaits one `/api/config` fetch before first render. | [`062` notes](specs/062-custom-deck-domains/implementation-notes.md), T084 |
| 2026-12-16 | J3–J9 | addition | New dependency `tldts` (public-suffix check of domains); `authorize()` takes `{ notASession: true }` for `ing_` tokens and email-in; the web image `HEALTHCHECK` path `/version.json` skips `forward_auth`. ADR-095, D597–D616. | [`062` notes](specs/062-custom-deck-domains/implementation-notes.md), `docs/design/custom-domains.md` |
| 2026-12-21 | E3b | start | Specified as `064-report-a-problem` (after 063). Members report on shared and communal decks, visitors on public pages; reports go to owners and maintainers in the review area; notice on Fixed only. Overlap: the card's report action covers what E3a's card link was for; E3a stays its own alpha item. | [`specs/064-report-a-problem`](specs/064-report-a-problem/spec.md) |
| 2026-12-22 | E3b | progress | `064-report-a-problem` implemented on its branch; not merged, so E3b stays unticked. Per D645, E3a's mail link, when built, is not added to cards that have the report action. | [`064` notes](specs/064-report-a-problem/implementation-notes.md), `docs/design/card-lifecycle.md` |
| 2026-12-22 | E3b | deviation | Built before 063 merged (063 renumbers its migration); a cross-site post of the visitor form is refused rather than counted; the Hebrew copy has not had a native review. | [`064` notes](specs/064-report-a-problem/implementation-notes.md), `docs/design/card-lifecycle.md` |
| 2026-12-22 | L4 | start | Part 2, passwords, specified in `065-password-sign-in` (part 1, Google, is 058). The mail link stays for everyone. H12's "no mail at all" holds for Google only: a new person who chooses a password gets one mail that proves the address | [spec](specs/065-password-sign-in/spec.md) |
| 2026-12-23 | L4 | progress | `065-password-sign-in` implemented on its branch (draft PR #264); not merged, so L4 stays unticked. One PR for all phases, not three | [`065` notes](specs/065-password-sign-in/implementation-notes.md), `docs/design/auth.md` |
| 2026-12-23 | L4 | deviation | Migration is `0043`. A successful password form clears unsaved editor drafts and unsubscribes the device from push. Retired links get an expiry at the epoch, not at the time of the reset | [`065` notes](specs/065-password-sign-in/implementation-notes.md) |
| 2026-12-23 | L4 | addition | A NUL in the sign-in identifier is refused with 400; the data export says when the password was set and changed; E7a's privacy notice must name the stored protected form | [`065` notes](specs/065-password-sign-in/implementation-notes.md), `docs/design/privacy.md` |
| 2026-12-23 | F | start | Like and useful specified in `066-like-and-useful`: members only, shared and communal decks, totals without names. G12 moved to the end of the build order (not needed for the first release). | [spec](specs/066-like-and-useful/spec.md) |
| 2026-12-24 | I4 | deviation | Production runs plain Docker Compose with deploys from GitHub Actions over SSH; the Dokploy instance stays as staging instead of being decommissioned (changes I4, I10 and I11). Not deployed yet, so nothing is ticked | ADR-099, `infra/README.md` § Production |
| 2026-12-24 | F | progress | `066-like-and-useful` implemented, in draft PR [#269](https://github.com/Gobbit-App/service/pull/269); not merged, so it stays unticked (Phase 14.1). | [`066` notes](specs/066-like-and-useful/implementation-notes.md), `docs/design/card-lifecycle.md` |
| 2026-12-24 | F | deviation | Hebrew decks show "Like" and "Useful" in English until the reader-wide Hebrew switch (D595). | [`066` notes](specs/066-like-and-useful/implementation-notes.md) |
| 2026-12-25 | I2 | done | The product domain is on Cloudflare and serves production through the tunnel. | `infra/README.md` § Production |
| 2026-12-25 | I4 | progress | Production is live on its own VM: Postgres, `cloudflared`, API, worker and web are healthy, only SSH is open, and `pnpm post-deploy-check` passes against the product domain. That check stands in for "e2e smoke against staging", since e2e runs on its own stack (047). Not ticked: the tunnel's catch-all rule for custom domains (log, 2026-12-12) is not confirmed. | #267, ADR-099 |
| 2026-12-25 | I10 | deviation | Every production deploy already runs over SSH without Dokploy, started by hand from GitHub Actions; the first one passed `pnpm post-deploy-check`. A deploy without GitHub Actions has not been tried. | #267, ADR-099 |
| 2026-12-25 | I11 | deviation | Dropped: the home-lab deployment stays as staging and gets every merge. | ADR-099 |
| 2026-12-25 | I1, I7, I9, B5 | progress | Not ticked. I1: ADR-099 does not name the provider or its prices. I7: the app URLs are set and Cloudinary has a root folder per environment (#271); Resend, email-in, the Shortcut and analytics are open. I9: production started with an empty database, so nothing was moved and there are no redirects from the old host. B5: the key is set and semantic search is on; no card has been embedded there yet. | #267, #271 |
| 2026-12-25 | K1 | done | 059 merged; `pnpm post-deploy-check` passes on production, including that metrics are not public. | #222 |
| 2026-12-25 | L4 | done | Both parts merged. Google stays off in production until E7a names it and the OAuth client exists (058 T061); the password-manager run on a phone is open (065 T036). | #220, #264 |
| 2026-12-25 | E7b | done | 060 merged, all tasks done. The Phase 11.4 demo on the deployed instance is still to run. | #225 |
| 2026-12-25 | E3b | done | 064 merged, all tasks done. The Hebrew copy has not had a native review. | #260 |
| 2026-12-25 | F | done | Like and useful (066) merged, all tasks done. | #269 |
| 2026-12-25 | J1, J2 | done | J1: spec and plan merged, routing checked by the tunnel spike, 100 custom hostnames on the free plan. J2: the community domain is registered; the deck goes on `www` and the apex forwards to it. | #228 |
| 2026-12-25 | J3–J9, H10 | progress | 062 merged in four PRs. Not ticked: the demos have not run on a deployed instance, and reminder mail links still use the main origin (T072, T076). | #240, #243, #244, #247 |
| 2026-12-25 | E2b | progress | 061 (part 2): the reader frame, app shell, and browse, cards and lists are merged; 48 tasks are open. 054 (part 1) still waits for T063–T065. | #229, #230, #234 |
| 2026-12-25 | H7, H8 | progress | Unchanged since 2026-12-05: H7 needs 055 PR 3 (cohorts), H8 needs its `@full` journey, the label check and the live offline run. | #212, #216 |
| 2026-12-25 | F | addition | Saved specified in `067-saved-cards`: one page across decks over the existing favorites and the reactions of 066, fixed labels, no custom labels yet. Replaces the undesigned "favorites across all your decks" note | [spec](specs/067-saved-cards/spec.md) |
| 2026-12-26 | F | progress | 067 Saved implemented on `067-saved-cards-impl`; not merged. | [`specs/067-saved-cards`](specs/067-saved-cards/spec.md) |
| 2026-12-26 | F | done | Saved (067) merged, all tasks done; deployed to production the same day. | #285 |
| 2026-12-26 | I5, E5 | progress | Databasus in the home lab dumps the production database through an SSH user that can reach only Postgres; the first backup succeeded. The restore worked too, into an empty Postgres 17.12 with matching row counts (a first try on 17.11 refused the 17.12 dump). Not ticked: retention, the second copy and the failure alert are not confirmed, and the restore was not onto a scratch VM. | #283, `infra/README.md` § Production |
| 2026-12-26 | I5 | deviation | The backup runs from the home lab, not on the VM. Before the deck is public the schedule has to move off it. | #283, `infra/README.md` § Production |
| 2026-12-26 | I7 | progress | Mail works: Resend sends from the product domain and a magic-link sign-in succeeded. Open: Healthchecks checks for production, push keys (`VAPID_*`), email-in, the Shortcut, analytics (I6), and a copy of the server's env file kept elsewhere. | `infra/README.md` § Production |
| 2026-12-26 | K2, K3 | start | Specified as `068-production-monitoring`; the maintainer approved its five optional settings, so it is ready to implement once #284 merges. | #284 |
| 2026-12-26 | I13 | addition | New item: a contact address on the product domain through Cloudflare Email Routing, before E7a. | Track I |
| 2026-12-26 | I13 | done | Email Routing is on and the maintainer's test passed; Resend's records on the `send` subdomain are unchanged. | Track I |
| 2026-12-26 | I7 | progress | Push is on in production, both processes have a Healthchecks check, a copy of the server's env file is kept elsewhere, and Cloudflare now respects the origin's cache headers (`/sw.js` is `no-cache` again). Still open: email-in, the Shortcut, analytics (I6). | `infra/README.md` |
| 2026-12-26 | E9 | start | Take-down contact chosen: `takedown@thegobbit.app`. Open: the address in Cloudflare Email Routing with a test mail, and the same-day process note. | Track E |
| 2026-12-26 | E7a | start | Privacy notice being written, with `admin@thegobbit.app` as the contact. | Track E |
| 2026-12-26 | E7a | progress | The notice is written at `/privacy`, linked from the landing page, About, sign-in and the public pages. Open: the maintainer's read of the wording, and the merge. | #288 |
| 2026-12-26 | E9 | progress | The take-down contact is in the notice and on every public page, and the same-day steps are in the runbook. The address is routed in Cloudflare Email Routing. Open: the merge. | #288, `infra/README.md` |
| 2026-12-26 | K2, K3 | progress | The 068 spec is merged; implementation has not started. | #284 |
| 2026-12-26 | I5, E5 | progress | Retention confirmed by the maintainer: 30 days, stored off the server; the privacy notice says so. Still open: the second copy, the failure alert, a restore onto a scratch VM, and moving the schedule off the home lab. | #288 |
| 2026-12-26 | E4 | start | Specified as `069-last-checked`. Deviation: a separate "last checked" date with "Still correct", an import month and a "Cards to check" list, instead of showing the publish date (`verifiedAt`) to readers. | [`specs/069-last-checked`](specs/069-last-checked/spec.md) |
| 2026-12-26 | L5 | addition | New item: old sign-in links and ended sessions are deleted daily. The waitlist summary now reads `joined` from `registered_at`; since 055 it could not count anyone invited later. Tick on merge. | #295 |
| 2026-12-26 | L2, L3 | progress | Implemented; not merged. The embedding sweep runs every 10 minutes with a batch of 500; the 15 scheduled queues poll every 30 s. Correction: the list said 12 queues and 6 polls a second; the code has 18 queues and about 10.5. | #294 |
| 2026-12-26 | J6 | progress | Card links in reminder mails now follow the deck's active domain (closes the gap logged on 2026-12-16); the settings link stays on the main domain. T072 and T076 stay open for missing test cases. Open: the merge, and the J6 demo on a deployed instance. | #293 |
| 2026-12-26 | K2, K3, K5, E8 | progress | 068 implemented on `068-production-monitoring-impl`; not merged, not set up, nothing verified on the server, so none is ticked. After the merge, by hand: the journald check before the next production deploy, the Grafana Cloud setup, and firing each alert (068 T021, T022). | [`068`](specs/068-production-monitoring/spec.md), ADR-101 |
| 2026-12-26 | K2, K3, E8 | deviation | Logs are shipped from the app only, filtered to warnings, errors and a fixed set of fields; database, web server and tunnel logs stay on the server. Left for later: Postgres monitoring and `pg_stat_statements` (K2), web analytics and edge numbers, model spend, response times, restart loops, the monitoring service's own usage, forecasts, 90-day growth, warnings against the usual rate (K3, E8 refusals use a fixed limit), the backup warning (ships with I5) and the weekly checklist (K4). | [`068` readiness](specs/068-production-monitoring/READY.md), [notes](specs/068-production-monitoring/implementation-notes.md) |
| 2026-12-27 | L2, L3 | done | Merged. | #294 |
| 2026-12-26 | E4 | progress | 069 Last checked implemented on `069-last-checked-impl`; not merged. | #297, [`069` notes](specs/069-last-checked/implementation-notes.md) |
| 2026-12-27 | K3 | start | Jobs dashboard specified as `071-jobs-dashboard`: job status gauges, a Jobs row on the production dashboard, two email alerts (overdue, failing), and a push of the dashboard and rules with the production deploy. | [`specs/071-jobs-dashboard`](specs/071-jobs-dashboard/spec.md), #300 |
| 2026-12-28 | K3 | progress | 071 implemented on `071-jobs-dashboard-impl`; not merged, nothing verified on the server, so not ticked. By hand, for the maintainer (071 T025): add the `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN` secrets before the production deploy, then check the push, the page and the alerts. | [`071` quickstart](specs/071-jobs-dashboard/quickstart.md) |
| 2026-12-28 | L5 | done | Merged; in production since 2026-12-28. | #295 |
| 2026-12-28 | E4 | done | 069 merged, all tasks done; in production since 2026-12-28. | #297 |
| 2026-12-28 | E9 | done | The notice, the contact on public pages and the runbook are merged and in production. | #288, `infra/README.md` |
| 2026-12-28 | E7a | progress | Merged and in production. Not ticked: the maintainer's read of the wording is not recorded. | #288 |
| 2026-12-28 | J6 | progress | Reminder mail links on the deck's domain are merged. Open: the missing test cases (062 T072, T076) and the demo on a deployed instance. | #293 |
| 2026-12-28 | J4, J5 | addition | On a deck's domain, the 404 page for a card, category or search now has a sign-in link that returns to the requested page, whether or not it exists. | #296, `docs/design/custom-domains.md` |
| 2026-12-28 | K5 | done | The runbook, the design section and ADR-101 are merged. | #292, `infra/README.md`, `docs/adr.md` |
| 2026-12-28 | K2, K3, E8 | progress | 068 merged and in production. Not ticked: no record yet of the Grafana Cloud setup or of firing each alert (068 T021, T022). | #292 |
| 2026-12-28 | K3 | progress | 071 merged and on staging, not yet in production. Not ticked: the maintainer's steps (071 T025) are open. | #305 |
| 2026-12-29 | L1 | deviation | The rule covers the app host's `/p/*` only for now; a rule for custom hostnames waits for 062's demos on a real domain. 062's "no HTML cache rule" is narrowed to "none that ignores the session cookie". Not ticked: the maintainer adds the rule in Cloudflare and runs the check. | `infra/README.md` § Edge cache, `docs/design/custom-domains.md` |
| 2026-12-29 | E2b | deviation | 061 amended to match today's code (route list, migration number). Added: the Saved screen and the delete-account page in Hebrew, and an owner for each leftover string. Dropped: Hebrew for the activity log, which stays an English screen. PRs 3 to 6 follow. | [`061` plan](specs/061-hebrew-reader/plan.md#amendment-2026-12-29) |
| 2026-12-29 | E2b | progress | 061 PR 3 (event, reminder and survey cards) opened, still pinned to English. PR 4 (search, notifications, deck list, Saved), PR 5 (settings, profile) and PR 6 (the switch) follow; PR 6 waits for a native read of the Hebrew. | [`061` tasks](specs/061-hebrew-reader/tasks.md) |
| 2026-12-29 | E2b | progress | 061 PR 4 (search and Ask, notifications, deck list and header, Saved, leftovers) opened, still pinned to English. Found: a deck with an all-Hebrew name can't be created, because its address comes from the name; to fix before the switch. | [`061` notes](specs/061-hebrew-reader/implementation-notes.md#deviations) |
| 2026-12-30 | E2b | progress | 061 PR 5 (settings, profile, delete account, analytics choice) opened, still pinned to English. Added: the About sheet and the Review button, which no task covered. An automated check now fails on any English left in the reader's screens. PR 6 (the switch) follows and waits for a native read of the Hebrew. | [`061` notes](specs/061-hebrew-reader/implementation-notes.md#deviations) |
| 2026-12-30 | E2b | progress | 061 PR 6 (the switch: a language choice in Settings, Hebrew after joining a Hebrew deck by invite, right to left everywhere in the reader) opened as a draft. It waits for PRs 3 to 5 and a native read of the Hebrew; E2b is ticked when it merges. | [`061` tasks](specs/061-hebrew-reader/tasks.md) |
| 2026-12-31 | J3 | progress | The first communal deck is live in production on its own domain, `www.garimin.gr`, with a valid certificate; the apex `garimin.gr` answers 301 to it. Not ticked: demo 1's refusals (a non-admin, a personal deck) have not been run on production. | Track J |
| 2026-12-31 | J4, J6, J7, J9 | progress | Seen on the live domain from outside: the deck's old public address on the main domain answers 301 to it, the install manifest carries the deck's name and is set to Hebrew, right to left, and robots and sitemap name the domain. Not ticked: the deck is not public yet, so a stranger gets the sign-in screen and the sitemap is empty; demos 2, 4 and 5 are open. | Track J |
| 2026-12-31 | B1, H1, H2 | done | The communal deck exists and its owning user is settled. The open points are decided; the list under Open decisions says how. Who curates (H3) stays open. | Track B, Track H |
| 2026-12-31 | B2 | decision | Twelve categories agreed: ויזות ותושבות `residency`, מסים ובנקים `tax-banking`, בריאות `health`, דיור `housing`, חינוך וילדים `education`, עבודה ועסקים `work-business`, תחבורה ורכב `transport`, קניות ואוכל `shopping-food`, שירותים ובעלי מקצוע `services`, שפה יוונית `greek-language`, קהילה, חגים ודת `community`, חירום `emergency`. | Track B |
| 2026-12-31 | B3, B6 | deviation | Location becomes a new field on cards, not a second category as recommended. New item B6 for its spec. | Track B |
| 2026-12-31 | C6 | decision | No members-only category at launch; one is added later if needed. | Track C |
| 2026-12-31 | E3a | deviation | No feedback link on cards, since "Report a problem" (064) covers them. What remains is a mail link in the app menu for general feedback. | #260 |
| 2026-12-31 | I5, E5 | done | The maintainer confirms backups work, with R2 as the primary target. The recorded restore is the one of 2026-12-26, into an empty Postgres rather than a scratch VM. | Track I |
| 2026-12-31 | I4 | done | The tunnel's catch-all rule for custom domains, the last open point, is confirmed: it routes `www.garimin.gr`. | ADR-099 |
| 2026-12-31 | E7a | done | The maintainer has read and approved the wording of the privacy notice. | #288 |
| 2026-12-31 | E2b | done | Both parts are merged and the maintainer confirms the Hebrew. The closing converge run of 054 (T065) is not recorded. | #199, #318 |
| 2027-01-01 | B6 | start | Specified as `073-card-locations`: one location per card, found automatically where the source says it, picked or typed by people, no map yet. Must ship before D3. | [`specs/073-card-locations`](specs/073-card-locations/spec.md) |

## Goal and definition of done

- A communal deck is live at `/p/<slug>`, indexable, with public categories.
- The seed content (several hundred cards, Hebrew with English and Greek mixed in) went in through import, each card with its category already set, and was reviewed and published by a person.
- A stranger on a phone can find a card by searching in Hebrew, English or Greek spelling.
- Wrong or stale cards have a way back to the curators.
- Backups, abuse limits and privacy basics are in place before the link is shared.
- Nothing the public deck depends on to serve runs in the home lab: compute, database, backups and analytics are on external services, and the app answers on a product domain (Track I). Deploys may still go through the home-lab Dokploy.
- The deck is served white-labelled on its own domain (Track J).
- Each launch stage (curators, invited readers, waitlist cohort, anonymous readers) has a defined way in (Track H).
- Every limit, slowdown and failure shows on one dashboard with an alert, before the soft launch (Track K).

## Working method

1. Collect raw material: community chat exports, online information, our own notes.
2. Turn it into one Markdown file per category, plus a `media/` folder, following the authoring template (Track C).
3. Import each file. Every card arrives as a proposal with its category assigned.
4. Review each import as one filtered queue; confirm, fix or discard; bulk publish the clean ones.
5. Switch the deck to public.

## What exists today

| Area | State |
|---|---|
| Communal kind | `POST /decks` accepts `kind: 'communal'`; communal public decks are indexable and in the sitemap. The web app only creates `shared` decks. Kind cannot be changed after creation (`deckPatchSchema` has no `kind`). |
| Public surface | Public read API, server-rendered pages, permalinks, public search, deck admin and activity log are built (016–020). Phase 8 demos 1–6 are still unchecked in production. |
| Import | Web screen and `pnpm import:notes` share one parser (`@gobbit/shared/import`): `lines`, `markdown`, `csv`. Rows become direct proposals on channel `import`. |
| Category on import | A Markdown heading or the CSV `category` column. A name or slug that matches an existing category is assigned; an unknown one is stored as a suggestion. |
| Review | Queue filter per import label (`?source=`), inline edit of title, body, link and categories, bulk publish of up to 50. |
| Dedup | Each row is compared with published and proposed cards of the deck, so repeats inside one file are flagged too. |
| Search | Normalisation strips Hebrew points and folds Greek accents and final sigma; trigram plus embeddings. |
| Rendering | Card text uses `dir="auto"`; public pages pick `lang` and `dir` from the text. |
| Media | Media cards (image, PDF, audio, video) and card cover images exist (044, 045). |

## Gaps found

| # | Gap | Evidence |
|---|---|---|
| G1 | Markdown import flattens cards: each paragraph or list item is its own card, line breaks collapse, bold and links are stripped, any heading level is a category. A card with a title and a multi-line body cannot be written in Markdown. | `packages/shared/src/import/parse-markdown.ts`, `note-row.ts` |
| G2 | Import makes text and link cards only. Images are skipped; no media card, no cover image. | `importCardTypes`; 021 spec lists image import as out of scope |
| G3 | One category per row. | `ImportRow.category` |
| G4 | Hebrew names give an empty slug (`toSlug('בריאות')` is `''`; a mixed name keeps only its Latin part). The web app sends only the name, so a Hebrew category cannot be created there (400). A Hebrew suggested category fails at publish. | `apps/api/src/lib/slug.ts`, `apps/web/src/api/create-category.ts`, `review.service.ts` `ensureNewCategory` |
| G5 | Suggested categories are created `shared`, never `public`. | `ensureNewCategory` |
| G6 | Bulk publish stops on the first non-409 error (a card with no category gives 422, a Hebrew suggested category 400); the rest of the selection is not attempted. | `review.service.ts` `publishMany` |
| G7 | Import cap is 150 rows per user per rolling day, hardcoded; the preview also stops at 150. | `INGEST_CHANNEL_DAILY_CAPS`, `IMPORT_ROWS_PER_PREVIEW` |
| G8 | No bulk discard, so undoing a bad import is one card at a time. | 021 spec, "can follow later" |
| G9 | App and public page chrome are English and left-to-right (`<html lang="en">`, "Search", "Open in Gobbit", `en-GB` dates). No translation layer. | `apps/web/index.html`, `apps/api/src/public/pages.ts`, `event-time/format.ts` |
| G10 | No way for readers to report a wrong card (Phase 14 is a stub). | `PLAN.md` Phase 14 |
| G11 | `verifiedAt` is set on publish but shown only as "Published" in card details; nothing flags stale cards (Phase 10.1 not built). | `CardSource.tsx` |
| G12 | Community members cannot suggest cards without an invite; registration is waitlist-gated. | `REGISTRATION_MODE` |
| G13 | Categories are flat; there is no second axis such as city or region. | data model |
| G14 | Re-importing a corrected file creates flagged duplicates, not updates. | `imports.service.ts` (no explicit target) |
| G15 | Withdrawn Nov 16. The implicit-owner rule covers only users of the owning account, and every registration creates its own account (`createWithAccount` is the only place a user is made), so invited family members are in their own accounts and get nothing on a new deck. The rule matters only if a second user is ever added to an account, which no code does today. | `users.repo.ts`, `resolveRole` |
| G16 | No way to only suggest. A reader cannot create or share a card (`item.create` is editor and up). An editor's card from the composer is published at once, and an editor can edit and archive any card. Only shares and imports arrive as proposals. **To build (H5).** | `PERMISSION_MATRIX`, `items.service.create` (status defaults to `published`) |
| G17 | Every role can list the deck's members with their email addresses; role changes and invites return the address too. **To fix for every deck kind and every role, owners included (H6).** | `member.list`, `memberSchema`, `membershipSchema` |
| G18 | Invites and registration are tangled. A deck invite creates the account at invite time, before the person has done anything; a waitlist invite creates an account with no deck. There is one flow per door and no shared registration step, no cohort size and no batch invite. **To build (H7).** | `memberships.service.invite`, `waitlist-admin.service`, `users.service.register` reasons |
| G19 | Not a gap (decided Nov 16): registering always makes a full user with a personal deck, whoever invited them and whether or not a deck came with the invite. What is missing is onboarding that says so (H8). | `users.service.register` |
| G20 | `robots.txt` has one `User-agent: *` group, so communal public pages are open to every crawler, AI ones included. Accepted for now (decided Nov 16); revisit with real traffic. | `apps/api/src/public/seo.ts` |
| G21 | Model spend has per-person limits only, and every registered user owns a personal deck where they can run model extraction (50 shares a day per channel, 200 combined), so spend grows with the number of users. Search embeddings (300 an hour per member; anonymous 30 an hour per IP, 300 in total) are accepted as they are; Ask is off (`ASK_ENABLED`). **To fix: extraction off by default (H11).** | `ask.service.ts`, `query-budget.ts`, `ingest/caps.ts`, `@gobbit/shared` limits |

## Track A — Import v2 (blocks seeding)

One spec-kit feature → [`049-import-v2`](specs/049-import-v2/spec.md) (#169; A1–A6, A8–A11). Split into small PRs per stream. E2E tier: smoke for the import journey (it exists for 021; extend it), full for the edge cases.

- [x] **A1. Card-per-section Markdown.** (049, #178, #179) `# Heading` sets the category; `## Heading` starts a card and is its title; everything up to the next heading is the body, kept as rich text (line breaks, bold, lists, links). The 021 behaviour stays for files without `##` headings. Verify: a fixture with a three-paragraph Hebrew card imports as one card with the same body.
- [x] **A2. Per-card fields.** (049, #179) A small set of `key: value` lines directly under the card heading: `source` (URL), `categories` (extra names or slugs), `image` or `cover` (relative path), `type` (text, link, media). Unknown keys are a row error, not silently dropped. Verify: parser unit tests per key.
- [x] **A3. Several categories per card.** (049, #179) `categoryIds` already takes a list on the wire; the parser and preview carry more than one. Verify: a card under `# Health` with `categories: athens` gets both.
- [x] **A4. Media from the CLI.** (049, #184) `pnpm import:notes` resolves relative paths, uploads through the existing signed upload, records the asset and sends a media row or a cover. The web screen reports media rows as "use the CLI". Tests never call Cloudinary. Verify: integration test with a fake uploader; one real run in rehearsal.
- [x] **A5. Hebrew-safe category slugs.** (049, #179) Either transliterate when the slug comes out empty or let the caller pass a slug wherever a category is created (API already accepts `slug`; the web app and `ensureNewCategory` do not). Pick one in `/speckit-clarify`. Verify: creating `בריאות` from the web app and from a suggested category both succeed.
- [x] **A6. Strict category mode.** (049, #179) An import flag that refuses rows whose category does not match an existing one, so a typo never becomes a new category. Default on for the CLI. Verify: dry run lists the unmatched names.
- [x] **A7. Bulk publish keeps going.** (#174) A card that cannot be published is reported as skipped with its reason; the rest continue. Verify: integration test with one category-less proposal in a batch of three.
- [x] **A8. Import cap.** (049, #182) Make the `import` cap env-tunable, or lift it for deck owners; raise the preview limit with it. Add a `CHANGELOG.md` entry if an env var is added. Record the refusal as a decision event (constitution VIII). Verify: unit test on the cap table.
- [x] **A9. Bulk discard by import label.** (049, #182) Undo of a bad import in one action. Verify: integration test; activity log shows the discards.
- [x] **A10. Dry-run lint output.** (049, #182, #184) `--dry-run` prints, per file: card count per category, over-long titles and bodies with their line, missing categories, missing media files, bad URLs. Verify: snapshot test on a broken fixture.
- [x] **A11. Docs.** (049, #182, #184) `docs/design/ingestion.md` gets the format and a "Deviations" list; `README.md` the CLI usage; `docs/architecture.md` at most one line.

Left out on purpose: table, calc, reminder and event cards on import (events have their own rules, D377); update-in-place on re-import (G14); an LLM step inside import. The file is a one-time seed and the deck is the source of truth afterwards.

## Track B — Deck setup

- [x] **B1. Create the deck** from the account chosen in H2 as `communal` with an explicit Latin slug and `isPublic: false`. Today this is one API call; a kind choice in the web app is optional and small.
- [x] **B2. Taxonomy.** Agree 10–15 categories before any import: Hebrew display name, Latin slug, visibility. Slugs are public URLs (`/p/<deck>/c/<category>`), so choose them once.
- [x] **B3. Location axis.** Decide how city or region is expressed. Recommended: location categories used as a second category on a card (needs A3); no new data model.
- [ ] **B4. Roles.** Per H3: one co-owner, curators as maintainers. Keep `autoPublishShares` off.
- [ ] **B5. Embeddings key in production.** Cross-script search depends on it; confirm `OPENROUTER_API_KEY` (or `OPENAI_API_KEY`) is set and the worker is embedding.
- [ ] **B6. Location field** → [`073-card-locations`](specs/073-card-locations/spec.md). A location field on cards, instead of location categories (B3). It must be live before the import (D3): existing cards are not filled in, and an import can carry a location per card.

## Track C — Content preparation (parallel to Track A)

- [ ] **C1. Authoring template.** One card answers one question. Title within 120 characters, body within 2000. Each card names its source and an "information as of" month. Include the term in every script people will search (for example the Hebrew, Latin and Greek spelling of an office or document).
- [ ] **C2. Personal data.** Remove names, private phone numbers and opinions about private people before anything enters the file. Business and office contacts stay. The deck is public and indexed.
- [ ] **C3. Rights.** Link to online sources and summarise in our own words; do not copy articles or images we do not own. Media files in `media/` are ours or cleared.
- [ ] **C4. Raw-to-template pass.** Converting chat exports into the template happens on our machines, outside the app, and the output is edited by hand. No chat ingestion is built for this launch (Phase 10.3 covers the similar case later).
- [ ] **C5. File layout.** One Markdown file per category, named after its slug; the file name becomes the import label and the review filter. Media under `media/<category>/`. The files live outside this public repo.
- [x] **C6. Sensitive topics.** Decide which categories stay members-only (`shared`) rather than `public`, for example anything about security or community-internal matters.

## Track D — Seeding run

- [ ] **D1. Rehearsal.** A throwaway deck, about 20 cards covering every template feature including one media card and one cover. Fix the template or the importer, then delete the deck.
- [ ] **D2. Lint.** `--dry-run` on every file until clean (A10).
- [ ] **D3. Import** one file at a time; check the result line (imported, duplicates, failed).
- [ ] **D4. Review** per label. Resolve flagged duplicates first, then bulk publish what is clean, then edit the rest.
- [ ] **D5. Spot check search** with 20 real questions in the three scripts; add missing spellings to cards rather than tuning search.
- [ ] **D6. Check the public pages** on a phone: deck page, a category, a card, a share preview pasted into a chat.
- [ ] **D7. Alpha walkthrough.** With the seeded deck, on an iPhone and an Android phone: open the app from an invite, browse every category, open cards, search in the three scripts, go back, share a card. Note every place that is slow, confusing or reads wrong (direction, alignment, mixed Hebrew and English). Fix each as a small fix (E2a) or file it against the matching spec, then walk again. This is how "navigation is fluent" is checked.

## Track E — Before the link is shared

- [ ] **E1. Phase 8 demos 1–6 against production** (`PLAN.md` Phase 8). The public pages are the product for strangers.
- [ ] **E2a. Right to left reads right** (G9; small fixes, no spec). Hebrew titles, bodies (lists, quotes, tables, links), category names, the search box and results align right to left in the reader, the editor and the public pages, and mixed Hebrew, English and Greek lines keep their order. Found and checked in D7.
- [x] **E2b. Hebrew chrome** (G9; spec: a small translation layer; part 1 → [`054-hebrew-chrome`](specs/054-hebrew-chrome/spec.md), part 2 → [`061-hebrew-reader`](specs/061-hebrew-reader/spec.md)). Hebrew labels and a `lang="he" dir="rtl"` frame, first on the surfaces new people meet (public pages, invite page, sign-in, H8a first run), then the rest of the reader. Takes in Track F's "member app in Hebrew".
- [ ] **E3a. Feedback link** (G10; small fix). A "report a problem" link on every card and in the app menu that opens a prefilled mail or chat to the curators with the card link. Enough for alpha and the cohort. Narrowed to the app menu (log, 2026-12-31).
- [x] **E3b. Report a problem** (064, #260) → [`064-report-a-problem`](specs/064-report-a-problem/spec.md) (G10, Phase 14.2; spec). Reports stored and routed to curators, never public; anonymous reports behind the rate limiter.
- [x] **E4. "Last verified"** (G11; small fix → [`069-last-checked`](specs/069-last-checked/spec.md), see the log). `verifiedAt` shown on cards and public pages, so readers can judge how fresh a phone number or price is.
- [x] **E5. Backups that restore** (Phase 11.1; delivered by I5). Hundreds of hand-reviewed cards.
- [ ] **E6. Abuse controls on public routes** (Phase 11.3). Run the demo against the `anon-rate-limiter` and the Cloudflare rule; a failure becomes a small fix.
- [x] **E7a. Privacy notice and requests by contact** (Phase 11.4; no spec). A privacy notice linked from the landing page, sign-in, the app menu and public pages, naming a contact for export, correction and deletion; requests handled by hand within the legal deadline, with a runbook in `infra/README.md`. Enough for alpha and the cohort. Once 065 ships, the notice names the stored protected form of the password.
- [x] **E7b. Self-serve export and delete** (060, #225) → [`060-export-and-delete`](specs/060-export-and-delete/spec.md) (Phase 11.4 demo; plan). Before the deck goes public.
- [ ] **E8. Monitoring thresholds on decision events** (Phase 11.2; delivered by Track K).
- [x] **E9. Take-down path** (process). A named contact and a same-day way to unpublish a card; archive already unpublishes, and with L1 a Cloudflare purge clears the cached page.

Items marked "spec" go through `/speckit-specify`; the rest are small fixes, configuration or process.

## Track F — Soon after launch

- **Staleness watcher** (Phase 10.1) and **gap detection** from failed searches (Phase 10.4).
- **Member app in Hebrew**: moved into E2b.
- **Like and useful** (Phase 14.1; 066, #269, done) → [`specs/066-like-and-useful`](specs/066-like-and-useful/spec.md). Threads (14.3) and MCP (Phase 13) can wait.
- **Copy a card into your own deck.** A member reading a published card in a shared or communal deck copies it into a personal deck they own, then lands on the copy to edit it there. The copy is independent: later changes to the original never reach it. It shows where it came from: "Copied from <deck>" links to the original while the person can still open it, else "Copied from a card you can no longer open"; only the source deck and card ids are stored (cleared when the source is removed), no copied deck name. The copy goes into the deck's default category, its creator is the copier, it is part of their export (060) and its new columns are classified in `personal-data.ts`.
  - **Who may copy:** owners switch copying for the whole deck (on by default); a per-card switch overrides it, set by anyone who can edit the card (an ordinary edit, in the activity log) and by a `copyable` field in the import file. Turning copying off only hides the copy action; readers can still read, select and share the card, so the copy never calls a card protected.
  - **Not copyable:** reminders and surveys; cards in personal decks; proposed, archived or deleted cards; anything on public pages (no button for visitors). Offline the action is disabled.
  - **Per type:** an image card or cover gets its own copy of the image and an `assets` row in the target deck (D160; the original's sweep never touches it); a link copy takes a fresh preview snapshot through the existing job; text, table, calc and event are copied as they are. Open for the spec: whether an event copy sends its own notifications, which go stale if the original's time changes.
  - **Left out:** no guard against copying the same card twice; no copy limit (it costs no more than creating cards with images); source deck owners see no record of who copied. Accountability: a decision event for each copy made or refused (copying off, no access, type not copyable) and an activity entry in the target deck.
  - **Later, separate:** favorites seen across all your decks: now **Saved**, below.
- **Saved** (done, #285) → [`067-saved-cards`](specs/067-saved-cards/spec.md). One page with the cards a member favorited, liked or found useful, from all their decks. Needs Like and useful first. Custom labels only if members ask.
- **Suggest a card** without an invite (G12; members suggesting is H5): a public form that creates a proposal, behind the anonymous rate limiter, or a low-friction contributor role. Needs Phase 11.3 first.

## Track H — People and access

How people get into the communal deck at each stage, what the code does today and what is missing. Nothing here is built by this file; H5–H8 become spec-kit features.

### The model today

- **Account and users.** Every registration creates its own account with one user and, on first sign-in, a personal deck at `/d/me`. A deck belongs to the account of the user who created it; everyone else, family included, has only the role their invite gave them.
- **Membership roles** on a deck, by invite to an email address (the invite registers the address even while registration is closed):

| Role | Can | Cannot |
|---|---|---|
| owner (co-owner by membership) | everything below, invite and remove members, change roles | delete the deck (owner account only) |
| maintainer | publish and review proposals, create and edit categories, see private categories, delete cards, deck settings, activity log | manage members |
| editor | create cards (published at once), edit and archive any card, create categories, share and import as proposals | publish proposals, see private categories |
| reader | read `shared` and `public` categories, search, favourite | create, share or suggest anything |
| anonymous | read `public` categories of a public deck on `/p/<slug>`, public search | everything else; no Ask |

- **Category visibility** decides the audience: `public` (anyone, once the deck is public), `shared` (members), `private` (owners and maintainers).
- **Platform admin** (`PLATFORM_ADMINS`, by email) is separate from deck roles: it works the waitlist and, later, custom domains.
- **Proposals** are visible only to publishers and to the person who made them, which already suits a suggest-only member.

### Stages

| Stage | What happens | Works today? |
|---|---|---|
| 0. New stack | Restore the full home-lab dump (I9): family account, users, personal and family decks come across unchanged. | yes |
| 1. Communal deck | Created by your own user or by a dedicated community user (a separate account, so the deck is not tied to a personal mailbox). Either way nobody else gets a role without an invite. | yes (H2) |
| 2. Curators | One or two people as `maintainer` (curate and publish) or `owner` (also manage members). | yes (H3) |
| 3. Alpha | Invited `reader`s we know personally, who test and give feedback; deck not public. | reading yes; member emails exposed (H6); invites by mail only (H12) |
| 4. Waitlist cohort | Announce; the first X confirmed entries are let in with the deck attached to their invite. | by hand only (H4); needs H7 |
| 5. Public | `isPublic` on, categories `public`; anonymous reading, indexed. Any interaction needs a registered user, who is a full Gobbit user. | reading yes; registering from the public pages goes through the normal door (H7); interactions are Phase 14 |

### Steps

- [x] **H1. Decide the open points below** before B1.
- [x] **H2. Owning user.** Either your own user or a dedicated community user with a mailbox more than one person can recover. A dedicated one keeps the community deck apart from your personal decks and survives a change of hands; it is a choice, not a safety need (G15 withdrawn). If dedicated: the platform admin invites it from the waitlist screen, it signs in and creates the deck, and your own user gets an `owner` membership. Verify: `GET /decks/<slug>/members` lists exactly the people invited.
- [ ] **H3. Curators.** `maintainer` for people who review and publish; `owner` only for whoever also manages members. Avoid `editor` on this deck: it publishes without review.
- [ ] **H4. Soft launch and cohort, with no new code.** Invite readers from deck settings one address at a time (by WhatsApp once H12 exists). For the waitlist cohort, read confirmed `community` entries in `/admin/waitlist` and send each a deck invite instead of a waitlist invite; the cap is counted by hand and the entries stay `confirmed`. Good for tens of people, not hundreds.
- [ ] **H5. Suggesting on communal decks** → [`063-communal-suggestions`](specs/063-communal-suggestions/spec.md) (closes G16; to implement, spec-kit). A deck setting, communal decks only, off by default, switched by owners only. When on, readers can suggest: the share and paste paths and a short "suggest a card" form, always `proposed`, never published by the suggester, own proposals visible to them, daily caps, a decision event per accepted and refused suggestion. Model use on a suggestion follows H11. Roles are unchanged; shared and personal decks never have the setting. After the launch basics (see Order).
- [x] **H6. No email addresses in member data** → [`051-member-email-privacy`](specs/051-member-email-privacy/spec.md) (closes G17; 051, #187). No API answer about a deck's members carries an email address, for any deck kind and any role, owners included: member list, role change, invite answer, reminder and event audience pickers. People appear by profile name and avatar (spec `046`, user profile). Needed before stage 3.
  - Inviting: by email address or by username (usernames arrive with spec `046`). A username lookup answers with the profile name and avatar, never the address.
  - One exception: an invite made by typing an email address keeps showing that address in the invites list, because the inviter already knows it. Nowhere else.
  - An invite made by username never shows the address to anyone on the deck, then or later.
  - To settle in the spec: whether the typed address in the invites list shows to the inviter only (assumed here) or to every owner; a display name derived from the email address gives away its first part, so the fallback name needs another source; limits and decision events on username lookups so they cannot be used to list users; how an owner tells two people with the same name apart.
  - Spec `046` as drafted has no username and says emails stay visible where they are today; both need changing there.
- [ ] **H7. One registration flow, invites ride along** → [`055-one-registration-flow`](specs/055-one-registration-flow/spec.md) (closes G18; to implement, spec-kit). Anyone can be invited to a deck by email. A registered user gets the membership as today. An unregistered one goes through the same registration as someone arriving from the welcome page, and the invite travels with it: on completion the membership is created and the app opens on that deck. A waitlist invite can carry a deck and role the same way, in batches with a cohort size. No account exists until the person completes registration. Every invite, acceptance, expiry and refusal is a decision event. To settle in the spec: whether a deck invite skips waitlist approval (today it does, and the plan assumes it still does). Needed before stage 4 at any real size.
- [x] **H8a. First run for invited users** → [`053-invited-first-run`](specs/053-invited-first-run/spec.md) (053, #196; spec-kit; first slice of H8). Accepting an invite lands on that deck with a short welcome naming the deck and the inviter and pointing at categories and search; nothing else to decide on day one. Needed for stage 3.
- [ ] **H8. Onboarding** → [`057-full-user-onboarding`](specs/057-full-user-onboarding/spec.md) (stub in `PLAN.md` Phase 16). Someone who first met Gobbit through a communal or shared deck learns that they are a full user: they have a personal deck, can save their own cards and can start decks of their own. Lands them on the inviting deck first. Needed for stage 4.
- [ ] **H9. Crawler policy** (G20). Deferred: all crawlers allowed for now; revisit with real traffic.
- [ ] **H10. Custom host and members** → [`062-custom-deck-domains`](specs/062-custom-deck-domains/spec.md) (FR-011). On the deck's own domain (Track J) a session acts on that deck only, so community members never see `/d/me` there. That works against H8 (every user is a full user): the onboarding spec and the Track J spec must say how someone on the custom host reaches their personal deck on the main domain.
- [x] **H11. Model spend guard** (050, #177) → [`050-model-spend-guard`](specs/050-model-spend-guard/spec.md) (closes G21; to implement, spec-kit; rule in `PLAN.md` Phase 16). Rule: anonymous visitors and readers cannot run up model spend. Applies to every feature that calls a model in the background, present and future. Decided Nov 16, per surface:
  - Search and its query embeddings, anonymous and member: fine as they are. No change.
  - Ask: off (`ASK_ENABLED`) until it is ready for general availability. No work here.
  - Model extraction on ingestion (shares, paste, email-in, the iPhone Shortcut): off by default for every user. It is switched on per user in the database, by hand, with no screen for it. The switch belongs to the person, so it holds on every deck they can add to. Without it nothing reaches the model: the share is still saved as a proposal on a best-effort basis (the link or text as given, with whatever the page itself states), the person sees a notice that smart share is coming soon, and the skipped extraction is a decision event. Likely a paid or tightly limited free feature later; a table of features per plan is deliberately not built yet.
  - Bulk import calls no model and stays open.
  - Item embeddings for cards a user writes, personal decks included: open to all for now; revisit with the features-per-plan question.
  - Suggesting (H5): a reader's suggestion never reaches the model unless that reader has the switch.
  - With the switch on, today's daily caps stay (50 per channel, 200 combined). The migration switches it on for the platform admins only; everyone else is switched on by hand.
  - To settle in the spec: what best effort contains for each kind of share without the model (link, text, image, email).
  - Verify: an integration test shares as a user without the switch and sees a proposal, no `llm_calls` row, the notice and the decision event; the same share with the switch on is extracted. Needed before stage 3.
- [x] **H12. Invite by link** → [`052-invite-by-link`](specs/052-invite-by-link/spec.md) (052, #190; spec-kit; own feature, not folded into H7; see the progress log). An owner can send a deck invite through WhatsApp or any chat instead of by mail. That is more personal, and it saves an invite mail per person (see Track K, mail headroom).
  - **Today's invite link must not be copied.** The mailed link is a single-use magic link bound to the invitee's address (`/auth/callback?token=…`, D37, `memberships.service.ts` `sendInvite`). Whoever opens it first is signed in *as that person*, and chats get forwarded and seen by groups. So "copy invite" needs a new kind of link, not a copy button on the old one.
  - **The new link only invites; it never signs in.** The owner creates an invite with a name for their own reference ("Dana") and a role, with no address needed. They get a link to an invite page in the app. Whoever opens it signs in or registers through the normal door (H7; with L4, Google or password, so no mail at all), then accepts, and the membership is created.
  - **Personal, so single use:** the first person to accept claims it. It expires (`INVITE_TTL_DAYS`) and the owner can revoke it. In the invites list it shows as "link for Dana: waiting / accepted by <profile name>", so the owner sees who actually came in and can remove them if the wrong person did.
  - **Sharing:** a "Share invite" action through the existing `ui/ShareButton` (the phone's share sheet, so WhatsApp is one tap; copy as the fallback), with a short prefilled message the owner can edit in the chat. The invite page has its own link preview (deck name, inviter's profile name), so it looks right when pasted. It never shows cards, members or anything private.
  - **Registration gate:** an invite link lets an unregistered person register while registration is waitlist-only, as a deck invite does today (same open decision as H7). Registration reason `deck_invite`.
  - **Accountability:** created, shared (client event), accepted, expired, revoked, and refused (used up, expired, already a member) are decision events with the invite id. Owner-side limits on how many open links a deck can have (env-tunable) stop the feature becoming an open door.
  - **Not now:** a reusable "anyone with this link can join" deck link, like a WhatsApp group link. On a communal deck it would be forwarded beyond the community at once; public reading (stage 5) already serves that audience. Revisit with suggesting (H5) if communities ask for it.
  - E2E tier: smoke: an owner creates a link invite, a second user opens it, accepts and lands on the deck; a second use of the same link is refused.
  - Wanted for stage 3 (soft launch invites go out by WhatsApp), needed for stage 4.

- [ ] **H13. Finish your profile** (stub, `PLAN.md` Phase 16 item 6; spec-kit later). A gamified multi-step call to action with a completion percentage: add names and location, pick a username, create a first card, start a shared deck, and more. It gives members with no name (shown as "Member" since H6) a reason to set one. After launch, alongside H8.
- [ ] **H14. Back office** (stub, `PLAN.md` Phase 18; spec-kit later). Platform admin tools move out of the member app into a dedicated back office, separate from the main app: today Settings shows "Platform → Waitlist" to anyone in `PLATFORM_ADMINS`, and `/admin/domains` (J3) is planned the same way. The waitlist moves first; the smart share switch (H11, by hand in the database today) and monitoring views (Track K) are candidates. Not needed for launch: the current screen serves stage 4 by hand (H4).

Order within the track: H1 → H2, H3 (with Track B) → H6, H11, H12, H8a → stage 3 → H7, H8 → stage 4 → stage 5 → H5.

## Track I — Infrastructure out of the home lab

Its own phase. It must finish before the deck is public: public URLs get indexed and shared, installs and push subscriptions are tied to the origin, so the product domain has to be final first. It also delivers Phase 11.1 (backups that restore) and 11.6 (migration escape hatch).

### What runs where today

| Piece | Today | Home lab? |
|---|---|---|
| `api`, `worker`, `web` (Caddy) containers | Dokploy Compose on the home server (`infra/docker-compose.yml`) | yes |
| Postgres (pgvector, pg_trgm, pg-boss schema) | shared Dokploy-managed instance (ADR-039) | yes |
| Backups | nightly dump to the S3 store on the NAS; restore not yet rehearsed | yes |
| Analytics | shared Umami in another Dokploy project, proxied at `/stats/*` | yes |
| Ingress | Cloudflare → tunnel → `cloudflared` → Traefik | tunnel end and Traefik |
| Deploy | CI calls the Dokploy webhook (ADR-073) | yes |
| Hostname | a subdomain of the home-lab domain | yes |
| Images, CI | GHCR, GitHub Actions | no |
| Images in cards, mail, uptime pings, models | Cloudinary, Resend, Healthchecks.io, OpenRouter | no |

### Constraints the target must respect

- `api` and `worker` are long-running Node processes.
- The database is never idle: pg-boss polls every few seconds, `reminder-sweep` and `embed-sweep` run every minute, and the API (60 s) and worker (30 s) heartbeats run `select 1`. A database that suspends when idle does not fit, and changing these is not worth it (reminders would arrive late, alerting would change). The database is always on.
- The API keeps state in memory (anonymous rate limiter, public page cache), so it runs as one instance.
- Everything is one origin; Caddy owns the routing, including the cookie-based choice between landing page and app at `/` (ADR-063).
- CI builds images without a multi-platform setting, so an `arm64` host needs a build change.
- Sessions, installed PWAs, offline drafts and push subscriptions belong to the origin; magic links, share links, public pages, the mail sender and email-in all carry the hostname.

### Target (decided Nov 16)

- **Serving:** one small EU VM runs the Compose project: `api`, `worker`, `web`, Postgres (pgvector image, named volume) and `cloudflared`. The tunnel ends on the VM, so the VM opens no web ports.
- **Deploying:** the home-lab Dokploy deploys to the VM as a [remote server](https://docs.dokploy.com/docs/core/remote-servers) over SSH; it installs only Traefik there. CI keeps calling the Dokploy webhook and `infra/docker-compose.yml` stays the source (ADR-073). Not a Docker Swarm node: Swarm across the internet needs a VPN and stretches the overlay network over the home line.
- **If Dokploy gets in the way** (remote server quirks, or the home-lab dependency), drop it: the CI `deploy` job SSHes to the VM and runs `docker compose pull && docker compose up -d` with the env file kept on the VM. Then nothing runs in the home lab at all.
- **What still depends on the home lab:** deploys and the Dokploy copy of the env vars, not serving. If the home lab is down, a deploy fails loudly and nothing goes down. Fallback: SSH to the VM and `docker compose pull && docker compose up -d`, with a copy of the env file kept outside Dokploy.
- **Backups:** nightly `pg_dump` to Cloudflare R2, with a pull copy on the NAS.
- **Analytics:** Umami Cloud, still proxied same-origin at `/stats/*`.

### Cost and where to grow

Prices as read Nov 16 from third-party comparisons; 2026 price rises make them disagree. Confirm on the provider's page before ordering.

| Option | About a month | Notes |
|---|---|---|
| Hetzner Cloud CAX11 (2 vCPU arm64, 4 GB) or CX23 (x86) | €4.50–6.50 + €0.50 IPv4 | Hourly billing, rescale in place, snapshots, API. Recommended start. |
| Netcup VPS (2 vCPU, 4 GB) | about €4 | Slightly cheaper; check the minimum contract term **(verify)**. |
| Contabo (8 GB) | about €5 | Most memory per euro; CPU performance varies. |
| DigitalOcean managed Postgres, 1 GB | about $15 | The cheapest managed database that never sleeps, if running Postgres stops being worth it. |
| Neon Launch, always on, 0.25 CU | about $19–23 | Managed, with branches and point-in-time restore. |

Start on one Hetzner VM with Postgres on it, about €5–7 a month in total. Grow in this order, each step invisible to users:

1. Rescale the VM (more CPU and memory, same disk and address).
2. Move Postgres to a managed service or its own VM: dump and restore, change `DATABASE_URL`.
3. Change provider: bring the stack up on the new VM from the latest dump, point the tunnel at it, retire the old VM.

Users never see the VM: the hostname, TLS and the tunnel stay at Cloudflare, so sessions (in the database), installed PWAs and push subscriptions survive every one of these moves. Only the short write freeze during a dump and restore is visible. Running a second API instance would need the in-memory state moved first (see Constraints).

### Cloudflare, free plan

| Use | Feature | Note |
|---|---|---|
| Ingress, TLS, DNS, DDoS | Tunnel, Universal SSL | Already in use; the tunnel is what makes a provider change invisible. |
| Backups | R2, 10 GB, no egress fee | Nightly dumps. |
| Old-hostname 301s | Redirect Rules | Serve the I9 redirects from Cloudflare, so they need nothing in the home lab. |
| Static assets | CDN cache | Hashed JS, CSS and images are cached by default. Public HTML pages too, through one cache rule that skips requests with `gobbit_session` (L1). |
| Abuse controls (Phase 11.3) | One rate limiting rule (10 s period), WAF custom and managed rules, Turnstile | A first line in front of the in-process `anon-rate-limiter`, not a replacement. Turnstile fits the waitlist form and a later public "suggest a card" form. |
| Not Bot Fight Mode | | On the free plan it cannot be skipped per path, so it would challenge the iPhone Shortcut, `pnpm import:notes` and the Resend inbound webhook. |
| Custom domain (Track J) | Cloudflare for SaaS, 100 custom hostnames free | Enough for this deck and many after it. |
| SSH to the VM | Hetzner firewall | Key-only SSH, limited to the home address if it is static. Cloudflare Access for SSH (free up to 50 users) is possible but needs `cloudflared` on the Dokploy side too; not now. |

Not used: Cloudflare Web Analytics (no custom events, does not follow our consent model), Email Routing for email-in (Resend inbound does it; the contact address does use it, I13), Workers and Hyperdrive (no Worker in this design).

### Steps

- [ ] **I1. Record the target** above as the next ADR, superseding the relevant parts of ADR-038, ADR-039 and ADR-073. Verify: ADR merged with the provider and prices checked on the provider's page.
- [x] **I2. Product domain.** Register it, put the zone on Cloudflare, decide the app hostname. Verify: DNS resolves; nothing points at it yet.
- [ ] **I3. Sizing.** Read database size, memory per container and connection count in production, to pick the VM size and pool sizes. Verify: numbers written in `infra/README.md`.
- [x] **I4. VM and remote server.** Create the VM and its firewall; add it to Dokploy as a remote server; add Postgres and `cloudflared` to the Compose project with a staging hostname. If the host is `arm64`, add it to the CI image build. Check that `dokploy-network` exists on the remote server **(verify)**; if the remote server does not work out, switch to the SSH deploy job instead. Verify: e2e smoke green against staging.
- [x] **I5. Backups.** Nightly `pg_dump` to R2 with retention, either through Dokploy's scheduled database backups (if they run on a remote server, **(verify)**) or a cron container; a Healthchecks ping on each run; a pull copy on the NAS. Rehearse the restore on a scratch VM and write the date in `infra/README.md`. Verify: Phase 11.1 and 11.6 demos (this rehearsal is also the escape hatch).
- [ ] **I6. Analytics.** Create the site in Umami Cloud, point `ANALYTICS_UPSTREAM` at it, check visitor IP and country still arrive through the proxy. Old history stays behind unless exported. Verify: a landing view shows up; the `landing.render` versus Umami check still holds.
- [ ] **I7. Host-bound settings.** `API_URL`, `APP_URL`, `CORS_ORIGINS`, `PUBLIC_HOST`, `MAIL_FROM` and the Resend sending domain (SPF, DKIM), `INGEST_EMAIL_DOMAIN` and the inbound webhook, the iPhone Shortcut URL, Healthchecks names, Umami website host. Keep a copy of the env file outside Dokploy. Add a `CHANGELOG.md` entry marked **Action required**.
- [ ] **I8. Limits check.** Compare launch estimates with the free tiers kept: Resend sends, Cloudinary credits, Healthchecks checks, R2 storage, embedding spend. From then on the Track K headroom row tracks them.
- [ ] **I9. Cut-over.** Announce a short write freeze; dump and restore into the VM's database (extensions first, pg-boss schema included); switch the tunnel and DNS; Cloudflare Redirect Rules answer 301 from the old hostname to the new one for `/p/*`, `/s/*` and the app. Members sign in again and re-install the PWA; push subscriptions are re-created on first open; unsynced drafts on the old origin are lost, so say so beforehand. Verify: post-deploy smoke on the new host; a shared link from before the move lands on the same card.
- [x] **I10. Fallback deploy.** (#267; changed, see the log, 2026-12-25) Deploy once by hand over SSH without Dokploy, from the env file copy. Verify: smoke green after the manual deploy.
- [ ] **I11. Decommission.** (dropped, see the log, 2026-12-25) After two quiet weeks: remove the old Dokploy Compose project, the `gobbit` database on the shared instance and the old tunnel. Dokploy itself stays. Keep the Redirect Rules for a year.
- [ ] **I12. Docs.** `infra/README.md` (layout, remote server, backups, monitoring, restore, manual deploy, how to grow), `docs/design/deployment.md`, `README.md`, one line and one ADR row in `docs/architecture.md`.
- [x] **I13. Contact address.** Cloudflare Email Routing (free) on the product domain: `admin@thegobbit.app` forwards to the maintainer's mailbox. It only receives; Resend keeps sending. Its MX records take the root domain, so email-in (I7) needs a subdomain. E7a and E9 can name this address. Verify: a mail from an outside address arrives, and a sign-in mail from Resend still does.

E2E tier: smoke — hosts, images and the deploy path change; no new journeys.

## Track J — White-label custom domain

Phase 12 in `PLAN.md`: the communal deck answers on its own domain, and every link for it works there. `PLAN.md` points to `docs/plans/custom-domains.md` and decisions D84–D91 for the detail, but that file is not in the repository; the feature goes through spec-kit before work starts. The rules below are the ones `PLAN.md` states.

Started → [`062-custom-deck-domains`](specs/062-custom-deck-domains/spec.md) (J3–J9, merged: #240, #243, #244, #247; live on `www.garimin.gr` as of 2026-12-31, the demos there are open, see the log).

Depends on Track I (the hostnames route to the new origin, and the main domain must be final), Phase 8 public pages, and Phase 11 abuse controls.

- [x] **J1. Spec and plan** (062, #228) → [`062-custom-deck-domains`](specs/062-custom-deck-domains/spec.md) through spec-kit from the Phase 12 rules; re-check the routing design against the Track I target, since the plan assumes Cloudflare for SaaS in front of the tunnel and a Traefik catch-all router. Confirm the free custom-hostname allowance of Cloudflare for SaaS **(verify)**.
- [x] **J2. Domain for the deck.** Choose and register the community domain. Phase 12 allows subdomains only, so decide what the apex does (for example a redirect to `www`).
- [ ] **J3. Assign a domain** — Phase 12 demo 1: the platform operator adds the hostname in `/admin/domains` and the CNAME activates it; a personal deck is refused.
- [ ] **J4. Stranger on the domain** — demo 2: only this deck's public content is reachable on the host; unverified hosts answer 421.
- [ ] **J5. Member on the domain** — demo 3: sign-in link and session on the custom host, acting on this deck only.
- [ ] **J6. Links follow the deck** — demo 4: share links, previews, invite and sign-in emails use the custom domain; main-domain `/s/<id>` and public pages 301 there.
- [ ] **J7. Install and offline** — demo 5: the installed app carries the deck name and opens offline.
- [ ] **J8. Removal and dangling DNS** — demo 6: removing the domain or its DNS record returns links to the main domain and leaves no host answering for the deck.
- [ ] **J9. White-label finish.** Deck name in the title, manifest and `og:site_name`; footer "Powered by Gobbit"; the mail sender stays Gobbit. Hebrew chrome from Track E applies on the custom host; the privacy notice and take-down contact are reachable there; analytics counts the custom host; the sitemap and canonical URLs name the custom domain so search engines index one address.
- [ ] **J10. Launch order.** Share only custom-domain links from day one. If the deck was already public on the main domain, the 301s from J6 carry the old links.

## Track K — Monitoring and alerting

The aim: as usage grows, we see each limit coming and fix it before users feel it. The worst case is something biting with no one knowing what or where. Everything that can run out, slow down or fail shows on **one dashboard**, and every line on it has an alert. This track delivers `PLAN.md` Phase 11.2 (monitoring thresholds), and gives the decision events of constitution VIII somewhere to be watched and alerted. It must be live before the soft launch (stage 3), and is set up together with I4 on the VM.

K2, K3, K5 and E8 → [`068-production-monitoring`](specs/068-production-monitoring/spec.md) (a smaller first set; see the progress log, 2026-12-26). K3 (jobs) → [`071-jobs-dashboard`](specs/071-jobs-dashboard/spec.md).

### Where it lives

- **Grafana Cloud, free plan:** about 10k metric series, 50 GB logs, 14 days of retention, 3 users (third-party summaries, **(verify)**). It is off the VM, so the dashboard and its alerts survive a VM, Dokploy or home-lab outage. It holds the one dashboard, the alert rules, and the logs.
- **Grafana Alloy** (one more Compose service on the VM) collects everything and ships it: host metrics, container metrics, a Postgres exporter with a read-only monitoring role and `pg_stat_statements`, the app's `/metrics`, and container logs to Loki.
- **Healthchecks.io stays** as the dead man's switch (D342). It alerts on its own even if Grafana or Alloy is broken.
- **Labels stay low-cardinality:** route patterns rather than paths, queue names, event names from the catalogue. No deck, user or IP labels. This keeps the free series limit safe and the data free of personal details.
- Self-hosting Grafana on the VM would go down with the VM; in the home lab it would undo Track I. Neither.

### What it watches

| Area | Signal | Source | Warn (email) | Page (phone) |
|---|---|---|---|---|
| Mail (Resend free: 100 a day, 3,000 a month) | mails sent today and this month, by kind (sign-in, invite, waitlist, reminder, other) | our own counter at the mailer; the Resend usage API once it leaves beta | 70 % of either | 90 %, or any send refused for quota. Magic-link sign-in stops at the cap, so this is the worst one. |
| Images (Cloudinary free: 25 credits a month) | credits used, % of limit, storage, bandwidth, transformations | Cloudinary Admin API `usage`, hourly | 70 %, or forecast to run out within 10 days | 90 % |
| Model spend | estimated cost per day by feature (extraction, embeddings, Ask), from `LLM_PRICES_PER_MTOK`; OpenRouter balance | our counter; OpenRouter `GET /api/v1/credits` (needs a management key) | daily spend over budget, balance under 30 days of spend | balance under 7 days |
| Anonymous query budget | per-IP and global embedding budget used, refusals | `query-budget.ts` | global budget refused on 3 days in a row | none (it degrades to text search) |
| R2 backups (10 GB free) | bucket size, last dump size and age | backup job | 70 % | last good dump older than 26 h |
| Umami Cloud | events this month against the plan | Umami API **(verify)** | 70 % | 90 % |
| Healthchecks, Grafana itself | checks in use, series in use | their own pages | 70 % | none |
| API | requests, 5xx rate, p95 latency per route pattern, anonymous rate-limit refusals, public page cache hit rate | app `/metrics` | p95 over 500 ms for 15 min, 5xx over 1 % | 5xx over 5 % for 5 min |
| Jobs | queue depth and oldest waiting job per queue, failures, duration; reminder lateness | app `/metrics` (pg-boss queue stats) | oldest `ingest`/`embed-item` job over 5 min; reminders over 3 min late | a queue growing for 30 min, or reminders over 15 min late |
| Database | size and growth, connections in use against the pool, slowest queries (`pg_stat_statements`), cache hit ratio, `items_embedding_hnsw_idx` size against memory, locks, dead tuples | Postgres exporter | p95 query time doubles week on week; cache hit under 99 %; HNSW index over half the memory | connections at the limit; disk over 85 % |
| Host | CPU, memory, disk, container restarts | Alloy | memory over 80 %, disk over 70 % | disk over 85 %; a container restarting in a loop |
| Edge | requests, cache hit ratio, 429s from the rate limiting rule, WAF blocks | Cloudflare GraphQL Analytics API **(verify)** | a sudden rise in 429s or blocks | none |
| Decisions | decision events by `event` and `outcome` (waitlist refusals, ingest drops, budget refusals) | app `/metrics` counters from `decisionLogger` | refusals for any event above its usual rate | none |
| Growth | users, decks, cards, public page views, waitlist size | database counts, hourly | none (trend only) | none |

"Forecast to run out" uses Grafana's linear prediction over the last 7 days, so a limit growing slowly shows as "N days left" long before it alarms. Limits themselves are env vars, so a plan upgrade changes one value, not a dashboard.

### Dashboard layout

One dashboard, top to bottom, so a single look answers "is anything biting, and where":

1. **Status:** up or down per process, 5xx rate, p95 latency, last deploy (commit), last backup.
2. **Headroom:** one bar per limited resource, % used and days left: Resend day and month, Cloudinary credits, model spend, R2, Umami, Grafana series, database disk, VM memory.
3. **Growth:** users, decks, cards, public views, waitlist, all over 90 days.
4. **Database:** connections, slowest queries, size, cache hit ratio, HNSW index against memory.
5. **Jobs:** depth and oldest age per queue, failures, reminder lateness.
6. **Edge and abuse:** Cloudflare cache ratio, 429s, WAF blocks, anonymous budget refusals.
7. **Logs:** recent errors, linked from each panel.

### Steps

- [x] **K1. Spec** (059, #222) the app side through spec-kit (one small feature): a `/metrics` endpoint on `api` and `worker` that only the Compose network can reach (its own port, never routed by Caddy); `prom-client` (new dependency) for counters and histograms; a `usage-poll` worker job (hourly cron) that reads the vendor usage APIs and database counts into gauges; the limit env vars. Each vendor call is its own decision event, so a failing poll is itself visible. E2E tier: none, since nothing user-facing changes.
- [ ] **K2. Collector.** Add Alloy and the Postgres monitoring role to the VM's Compose project, with `pg_stat_statements` on. Verify: metrics and logs from all five containers arrive in Grafana Cloud.
- [ ] **K3. Dashboard and alerts** as above, kept as JSON in `infra/monitoring/` so they can be reviewed and restored. Contact points: email for warn, phone push (the same channel as Healthchecks) for page. Verify: each alert fired once on purpose (for example, a lowered limit env var).
- [ ] **K4. Weekly look.** A short checklist in `infra/README.md`: headroom row, days left, slowest queries, growth. Verify: done once before stage 3.
- [x] **K5. Docs** (#292)**.** `infra/README.md` (monitoring), `docs/design/deployment.md`; an ADR for "Grafana Cloud as the single pane, Healthchecks independent".

## Track L — Early wins

Small changes to do now, before load arrives. L1–L3 are small fixes (no spec-kit). L4 is not small: it is its own feature.

- [ ] **L1. Public HTML cached at Cloudflare.** Public pages already send `Cache-Control: public, max-age=300` to strangers (`apps/api/src/public/responses.ts`; search pages 60 s) and `private, no-store` to members. One Cloudflare cache rule is enough: host is the app host, the path starts with `/p/`, and the cookie does not contain `gobbit_session` → eligible for cache, respect the origin TTL. Crawlers and link-preview bots then stop reaching the single API process. No code change.
  - Edits show within 5 minutes, which browsers already accept today. A take-down that cannot wait is a manual purge (by URL or prefix, free on every plan) in the take-down runbook. A purge call from `purgeDeck` is only worth adding if 5 minutes ever hurts (free plan: 25 purge requests in a bucket, refilled 5 a minute).
  - Not `/welcome`: Umami is checked against `landing.render` (D231), and edge hits would never be counted.
  - Track J: the rule has to cover the custom hostnames too.
  - Verify: a second anonymous request shows `cf-cache-status: HIT`; a signed-in request is still redirected to the app; public pages set no cookie **(verify)**, since Cloudflare does not cache a response that sets one.
- [x] **L2. Embedding sweep every 10 minutes** (#294)**.** `EMBED_SWEEP_CRON` to `*/10 * * * *` and `EMBED_SWEEP_BATCH` from 50 to 500 (`packages/shared/src/search/constants.ts`), so it still drains 3,000 cards an hour after an outage or a model change. Writes already enqueue their own embedding after commit; the sweep only heals misses, so a missed card is text-search-only for at most 10 minutes. E2E tier: none.
- [x] **L3. Job polling** (#294)**.** Not a blanket 60 s. pg-boss polls each of the 19 queues every 2 s by default; the three people wait on have two pollers each (`WORKER_CONCURRENCY`), so about 11 small queries a second when idle with everything configured. That is cheap on an always-on database, but it is noise in the query stats.
  - **Scheduled queues** (16 sweeps, checks and prunes, `reminder-sweep` included): `pollingIntervalSeconds: 30`. A cron fires at most once a minute, so 30 s adds at most 30 s of delay. Reminders stay well inside the 3-minute warning.
  - **Queues people wait on** (`ingest`, `embed-item`, `link-snapshot`): keep 2 s. At 60 s, a share would take up to a minute to show in the review queue.
  - Result: about 3.5 polls a second when idle instead of about 11. E2E tier: none.
- [x] **L4. Sign-in without magic links** (058, #220; 065, #264) (decided Nov 16; a spec-kit feature, next free number). Registration with username and password (the address confirmed before the account works), or with Google. Sign-in with either.
  - **Recommendation: ship Google first.** It stores no passwords and sends no mail (Google vouches for the address). Add passwords second.
  - **Mail does not go away:** password sign-up confirmation, password reset, invites and the waitlist all still send mail. Sessions last 90 days (`SESSION_TTL_DAYS`), so sign-in links are not where mail volume comes from. Launch cohorts are: waitlist confirm, invite and first sign-in are about 3 mails a person, so the 100-a-day cap admits about 33 new people a day. K shows which kind dominates. If the cap bites before L4 ships, the Resend paid plan is the quick lever.
  - **Passwords bring:** a hashing library (Argon2id, new dependency); reset by mail, which is a magic link that lands on "set password", so that part of the code stays; rate limits and lockout; sessions revoked on password change; a decision event for every refusal (constitution VIII).
  - **It touches:**
    - Registration gate: `users.service.register` gets new reasons; waitlist mode still holds, so an unknown Google account joins the waitlist.
    - H7 invites: accepting an invite registers by either method; what happens when the Google address differs from the invited one.
    - Spec `046` usernames: username sign-in needs them first.
    - Track J: Google redirect URIs are per host, so either OAuth runs on the main domain and hands the session over, or each custom host is registered.
    - Existing users: they keep a "mail me a link" fallback until they have set a method.
  - Before stage 4 (waitlist cohort), where mail volume peaks.
  - E2E tier: smoke for sign-up and sign-in by password; full for Google (faked provider) and reset.
  - Part 2 started → [`065-password-sign-in`](specs/065-password-sign-in/spec.md)
- [x] **L5. Prune sign-in links and sessions** (#295)**.** A daily `prune-sign-ins` job deletes sign-in links 3 days after they expire and sessions 1 day after they expire or are revoked (code constants, no env var). Nothing deleted either before, and both hold personal data. E2E tier: none.

## Order

Decided Nov 16. Everything in this file ships; this is the order, by importance. The first audience is **alpha** (stage 3): testers we know personally, invited, who give feedback. Then the waitlist cohort (stage 4), then public (stage 5).

What matters, in this order:

1. People find usable information.
2. The app is inviting and easy: content reads right in Hebrew, right to left, and navigation is fluent.
3. We see every limit and failure as people start using it.
4. Onboarding and first use are clear, with as little to figure out as possible.
5. Then everything that improves or expands the basics.

Mandatory items (backups, privacy) come first in their simplest compliant form and get their full form before the stage that needs it. Progress is ticked in the tracks above; this list only sequences them. "Spec" means a spec-kit feature; the rest are small fixes, configuration or process.

### Now, alongside everything

- B2, B3 and C1: they shape the importer and the content. Track C writing runs in parallel with all of the below.
- H1: settle its open points, including whether a deck invite skips waitlist approval (shared by H7, H12 and L4).
- A7 as a small fix ahead of the Import v2 spec: it is a bug in bulk publish, not only an import problem.
- L1–L3 (small fixes).

### Stage 3 — Alpha

1. **Usable information.** Import v2 (spec; Track A) PR 1: A1, A2 (text and link fields), A3, A5, A6, A8, A9, A10. PR 2: A4 (media; cards can get media after the first seeding). Then B1, B4, B5, H2, H3 and D1–D5.
2. **Reads right, moves fluently.** D7 with its E2a fixes; E4.
3. **Off the home lab.** I1–I10, so testers never meet the old hostname and never have to sign in again or reinstall.
4. **Monitoring.** K2–K4 on the VM, alerting from logs and exporters (decision events are already log lines). K1 (spec) follows in stage 4, unless mail sends cannot be counted from logs **(verify)**; then K1 comes here, since sign-in stops at the mail cap.
5. **Getting in.** H11 (spec); H6 as an amendment to `046-user-profile` (spec only so far); H12 (spec; assumed to ride on today's deck-invite registration, to check in its spec); H8a (spec).
6. **Mandatory basics.** E5 (I5 restore rehearsed), E7a, E9, E3a.
7. Invite the testers.

### Stage 4 — Waitlist cohort

1. Alpha feedback fixed, as small fixes or against the matching spec.
2. E2b Hebrew chrome (spec), the surfaces new people meet first.
3. H7 (spec), then the rest of H8 (spec).
4. L4 Google sign-in (spec).
5. K1 (spec), if not done in stage 3.

### Stage 5 — Public

1. E1, E6 and L1 checked on the public host.
2. E7b self-serve export and delete (spec).
3. The rest of the reader in Hebrew (E2b).
4. Track J (spec, Phase 12), then switch the deck to public and share the custom-domain link. If Track J slips, go public on the product domain and add the custom domain later; the J6 redirects keep those links working.

### After launch — improve and expand

H5 suggesting (spec), E3b report a problem (spec), password sign-in (L4, second spec), and Track F (staleness watcher, gap detection, like and useful, copy a card into your own deck). Last of all, suggest a card without an invite (G12).

## Open decisions

- A5: transliterate Hebrew slugs or require an explicit slug (decided Nov 19: automatic address, a typed one wins; D445).
- A8: env-tunable cap or an owner exemption (decided Nov 19: a tunable daily cap, no exemption; D447).
- B3: location as categories or something new (decided Dec 31: a new location field, B6).
- E: Hebrew chrome (decided Nov 16: right to left correct for alpha (E2a); Hebrew labels before the cohort, the surfaces new people meet first; the rest of the reader before public (E2b)).
- F: "suggest a card" (decided Nov 16: after the launch basics, see Order; Dec 23: moved to the very end of the list).
- Whether the import can target an existing card later (G14), should the seed file need a second pass (decided Dec 31: no; edit cards in the app, or discard the import and run it again).
- I1: Hetzner or another VM provider (decided: one small paid VM, Postgres on it, deployed by Dokploy as a remote server).
- I2 and J2: the product domain and the community domain (decided: both are live).
- Track J: custom domain (decided Nov 16: required before public, not for alpha or the cohort).
- H2: your own user or a dedicated community user as the deck's owner; who holds its mailbox (decided Dec 31).
- Members-only categories on a public deck: stub in `PLAN.md` Phase 17, not urgent.
- H7: whether a deck invite skips waitlist approval (decided Nov 29: yes, as today; 055 Clarifications).
- H12: whether a reusable deck join link is ever wanted (not now), and the cap on open invite links per deck (decided: 10 by default, `INVITE_LINKS_WAITING_MAX`).
- L4: Google first, passwords second (recommended), or both together; whether existing users keep a mail-me-a-link fallback; what happens when an invite is accepted with a Google address other than the invited one (decided in 058 and 065, both merged).

## To verify

- Whether a phone number in a card body becomes a tappable link on public pages.
- How the review screen behaves for a proposal with no category before Publish is pressed (the API answers 422).
- Whether the Cloudinary plan and the media sweep settings fit a few hundred seed images.
- Every price in Track I, on the provider's own page.
- That `dokploy-network` exists on a Dokploy remote server, and whether Dokploy's database backups run there.
- Grafana Cloud free plan limits, alerting included, on Grafana's own pricing page.
- That public pages set no cookie (Cloudflare does not cache responses that do).
- Umami Cloud's monthly event limit and whether its API reports usage; Cloudflare GraphQL Analytics on the free plan.
- The exact fields of Cloudinary's `usage` response; whether the Resend usage API has left private beta.

## Sources

Track I prices and features, read Nov 16 (mostly third-party summaries; confirm on the provider's page):

- Dokploy remote servers: <https://docs.dokploy.com/docs/core/remote-servers>
- Hetzner price adjustment: <https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/>
- EU VPS comparisons: <https://www.eucloudcost.com/cheapest-vps-europe/>, <https://sliplane.io/blog/top-5-cheap-vps-providers>
- Managed Postgres prices: <https://dev.to/abhijais1/managed-postgres-pricing-in-2026-eight-providers-compared-3do1>, <https://neon.com/pricing>
- Cloudflare rate limiting rules: <https://developers.cloudflare.com/waf/rate-limiting-rules/>
- Cloudflare for SaaS plans: <https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/>
- Cloudflare free plan summary: <https://costbench.com/software/cdn-edge/cloudflare/free-plan/>

Track K and L, read Nov 16:

- Grafana Cloud free plan (third-party summaries): <https://costbench.com/software/observability/grafana-cloud/free-plan/>, <https://last9.io/blog/grafana-cloud-pricing/>
- Cloudflare purge for all plans and its rate limits: <https://developers.cloudflare.com/changelog/post/2025-04-01-purge-for-all/>, <https://blog.cloudflare.com/instant-purge-for-all/>
- Cloudinary usage limits and the Admin API `usage` method: <https://cloudinary.com/documentation/developer_onboarding_faq_usage_limits>
- Resend usage API (private beta) and quota headers: <https://resend.com/docs/api-reference/usage/retrieve-usage>, <https://www.resend.com/docs/api-reference/rate-limit>
- OpenRouter credits: <https://openrouter.ai/docs/api/api-reference/credits/get-remaining-credits>
