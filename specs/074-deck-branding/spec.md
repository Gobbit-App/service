# Feature Specification: Deck branding

**Feature Branch**: `074-deck-branding`
**Created**: 2027-01-01
**Status**: Draft
**Input**: User description: "First phase of visual white-labeling. On a deck's own custom domain the deck shows its own logo and colours in place of Gobbit's. One brand colour is calculated into several separate colours (accent, button, etc.) as a recommendation the owner can override. Own domain only. The logo also reaches the browser tab icon, the install icon and share previews. Emails are out of phase 1."

## Background

A communal deck can already live on its own domain (062). There it is presented as the deck's own site: the deck's name is the site name, and Gobbit appears only as a quiet "Powered by Gobbit" line. But it still looks like Gobbit: the green accent, the Gobbit mark on public pages and on the sign-in screen, the Gobbit icon in the browser tab and on the home screen, and Gobbit's lockup on shared-link pictures.

This feature lets the deck's owners give that site its own look with two things: a logo and a brand colour.

**What exists and stays**:

- The main Gobbit site. A deck opened there looks like Gobbit, whatever its branding.
- "Powered by Gobbit" on the deck's domain, the wording of links that lead to Gobbit, and the "About" panel, which describes the Gobbit software and keeps its mark.
- Page backgrounds, text colours, card colours, category colours and fonts, on every site.
- The rule that a private card, a missing card and an invitation all share one identical neutral preview picture.

**Out of scope**: emails; background, text and card colours; fonts; custom styling code; a separate logo for the dark theme; removing "Powered by Gobbit"; rewording "Open in Gobbit" or "Send to Gobbit"; the "this address is not connected" and "too many requests" pages; branding on the main Gobbit site.

## Clarifications

### Session 2027-01-01

Answered by the maintainer:

- Q: How are colours chosen? → A: The owner picks one brand colour. The product calculates several separate colours from it as a recommendation, and the owner can override each with their own.
- Q: Where does branding show? → A: Only on the deck's own domain.
- Q: How far does the logo reach? → A: App header, public page header and sign-in screen, plus the browser tab icon, the install icon and share previews.
- Q: Are emails included? → A: No, not in this phase.

Assumed during the unattended run:

- Q: Which of the calculated colours can be overridden? → A: Four: buttons, links and accents in the light theme, links and accents in the dark theme, and the icon background. Soft backgrounds, highlights and outlines follow from them, because each one shown separately is one more way to make text unreadable. (assumed)
- Q: Can the button have a different colour in each theme? → A: No, one colour for both. Buttons are where people recognise a brand, and Gobbit's own button is also one colour. (assumed)
- Q: What happens to a colour that makes text hard to read? → A: It is refused with a readable alternative offered, not silently corrected and not merely warned about. The brand colour itself is never refused, only adjusted. (assumed)
- Q: Must a button's own colour stand out from the page? → A: Its outline must, its fill need not. Requiring it of the fill would forbid yellow and other light brands, and Gobbit's own green. (assumed)
- Q: Who can edit branding? → A: Owners and co-owners, like the deck's other settings that belong to its owners. (assumed)
- Q: Does the section show on a deck with no domain? → A: No, because nothing would change. It appears once a domain is being connected, so the look can be ready before the site opens. (assumed)
- Q: Does the logo replace the deck's name in the app's header? → A: No, it stands beside it. Not every logo contains the name, and the name is the header's heading. On public pages and the sign-in screen it takes the place of Gobbit's mark and word. (assumed)
- Q: Are pages on the deck's domain with no deck content branded, such as page not found? → A: Yes. One rule, every page there, is easier to trust than a list. (assumed)
- Q: Is a separate icon picture needed? → A: Offered but optional. A wide logo becomes tiny on a square, and only the owner can supply a better one. (assumed)
- Q: Does the "About" panel on the deck's domain change? → A: No. It gives the version and credits of the Gobbit software, so Gobbit's mark is right there. (assumed)
- Q: How fast must a change show? → A: Within 5 minutes on the next page load, like a change to the deck's name on its domain today. (assumed)
- Q: Does a branded deck that is private reveal anything? → A: Its logo and colours are visible on its sign-in screen, as its name already is. The owner is told before the first save. (assumed)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The deck's site wears its own colours (Priority: P1)

An owner of a deck with its own domain opens Deck settings, picks the community's brand colour, and sees at once how buttons, links and highlights would look in the light and the dark theme. They change one of the recommended colours that they don't like, save, and the deck's site now uses their colours for everyone.

**Why this priority**: colour is what makes the site stop looking like Gobbit, and it is useful with no logo at all.

**Independent Test**: on a deck with an active domain, set a brand colour, then open the site as a visitor and as a member in both themes and see the new colours. Open the same deck on the main Gobbit site and see Gobbit's.

