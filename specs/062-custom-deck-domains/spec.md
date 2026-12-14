# Feature Specification: Custom deck domains

**Feature Branch**: `062-custom-deck-domains`

**Created**: 2026-12-10

**Status**: Draft

**Input**: User description: "Custom deck domains (go-list Track J, J1 with demos J3–J9, plus H10; PLAN.md Phase 12)"

Roadmap: the first communal deck launch, stage 5 (public): [`community-go-list.md`](../../community-go-list.md) Track J (J1, with J3–J9 as its demos and J9's white-label finish) and H10, [`PLAN.md`](../../PLAN.md) Phase 12. `PLAN.md` points to `docs/plans/custom-domains.md` and decisions D84–D91, but that file is not in the repository; the Phase 12 rules and demos in `PLAN.md` are the source. Builds on Phase 8 public pages, [`054-hebrew-chrome`](../054-hebrew-chrome/spec.md) and [`061-hebrew-reader`](../061-hebrew-reader/spec.md) (languages), [`052-invite-by-link`](../052-invite-by-link/spec.md) and [`055-one-registration-flow`](../055-one-registration-flow/spec.md) (invites and the registration gate), [`057-full-user-onboarding`](../057-full-user-onboarding/spec.md) (FR-011: "Open my deck" leads to the main app), [`058-google-sign-in`](../058-google-sign-in/spec.md) (FR-017: Google only on the main host) and [`060-export-and-delete`](../060-export-and-delete/spec.md) (hand-over, waiting and offline decks).

## Background

What exists today:

- **One origin.** The app, the API, public pages (`/p/<slug>`), share previews (`/s/<id>`), the landing page and the sitemap all answer on one host. Every link the server builds (mails, share URLs, canonical and `og:url`, sitemap) comes from configuration, never from the request's `Host`.
- **The root** shows the landing page to a visitor with no session cookie and the app otherwise.
- **Sessions** are one kind: a session acts on everything its person can reach. "Sign out everywhere" ends all of them.
- **Platform admins** (`PLATFORM_ADMINS`) have an admin area in the app: the waitlist and the decks waiting for an owner (060).
- **Deck language** (054) decides the way-in surfaces and public pages; the signed-in reader follows the person's reader language (061).
- **The installed app** has one fixed name, icon and share target, and works offline from its cached data.
- **Google sign-in** (058) answers only on the main host.
- **Per-origin state** in the browser: the session cookie, a visitor's analytics consent, push subscriptions, the offline cache and drafts are all held per origin.

No deck can be reached under its own domain.

## Clarifications

### Session 2026-12-10

- Q: Can owners and maintainers run deck admin on the custom domain (members and invites, deck settings, review and publish), or only on the main domain? → A: Everything about the deck works there. A custom domain is a white-labelled Gobbit narrowed to one deck: every deck-level action (reading, cards, review and publish, import, categories, deck settings, members, invites and roles, the activity log, hand-over and deleting the deck) works on it for whoever's role allows it. Only account-wide actions go to the main domain.
- Q: Where do a deck's reminder and event notifications link when its domain is active, and can the custom-domain app get push? → A: The custom domain gets the full experience: notifications and their mails link there, and the custom-domain app can turn on push for this deck. While the domain is active nothing works for this deck on the main domain, except platform admin work; the main app shows the deck only as a link to its domain. This amends PLAN Phase 12's "main-domain `/d/<slug>` keeps working for signed-in members".
- Q: While a deck's domain is active, can send-in tokens (iPhone Shortcut, email-in) still send into it? → A: Yes. Account and platform features work across domains, so a person feels one platform as far as possible: their send-in tokens keep sending into the deck, and the proposals are reviewed on the custom domain.
- Q: Should moving between the main domain and a deck's custom domain carry the sign-in across? → A: One way only. A member signed in on the main domain who opens the deck's domain from the main app arrives signed in, through a single-use, short-lived hand-off that creates a new session on the custom domain, limited to that deck. Nothing on a custom domain can create a main-domain session; going back uses the person's main-domain session, or a sign-in there. There is one account per person: someone who first signed up on a custom domain is the same account when they sign in on the main domain.

### Session 2026-12-12 (security review)

- Q: Should a failed domain whose CNAME points back at the service turn active again by itself? → A: No. Restoring needs a platform admin's approval: a domain that failed may have changed hands, and an admin confirms with the community first.
- Q: Can staging and production (or any two environments) affect each other's domains? → A: No. Environments are disconnected: each has its own Cloudflare zone and token, and nothing in one can change or delete another's domains.
- Q: Do share and invite links on the main domain redirect permanently? → A: Public pages do. Share and invite links redirect temporarily and uncached, because they can carry a token and must never stay cached pointing at a domain that may change hands.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Assign a domain to a deck (Priority: P1)

The community wants its deck at `info.ourcommunity.org`. A platform admin opens the domains screen in the admin area, picks the communal deck, enters the hostname and gets one instruction: add a CNAME record pointing at the target shown. The community's DNS person adds it. Without anyone touching the hosting provider by hand, the domain turns from pending to active once the record is in place and the certificate is issued. The deck's owners see the domain and its status in deck settings, read-only.

**Why this priority**: nothing else in this feature works without an active domain.

**Independent Test** (PLAN Phase 12 demo 1, go-list J3): as an admin, assign `recipes.<test domain>` to a shared deck and read the CNAME instruction; add the record; the domain becomes active on its own. A non-admin gets "not found" on the screen and its actions; assigning to a personal deck is refused.

**Acceptance Scenarios**:

1. **Given** a platform admin and a shared or communal deck with no domain, **When** they assign a subdomain hostname, **Then** the domain is recorded as pending and the screen shows the exact CNAME record to add.
2. **Given** a pending domain whose CNAME now exists, **When** the status is next checked (on a schedule, or when the admin asks), **Then** it becomes active with a valid certificate, with no manual step at the hosting provider.
3. **Given** a personal deck, an apex domain, a hostname already assigned, a deck that already has a domain, or the main domain or any name under it, **When** an admin tries to assign it, **Then** it is refused with the reason.
4. **Given** someone who is not a platform admin, **When** they open the domains screen or call its actions, **Then** they get "not found".
5. **Given** an owner or co-owner of a deck with a domain, **When** they open deck settings, **Then** they see the hostname and its status (pending, active, failed) and cannot change it.

---

### User Story 2 - A stranger on the deck's domain (Priority: P1)

Someone taps `https://info.ourcommunity.org/` on a phone on mobile data. They see the deck's public categories under the deck's name, with a valid certificate, in the deck's language. A card opens at `/i/<id>`, a category at `/c/<slug>`, search at `/search`; no `/p/<slug>` or `/d/<slug>` prefix. Nothing else in Gobbit is reachable there: no other deck, no landing page, no personal deck.

**Why this priority**: for a public communal deck, strangers are most of the audience, and this is what the domain is for.

**Independent Test** (demo 2, go-list J4): with an active domain on a public communal deck, open the root, a category, a card and a search there; each shows this deck's public content only. Ask for another deck's slug, `/d/me` and a card from another deck: each is "not found". A host pointed at the service but not assigned and active gets a "misdirected request" answer.

**Acceptance Scenarios**:

1. **Given** an active domain on a public communal deck, **When** a visitor opens its root, **Then** they see the deck's public page under the deck's name, in the deck's language, exactly as the main domain's public page shows it, with this host's paths.
2. **Given** that host, **When** a visitor asks for any other deck, a personal deck, a card or category of another deck, or the landing page, **Then** the answer is "not found" and reveals nothing about whether it exists.
3. **Given** a shared (not public) deck with an active domain, **When** a visitor opens the root, **Then** they see a sign-in screen named for the deck, and no content.
4. **Given** a host that points at the service but is not an active assigned domain, **When** anyone requests any path, **Then** the answer is "misdirected request" and no deck, link or page is built from that host.
5. **Given** the deck's domain, **When** a visitor uses public search, **Then** it searches this deck only, under the same limits as public search on the main domain.

---

### User Story 3 - A member on the deck's domain (Priority: P1)

Maya, a reader of the communal deck, opens the deck's domain and asks for a sign-in link there. The mail's link points at the deck's domain and lands her on the deck there; she reads, searches and favourites as in the main app. That session can act only on this deck: it lists only this deck, and anything about her whole account (her personal deck, other decks, profile and settings, export, delete, sign out everywhere, admin) opens on the main domain, where she uses her main-domain session or signs in there to the same account. Coming the other way, from the main app to the deck's domain, she arrives signed in. Her main-domain session is unaffected by anything she does on the deck's domain.

**Why this priority**: the deck owner controls the domain's DNS, so a session captured there must never open the whole account (PLAN Phase 12 rule). This is the security core of the feature.

**Independent Test** (demo 3, go-list J5, H10): request a sign-in link on the custom domain; the mail links to the custom domain and lands on the deck; add a card as an editor. That session's deck list holds only this deck; "sign out everywhere", profile changes, export and other decks are refused; the person's main-domain session still works. The sign-in screen there offers no Google option.

**Acceptance Scenarios**:

1. **Given** the sign-in screen on an active custom domain, **When** a person asks for a sign-in link, **Then** the mail's link points at that domain and, once opened, signs them in there and opens the deck.
2. **Given** a session created on a custom domain, **When** its person does anything in this deck their role allows (read, create and edit cards, review and publish, import, categories, deck settings, members, invites and roles, the activity log, hand-over, deleting the deck), **Then** it works as in the main app.
3. **Given** a session created on a custom domain, **When** it is used for anything about another deck, the personal deck, the account (profile, settings, send-in tokens, export, account deletion, sign out everywhere) or the admin area, **Then** it is refused, and the screen offers to continue on the main domain instead.
4. **Given** a session created on a custom domain, **When** it lists decks, **Then** it sees only this deck.
5. **Given** a session created on a custom domain, **When** it is used on the main domain or on another custom domain, **Then** it does not work there; a main-domain session does not work on a custom domain either.
6. **Given** a member on the custom domain, **When** they choose "Open my deck" (057) or any account action, **Then** they are taken to the main domain, never shown their personal deck on the custom domain.
7. **Given** the sign-in screen on a custom domain, **When** it shows, **Then** it offers no Google option (058 FR-017), and it reads in the deck's language.
8. **Given** a member who is signed in on the main domain, **When** they open the deck's domain for the first time, **Then** they arrive signed in there through a single-use, short-lived hand-off that creates a new session limited to this deck; a used, expired or tampered hand-off signs nobody in and shows the sign-in screen.
9. **Given** an address with no account asking for a sign-in link on the custom domain, **When** the registration gate (055) applies, **Then** it is handled exactly as on the main domain (in waitlist mode the address joins the waitlist and the screen says so in the deck's language); the waitlist's confirm link and any later waitlist invite open on the main domain, as the waitlist is not part of the deck.
10. **Given** a person who first signed up on a custom domain, **When** they sign in on the main domain with the same address, **Then** it is the same account (their personal deck, profile, and this deck in their deck list as a link to its domain).
11. **Given** a session on a custom domain, **When** anything there tries to start a session on the main domain or on another custom domain, **Then** nothing does: there is no hand-off in that direction.

---

### User Story 4 - Links follow the deck (Priority: P2)

Once the domain is active, every link Gobbit makes for the deck uses it: share links and their chat previews, invite mails and invite links, sign-in mails asked for on that host, the sitemap and canonical addresses. Old links on the main domain to the deck's public pages and shares move there permanently.

**Why this priority**: the community shares one address; without it, links fork between two domains and search engines index both.

**Independent Test** (demo 4, go-list J6): share a card from the custom domain and from the main domain: both share URLs and their previews (`og:url`, canonical, site name) name the custom domain. An old main-domain `/s/<id>` and `/p/<slug>/i/<id>` link answer a permanent redirect to the custom domain. An invite to the deck arrives with a custom-domain link.

**Acceptance Scenarios**:

1. **Given** an active domain, **When** a member shares a card from either domain, **Then** the share URL and its preview's canonical address, `og:url` and site name use the custom domain.
2. **Given** an active domain, **When** anyone opens the deck's public pages or a share link of its cards on the main domain, **Then** they get a permanent redirect to the same page on the custom domain.
3. **Given** an active domain, **When** a member opens the deck in the main app (`/d/<slug>`, a deck list, a bookmark), **Then** they are sent to the same place on the custom domain, and nothing about the deck can be done from a main-domain session.
4. **Given** an active domain, **When** an owner sends a mail invite or creates an invite link for the deck, **Then** the link points at the custom domain, and accepting it there signs the person in on that domain.
5. **Given** an active domain on a public deck, **When** a search engine reads the sitemap or a page's canonical address, **Then** every deck URL names the custom domain, and the main domain's sitemap no longer lists the deck.
6. **Given** a domain that is pending or failed, **When** any of these links are made, **Then** they use the main domain, as today.

---

### User Story 5 - Removal and dangling DNS (Priority: P2)

The community moves to another domain, or its DNS record is deleted by mistake. A removed or failing domain stops answering for the deck, its links go back to the main domain, and nobody signed in there keeps a working session.

**Why this priority**: a domain left answering after its owner lost control of the DNS is the classic takeover; this closes it.

**Independent Test** (demo 6, go-list J8): delete the CNAME; within a day, or when the admin re-checks, the domain is failed, the host shows "not connected", and new links use the main domain. Remove the domain: its sessions stop working and the host answers "misdirected request".

**Acceptance Scenarios**:

1. **Given** an active domain whose CNAME no longer points at the service, **When** the status is next checked (at least daily) or the admin re-checks it, **Then** it becomes failed, every session created on it stops working, the host shows a "not connected" page with no deck content, new links use the main domain, and the main-domain redirects stop.
2. **Given** a failed domain whose CNAME is restored, **When** a platform admin restores it, **Then** it becomes active again; checks alone never restore it. Sessions, sign-in links and invite links ended by the failure stay ended, and members sign in again there.
3. **Given** a platform admin, **When** they remove a deck's domain, **Then** every session created on that domain stops working, the host answers "misdirected request", and links use the main domain from then on.
4. **Given** a deck with a domain that is deleted, erased, or goes offline (060), **When** that happens, **Then** its host stops showing the deck the same moment; deleted and erased decks lose the domain.
5. **Given** a deck with a domain that is handed over or waits for an owner (060), **When** that happens, **Then** the domain stays as it is.

---

### User Story 6 - Install and offline on the deck's domain (Priority: P3)

Maya adds the deck's domain to her home screen. The icon is labelled with the deck's name; it opens on the deck; in airplane mode it opens and shows the last category she read.

**Why this priority**: the community app should look like the community's; it matters less than reaching and trusting the domain.

**Independent Test** (demo 5, go-list J7): install the custom domain on an Android phone; the icon carries the deck's name; go offline; it opens on the last-viewed category.

**Acceptance Scenarios**:

1. **Given** an active domain, **When** a person installs it from the browser, **Then** the installed app is named after the deck and opens on the deck.
2. **Given** the installed custom-domain app with data already read, **When** it opens offline, **Then** it shows the last-viewed category, as the main app does offline.

---

### Edge Cases

- **A deck made private, or a communal deck's public switch turned off**: strangers on its domain see the sign-in screen (Story 2, scenario 3); members are unaffected.
- **A deck renamed or its language changed**: the host's title, site name and installed name follow on the next load; the hostname does not change.
- **Slug change**: custom-domain URLs carry no slug, so they keep working; main-domain redirects follow the new slug.
- **A member of several decks with domains**: they sign in once per domain; each session sees only its deck.
- **A member removed from the deck**: their session on its domain stops reaching anything, as on the main domain, and the domain shows them the sign-in screen.
- **Account closed (060)**: sessions on every domain end, as all sessions do.
- **Notifications** (reminders, events, push): while the domain is active, this deck's notifications and their mails link to the custom domain, and push for them comes only to devices that turned it on in the custom-domain app; main-app push subscriptions stop getting this deck's notifications. While the domain is pending or failed, they work from the main app as today.
- **Visitor analytics consent** is held per host, so a visitor is asked once on the custom domain even if they answered on the main domain; members answer once per account, as today.
- **Offline drafts and the offline cache** are per host; drafts started on the main domain are not on the custom domain.
- **Sharing into the deck from the installed custom-domain app** (the share target and the paste box): proposes into this deck only, under the same rules as sharing into it from the main app.
- **Ask (cited answers)**: works for signed-in members on the custom domain for this deck only, under the same rules as in the main app; never for strangers.
- **MCP** (PLAN Phase 13, not built): a custom domain answers "not found" for it.
- **The main domain itself, or its subdomains, entered as a custom domain**: refused (Story 1).
- **Two decks asking for the same hostname**: the second is refused; a hostname is free again only after it is removed.
- **A request with a `Host` the service does not know**: "misdirected request"; no URL is ever built from it.
- **The deck owner repoints the CNAME to their own server**: they can capture only what is sent to that host: sessions there act on that deck only, and removal or failure revokes them.

## Requirements *(mandatory)*

### Functional Requirements

FR ids are stable once referenced, so they are grouped by topic, not numbered in order.

**Assigning a domain**

- **FR-001**: A platform admin MUST be able to assign one hostname to a shared or communal deck from the admin area, and see each domain's deck, hostname, status (pending, active, failed) and the CNAME record to add. Everyone else MUST get "not found" for the screen and its actions.
- **FR-002**: Assignment MUST be refused, with a reason, for a personal deck, an apex domain (subdomains only), a hostname already assigned, a deck that already has one, and the main domain or any name under it. One deck per domain, one domain per deck.
- **FR-003**: A domain MUST turn active only after its CNAME points at the service and a valid certificate is issued, with no manual step at the hosting provider. Its status MUST be re-checked at least daily and whenever an admin asks.
- **FR-004**: Owners and co-owners MUST see the deck's hostname and status in deck settings, read-only.
- **FR-005**: A platform admin MUST be able to remove a domain. Removal, and a domain turning failed (FR-021), MUST end every session created on it at once; a restored domain does not bring them back.

**Serving the deck on its domain**

- **FR-006**: An active domain MUST serve exactly one deck at its root, with paths that carry no deck prefix: the deck, its categories, its cards, search, sign-in, and the reader screens for that deck. Nothing about any other deck, the personal deck, the landing page or the waitlist screens MUST be reachable on it, and "not found" there MUST NOT reveal whether something exists.
- **FR-007**: Strangers on an active domain MUST see exactly what the deck's public pages show on the main domain today (same allow-list, same limits, same language rule), and nothing for a deck that is not public beyond its sign-in screen.
- **FR-008**: A request for a host that is not an active assigned domain or the main domain MUST be answered "misdirected request". A failed domain MUST show a "not connected" page with no deck content. No URL MUST ever be built from the request's host.

**Sessions on a custom domain**

- **FR-009**: A sign-in link asked for on a custom domain MUST point at that domain, and the session it creates MUST work only on that domain and only for that deck. Sessions from the main domain or another domain MUST NOT work there.
- **FR-010**: A custom-domain session MUST be allowed every deck-level action its person's role allows on that deck, as in the main app: reading, search and Ask, favourites, cards, sharing and paste into this deck, review and publish, import, categories, deck settings, members, invites and roles, the activity log, hand-over and deleting the deck, plus the consent answer and the welcome (053). It MUST be refused every account-wide action (profile and settings, other decks, the personal deck, send-in tokens, export, account deletion, sign out everywhere, platform admin) and MUST list only its deck.
- **FR-011**: Any account action or "Open my deck" (057 FR-011) on a custom domain MUST lead to the main domain, using the person's main-domain session, or a sign-in there to the same account if they have none; a custom domain MUST NOT create a main-domain session.
- **FR-024**: A member signed in on the main domain who opens the deck's domain from the main app MUST arrive signed in, through a single-use, short-lived hand-off bound to that deck and host, which creates a new custom-domain session under FR-009. A used, expired, tampered or wrong-host hand-off MUST sign nobody in. A person has one account across all domains: an account first created on a custom domain is the same account on the main domain.
- **FR-012**: Google sign-in MUST NOT be offered or accepted on a custom domain (058 FR-017); this feature adds that test.
- **FR-013**: The registration gate (055) MUST apply on a custom domain exactly as on the main domain; waitlist mails and their links stay on the main domain, in English (054). Sign-in and invite surfaces there MUST read in the deck's language (054); the signed-in reader follows the person's reader language (061).

**Links follow the deck**

- **FR-014**: While a deck's domain is active, every link the service builds for the deck MUST use it: share URLs and previews (canonical, `og:url`, site name), public page links, invite mails and invite links, sign-in mails for this deck, reminder and event notifications and their mails, the sitemap and canonical addresses. While pending or failed, they MUST use the main domain.
- **FR-015**: While a deck's domain is active, nothing about the deck MUST work from the main domain: its public pages there MUST answer a permanent redirect, and its share and invite links a temporary, uncached one, to the same page on the custom domain, its app pages MUST send members to the same place on the custom domain, every deck action from a main-domain session MUST be refused, and main-domain deck lists MUST show it only as a link to its domain. Platform admin work (domains, waiting decks) and account-wide features that cover the deck stay on the main domain and keep working for it: export, account deletion and its heirs (060), and send-in tokens sending into the deck. While the domain is pending or failed, the deck works on the main domain as today.
- **FR-023**: The custom-domain app MUST be able to turn on push for its deck; push for that deck's notifications MUST go only to those devices while the domain is active.
- **FR-016**: The main domain's sitemap MUST NOT list a deck whose domain is active; the custom domain's sitemap MUST list only its deck.

**White-label**

- **FR-017**: On a custom domain, the page title, `og:site_name`, the installable app's name and its start page MUST use the deck's name and open on the deck. Pages there MUST carry a "Powered by Gobbit" footer. Mail senders stay Gobbit.
- **FR-018**: The installed custom-domain app MUST open offline on what was last read, as the main app does.
- **FR-019**: The privacy notice and take-down contact MUST be reachable from a custom domain. Analytics MUST count the custom host as its own host, under the same consent rules.
- **FR-020**: A custom domain MUST answer "not found" for MCP and its sign-in documents (PLAN Phase 13).

**Lifecycle**

- **FR-021**: A domain whose CNAME stops pointing at the service MUST become failed on the next check, which ends its sessions (FR-005) and every unused sign-in link and invite link that named it, after which FR-014–FR-016 fall back to the main domain. A failed domain MUST become active again only when a platform admin restores it, after its CNAME points at the service again.
- **FR-025**: Environments (production, staging, local, test) MUST NOT be able to change or remove each other's domains, sessions or links.
- **FR-022**: A deck that goes offline (060) MUST stop showing on its domain at once. A deleted or erased deck MUST lose its domain, ending its sessions. A hand-over or a deck waiting for an owner (060) MUST NOT change the domain.

### Accountability

Every decision below writes a named decision event or a same-transaction audit row (ids, hostnames and keyed hashes only; never a person's address).

- **Domain changes** (assigned, refused with reason, activated, failed, restored by an admin, removed, dropped with its deck): an audit row with the deck, hostname, old and new status and the actor (admin id or system check; a restore always names the admin). A domain that stays pending or failed longer than an operator-tunable time alerts the operators.
- **Sessions refused on a custom domain** for an account-wide action, or used on the wrong host: a decision event per refusal (`reason`: account action, other deck, wrong host). A spike alerts.
- **Hand-offs** to a custom domain: a decision event per hand-off accepted or refused (`reason`: used, expired, invalid, wrong host, not a member). A spike of refusals alerts.
- **Sessions ended by a domain's removal or failure**: one decision event with the count.
- **Misdirected requests** (unknown host): counted, not per request (no person behind it), so a mis-pointed hostname shows on the dashboard.
- The plan's Accountability table says how each is watched and alerted.

### Key Entities

- **Deck domain**: a hostname assigned to one shared or communal deck; its status (pending, active, failed), when it was assigned, last checked and last changed, and by whom.
- **Scoped session**: a session created on a custom domain; it carries its domain and acts on that deck only.
- **Sign-in hand-off**: a single-use, short-lived grant from a main-domain session to one deck's custom domain; it creates one scoped session and is then spent.
- **Domain change record**: who assigned, removed or changed a domain's status, when and why.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An admin assigns a domain in under 2 minutes, and it turns active within 1 hour of its CNAME being in place, with nobody touching the hosting provider.
- **SC-002**: On an active domain, 100% of requests for any other deck, the personal deck or account-wide actions are refused, checked by an automated test over every route.
- **SC-003**: After a domain is removed or turns failed, 0 sessions created on it work, from the next request.
- **SC-004**: A deleted CNAME turns the domain failed within 24 hours, and from then on 0 new links name it.
- **SC-005**: With a domain active, every share link, preview, invite, notification and sitemap entry for the deck names the custom domain, 100% of main-domain deck actions for it are refused, and every old main-domain public link reaches the same page there in one redirect.
- **SC-006**: A stranger on a phone on mobile data sees the deck's first page on its domain within 3 seconds.
- **SC-007**: The installed custom-domain app shows the deck's name and opens offline on the last-viewed category.

## Assumptions

- **One spec for Track J.** J3–J8 are this spec's stories (demos 1–6) and J9 its white-label requirements; the plan splits the work into small PRs. J2 (choosing the community's domain) and J10 (sharing only custom-domain links at launch) are operator steps, not code.
- **Hosting.** The plan follows the Phase 12 rule: Cloudflare for SaaS issues certificates and routes custom hostnames to the service, with a catch-all route at the origin. J1 asks the plan to re-check this against the Track I target (VM, tunnel) and to confirm Cloudflare for SaaS's free custom-hostname allowance (**verify**); neither is asserted here.
- **Depends on E7a and E9** for FR-019: the privacy notice and take-down contact must exist to be linked; until then FR-019 links what exists.
- **Depends on Track I**: the main domain must be final and the hostnames route to the new origin. The spec can be planned before that; demos run only after it.
- **Who assigns**: platform admins only (PLAN Phase 12); owners see but do not change. A self-serve owner flow is out of scope.
- **H10, the personal deck on a custom host**: answered by 057 FR-011 and FR-011 here: "Open my deck" and account actions lead to the main domain, to the same account. Sign-in carries over one way only (main domain → custom domain, FR-024), because the deck owner controls the domain's DNS: a captured custom-domain session or hand-off reaches only that deck.
- **Google sign-in**: main domain only (058 FR-017). A person who signs in only with Google signs in by link on the custom domain.
- **Invite links (052)** made while a domain is active point at it and sign the person in there.
- **Send-in tokens** (iPhone Shortcut, email-in) stay account-wide and are managed on the main domain; they keep sending into a deck whose domain is active, and its proposals are reviewed on the custom domain.
- **The landing page and waitlist** never show on a custom domain; the registration gate still applies to unknown addresses there.
- **Settings and admin** are main-domain only, in English as today.
- **Analytics consent** for visitors is per host (browser storage); members' consent is per account and carries over.
- **MCP** (Phase 13) does not exist yet; FR-020 holds trivially until it does, and Phase 13 adds the test.
- **No new env vars** are assumed; any the plan needs (for example the hosting provider's credentials for custom hostnames) go to the maintainer for approval first (constitution VII).
- **Out of scope**: apex domains, more than one domain per deck, personal decks, a custom mail sender, an owner-facing domain setup flow, custom domains for MCP, and moving a domain between decks in one step (remove, then assign).
