# UI system (D416, ADR-079)

_Overview: [architecture.md](../architecture.md). Decisions: [adr.md](../adr.md) (ADR-079). Constitution X._

The web app already has a design system: tokens in `styles.css`, the `ui/` primitives and the form rhythm (D323). This page collects the rules so new work extends that system instead of inventing its own. It adds nothing new. Each rule points to where the system already lives.

**If a rule does not fit**, don't work around it. Record the exception in the plan's Complexity Tracking with the alternative you rejected. If the same exception keeps coming back, change this page.

## 1. Start from a sibling

Every new screen, field or control names an **existing sibling** it copies: a screen, field or component already in the app that does the same job. Copy the sibling's structure, classes and spacing, then change only what differs. The plan records this on its "UI reference" line, and each UI task names it too.

| Building… | Copy |
| --- | --- |
| A form field (label + control) | `.field` (`editor/fields/TextInput.tsx`) |
| A control with its own actions (pick/replace/remove, fetch) | `.field-group` around the control and a `ButtonRow` (`editor/fields/LinkEditorFields.tsx`: the URL and its tools) |
| An image preview in a form | `.image-fields__photo` (max 360 px) |
| Upload progress / failure | `.image-fields__progress`, `.image-fields__failed` with `useImageUpload` |
| A list of repeating items | the deck list rows / `.gallery-fields__list` (grid, `--gap`, no borders, D383) |
| A settings block | `.settings-section` with an `h2` |
| A panel or chooser over the page | `ui/sheet/Sheet` (ADR-071). Closing is one rule: phones get a grab handle and swipe down (no X); the centred dialog from 600 px gets the corner close button when `closeLabel` is set (lists and pickers); confirm dialogs close through their own Cancel |
| A list of choices in a sheet | `.browse-list__row` (`browse/CategoryList.tsx`): borderless rows, a tinted current row, the count inside the row |
| Empty, loading, error | `ui/StatusViews` |
| A transient message with Undo | `ui/UndoToast` |

If nothing in the app is close, say so on the plan's UI reference line ("none: <why>"). The plan then has to describe the layout in the same terms as this page.

## 2. Structure

- **Every element sits in a named block, and the block has a CSS rule.** A wrapper `className` with no selector anywhere is a bug: that is how the 044 cover field lost all its spacing. `ui-system.test.ts` fails on a new unstyled class. A class kept only as a test or scope hook must also carry a layout class (e.g. `className="field-group cover-field"`).
- **Rhythm comes from the parent's `gap`** (grid or flex), never from margins on the children. Use the D323 steps:
  - 4 px between a label and its control (`.field`)
  - 8 px between a control and its own actions (`.field-group`)
  - 24 px between separate fields and sections (`.editor__fields`, `.composer-section__body`)
  - `--gap` between repeating items
- **System elements never wrap.** Headers, bars, toolbars, crumbs, badges and button labels stay on one line at every width. When room runs out, in this order: drop the visible label and keep the icon (the accessible name stays, D211), then truncate the user's own text (names, titles) with an ellipsis. Never stack or wrap them to make space. Content (body text, card grids) may wrap. An exception needs a good reason, recorded in Complexity Tracking.
- **Neighbours align.** Elements side by side share a height or a text size and a baseline or centre line: text beside a heading matches its size, a mark in a bar matches the bar's controls. Fit a new element into the existing layout rather than adding a box beside it; if the placement is not obvious, show options and ask.
- **Controls never wrap.** A line of buttons, tabs, segments or tools keeps to one line, or changes to a layout made for the narrow width (one column, an even grid, icons only). It never spills one item onto a second line, and a label never breaks inside a tab or segment.
- **Two or more text buttons go in a `ButtonRow`** (`ui/buttons/ButtonRow`), under the thing they act on: start-aligned, the primary action first and the destructive one last. It makes every button as wide as the widest and keeps one line; when that doesn't fit, it becomes one column of equal buttons. Don't write a flex container for buttons, set widths on them, or put text or fields in the row.
- **Only content may wrap**: text, facts, content chips, thumbnails, a field beside its own button, and a list text beside its one `ButtonRow` (which moves under the text whole). Each such selector is listed in `MAY_WRAP` in `ui-system.test.ts`; adding one is a claim that it holds no group of controls.
- **Media is capped**: in forms by the sibling's max width; in reading views by `CloudImage` with its box taken from the stored dimensions (D161).
- **One column on phones.** A second column appears only at a listed breakpoint, and only if the sibling has one.

### The house style for marking and labelling

