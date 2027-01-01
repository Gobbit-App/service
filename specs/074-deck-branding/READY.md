STATUS: READY

## Decisions to check

- **Four colours can be overridden, the rest follow.** From one brand colour the product recommends a colour for buttons, for links in the light theme, for links in the dark theme, and for the icon background. Soft backgrounds, highlights and outlines are calculated. Reason: each extra choice is one more way to make text unreadable. Owners cannot fine-tune every shade.
- **An unreadable colour is refused, with a readable one offered.** Reason: a warning would let hard-to-read text reach members, and a silent correction would save something the owner did not pick. The brand colour itself is never refused, but the recommended shades can differ visibly from it.
- **Buttons have one colour for both themes.** Reason: it is where people recognise a brand. A pale colour stays visible through its outline.
- **A deck with colours but no logo shows its name where Gobbit's mark was.** Reason: a half-branded site with Gobbit's mark would look like a mistake. Setting only a colour therefore also removes the mark.
- **Every page of the deck's domain is branded, "page not found" included.** Two pages stay as they are: "this address is not connected" and "too many requests". Reason: one rule is easier to trust than a list.
- **The app keeps Gobbit in three places**: "Powered by Gobbit", links that lead to Gobbit, and the "About" panel. Reason: these describe the software, not the community.
- **A private deck's logo and colours are visible on its sign-in screen.** Reason: members should recognise their site before they sign in. The owner is told before the first save.
- **A logo could imitate another organisation.** Any owner of a deck with a domain can set one without review. Reason: only a platform admin can connect a domain, can remove it at any time, and every change is recorded with who made it.
- **One logo serves both themes.** Reason: it keeps the first phase small. A dark logo on a transparent background will be hard to see in the dark theme; the preview shows this.
- **Shared links are branded only for pictures Gobbit makes for a public card.** A card's own photo stays as it is, and private cards keep today's neutral picture. Reason: no private card or invitation should reveal more than now.
- **A change shows within five minutes**, and the browser's tab icon appears a moment after the page. Reason: it is the same delay as a changed deck name today.
- **Phones that already have the app may keep the old icon** until it is installed again. The owner is told. How iPhones pick the icon is believed but not tested, and needs a check on a real phone after deploy.

## Deviations

- **The installed icon now follows the deck.** Custom domains were built with Gobbit's icon on purpose. The maintainer asked for the deck's own icon in this phase, so that part of the earlier decision is reversed.
- **Limits are fixed, not adjustable by an operator.** The project's rules ask for adjustable limits. The readability and picture limits are fixed because the screen and the server must agree on them, and loosening them would break the promise that text stays readable.

No finding was skipped.

## Blocking open questions

None.

## Other assumptions

- Owners and co-owners edit branding; maintainers and editors do not see it.
- The section appears once a deck has a domain in any state, so the look can be ready before the site opens.
- In the app the logo stands beside the deck's name; on public pages and at sign-in it replaces Gobbit's mark.
- A separate icon picture is optional. Without one the logo is used on a square.
- Pictures shown when a public deck or category page itself is shared stay as they are.
- `072-second-factor` and `073-card-locations` ship first and take migrations `0048` and `0049`; this feature takes `0050`, or the next free number.

## Constrained-Field Coverage

All constrained fields of `deck_branding` and `deck_branding_changes` are cited by T001; the service rules for `accent_light` and `accent_dark` by T014, and for `logo_asset_id` and `icon_asset_id` by T022. No uncovered field, no contradiction.

## Stage totals

| Stage | Findings | Fixed | Skipped |
|-------|----------|-------|---------|
| Analyze (3 passes) | 14 (0 critical, 3 high, 6 medium, 5 low) | 14 | 0 |
| Ponytail review (2 passes) | 2 | 2 | 0 |
| Security audit (2 passes) | 1 low | 1 | 0 |
| Final analyze | 4 (1 medium, 3 low) | 4 | 0 |

The checklist `checklists/branding.md` is for the reviewer and is not ticked.