**Acceptance Scenarios**:

1. **Given** an owner in Deck settings of a deck with its own domain, **When** they pick a brand colour, **Then** they see a recommended colour for each of: buttons, links and accents in the light theme, links and accents in the dark theme, and the icon background, with a live preview in both themes, before anything is saved.
2. **Given** a brand colour and its recommendations, **When** the owner changes one of them, **Then** the preview uses their colour, the item is marked as their own choice, and the other recommendations do not change.
3. **Given** an overridden colour, **When** the owner returns it to the recommendation, **Then** the recommended colour is used again.
4. **Given** an overridden colour, **When** the owner changes the brand colour, **Then** the override is kept and only the colours not overridden are recalculated.
5. **Given** an owner's own accent colour that would make text hard to read, **When** they choose it, **Then** they are told which theme it fails in, are offered the nearest readable colour, and cannot save until the problem is resolved.
6. **Given** saved colours, **When** a visitor or a member opens any page of the deck's site, **Then** buttons, links, accents, highlights and the browser's own bar use the deck's colours from the first moment the page is drawn, with no flash of Gobbit's colours.
7. **Given** saved colours, **When** the same deck is opened on the main Gobbit site, **Then** it shows Gobbit's colours.
8. **Given** a co-owner, **When** they open Deck settings, **Then** they can do all of this too; **Given** a maintainer, editor or viewer, **Then** they see no branding section and any attempt to change branding is refused.

---

### User Story 2 - The deck's logo replaces Gobbit's (Priority: P1)

The owner uploads the community's logo. Visitors see it at the top of the public pages, members see it in the app's header, and anyone signing in sees it on the sign-in screen, in place of Gobbit's mark.

**Why this priority**: together with the colours it is the minimum the maintainer asked for. The sign-in screen matters most: it is where a member decides whether this is really their community's site.

**Independent Test**: upload a logo, then open the public page, the sign-in screen and the signed-in app on the deck's domain, in English and in Hebrew, and see the logo in all three and Gobbit's mark in none of them.

**Acceptance Scenarios**:

1. **Given** an owner in Deck settings, **When** they choose a PNG, JPEG or WebP picture as the logo, **Then** it appears in the preview and, after saving, on the deck's site.
2. **Given** a file of any other kind, or a picture that is too small or too long and narrow, **When** it is chosen, **Then** it is refused with the reason and nothing changes.
3. **Given** a saved logo, **When** the public pages, the sign-in screen or the signed-in app are opened on the deck's domain, **Then** the logo is shown where Gobbit's mark was, keeps its proportions, and is announced to screen readers by the deck's name.
4. **Given** a saved logo, **When** a phone is 320 px wide and the deck's name is long, **Then** the header stays on one line and none of its buttons is pushed off or wrapped.
5. **Given** a logo that fails to load or was later rejected by the picture check, **When** a page is opened, **Then** the deck's name is shown in its place, never a broken picture.
6. **Given** a Hebrew deck, **When** its site is opened, **Then** the logo sits on the right, where the header starts, and is not mirrored.
7. **Given** a deck with colours but no logo, **When** its site is opened, **Then** the deck's name stands where Gobbit's mark and word were on the public pages and the sign-in screen, and the app's header is as it is today, all in the deck's colours.

---

### User Story 3 - The deck's icon in the tab and on the home screen (Priority: P2)

A member adds the deck's site to their phone. The icon on the home screen, the opening screen and the browser tab all show the community's logo.

**Why this priority**: it completes the impression of an own site, but only after the pages themselves are branded.

**Independent Test**: with a logo saved, open the site in a browser and see the tab icon; install it on an Android phone and on an iPhone and see the icon and the opening screen.

**Acceptance Scenarios**:

1. **Given** a saved logo and no separate icon, **When** the site is opened or installed, **Then** the icon is the whole logo, centred on a square of the icon background colour.
2. **Given** a separate icon picture, **When** the site is opened or installed, **Then** that picture is used instead of the logo, everywhere an icon is shown.
3. **Given** an owner editing branding, **When** they look at the preview, **Then** they see how the icon will look before saving.
4. **Given** a phone where the site was installed before the change, **When** the branding changes, **Then** the pages inside the app change, and the owner has been told beside the icon setting that the icon on phones that already have the app may stay the old one until it is installed again.

---

### User Story 4 - Shared links look like the community's (Priority: P2)

Someone shares a public card from the deck's site in a chat. The preview picture made for that card shows the deck's logo and colour in place of Gobbit's.

**Why this priority**: shared links are how new people meet the community, but the picture is secondary to the site it leads to.

**Independent Test**: share a public text card from a branded deck, see the branded picture; change the logo, share it again and see the new one.

**Acceptance Scenarios**:

