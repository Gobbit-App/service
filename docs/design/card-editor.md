# Card editor (Phase 6, `specs/007-card-editor`)

_Overview: [architecture.md](../architecture.md). Decisions: [adr.md](../adr.md)._

Create and edit every card type (text, link, table, calc; image is read-only until 008) in one editor with a live preview, local drafts and inline category creation. No API or schema changes and no migration: the editor uses the existing `POST /decks/{id}/items`, `PATCH /items/{id}` and `POST /decks/{id}/categories`.

**Routes (D135)**: create at `/d/$slug/new?type=` (`text` by default; the type picker updates `?type=`), edit at `/i/$itemId/edit` (file `routes/i.$itemId_.edit.tsx`, not nested under the Outlet-less card route; `?from=review` returns to the review queue). Both render `editor/CardEditor`. Edit has no type picker (the type is immutable). The edit route shows "Card unavailable" for a missing, deleted or not-editable card.

**Who sees Edit (R8)**: `canEditItem(item, role, meId)` (`cards/can-edit-item.ts`) mirrors the API: `item.update`, and for a proposal also `item.publish` or being its creator (D96); never a deleted card. `EditLink` renders on the card page, in the archived list (inside `CardActions`) and on the live lists (through `DeckItems`' `renderActions`); review cards get "Edit fully".

**Preview (D136)**: `EditorPreview` renders the draft through `cards/Card` in `preview` mode (no favorite, share, actions or links), so the list and the preview share one renderer. Phones get Edit/Preview tabs (`EditorTabs`); at ≥ 768 px the two sit side by side (CSS only).

**Draft model (D137)**: `editor/draft.ts`: `Draft`, `emptyDraft(type, defaultCategoryId)`, `draftFromItem(item)`, `withType`, `toCreateBody(draft)` and `toPatch(original, draft)` (minimal diff, whole `payload`/`entities` when changed, `null` when unchanged). The review queue's inline edit (`ReviewEditForm`) uses the same model and fields; `review-edit.ts` is gone. Saving goes through `use-save-card.ts` → `api/create-item.ts` / `api/update-item.ts` (one PATCH hook for the editor and the review queue; R9 cache rules: set the item (and its review-queue entry), invalidate the item lists and search, and the review queue when a proposal was saved). Server field errors map back to fields through `problem-fields.ts`.

**Field registry (D138)**: `editor/fields/registry.ts` maps each type to a lazy fields component (`TextFields`, `LinkFields` with a `previewSlot` seam for 008, `TableFields` up to 12 × 6 with up/down reorder and a byte meter, `CalcFields` up to 6 fields with a live result, `ReadOnlyImage`, replaced by `ImageFields` in 008). Shared fields: `TitleField`, `BodyField` (with `LimitMeter`), `CategoryChips` (at least one for a published card; on an existing card each tap saves on its own, 023; inline **New category** when `can(role, 'category.create')`, which posts with the default `shared` visibility and selects the same-named visible category on a 409), `SourceUrlField` and remove-only `EntityChips`.

**URL inputs (D205, 023)**: every URL input (link URL, source URL, the share form's link) goes through `ui/use-url-input.ts`: focusing an empty field prefills `https://`, leaving it runs `lib/url-input.ts` `normalizeUrlInput` (a lone scheme → empty, a doubled scheme collapsed, `http://` kept, a bare host gets `https://`, other schemes kept so validation refuses them with "Enter a valid web address"). Save paths normalise again, so Enter without blur behaves the same. The server stays strict.

**Instant categories (D207, D208, 023)**: on an existing card `use-instant-categories.ts` drives the chips through `category-saver.ts`: taps within 600 ms become one `PATCH /items/{id} { categoryIds }` (one activity-log line), followed by the app toast "Categories saved" with Undo (6 s); a failure reverts the chips and says so; a pending burst is sent when the editor closes. Removing a published card's last visible category is refused before any request. Each confirmed save (and Undo) calls `rebaselineAfterCategorySave` in `CardEditor`, which moves the baseline and the stored-draft base, so a category save never counts as an unsaved change; the form's Save never sends categories in edit mode. Create mode keeps the chips in the draft.

**Table and calc samples (D270, D271, `fix/editor-sample-payloads`)**: a new table card starts with columns Item/Qty and rows Milk 2, Bread 1; a new calc card with fields `price` (Price, 10) and `qty` (Quantity, 3), expression `price * qty`, result label Total, so the live result reads "Total: 30" (`editor/sample-payloads.ts`, used by `newPayload` for `emptyDraft` and `withType`). Edit mode and unreadable payloads use `blankPayload` (never the sample), and a stored draft is still offered and restored over it. A **Clear table** / **Clear calculation** button (`eraser` icon) resets to the blank structure (two empty columns and one empty row; one blank field `a`, empty expression and result label) and raises the app toast with Undo (`fields/use-clear-with-undo.ts`; the toast is dismissed when the fields unmount). It shows only while something is written (`isBlankTable` / `isBlankCalc`; calc keys alone don't count). D270: the sample is the new card's baseline, so an untouched sample is not unsaved work (no guard prompt, no stored draft); Clear is a change. D271: switching the type of an untouched new card (picker or `?type=`) moves the baseline to the new type's start (`rebaseline({ type, payload })`), so the sample of the type you switched to is not unsaved work either; a card with any edit stays changed.

**Client validation (R6)**: `editor/validate.ts` mirrors the server limits without zod (title, body ≤ 2000 code points, payload ≤ 8192 UTF-8 bytes, URLs, table and calc shapes) using value imports from `@gobbit/shared/card-limits` only. Calc expressions are checked by `@gobbit/shared/calc`, loaded with a dynamic import while the type is calc (`use-calc-check.ts`), so mathjs stays in its async chunk. The server stays authoritative; its problem details are shown as they come.

**Drafts (D145)**: `editor/drafts-store.ts` on idb-keyval (`createStore('gobbit-drafts', 'drafts')`, behind a `DraftsKv` interface). Keys `new:<deckId>:<type>` and `edit:<itemId>`, value `{ draft, baseUpdatedAt, savedAt }`. `use-draft-autosave.ts` writes 500 ms after the last change, offers a restore on open (`DraftRestoreBanner`, with a "card changed since" warning when the server `updatedAt` is newer than `baseUpdatedAt`), and deletes the draft on save, on discard and when the draft returns to its opening state. `signOut` calls `clearDrafts()` (loaded on demand) after clearing the persisted cache. Storage failures are logged and never block editing.

**Bundle**: initial JS 111.5 → 112.5 KB gzip. The editor, its fields and the drafts store are route or on-demand chunks; `editor/creatable-types.ts` keeps the draft model out of the `/d/$slug/new` route's initial import.

**No new dependencies (R7).**

## Deviations from the 007 plan

- **Edit on list cards**: 006 renders `CardActions` only on the card page and on the archived list (through `ItemList`'s `renderActions`). The live lists (all, category, favorites) have no actions slot in use, so 007 passes `renderActions` from `DeckItems` for them too, rendering `EditLink` there. On the card page and the archived list, `EditLink` goes in as a `CardActions` child.
- **T040** (card page back link via `deckHref`) was already done by 006.
- **T029**: `AddCardLink` already builds its href with `deckHref(slug, 'new')`.
- **T031**: the type-change → 400 and empty-categories → 422 cases already exist in `items.int.test.ts`. Only the "editor rewrite keeps a private category" case is new.
- **`useUpdateProposal` folded into `useUpdateItem`**: the review queue's inline edit and the editor share one PATCH hook (`api/update-item.ts`), so the cache rules (R9) live in one place.
- **Calc defaults and units are text in the draft** (`CalcDraftField`), converted by `toPayload`. Inputs can then hold a half-typed number; `validate.ts` flags a default that doesn't parse.
- **`toPatch` compares against the normalised original** (`toPayload(draftFromItem(item))`), so padding a malformed table row or a jsonb key reorder is not a change. It always reads the payload as the original's type.
- **Titles are trimmed** before compare and send (the server trims too).
- **PATCH payload error paths**: the service validates the payload on its own (`payloadSchemaFor(type).parse`), so its paths have no `payload.` prefix. `problem-fields.ts` prefixes any path whose first segment is not a top-level item key.
- **A network failure on save** shows the offline line ("your draft is saved on this device").
- **Calc keys that are function names** (`round`, `min`, `max`, `abs`, `floor`, `ceil`) are refused on the client (spec edge case). The server schema doesn't check this, so the parity test leaves that case out.
- **Calc expression check via `useCalcCheck`**: rather than `CalcFields` handing the check to `validate.ts`, `CardEditor` loads `@gobbit/shared/calc` through a dynamic import while the type is calc (`editor/use-calc-check.ts`) and passes `validateCalcExpression` as `ValidateOptions.calcExpression`. Save stays disabled ("Loading the calculator…") until it has loaded; a failed load shows a form error. mathjs stays in the calc async chunk.
- **`setTitleIfEmpty` lives on `FieldsProps`** (optional) instead of only on `LinkFieldsProps`, so the registry can pass one prop shape to every type.
- **Field styles in `styles.css`**: `.field`, `.limit-meter` and the pressed-chip style are global because the review queue's inline edit uses the same field components. Editor layout stays in `editor/editor.css`.
- **Client errors show once the draft is dirty**: an untouched new card doesn't open with "Title is required"; Save is disabled with the count from the start. Server errors always show.
- **`TextInput`** is the shared labelled input/textarea (hint, error, `aria-describedby`, `dir="auto"`) under the Title, Body, Source URL, link, calc fields.
- **`TextFields` renders nothing**: a text card has only the shared Title/Body/Categories/Source fields.
- **Category select → chips**: the old `<select>` is replaced by `CategoryChips` (toggle buttons with `aria-pressed`), so a card can have several categories.
- **`?type=` follows during render**: when the URL type changes (back button), the editor applies `withType` while rendering instead of in an effect (`react-hooks/set-state-in-effect`).
- **e2e 601-char case** now checks that Save is disabled with "Fix 1 field" and the meter one past the limit (2001 / 2000 since D384); the client never sends the request, so the old server alert can't appear.
- **Reader guard e2e not added (T021)**: the smoke suite has a single session (the owner's `SMOKE_SESSION_TOKEN`) and no way to sign in as a reader, so "You can't add cards here" for a reader is not covered end to end. The route checks `can(role, 'item.create')`, and `can` is covered by the shared authz unit tests.
- **T031 private-category case lives in `visibility.int.test.ts`**, which already sets up a private category, readers and editors; `items.int.test.ts` has no private category fixture. The type-change 400 and empty-categories 422 cases were already in `items.int.test.ts`.
- **Proposals may have no category in the editor**: `ValidateOptions.categoriesOptional` is set when editing a proposal (full editor and review inline edit). The server only requires a category for published cards (D6) and publishing assigns one, so blocking Save there would stop reviewers fixing an ingested proposal's title.
- **`ReviewQueue` takes the `deck`** (not just its slug) so the inline form can pass it to the shared fields (`FieldsProps.deck`, `CategoryChips`).
- **"Edit fully"** is in the review card's button row and in the inline form, both to `/i/$id/edit?from=review`.
- **Review inline edit label "Text" → "Body"**: it now uses the shared `BodyField`.
- **List Edit link**: `DeckItems` renders `EditLink` with `row` (its own `.card-actions` wrapper) when the route passes no `renderActions`; the archived list and the card page put it inside `CardActions`.
- **Edit route guard**: besides 404/deleted, the route shows "Card unavailable" ("You can't edit this card.") when `canEditItem` fails, e.g. a reader opening the URL directly.
- **Reader-sees-no-Edit e2e (T034) not added**, for the same reason as T021: the smoke suite has only the owner session. `EditLink.test.tsx` and `can-edit-item.test.ts` cover it.
- `calc` was already in `CREATABLE_TYPES` (`?type=`) and the type picker. In `vite build`, mathjs is in a single async chunk (`evaluate-*.js`). `CardEditor` loads it with a dynamic `import()` (`useCalcCheck`), and `CalcFields`/`CalcCard` (both lazy chunks) import it statically. The entry chunk only lists it in the preload map.
- **No writes while a restore offer is open.** If the user types before answering, the stored draft is not overwritten. Writing resumes after Restore or Discard.
- **A stored draft equal to the opening state is dropped silently**, with no offer.
- **Create drafts follow the type.** The key is `new:<deckId>:<type>`. When the type changes, the draft moves to the new key and the old key is deleted. Restoring a draft of another type switches the picker and `?type=`.
- **Reverting to the opening state deletes the stored draft.**
- **After a stale restore, the original `baseUpdatedAt` is kept**, so the warning returns if the draft is offered again.
- **Storage failures are logged (`[drafts] …`) and never block editing or saving.** This covers private mode and missing IndexedDB.
- **`signOut` clears drafts after the persisted cache, in its own try/catch.** `clearDrafts` is a required `SignOutDeps` member, wired in `main.tsx`.
- **The e2e sign-out answers `/auth/logout` locally (`page.route`)** so the suite's shared smoke session survives. "Sign in again" is reopening the editor with the same cookie.
- **`memoryDraftsKv` moved to `src/test/memory-drafts-kv.ts`**, shared by the store, hook and editor tests. `CardEditor.test` mocks `idbDraftsKv` with it.
- **Matching on a 409.** The client does not ship the API's slug library (R7: no new deps). It matches a refreshed category by `nameToSlug(name)` (NFKD, accents dropped, lower case, non-alphanumerics → `-`) or by a case-insensitive name. With no visible match (e.g. a private category with that slug), the problem detail is shown.
- **The 409 resolution lives in `useCreateCategory`.** It refetches `categoriesQuery(deck.id)` with `staleTime: 0`, and the hook result carries `existed`. `onSettled` invalidates the categories by deck id and by slug.
- **Inline create is a `div`, not a nested `<form>`.** Enter adds and Escape cancels. The name input has `maxLength={NAME_MAX}`, and Add is disabled for a blank name.
- **"New category" also appears in the review inline edit**, which uses the same `CategoryChips` and the same `can(deck.role, 'category.create')` gate.
- **New categories are created with the server default visibility (`shared`).** There is no visibility choice inline.

## Navigation and unsaved work (022, `specs/022-editor-navigation`)

**Back (D200)**: `AppHeader` takes a required `back: string | null` from `backTarget(screen)` (`app/back-target.ts`): one level up, never history. Deck screens and settings/share go to the deck list (`/?all=true`), a card and a new card to their deck, the editor to its card (or to the review queue with `?from=review`); the deck list has no back control (a spacer keeps the title in place).

**Editor opener (D320)**: since Browse (034) and the deck lists carry the Edit pencil, "its card" sent people to a standalone read view they never opened. The Edit link now adds `?back=<the page it sits on>` (pathname + search, so Browse keeps `i=`); the edit route keeps it only when `safeReturnPath` (`app/return-path.ts`) accepts it (same-origin, a `/d/…` or `/i/<id>` page, never the editor), and header back, Cancel and Save (`afterSaveHref`) all return there. `?from=review` still wins; without an opener the editor falls back to its card.

**Guard (D201–D204)**: the editor and the review inline edit compare the draft with a baseline (`useEditorBaseline`: `{ baseline, isChanged, rebaseline }`). While changed (or saving), `useLeaveGuard` holds every navigation through TanStack Router's `useBlocker` (resolver + `beforeunload`) and renders `DiscardChangesDialog` (native modal `<dialog>`, Keep editing focused, Escape = Keep editing). A held navigation writes the draft at once (`autosave.flush`, also on `pagehide`/hidden); Discard removes it, then continues. The editor has Cancel next to Save; navigation after a save, and the create editor's `?type=` replace, pass `ignoreBlocker`. Sign-out runs only after the navigation to `/sign-in` lands (`app/on-arrival.ts`). Out-of-band saves (023's instant categories) call `rebaseline({ categoryIds })` so they stop counting as unsaved.

## Deviations from the 022 plan

- **Browser back while asking**: the router holds a back/forward after the browser has moved, so the address bar shows the previous address while the dialog is open; Keep editing moves it back to the editor. The editor stays on screen throughout.
- **Dialog styles in `styles.css`**, not `editor/editor.css`: the review queue uses the dialog without loading the editor's stylesheet.
- **Sign-out waits through `onArrival(history, '/sign-in', run)`** (`app/on-arrival.ts`, own unit tests) instead of an inline history subscription in `AppHeader`.
- **Components that use the guard need a router in tests**: `test/render-in-router.tsx` renders inside a real router (memory history, or the jsdom browser history for `beforeunload`); the `CardEditor`, `ReviewEditForm` and `ReviewCard` tests moved to it.
- **The review inline edit is guarded only while changed** (not while saving): its save keeps running after the form unmounts and has no draft to lose.
- **Reload prompt in e2e**: Playwright's `page.reload()` does not raise the browser's prompt, so the `@full` spec checks it with `page.close({ runBeforeUnload: true })`; the draft flush is checked by reloading after Keep editing.

## Deviations from the 023 plan

- **The instant-category controller is created on the first tap** (lint `react-hooks/refs`); until then the chips follow the card.
- **Undo failure has its own toast** ("Couldn't undo the category change.").
- **The last-category refusal counts only visible categories**: a published card with hidden categories is still refused, though the server would accept.
- **The 023 smoke test checks the saved categories through the API** rather than via the header back control, which 022 reworks.
- **Seam at merge with 022**: `rebaselineAfterCategorySave` moves both the draft's categories and the `useEditorBaseline` baseline (`rebaseline({ categoryIds })`), then `autosave.rebase(updatedAt)`.

## Rich-text body (038, `specs/038-rich-text-body`, D282–D290, ADR-069)

- **Grammar**: the body is Markdown (≤ 2000 code points since D384) plus four text directives: `:u[…]`, `:small[…]`, `:large[…]`, `:color[…]{.red|orange|green|blue|purple|grey}`. A single newline is a line break everywhere (D283). The vocabulary, palette and the two remark plugins (`remarkNormalizeStyles`, `remarkStylesToHast`) live in `@gobbit/shared/rich-text`; unknown or malformed directives fall back to their text. Raw HTML never renders.
- **Editor** (`apps/web/src/editor/rich/`): Milkdown 7 (`@milkdown/kit`, commonmark + history) in a `React.lazy` chunk. `initial-chunks` fails the budget if ProseMirror reaches an initial chunk. `style-marks.ts` maps three marks (`underline`, `textSize`, `textColor`) to and from text directives. `milkdown-setup.ts` builds the editor (directive + normaliser + hard breaks in the remark pipeline, `break` → `\n`, `Mod-u`, paste filter), and `commands.ts` has the toolbar commands and active-state queries.
- **Toolbar**: `FormatToolbar` is a `role="toolbar"` with one tab stop and roving arrow/Home/End focus (`use-roving-focus.ts`). It is sticky at the top of the field, an even grid of icons that fills its lines, and one scrolling strip in the phone's keyboard dock. It offers Bold, Italic, Underline, inline code, small/large text, colour (`ColorPicker`, Default + six swatches), link (`LinkRow`, Apply/Remove), Heading 1–4, paragraph, lists, quote, code block, clear formatting, and Undo/Redo. Every action is an `IconButton` with `pressed` state (ADR-059).
- **No-op saves (FR-013)**: `RichBodyEditor` keeps the stored string while the serialised document equals its baseline, so opening, focusing or undoing to the start never changes the body. `replace()` loads a restored draft without reporting an edit.
- **Field**: `BodyField` renders the lazy editor under the same "Body" label and `LimitMeter`, which counts the stored Markdown. If the chunk fails, a status line with Retry and a plain textarea keep the field usable. The review queue's inline edit uses the same field.
- **Tests**: the round-trip, paste, commands and toolbar unit tests run a headless editor (`test-editor.ts`). Other component tests mock the editor with `test/rich-editor-mock.tsx`. E2E: `@smoke` formats, saves and reads a body (`smoke/editor.spec.ts`); `@full` covers the keyboard-only toolbar, blocks, colour, paste, phone fit and styled text on the card and public page (`full/rich-text.spec.ts`).

## Deviations from the 038 plan

- **No separate `toModelText`**: `stripStyleDirectives` (API `rich-text/plain-text.ts`) cuts only the style directives from the exact source and serves Ask, the extract examples and agent output.
- **Palette tests next to each stylesheet**: the app and public sheets have separate tests, and the public rules are generated from `PALETTE`.
- **Unsafe links lose `href`** but keep their text (rehype-sanitize), where the old renderer printed plain text.
- **Style directives need a label**: `:u`, `:small`, `:large` or `:color` without `[…]` stay as their source text.
- **Editor breaks**: Milkdown doesn't use `remark-breaks`; a `remarkHardBreaks` plugin turns its soft breaks into real ones.
- **Mark order**: bold around a styled run is written `**:large[…]**`.
- **Colon escapes**: `unescapeHarmlessColons` removes remark-directive's `\:` escape wherever no directive could start, so `10:30` and Hebrew text stay byte-for-byte.
- **Trailing newline** from Milkdown's serializer is stripped, so an untouched body stays equal.
- **Clear formatting keeps lists and quotes**: it removes inline marks, headings and code blocks only.
- **Plain-textarea fallback** with Retry when the editor chunk fails to load.
- **Pasted images become their alt text** (`plainPaste`); with no alt they disappear.
- **Two "Undo" buttons** (toolbar and category toast): e2e scopes the toast's to its `status` region.
- **E2E selection timing**: keyboard specs select with Ctrl/Cmd+A and give native caret moves a 150 ms beat, because ProseMirror reads native selections on `selectionchange`.

## Composer (039, `specs/039-editor-experience`, D300–D313, ADR-071)

- **Frame**: `/d/{slug}/new` and `/i/{id}/edit` render their own frame outside the deck chrome: a slim sticky top bar (`ComposerTopBar`: Close link to the back target, "New card" / "Edit card" over the deck name, the Preview toggle below 768 px, Save) inside the `<form>`. Save uses `disabledReason` and stays focusable; a blocked or refused Save shows every error and focuses the first `[aria-invalid="true"]` field (`composer/focus-first-invalid.ts`). Mod+Enter saves; Escape closes a sheet, then the preview, then the composer (D300, D308, D310).
- **Type**: a bare `/new` opens the type chooser (`TypeTiles`, one radio group, each tile with its `TypeArt` drawing; the bar shows the deck as a chip; one tap picks); `?type=` or a resumed new-card draft skips it. In the composer a type control opens the same tiles in a `Sheet` and confirms before a switch drops type content (D301–D303).
- **Sheets**: `ui/sheet/Sheet.tsx` wraps `<dialog>` + `showModal()` — bottom sheet below 600 px, centred dialog above, motion removed under reduced motion; the leave guard, type picker and switch confirm use it (D304). While any modal is open (`dialog:modal` or an `aria-modal="true"` layer) a `styles.css` rule sets `overflow: hidden` on `html`, so the page behind does not scroll; dialogs use `overscroll-behavior: contain`.
- **Canvas**: type control → leading media (link, image) → headline title → borderless body → the type's section (Table, Calculator, Reminder; `composer/composer-sections.ts`) → "Details" (categories, source, entities). Counters show from 80 % (`fields/limit-meter.ts`). Restore draft is an inline card (D306, D307).
- **Preview**: below 768 px the top bar's toggle (`use-preview-toggle.ts`) swaps the canvas for the preview and restores scroll and focus on return; from 768 px the preview is a sticky second column. `EditorTabs` is gone (D309).
- **Keyboard dock**: `use-keyboard-inset.ts` writes `--kb-inset` and `data-keyboard="open"` from `visualViewport`; on a touch phone with a field focused, `ComposerDock` (compact Save) sits on the keyboard and the 038 toolbar moves into the same strip with CSS while the body has focus (D305).
- **Form rhythm (D323)**: a label sits 4 px from its control (`.field`), a control's own actions 8 px from it (`.field-group`), separate fields 24 px apart (`.editor__fields`, `.composer-section__body`, the writing column), and every section (leading ones too) is set off by a rule. The link URL's Fetch preview and Add/Replace/Remove photo form one wrapping row under the URL (`.link-tools`), with their messages below. In the canvas, `Button` labels stay visible on phones (a form has the room; an upload or link icon alone is ambiguous), so the D211 icon-only collapse applies outside the composer only.
- **Tests**: unit tests next to each `composer/` helper and in `CardEditor.composer.test.tsx`; `@smoke` journeys use the chooser, Save and the Preview toggle; `@full` `full/composer.spec.ts` covers chrome, shortcuts, the type switch, widths 320–1280 px, 44 px targets and axe in both themes (D313).

## Deviations from the 039 plan

- **Blocked Save reports the attempt**: `Button` gained `onBlockedClick`, so an `aria-disabled` Save still reveals the errors; errors appear only after a change or a Save attempt.
- **Escape layering**: the 038 colour panel and link row close on a capture-phase Escape and mark it handled; they stay inline panels, not sheets.
- **The type control is its own `<button>`** (select-like disclosure, "Card type: {Label}"), not a `ui/buttons` action.
- **Tiles focus in a microtask** after the sheet opens, so the sheet returns focus to the type control.
- **`?type=image` without image storage shows the chooser** with Image unavailable, instead of a text card.
- **Unavailable tiles are `aria-disabled`**, so they stay in the arrow-key order.
- **The keyboard dock mounts only while the keyboard is open**, so one "Save" exists otherwise.
- **The counter span stays mounted** (empty below 80 %), so `aria-describedby` never dangles.
- **A refused save focuses once per response** (handled-response ref), closing the preview first.
- **Sheet motion shipped with the sheet** (PR1); the restore-draft card is the only US7 restyle.

## Media title default

On a media card, adding a file while the title is empty sets it to the file name without its extension (the first accepted file, cut to the title limit), before the upload finishes. It reuses `setTitleIfEmpty`.

## Cover image field (044, D412, ADR-078)

`CoverField` (`editor/fields/CoverField.tsx`) adds a cover image to text, reminder, event, table and calc cards; it is stored as a top-level `Draft.cover` (kept across drafts, cleared on save and sign-out).

- **Inputs**: pick a file, drop (`use-drop-image.ts`) or paste (`usePasteImage` with an optional `scope`). Uploads go through `use-image-upload.ts`, signed as `image`. A failed upload keeps the previous cover.
- **Event paste rule**: on events `LinkPhoto` already takes page-wide paste, so `CoverField` listens in the capture phase scoped to its own element and marks the event handled (`defaultPrevented`, which `pastedImage` respects); a paste with focus in the field goes to the cover, any other paste to `LinkPhoto`. Other types: the cover is the only image field.
- **Save waits for the upload**: the field reports through `onUploadingChange` like `MediaFields`, so Save is held while a cover uploads.
- **No media store**: the field is hidden when the deck has no media store (no cloud name), like the Media type.