This is the reference for any new indicator across the app (a deck's kind, a state, a count, a flag); the communal mark is the worked example.

- **Part of the line, not an add-on.** It joins the text or bar it describes. No filled box, pill or outline unless it is a control.
- **Icon carries the accent; words stay quiet** (`--color-muted`, weight 500), set off by a hairline or `·`.
- **The host's size wins.** Nothing gets taller or gains a second line to fit it.
- **Narrow screens keep the icon** and hide the word visually, so it is still read out.

## 3. Tokens only

The values live in [web-pwa.md › App palette and themes](web-pwa.md#app-palette-and-themes-d383).

- **Spacing**: `--space-1`…`--space-7` (4/8/12/16/24/32/48), `--gap`, `--gutter`. Raw px are allowed only for measures, never spacing: an icon or media size, a max width, a hairline.
- **Type**: `--text-xs`…`--text-2xl`; labels and titles at weight 600 like `.field__label`.
- **Colour**: `--color-*`, `--card-*`, `--accent-*` only. Don't add a hex or `rgb()` outside the `:root` blocks (a few legacy ones remain). New colours are tokens with both `light-dark()` sides, and `styles.test.ts` checks their contrast.
- **Shape and depth**: `--radius*` (0), `--elevation-*`, the glass/solid surface tiers (D383). Don't add new shadows or borders between repeating items.
- **Motion**: `--motion-fast`/`--motion-base` with `--ease-out`, inside `prefers-reduced-motion: no-preference`.
- **Breakpoints**: 480 px (`max-width: 479.98px` collapses `Button` labels, D211), 600 px (gutter, sheets as dialogs), 768 px (editor side by side). Other values in today's CSS (400, 760, 767) are legacy. Don't add new ones.
- **Touch**: every new control is at least `--tap` (44 px); `.chip--small` (28 px) is the one compact exception and stays inside a larger tap row.

`ui-system.test.ts` also fails on two text buttons outside a `ButtonRow`, on anything but buttons inside one, and on a `flex-wrap` selector missing from `MAY_WRAP`. These have no baseline: they are always errors.

It counts raw px spacing, raw font sizes and off-list breakpoints across `apps/web/src/**/*.css`. It fails if any count rises above its committed baseline. Lower the baseline when you remove some; never raise it.

## 4. Components

These are the only ways to render:

| What | Through |
| --- | --- |
| An action | `ui/buttons` (`Button`, `IconButton`, `ButtonLink`, `IconLink`) with an icon from `ui/icons` (ADR-059) |
| Two or more text buttons together | `ui/buttons/ButtonRow` |
| A file pick | `editor/fields/PickButton` |
| A stored image | `cards/CloudImage` |
| A body | `@gobbit/shared/rich-text` |
| A panel | `ui/sheet/Sheet` |
| A field error | `.field__error`, with `role="alert"` |
| An on/off choice | a plain `<input type="checkbox">` inside a `<label>`; `styles.css` draws every checkbox as a toggle (accent fill when on, thumb flips in RTL). Never restyle it per feature, never use `accent-color` or a custom tick, and add `role="switch"` only for a setting that applies at once (not for a selection or a form field) |

A new primitive belongs in `ui/` and needs an entry in this page.

### Communal mark

Not a badge or a control. In the deck header the accent `community` icon leads the deck name and a quiet "Communal" follows it behind a hairline (icon only below 480 px). Beside the "Deck settings" heading it is quiet text at the heading's size.

### Type art (`ui/icons/TypeArt`)

The duotone drawings on the card-type tiles. Decorative and used only there; controls still use `Icon`.

### Avatar (`ui/Avatar`, D422, D428)

A member's round picture: a photo (through `CloudImage`, `alt=""`), else initials on the member's palette colour (`--avatar-N-bg/fg`, from `avatarColorIndex(id)`; a null id is neutral), else the `user` glyph. Used in the card footer (24 px) and for the profile and members (40 px).

- **Props**: `member` (`id`, `initials`, optional `name`, `username`, `photo`), `size` (`sm` 24 px, default, or `md` 40 px), `label` (tooltip text, default `avatarLabel(member)`), `ariaLabel` (default "Added by <label>").
- **Label**: username, else profile name, else "Member" (`avatarLabel`); never the email-derived name, never an email.
- **Rules**: a `span` with `role="img"` and `tabIndex={0}`, never a link or button (no action, so no `--tap` target). The box is fixed, so a loading photo moves nothing; a photo that fails falls back to initials. No `title`: the label is `data-tip` with `data-tip-tap`, which `installTooltipPress` opens on hover, keyboard focus and tap, and closes on a second tap, an outside click, Escape or pointer leave.

## 5. Copy

- **Visible labels are short.** One or two words: a verb, plus a noun only when the context doesn't already name it ("Add cover", "Replace", "Remove"). Put the full context in the accessible name (`aria-label`, or `PickButton`'s `ariaLabel`). Tests find controls by the accessible name.
- **The visible label starts the accessible name** (WCAG 2.5.3, Label in Name): `Revoke` → "Revoke Phone", "Add cover" → "Add cover image". A name that doesn't contain the visible words ("Add image" → "Add cover image") breaks voice control.
- No explanatory sentences where a label, hint or empty state already does the job. Field hints go in `.field__hint`, one line.
- Sentence case, no trailing punctuation on labels, no glyphs (D210).

## 6. Checking it looks right

Unit tests run in jsdom, which renders no CSS. "The tests pass" therefore says nothing about layout.

- A task that changes `.tsx` or `.css` ends with screenshots of the changed screen at **phone width (412 px)** and **desktop width (1280 px)**, in light and dark, from the running app. Compare them side by side with the sibling. Spacing, alignment and label length should match. Then judge the screen on its own: matching a sibling that looks bad is not a pass.
- Take a dialog, form or row of controls in its **longest language** (Hebrew or English) too, and look at 320 px for wrapping or cut labels.
- How: run the app (`pnpm compose:up`, or Postgres + `pnpm dev`), then take Playwright `page.screenshot()` shots of the screen with `devices['Pixel 7']` (as the e2e `smoke` project does) and a 1280 × 800 viewport, with `colorScheme` `light` and `dark`. Save them under the job's tmp dir, not the repo.
- If the screenshots can't be taken (no browser, no app), the task is **blocked**, not done. Never report it done without them.
- The reviewer of a UI PR checks the screenshots against this page before merging.