1. **Given** a branded deck, **When** a public card with a picture made by Gobbit is shared, **Then** that picture uses the deck's accent colour and shows its logo, or its name when it has no logo, and not Gobbit's lockup.
2. **Given** a card already shared, **When** the branding changes, **Then** the next service that asks for the preview gets the new picture. Previews that chat services have already stored are outside Gobbit's control.
3. **Given** a card that is shown with its own photo, video still or document page, **When** it is shared, **Then** that picture is unchanged, with no logo on it.
4. **Given** a private card, a missing card or an invitation, **When** its link is shared, **Then** the preview is the same neutral picture as today.

---

### User Story 5 - Going back to Gobbit's look (Priority: P2)

The owner changes their mind, or the domain stops working.

**Why this priority**: owners try things more freely when they can undo them, and a lost domain must not leave a half-branded deck.

**Independent Test**: reset a branded deck and see Gobbit's look on the domain. On another branded deck, make the domain fail and then recover, and see the branding return without setting it again.

**Acceptance Scenarios**:

1. **Given** a branded deck, **When** an owner chooses "Reset to Gobbit" and confirms, **Then** the brand colour, the overrides, the logo and the icon are all removed and the site looks as it did before.
2. **Given** a branded deck, **When** its domain fails or is removed, **Then** within 5 minutes no page and no share preview that Gobbit serves shows the branding, and the branding is kept. Pictures that chat services have already stored are outside Gobbit's control.
3. **Given** kept branding, **When** a domain is active for that deck again, **Then** the branding shows again with no further step.

### Edge Cases

- **Very light, very dark or grey brand colours** (white, black, yellow): accepted. The recommendations are adjusted until they are readable in each theme, so they can differ visibly from the brand colour, and the section says so when they do.
- **A button colour close to the page background**: accepted. The button keeps an outline that stands out from the page in both themes, and its text is white or black, whichever reads better.
- **A dark logo with a transparent background in the dark theme, or a white one in the light theme**: allowed. The preview shows the logo on both headers, and the help text suggests one that works on both.
- **Two owners editing at once**: the last save wins. Both changes are on record.
- **The owner leaves with unsaved changes**: nothing is saved. An uploaded picture that was never saved is cleaned up like any other unused picture.
- **Offline**: the installed app on the deck's domain keeps the deck's look when opened without a connection, if it has been opened with one since the branding was set. A site that answers that it is not connected is not offline: the kept look is not used then.
- **A page already open when the branding changes**: it keeps the old look until it is loaded again.
- **Pages on the deck's domain that show no deck content** (page not found, a refused report, the privacy question, "Continue on the main site"): branded like every other page there. The "too many requests" page is the exception: it is shown to slow a flood of requests down, so it does no extra work.
- **Picture storage is not available**: the logo and icon fields are not shown, and colours still work.
- **The logo picture fails when a share preview is requested**: the preview falls back to the deck's name or to the neutral picture, and the shared page still opens.

## Requirements *(mandatory)*

### Functional Requirements

**Where branding shows**

- **FR-001**: Branding MUST show on every page of the deck's own domain while that domain is active, except the two pages of FR-003, and nowhere else, except in the share-preview pictures of FR-020.
- **FR-002**: When the domain is not active (waiting, failed or removed), no page and no share preview served later than 5 minutes after that MUST show the branding. The saved branding MUST be kept and MUST show again when a domain becomes active.
- **FR-003**: The page shown for an address that is not connected, and the short "too many requests" page, MUST stay as they are.

**Colours**

- **FR-004**: An owner MUST be able to set one brand colour, by picking it or by typing its six-digit code. Any colour MUST be accepted.
- **FR-005**: From the brand colour the product MUST recommend four colours: buttons (one for both themes), links and accents in the light theme, links and accents in the dark theme, and the icon background.
- **FR-006**: An owner MUST be able to override each of the four separately and to return each to its recommendation. Changing the brand colour MUST keep overrides and recalculate the rest. Overrides exist only together with a brand colour.
- **FR-007**: Soft backgrounds, highlights and outlines MUST be calculated from these colours and are not separately editable.
- **FR-008**: Text drawn in an accent colour, and text drawn on a colour calculated from it, MUST have a contrast of at least 4.5:1 in its theme on every background where it appears. This applies to recommended and overridden colours alike.
- **FR-009**: Text on a button MUST be white or black, whichever contrasts more, and the button's outline MUST have a contrast of at least 3:1 with the page in both themes.
- **FR-010**: An override that breaks FR-008 MUST be refused when saving, even if the settings screen was bypassed. The screen MUST name the theme it fails in and offer the nearest colour that passes.
- **FR-011**: The browser's own bar and the installed app's frame MUST follow the deck's button colour.

**Logo and icon**

- **FR-012**: An owner MUST be able to add, replace and remove a logo and, optionally, a separate icon picture. The logo and the colours MUST be usable without each other.
- **FR-013**: Pictures MUST be PNG, JPEG or WebP, within the size limit that applies to other pictures in a deck. A logo MUST be at least 64 px on its shorter side, at most 8 times as wide as it is high, and at most twice as high as it is wide. An icon picture MUST be at least 192 px on its shorter side. Anything else MUST be refused with the reason.
- **FR-014**: The logo MUST replace Gobbit's mark and word in the public page header and on the sign-in screen, and MUST appear at the start of the app's header beside the deck's name. It MUST keep its proportions and MUST NOT make the header taller or wrap.
- **FR-015**: On a branded deck that has no logo, or whose logo cannot be shown, the deck's name MUST appear in the places of FR-014. Gobbit's mark MUST NOT come back there.
- **FR-016**: The tab icon, the home-screen icon and the opening screen MUST use the icon picture if there is one, otherwise the logo. Either MUST be shown whole, centred on a square of the icon background colour. With neither, they stay Gobbit's.
- **FR-017**: Without a brand colour the icon background MUST be white.
- **FR-018**: A saved logo or icon picture MUST NOT be removed by the clean-up of unused pictures. One that has been replaced or removed MUST be cleaned up like any other unused picture.
- **FR-019**: The icon setting MUST say that phones that already have the app installed may keep the old icon.

**Share previews**

- **FR-020**: While the domain is active, preview pictures that Gobbit makes for public cards MUST use the deck's light-theme accent colour if it has a brand colour, and MUST show the deck's logo, or its name when it has no logo, in place of Gobbit's lockup.
- **FR-021**: Preview pictures that are a card's own photo, video still or document page MUST NOT change. The neutral picture for private cards, missing cards and invitations MUST NOT change or reveal that branding exists.

**Editing**

- **FR-022**: Only owners and co-owners MUST be able to see and change branding settings. The section MUST appear only for a deck that has a domain, in any state.
- **FR-023**: The section MUST show a live preview, in both themes at once, of the header with the logo, a button, a link and a highlight, and of the icon, before saving.
- **FR-024**: While the domain is not active the section MUST say that the branding will show once it is.
- **FR-025**: "Reset to Gobbit" MUST be available in the section whenever any branding is saved, MUST ask for confirmation, and MUST remove all of it at once.

**Speed and freshness**

- **FR-026**: Pages opened or reloaded on the deck's domain MUST show a branding change within 5 minutes of saving.
- **FR-027**: No page of a branded deck's domain MUST show Gobbit's accent colours or mark before the deck's own. The browser's tab icon may follow a moment later.
- **FR-028**: The installed app MUST keep the deck's branding when opened offline, once it has been opened online with it.

**Accountability and privacy**

- **FR-029**: Every accepted change and every reset MUST leave a lasting record of who made it, when, and which parts changed. Every refused change MUST be recorded with its reason.
- **FR-030**: Before the first save the section MUST tell the owner that the logo and colours are visible to anyone who opens the domain, even when the deck is private.

### Key Entities

- **Deck branding**: the look of one deck: a brand colour, up to four overrides, a logo and an icon picture, all optional. It belongs to the deck, not to the domain, and is deleted with the deck.
- **Branding change**: a record of one accepted change or reset: the deck, the person, the time and which parts changed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An owner with a logo file and a colour code at hand can brand their deck's site in under 3 minutes without help.
- **SC-002**: On a branded deck's domain, Gobbit's mark appears on none of the public pages, the sign-in screen and the signed-in app, nor, once there is a logo or an icon picture, on the tab icon and the install icon. Once there is a brand colour, Gobbit's accent colours appear on none of them either. "Powered by Gobbit", links that lead to Gobbit, the "About" panel and the pages of FR-003 are the only mentions left.
- **SC-003**: For every possible brand colour, all recommended colours meet the readability rules in both themes with no action by the owner.
- **SC-004**: No branding that breaks the readability rules can be saved by any route.
- **SC-005**: 100% of page loads that start more than 5 minutes after a change show the new branding.
- **SC-006**: The same deck opened on the main Gobbit site is identical before and after branding.
- **SC-007**: A saved logo is still shown 30 days later.

## Assumptions

- Owners edit branding in Deck settings, next to the domain section. No separate approval is needed: only a platform admin can connect a domain to a deck, an admin can remove it, and every branding change is on record.
- One logo serves both themes. A dark-theme logo can come later if owners ask for it.
- The app's header on the deck's domain is the one that makes the deck the whole site there (PR #327, merged): no deck switcher and no community mark.
- The install icon was deliberately left as Gobbit's when custom domains were built (D610). This feature reverses that part of the decision.
- Chat services keep their own copies of previews for as long as they like, and phones decide for themselves when to refresh an installed icon.
- The pictures that public deck and category pages use when shared stay as they are; only pictures made for a card are branded.
