# Editor plan (Phase 2)

Status: **M0 to M6 done**, including M4.5 (the outline rail redesign) and its Figma styling pass. **M7 to M9 are built** (2026-12-29), behind `?compose`. Next: M10 and M11, [writing on the page](#write-on-the-page-planned-2026-12-28). Drafted 2026-12-18.

Goal, from the spec: **write a full case study from scratch without touching JSON.**

## Decisions already made (you answered these)

| Question | Answer | Logged |
|---|---|---|
| How do you edit? | **Forms plus live preview.** Each block is a small structured form. The real reader page sits beside it and updates as you type. | D-050 |
| Where does it run? | **Local browser app.** Autosaves in the browser, no accounts, no server. | D-051 (confirms D-017) |
| First release | **Skeleton, checklist rail, live preview; all 10 block types; images by drag or paste with caption and alt.** | D-052 |
| AI hand-off | **Later phase.** The brief and `pnpm check` already work from the command line. | D-053 |

The editor-library spike in the spec (Tiptap, BlockNote, or custom) is **not needed**. Forms plus a preview need no block-editor library. This removes the biggest unknown and the biggest dependency risk.

## What the first release is

Three regions, as the spec describes:

- **Left:** outline and checklist. Required, Recommended and Optional groups with covered/not covered, plus warnings (missing alt text, missing caption, needs input, integrity problems). Clicking an item jumps to that part of the form.
- **Center:** the forms. Frame pieces first (title, subtitle, metadata, hero, summary, key metrics, footer links), then sections in reading order, each with its blocks.
- **Right:** the live preview. The real renderer, at desktop or phone width.

Also in the first release, because the goal is unreachable without them:

- **Autosave** to the browser, and **Export JSON / Import JSON** so work can leave the browser, run through `pnpm check`, and build to a page. Images are exported alongside as a folder in a `.zip` so the existing `pnpm build:reader` still works on it.
- **Move up / move down** buttons for blocks and sections (keyboard-accessible; drag to reorder comes later).
- **Add block** picker listing the 10 block types with their descriptions.
- **Add section** for the Recommended and Optional sections, one of each kind.

### Not in the first release (deliberately)

- The **`/` insert menu** and **hint suggestions** ("add a subtitle"). The hint engine exists in `core/`, but its offers need their own UI pass. Warnings it produces already show in the checklist rail.
- **Static HTML bundle export** (the page you can host). Until then, export JSON and run `pnpm build:reader`. Next on the list after the first release.
- **Copy brief for AI** and **import with review** (Phase 3).
- Drag-to-reorder, undo/redo history beyond the browser's own text undo, and multi-device sync.

## How it is built

```
editor/            new: Vite + React + TypeScript app (the only new UI code)
  main.tsx, App.tsx
  store/           document state, autosave (IndexedDB), image store
  forms/           one small form component per block type, plus frame forms
  panels/          checklist rail, preview pane, add-block picker
  editor.css       the editor's own styles (a tool, not the reader)
core/edit.ts       new: pure document operations (add/remove/move/update), tested without a browser
reader/render.ts   small change: an optional way to map image paths to in-browser URLs
```

Key choices:

1. **Document operations are pure functions in `core/edit.ts`.** `addBlock`, `removeBlock`, `moveBlock`, `updateBlock`, `addSection`, `moveSection`, `setFrameField`, and so on. Each takes a document and returns a new one. This is where the real logic and the real bugs live, so it is unit-tested without a browser, and the CLI or an AI tool can reuse it later.
2. **The preview is an `<iframe>`** that renders `renderPage(doc)` with the reader's real CSS. Reasons: the reader's CSS cannot clash with the editor's UI; the phone preview is a real 375px viewport, so the reader's media queries respond correctly; and it cannot drift from what readers get. Neither `core/` nor `reader/` imports any Node module, so they should load in a browser; M0 confirms it.
3. **Images** are stored in IndexedDB as files. The document keeps a path like `images/booking-flow.png`, exactly as today. The preview maps each path to a temporary in-browser URL through a new optional render setting (`resolveSrc`). **With it unset, the page output stays byte-identical**, as with `debug`. On add, the editor reads the image's real width and height (the schema and the low-resolution and extreme-shape hints need them) and requires alt text for non-decorative images.
4. **Text fields are plain text areas** using the inline syntax the reader already understands (`**bold**`, `*italic*`, `` `code` ``, `[link](url)`), with Cmd/Ctrl+B, I and K shortcuts. The preview shows the result, including the smart-typography pass. No rich-text engine.
5. **The editor never drops fields it does not show.** `origin`, `status` and `frame.provenance` survive every edit. A block you create gets `origin: human` and `status: confirmed` (changed in M1 from `draft`, see D-058); editing an AI-written block keeps its origin. A test round-trips the sample through edits to prove nothing is lost.
6. **Removing a metric block also removes it from the featured key metrics**, so the integrity check `key-metric-missing` cannot be caused by the editor. Likewise, a decision's chosen option is a pick from its option list, so `decision-choice-mismatch` cannot happen by typing.
7. **The editor's own look** is a tool UI: plain, same warm neutral tokens and light/dark toggle, 44px touch targets, visible focus. It is **not** held to the reader's typography rules, but it is held to the contrast test. No extra design system.
8. **Dependencies stay small:** `react`, `react-dom`, `vite` and its React plugin. IndexedDB gets a ~40-line wrapper unless a tiny library clearly earns its place. I have not checked current versions or APIs; that is part of the first milestone.

## Milestones

Each milestone ends with tests green, a browser check at 1440px and 375px, and the docs updated. Sizes are relative (S, M, L), not dates.

| # | Milestone | Size | Done looks like |
|---|---|---|---|
| **M0** | **Foundations and the one real risk.** Scaffold `editor/` with Vite and React. Prove that the sample renders inside an iframe in the dev server with fonts, theme toggle and blob-URL images working, and that `core/` and `reader/` import cleanly in the browser. Add a dev-server entry so the preview tool can open it. | S | The sample case study shows in the editor's preview pane, matching `dist/` pixel for pixel. If the iframe approach fails here, I stop and tell you before building further. |
| **M1** | **State and storage.** `core/edit.ts` with tests. Document store, autosave to IndexedDB, new/open/delete document, skeleton for a new case study (title, subtitle, summary, metadata, and the five Required sections with their prompts as placeholder text). | M | Reload the browser and your work is still there. A new document passes schema parse. |
| **M2** | **Frame forms and checklist rail.** Forms for title, subtitle, metadata, summary, hero (with banner crop and focus point), key metrics (pick up to 3 of your metric blocks), footer links. Checklist rail wired to `buildChecklist` with jump-to links and warnings. | M | Fill in the frame by hand; the checklist updates as you type; the preview follows. |
| **M3** | **Text blocks and sections.** Section list with headline fields, add/remove/move sections, add/remove/move blocks. Forms for paragraph, list, quote, break. | M | Write a full text-only case study from scratch; `pnpm check` on the exported JSON passes schema and integrity. |
| **M4** | **Structured blocks.** Forms for decision (options, chosen, why, tradeoff), metric (value, label, baseline, period; value limited to 10 characters), and prototype (url, title, note, show inline or as a link). | M | The sample's Process and Impact sections can be rebuilt from nothing. |
| **M4.5** | **Outline rail redesign.** Replace the three columns (checklist, forms, preview) with two: one outline rail that merges the checklist and the editors, and a full-width preview. Sections are selectable and drive the preview. Includes a new optional Cover image page piece. Planned in full below. | L | Everything the editor can do today still works from the rail, one item open at a time, with the preview scrolling to and outlining the selected section. |
| **M5** | **Images.** Drag or paste, intrinsic size detection, alt and caption inline, image store. Figure, compare (before/after), and gallery forms. Hero image add and replace. Low-resolution and odd-shape warnings appear beside the image. | L | Paste a screenshot into a figure and it shows in the preview with caption and alt; a too-small image shows the existing warning. |
| **M6** | **Export, import, and finish.** Export JSON plus images `.zip`; import it back; round-trip test against `pnpm build:reader`. Desktop and phone preview toggle. Keyboard-only pass. Editor contrast test. Docs, decision log, README. | M | Build the whole sample from scratch in the editor, export it, and `pnpm build:reader` renders the same page as the sample. |

M0 is the gate. M1 to M3 give a usable text-only editor early; M5 is the biggest piece because of the image handling.

## Risks, and what I will do about each

- **Iframe preview with fonts and local images** may need base-URL handling. That is why M0 exists, before anything is built on it.
- **Image storage limits.** Browsers cap IndexedDB storage and may clear it under pressure. Mitigation: show the stored size, and make Export easy and prominent. I will not claim the data is safe from the browser clearing it.
- **Two tabs open on the same document** could overwrite each other (last write wins). Out of scope for v1; I will detect it if cheap and warn.
- **Forms that feel stiff.** The risk of choosing forms over in-place editing. Mitigation: the preview is always next to the form, and clicking something in the preview scrolls its form into view and focuses it (using the debug overlay's tags as the lookup). If it still feels wrong after M3, in-place editing for text blocks can be added on top without changing the document model.
- **Untested browsers.** Everything so far was checked only in the in-app browser. Safari and Firefox checks are not done. I will say so in each milestone report instead of assuming.
- **Scope creep from the spec.** The spec's Phase 2 line lists the insert menu and hints. Those are explicitly moved out of the first release above; the spec's phase table will be updated to match.

## Things to confirm before M0

1. **Name.** "Case Study Builder" is still a placeholder. It only matters for the app's title bar, so it can wait.
2. **Where the editor lives.** In this repo under `editor/`, so it shares `core/` and `reader/`. I will do that unless you object.
3. **Section order.** The spec says the writer places sections in their own order, one section per kind. The plan includes move up and down for sections. Say if you would rather fix the order.

## M0 result (2026-12-18)

The iframe approach works. Measured in the in-app browser, the editor's preview of the sample matched the normal page (`dist/`) exactly:

| | Normal page | Editor preview |
|---|---|---|
| Phone, 375 x 810 | height 10,779 px, title 335 px wide | height 10,779 px, title 335 px wide |
| Desktop, 1140 x 810 | height 10,640 px | height 10,640 px |

Also confirmed: all three fonts load in the preview, all 8 images load from in-browser (blob) URLs, the theme toggle sits inside the preview, `core/` and `reader/` import cleanly in Vite, and `vite build` succeeds.

Two things M0 turned up, both handled:

- **Scrollbars change the layout.** Desktop browsers take about 15px for a scrollbar, on the page and on scrolling parts such as the gallery. The phone preview therefore hides scrollbars; without that it was 15px narrower and 15px taller than a real phone. The desktop preview keeps its scrollbar. Not yet checked in Safari or Firefox.
- **Page height depends on the preview's height.** Images are capped at 80% of the screen height, so a taller or shorter preview changes the page height slightly. This is correct reader behavior, not a bug.

Known and left for M1: the preview iframe reloads on every change, which will lose the scroll position while typing. M1 will update the page without reloading it.

What exists now: `pnpm dev` opens the editor at http://localhost:4410 (a preview of the sample, a Desktop/Phone switch, and a checks panel). It is a harness, not an editor yet.

## M1 result (2026-12-18)

Done looks like: reload the browser and your work is still there; a new document passes schema parse. Both hold.

What was built:

- **`core/edit.ts`**: pure operations for sections (add, remove, move, headline), blocks (add, remove, move, move to another section, update, confirm), decisions (choose an option), and the frame (title, subtitle, summary, metadata, hero, key metrics, footer links, confirm). Plus `newDocument` and `newBlock`. 43 tests, including a 400-step seeded random walk over the sample that checks, after every step, that ids stay unique, there is one section per kind, key metrics point at metric blocks, and every decision's choice is one of its options.
- **`editor/store/`**: the document store (autosave, switching, deleting, failure handling), the IndexedDB layer, and the React hook. The saving rules have 26 tests in Node with an in-memory storage; the IndexedDB layer itself is a thin wrapper tested only in the browser.
- **Preview updates in place** (`editor/preview/morph.ts`). The page is loaded once per document and later edits change only what differs.
- **A stand-in form** (title, subtitle, summary, product, role) and a **Case studies** dialog (open, new, new from the example, delete with a confirm step). These exist to prove the pipeline; M2 replaces the form.

Checked in the in-app browser (Chrome-like), at desktop width and the 375px phone preview:

| Check | Result |
|---|---|
| First visit | A blank document is created and stored; "Saved in this browser" |
| Type a title and summary | Preview updates as you type; the page is not reloaded (a marker set on the frame survives); saved after the pause |
| Reload | Title and summary come back |
| Open the example, scroll down, edit the title | Scroll position and loaded images stay (the scroll offset moved by one title line because the title wrapped; the browser kept the visible content in place); the open "On this page" menu stays open |
| 120 random structural edits (add, remove, move sections and blocks, headlines, frame text) | After every one, the preview equals a fresh render; zero mismatches; the frame never reloaded. The check was shown to fail when the page is tampered with. |
| Delete the open document | The other one opens; IndexedDB holds one record |
| Simulated storage failure | "Not saved: <reason>" and "Try again" appear; the edit stays on screen; after fixing storage and retrying it is stored |
| Phone preview | Exactly 375px, no horizontal overflow, matches a fresh render |

Problems found and fixed during M1:

- **A real data-loss hole.** An edit typed in the last 600 ms before a tab closes or navigates was not saved, even with a save-on-hide handler, because the browser does not wait for an IndexedDB write. Fixed with a synchronous last-chance copy (D-063) and re-tested: the edit survives.
- **Image blocks cannot start empty.** The schema rejects an image with no `src`, so "add a figure" cannot create an empty slot. The editor will pick the image first and add the block after (D-059). This shapes M5's flow.
- **Plan correction.** The plan said new blocks start as `draft`. That would flag everything a person types as unconfirmed, so they start `confirmed` (D-058).

Not checked: Safari and Firefox (IndexedDB, `<dialog>` and the update path are untested there); two tabs open on the same document (last write wins, as planned); the editor layout on a narrow screen (it is a desktop tool for now); storage-full behavior beyond the simulated error.

An empty section in a new document shows only its label in the preview, as the reader does for any empty section. The checklist (M2) will say what is missing.

## M2 result (2026-12-18)

Done looks like: fill in the frame by hand; the checklist updates as you type; the preview follows. All three hold.

What was built:

- **Checklist rail** (left), straight from `buildChecklist`: Required, Recommended and Optional groups with a text label for each state (not color alone), the "still to do" lines under anything not covered, counts of items waiting on you or to confirm, and a "Before you publish" list for the other warnings. Frame pieces jump to their form.
- **Frame forms** (middle): title, subtitle, metadata (role, product, team, timeline, platform, tools, shipped), hero (how it is shown, point kept in view by click or sliders, alt, decorative, caption, remove), summary (with a word count), key metrics, footer links. Each card shows its tier, state and what is missing. A frame field written by an AI shows a Confirm note.
- **Text shortcuts** (`editor/forms/inline-shortcuts.ts`): Cmd/Ctrl+B, I, K, with 14 tests, including that what they write is what the reader renders.

Checked in the in-app browser: bold, un-bold and link by real key presses (selection kept, preview matches a fresh render); rail jump scrolls to the card and focuses its field; hero banner crop by clicking the image (preview gets `--fx:20%;--fy:75%`); key metrics untick and retick; footer address note and the "unsafe URL" warning appearing and clearing; AI-draft and waiting-on-you notes, Confirm, and the note clearing when the field is filled; a blank document and the example; layout at 1180px wide with no overflow.

Left for later, on purpose:

- **Adding a hero image** needs the image store (M5). The hero form works on an existing hero (the example has one).
- **Section items** in the checklist do not link anywhere until section forms exist (M3).
- **Keyboard-only and screen-reader passes, and the editor contrast test,** are in M6. Focus rings and 44px targets are in, but nobody has walked the editor by keyboard yet.

Not checked: Safari and Firefox; narrow screens (the editor is a desktop tool, and the three columns need about 1100px).

Small thing noticed: the rail does not count a waiting-on-you `meta.role` or `meta.product` (the checklist counts only title, subtitle, summary, hero and footer). The form still shows the note. Changing it means changing `core/checklist.ts`; say if you want that.

## M3 result (2026-12-18)

Done looks like: write a whole text-only case study without touching JSON. That holds: a document with all five Required sections and paragraph, list, quote and break blocks can be written, reordered and checked entirely in the editor.

What was built:

- **Sections** (`editor/forms/SectionForms.tsx`): a card per section with its question, the checklist's "still to do" lines, an optional headline, its blocks, and an add-block picker. Add the sections that are not there yet from the bottom card or from the checklist rail (the rail item says "Add section"). Move up and down, remove.
- **Blocks** (`editor/forms/BlockForms.tsx`): paragraph (with a long-paragraph note), list (Enter for the next item, Backspace on an empty one removes it), quote, break. Confirm and "waiting on you" notes on blocks an AI wrote.
- **Focus and announcements** (`editor/focus.ts`, `editor/forms/actions.ts`): the cursor goes to what was just added, moves to a sensible place after a removal, and a polite live region says what happened and the new position.
- **Core** (`core/edit.ts`): `setListItem`, `insertListItem`, `removeListItem`, `blockIsEmpty`, with 7 new tests (262 in all).

Checked in the in-app browser, by real key presses where the keyboard matters: add paragraph (focus lands in its field, preview updates, bold shortcut works), list typing flow with Enter and Backspace, move up and down (focus stays on the button; announced), remove with and without confirmation, add a section from the rail (placed in order, cursor in its headline, "Research & discovery" in the preview), section headline in the preview, section move and remove, and the preview matching a fresh render throughout. The document the editor produced passes `pnpm check` and the checker's list agrees with the rail.

Fixed during the check: adding a list put the cursor in the style dropdown rather than the first item; the dropdown now sits below the items.

Left for later, on purpose:

- **Undo.** Removal asks first if there is writing to lose, but cannot be undone afterwards.
- **Editing decisions, metrics, prototypes and images** (M4 and M5). They can be moved and removed now.
- **Keyboard-only and screen-reader passes** (M6). Labels, focus and announcements are built in; nobody has walked it with a screen reader yet.

Small thing noticed: with a narrow forms column the paragraph card's move and remove buttons wrap under the title. It reads fine, but the buttons could be tighter.

Fixed after M3: clicking "On this page" in the preview loaded the editor inside the preview (D-078). Found by use, not by my checks: I had verified the preview's content but never clicked a link inside it. Now covered by a check of the table of contents on desktop, the inline menu on the phone preview, the skip link and an external link.

**Prototype after M3: in-place text editing (D-079 to D-082).** Paragraphs now use a Tiptap field (`editor/rich/RichTextField.tsx`) instead of a textarea; add `?plain` to the address to compare. Checked in the browser: bold, italic, bold with italic, code, links (a bare domain gets `https://`; `javascript:` is refused), Enter to split with the cursor moving to the new paragraph, paste of messy HTML, undo, and the keyboard path into the bar and back. The stored text is the same Markdown subset, written by `editor/rich/markdown.ts` using the reader's own parser. Known limits: five stars in a row where italic and bold both end and bold begins again, and `](` written inside a code span inside a link. Tiptap adds about 366 kB (120 kB gzipped) to the editor page, not to the published reader. Not done: the other text fields (list items, quote, headline, frame fields), Backspace to merge paragraphs, matching the reader's serif in the editor, Safari and Firefox, screen reader pass, phone-width editor.

## M5 result (2026-12-21)

Images can be added, replaced, described and removed, for the hero and for figure, before/after and gallery blocks (D-084 to D-090).

- **Add.** A drop area in every section ("Each file becomes a figure"), a Choose images button, and two buttons for before/after (two files) and gallery (three to eight). The hero card has its own drop area. Paste works where the cursor is.
- **Per picture.** The picture itself (drop a file on it to replace it), its size in pixels, Replace image, any quality note, alt text, a "decoration only" tick and a caption. Gallery images also move up and down and are removed, and more can be added up to eight.
- **Storage.** `editor/images/` holds the rules (`intake.ts`: what is accepted and what it is called), the store (`library.ts`: no browser code, so it is tested in Node), and the pieces that touch the browser (`browser.ts`, `Drop.tsx`, `paste.ts`). The document operations are in `core/edit.ts` (`patchImage`, `addGalleryImages`, `removeGalleryImage`, `moveGalleryImage`) and `core/doc.ts` (`imagePaths`).
- **Checked in the browser** (files made on a canvas and dropped, pasted or chosen, since the browser tool cannot open the file picker itself): drop one image; paste into an image's fields, into a section, and with nothing selected; text pasted together with an image is left alone; before/after with one file (refused) and two; gallery with two (refused) and three; a mixed drop of an SVG, a PDF and an unreadable file (each explained, nothing added); a 5.5 MB image (kept, with a warning); replace (alt text and caption kept); add, move and remove gallery images, and adding too many; hero added, switched to banner and replaced by paste (crop kept); after a reload every picture is back in the forms and the preview, and unused ones are gone; deleting a case study deleted its 11 images. The preview equals a fresh render after each step.
- **Not checked.** The real file picker (only its change handler), dragging from the desktop or another window (drop events were simulated), Safari and Firefox, a screen reader pass, a phone-width editor, and very large numbers of images.
- **Not done.** Dragging gallery images to reorder (Up and Down buttons only), dropping onto the preview, resizing or compressing on import, SVG, and Export of the images (M6).

## M4 result (2026-12-21)

Decisions, metrics and prototypes can be added and edited, so every block type now has a form (D-091 to D-095). The M4 test was to rebuild the sample's Process and Impact sections from nothing; here a decision (with three options, a reason and a cost) turned Process & decisions to Covered, and a metric with a baseline and time frame moved Impact to In progress (it still wants a paragraph interpreting the result, as the checklist says).

- **Decision.** Question, 2 to 5 options with notes, which one won, why, and what it cost. **Metric.** Number, what was measured, baseline, time frame, and a tick to feature it at the top. **Prototype.** Address, title, where to click, and show inline or as a link.
- **New code.** `core/edit.ts`: `setDecisionOption`, `addDecisionOption`, `removeDecisionOption`, `chosenIndex`. `editor/forms/UrlField.tsx` holds an address until the writer is done with it. Forms are in `editor/forms/BlockForms.tsx`.
- **Found by building it.** A decision with two empty options mis-assigned its choice when the first was typed into (D-095). The tests in `tests/decision-edit.test.ts` cover it.
- **Checked in the browser** (a throwaway case study, deleted afterwards): add a decision from the picker, with the cursor going to its question; type options and watch the chosen mark stay put; add a third, choose it, rename it (the choice follows); remove the chosen one (the choice falls back); the minimum of 2 and the maximum of 5; a repeated name flagged; the preview shows the question, the options, "Chosen" and the reason. Metric: a number over 10 characters shows the note and the note clears when shortened; baseline and period show in the preview; the tick puts it in the key metrics at the top and in the Key metrics card. Prototype: a bare address was given https:// when leaving the field with the keyboard; an unsafe one was flagged; the link, title and note (with bold) show in the preview; inline mode and back. The preview equalled a fresh render after each step.
- **Not checked.** Whether an inline prototype actually loads (it needs a real site that allows framing), Safari and Firefox, a screen reader, a phone-width editor.
- **Not done.** Reordering a decision's options (add and remove only), undo.

## M4.5 plan: the outline rail (drafted 2026-12-21, not started)

**Why.** You prefer this as a step between today's forms and full in-page editing: cleaner now, and closer to the final vision. It trades the always-visible form column for an outline you open item by item, and needs more hover and click discovery. The design is two Figma frames in the Case Study Builder file (nodes 23:2712 with the Header card open, and 23:4219 with a paragraph open). Your answers are logged as D-096 to D-107.

### What it looks like

- **Two columns.** A 384px rail on the left and the preview filling the rest. The middle forms column and the separate checklist rail are gone.
- **The slim top bar stays** (case-study list, save status, total image size, Desktop and Phone toggle), with the notices under it. There is **no doc-name chip** in the rail (D-103). The top bar is restyled in the polish pass, not now.
- **The rail starts with the progress summary** ("4 required parts left", Required 2 of 6, Recommended 0 of 5), then a stack of cards.
- **Header card.** Cover image, Title, Subtitle, Metadata, Hero image, in page order, as in the mock.
- **Page card** (D-102), right after Header: Summary and Key metrics. **Footer links** have a card of their own at the bottom of the page order, after the sections.
- **One card per section**, in page order, named like the page (CONTEXT AND PROBLEM) with the section's guidance line under the name. Each card has a "…" menu with **Move up and Move down** (D-107).
- **Sections the document does not have yet** show as **dimmed placeholder cards** in page order, with an Add button, so Recommended ones (Research, Validation) stay visible as things to do (D-104). Optional sections you have not added are offered only from Add Section.
- **Each card is a list of rows, 44px tall** (D-105). A frame row shows an icon, its name and its status ("required", "recommended", or a green check when covered). A section card shows a **Heading** row, then one row per block in order, named by the block's type and its number among blocks of that type in that section: "Paragraph 1", "Paragraph 2", "Image (demo-positioning.png)". A required section with nothing yet shows "No content yet, required".
- **Selecting a section** (clicking its card) scrolls the preview to it and outlines its content with the debug outlines and blue tags. Selecting Header scrolls to the top and outlines the cover, title, subtitle, metadata and hero. Selecting the Page card or Footer links does the same for those parts.
- **Opening an item** (clicking a row) expands its editor inline. **Only one item is open at a time**, across the whole rail. Opening an item also selects its section, so the section's outlines stay on, and the open item gets a stronger outline. Opening another item closes the first. Escape closes it.
- **A "…" menu on the open item** holds Move up, Move down, Remove (it keeps today's in-place "Remove it for good" step) and Confirm draft for AI-written items.
- **Add controls.** "Add …" inside a card opens the block picker. **"Add Section" is a faint line with a small plus between every two cards, always visible, stronger on hover and focus** (D-106). It inserts a section of a kind the document lacks.
- **A help card** at the bottom of the rail follows the open item: what it is, what readers want from it, format advice (the mock's "Title, required" card). With nothing open it shows the selected section's guidance.
- **"Before you publish" warnings** (missing alt text, needs input, integrity problems) are a collapsible card just above the help card. The mock has no place for them; this is my default, so say if you want them elsewhere.
- **The preview is read-only.** Clicking blocks in the page does nothing in this version. The rail drives it.
- **The text editor stays rich** (bold, italic, code, link), restyled to sit in the mock's text box.

### The new Cover image piece (D-101)

The mock shows an optional cover image above the title ("1500 x 600 or larger recommended", with Reposition and Add Caption). It is a **real page piece**, separate from the hero image, so it touches more than the editor:

- `core/schema.ts` and `core/frame.ts`: a new optional frame piece `cover` (tier optional, first in page order) with an image path, alt text, optional caption and a focus point for repositioning, like the hero's.
- `core/checklist.ts`, `core/hints.ts`, `core/brief.ts`, `core/integrity.ts`: the checklist row, the image-size and alt-text rules, the AI brief's description of the piece, and the image-path check, so an AI tool is told about it.
- `reader/render.ts`, `reader/reader.css`, `reader/debug.ts`: render it full-bleed above the title, with its debug tag. Pages with no cover stay byte-identical.
- The sample: a synthetic cover image, so the example shows the piece.
- Tests for each of these, as for the other pieces.

### What stays as it is

`core/` apart from the cover, the store, autosave, images, the preview's in-place update (`morph`), and every field editor. This milestone changes **where** things appear and **how you reach them**, not what a field does. The reader's output for published pages without a cover stays byte-identical (a test proves it).

### How it is built

1. **A pure rail model**, `editor/rail/model.ts`, with no browser code: from a document and its checklist it returns the cards (Header, Page, sections, placeholders, Footer), rows, row names, row states and which card each row belongs to. Also pure: `selection.ts` (a small reducer: select a card, open an item, close, and what happens when the open item is removed or moved) and `help.ts` (which guidance text to show). All three are unit-tested without a browser, as `core/edit.ts` is.
2. **Rows reuse the existing editors.** `BlockBody` and the frame forms move inside an expandable row, minus their `Card` chrome and the Up, Down and Remove buttons that go to the "…" menu.
3. **Linking the preview.** The editor's preview renders with the debug attributes always on (they do nothing without the debug stylesheet), plus one new debug-only attribute carrying the block id and section id so the rail can find a block in the page. A scoped stylesheet in the frame shows outlines and tags **only** inside the selected card, and a stronger outline on the open item. Scrolling uses the page's own `scrollIntoView`, so reduced-motion settings apply. The debug toggle on a debug build is unaffected.
4. **Focus.** Today's `jumpTo` and `jumpAfterRender` helpers assume every form is on screen. They change to "open this item, then focus its first field". After adding a block, the new row opens, its first field gets focus, and the preview scrolls to it.
5. **Rows are buttons** with `aria-expanded` and `aria-controls`. A card has a button that selects it (`aria-current` when selected) and a live-region announcement. Menus and the Add Section lines are reachable by keyboard.

### Order of work, each step checkable on its own

| Step | What | Done when |
|---|---|---|
| 1 | **Cover image piece** in `core/` and the reader, the sample, and tests | A document with a cover passes schema and integrity; the page renders it above the title; the brief and checklist mention it; pages without one are byte-identical; all tests pass. |
| 2 | Pure rail model, selection reducer and help resolver, with tests | Tests cover: card and row naming, row states, placeholder cards, one open at a time, removal of the open item, help fallback. No UI yet. |
| 3 | New two-column shell, cards and rows, read-only: selecting a card scrolls and outlines it in the preview | Click each card; the preview scrolls there with outlines and tags on that part only, in light and dark, desktop and phone. |
| 4 | Move the editors into rows: frame pieces first (including the cover), then every block type, with the "…" menu | Every field and action available today is reachable from a row. The M4 done-check still passes (rebuild Process and Impact from nothing). |
| 5 | Add controls, Add Section lines, placeholder cards, section menus, help card, progress summary and warnings | Create every section kind and every block type from the rail alone. |
| 6 | Remove the old rail and forms column, clean up, keyboard-only and screen-reader pass, docs | `pnpm vitest run`, typecheck and build clean; decision log and this plan updated. |

I will stop and show you after steps 3 and 4, since those are where the feel of it shows. The second styling pass (matching the Figma colors, type and spacing) is a separate step after M4.5, as you asked.

### Small details I chose myself (change any of them)

- The cover's size guidance is the mock's "1500 x 600 or larger recommended"; a smaller image gets the existing low-resolution note, as the hero does.
- The cover is not in the table of contents and does not count toward Required or Recommended progress (it is optional).
- The "Page" card is named **Summary and key metrics** on screen, and the bottom card is named **Footer links**.
- On narrow windows the rail keeps its width and the preview shrinks; a layout for phones is not part of this milestone.

### Risks

- **Cover scope.** The cover touches the schema, reader, brief and sample, so it grows this milestone. I do it first so the rest builds on a stable document model.
- **Preview highlight cost.** Always-on debug attributes slightly enlarge the preview's HTML, and the in-place update compares more attributes. I will measure it on the sample before relying on it.
- **Losing sight of the whole form.** With one item open at a time, you can no longer scan several fields together. This is the trade you chose; I will check it feels right after step 4.
- **Discoverability.** Actions behind "…" are easy to miss. The help card and row states carry the guidance; I will revisit after you have used it.
- **Longer rail.** 44px rows make the rail tall on a long case study; I will see how it scrolls after step 3.
- **Not checked yet:** Safari, Firefox, and a screen reader, as for the earlier milestones.

## M4.5 result (2026-12-22)

The outline is the only editor. Steps 1 to 6 are done. Step 6 removed the Forms layout and the checklist rail (`editor/panels/ChecklistRail.tsx`, `editor/forms/SectionForms.tsx`, `editor/forms/Card.tsx`) and the styles they used.

Checked in the in-app browser (Chromium):

- **Keyboard only, with real key presses:** create a case study; open, fill and close a row; add a section and a block; Tab out of the text editor; the block and section menus, including removal and "Keep it"; a warning.
- **Screen reader:** by inspecting names, roles, headings, landmarks and announcements, **not with VoiceOver or another screen reader.**

Not checked: a real screen reader, Safari, Firefox, a phone-width editor.

## M4.5 styling pass (2026-12-22)

The editor now follows frames 23:2712 and 23:4219: the file's color tokens, Inter, bordered cards 48px apart, rows without separators, the open item in its own box with its name and menu, pill buttons, and the help card. The preview is full-bleed at desktop width.

Also fixed on the way: hidden screen-reader text in the outline made the whole page scroll, and opening a row could leave its fields below the fold.

Where it differs from the frames, on purpose: rows are 44px, not 22px (D-105); no document-name chip (D-103); the progress summary and "Before you publish", which the frames do not have, are kept; D-136 and D-138.

Still different: the row icons are the editor's own drawings, not the file's Iconoir icons.

Checked in the in-app browser (Chromium): light and dark, text contrast in the states opened (lowest 4.96:1), desktop and phone preview. Not checked: Safari, Firefox, a screen reader.

## Write on the page (planned 2026-12-28)

Goal: **write and arrange a whole case study on the page itself, with no text fields in the side panel.** It should feel like writing in a document, not filling in a form.

### Your answers

| Question | Answer | Logged |
|---|---|---|
| How does writing work? | One continuous document | D-142 |
| Alt text, link addresses and other things not shown as text | A popover on the item | D-143 |
| Side panel | Outline and guidance: jump, see what is missing, help, add, reorder and remove. No text fields. | D-144 |
| Adding a block | A + beside the line, and / on an empty line | D-145 |
| Empty parts | Prompts where you are working | D-146 |
| Debug outlines and tags | Follow the cursor, with an on/off switch | D-147 |
| Extras | Undo and redo, smart paste, drag to reorder | D-148 |
| Order | Export and import first | D-149 |

### How it works

- **One editor document per case study** (Tiptap, already used for paragraphs) with a fixed shape: cover, title, subtitle, details, hero, summary, sections (headline and blocks), footer links. Typing cannot delete or reorder the fixed parts.
- **The stored format does not change.** The editor document is built from the `case-study/1` JSON and written back as you type, keeping block ids, who wrote each block and its status. The reader, checklist, schema and AI brief stay as they are.
- **Typed in place:** every piece of text the page shows, including inside decisions, metrics, prototypes and captions.
- **In a popover:** alt text, "decoration only", link addresses, crop and focus point, hero fit, the chosen option, "feature this number", embed, shipped status, list style, and confirming an AI draft.
- **Generated, not typed:** key metrics strip and "On this page".
- **Formatting** (bold, italic, code, link) only where the reader supports it. Speaker, before and after labels, details, metric fields and footer labels stay plain.
- **Desktop** is the editor, drawn with the reader's stylesheet. **Phone** stays the current read-only preview.

### Writing behavior

| Action | Result |
|---|---|
| Enter in a paragraph | A new paragraph, as today |
| Enter in a title, subtitle or heading | Moves to the next part |
| Enter in a list | Next item; on an empty item, leaves the list |
| Backspace at the start of a paragraph | Joins it to the one above |
| Arrow keys | Move from block to block |
| / on an empty line, or + beside a line | Menu: paragraph, list, quote, image, before and after, gallery, decision, metric, prototype, break |
| Cmd+Z, Shift+Cmd+Z | Undo and redo, including removed blocks |
| Pasting several paragraphs or a list | Matching blocks |
| Drag handle | Reorders blocks; Move up and Move down stay for the keyboard |

Empty prompts: the title and required parts always show one; optional parts, such as captions, only in the block or section holding the cursor. Sections you have not started stay in the side panel. A block an AI left "waiting on you" shows as a prompt.

### Milestones

The current editor keeps working until M11. The new one is built beside it, behind `?compose` on the address.

| # | Work | Done looks like |
|---|---|---|
| **M6** | Export and import (above). Goes first, so your writing is backed up during the rebuild. | Export, delete, import: the same case study returns, images included. |
| **M7** | **Proof.** The editor document's shape, conversion both ways, and title plus paragraphs on the page. **This is the gate.** | The sample and every test fixture convert to the editor and back unchanged. Typing on the page saves the right JSON. You try it and like the feel. |
| **M8** | **Writing text.** Header, headings, paragraphs, lists, quotes, the key behavior above, prompts, undo and redo. | A text-only case study is written without touching the side panel. |
| **M9** | **Adding and pasting.** The + and / menu, adding sections from the page, smart paste. | Every block type can be added where the cursor is. |
| **M10** | **Images and structured blocks**, with their popovers: cover, hero, image, before and after, gallery, decision, metric, prototype, break, footer links. | The whole sample can be rebuilt on the page. |
| **M11** | **Switch over.** Side panel loses its fields, drag to reorder, outline switch, old forms removed, keyboard, screen reader and contrast passes, docs. | No text field is left in the side panel. |

### Risks

- **One document means one bug can reach the whole case study.** Export first, conversion tests, and the M7 gate.
- **The editor and the published page could drift apart.** The editor uses the reader's class names and stylesheet, with a test comparing the two.
- **Typography differs slightly while writing.** The published page turns straight quotes into curly ones; the editor shows what you typed.
- **Limits must hold while editing:** 2 to 5 decision options, 3 to 8 gallery images.
- **New packages.** The / menu and drag handle may need Tiptap add-ons that are not installed. I will ask before installing, or write them.
- **Untested:** Safari, Firefox, a screen reader.

## M6 result (2026-12-28)

**Export** (top bar, and each row of the case study list) downloads a zip: `case-study.json` and an `images/` folder. **Import a file…** (in the list) reads that zip, or a case study `.json` on its own, and opens it as a case study in this browser.

- `core/zip.ts` and `core/package.ts` are the format, with no new packages. Zips compressed again by the operating system import too.
- `editor/store/transfer.ts` moves images between the zip and browser storage. An import never overwrites: it keeps its id only if that is free.
- Only the JSON and the images it names are unpacked. SVG is still refused (D-084), except the example's own pictures, which are already part of the editor. A picture that cannot be read is left out and named; the text still imports.
- An image the document refers to by web address stays an address.
- An export includes your source notes. Check before sending one to someone.

Checked: export, delete and import in the in-app browser brought back the case study with its 9 images. The exported sample, unzipped with the system's `unzip`, builds the same reader page as the original. A new contrast test covers the editor's colors.

Not checked: Safari and Firefox; the real download and file-picker dialogs (the browser check captured the file in the page and handed it to the file input); a zip made by Finder's Compress (simulated in a test).

Not done from the M6 row: building the whole sample by hand in the editor. The round trip was tested from the sample file instead.

## M7 result (2026-12-29)

Add `?compose` to the editor's address. The title and paragraphs are then typed straight into the reader's page; everything else is shown as the reader shows it and cannot be typed in yet. **The gate is your call: does writing this way feel right?**

- `editor/compose/shape.ts` turns a case study into one editor document and back. Text that was not touched is written back exactly as stored.
- `editor/compose/schema.ts` fixes the page's shape and the keys: Enter, Backspace, Delete, Cmd/Ctrl+A, ids for new paragraphs.
- `editor/compose/ComposeView.tsx` draws it in a frame with the reader's stylesheet. Bold, italic, code, link and undo work.
- No new packages.

Working in the trial: a blank case study shows each section's prompt where you type; a new paragraph is stored once it has text; pasting several paragraphs makes several.

Limits of the trial:

- A deletion that would take a picture, heading or other locked piece does nothing, including a selection that runs from one section into another.
- The side panel keeps its text fields. A change made there rebuilds the page, which loses the cursor and the page's undo history.
- The outlines that follow the side panel are not drawn in this view (M11).
- Phone width stays the read-only preview.

Checked: the sample, a blank, a new and an every-block case study convert both ways unchanged (19 tests); in the in-app browser the page's elements measured the same size as the published page's, and typing, Enter, Backspace, bold, link, undo, a two-paragraph paste and adding a block from the panel behaved. Test copies were deleted.

Not checked: Safari, Firefox, a screen reader, input methods such as Japanese or Chinese, and a paste from the real clipboard.

## M8 result (2026-12-29)

With `?compose`, a text-only case study is now written without the side panel: title, subtitle, details, summary, section headlines, paragraphs, lists and quotes.

- **Start a list or quote** by typing `- ` (or `* `), `1. ` or `> ` at the start of a paragraph.
- **Enter** moves from each part of the header to the next and on into the first section. It adds a paragraph or list item, leaves a list from an empty item, and goes from a quote to who said it and then on.
- **Backspace** joins paragraphs and list items, turns a first item back into a paragraph, and never joins a header part, headline or quote line to anything.
- **Prompts:** the title, empty sections and quote lines always ask. Subtitle, details and summary ask while the header is being written, and close once it has scrolled out of view.
- **A section with no headline** shows its label as the heading, as published. With the cursor there, it asks for a headline.
- New files: `editor/compose/keys.ts` and `prompts.ts`. No new packages.

Still locked or in the side panel: pictures, decisions, metrics, prototypes, breaks, footer links, "Shipped", bulleted or numbered on an existing list, confirming AI drafts, and adding sections (M9, M10).

Checked: 35 tests of the writing view; the example's 82 elements and page height match the published page exactly; the ten case studies in this browser convert both ways unchanged; in the in-app browser a case study was typed from blank, with both shortcuts, undo, redo and bold.

Not checked: Safari, Firefox, a screen reader, input methods such as Japanese or Chinese, and a paste from the real clipboard.

## M9 result (2026-12-29)

With `?compose`, every block type and every section can be added where the cursor is.

- **`/` on an empty line** opens a menu: paragraph, list, quote, figure, before and after, gallery, decision, metric, prototype, break, and the sections not yet used. Typing narrows it; arrows, Enter and Escape work.
- **The + beside a line** opens the same menu. It replaces an empty line, and otherwise adds below. From a headline it adds at the top of the section.
- **A new section** goes after the one you are in, with the cursor on its headline.
- **Pictures** ask for their files straight away. Pasting a picture adds a figure on the cursor's line.
- **Pictures and structured blocks** open in the side panel to be filled in (until M10). One with nothing in it shows a note on the page.
- **Smart paste:** text written as a list or quote becomes one, and lists and quotes copied from a document stay lists and quotes.
- New files: `editor/compose/insert.ts`, `slash.ts`, `AddMenu.tsx` and `pictures.ts`. No new packages.

Still to come: typing inside pictures, decisions, metrics, prototypes and footer links (M10); dragging, and removing a block from the page other than by undo (M11). Dropping files onto the page does nothing yet.

Checked: tests for adding, the menu and pasting; in the in-app browser, on a blank case study that was deleted afterwards, the menu and the +, a decision, a metric, figures, before and after, a new section, undo and redo, and pasting text, a list, quotes and a picture. Your case studies and images were unchanged.

Not checked: Safari, Firefox, a screen reader, input methods, the real file dialog and a paste from the real clipboard (both were simulated in the page).


## M10 result (2026-12-30)

With `?compose`, pictures and structured blocks are now filled in on the page: cover, hero, figure, before and after, gallery, decision, metric, prototype, break and footer links.

- **Text is typed in place:** captions, labels, the question, options and their notes, why and tradeoff, metric value, label, baseline and period, prototype title and note, footer links.
- **A button on the item** (on hover, or while typing in it) opens a popover for what the page does not show: alt text, "decoration only", addresses, point kept in view, hero shape, the chosen option, "feature this", embed, shipped status, list style, confirming an AI draft, replace and remove. Clicking a picture opens it too, and so does Cmd/Ctrl+Enter.
- **The button says what is missing:** "Add alt text", "Add address" or "Check draft".
- **Faint slots** add a cover, a hero image and the two footer links. The gallery has a **+ Add images** tile.
- **Removing:** every picture and structured block can be removed from its popover, and undo brings it back.
- New files: `editor/compose/nodes.ts`, `structure.ts`, `furniture.ts`, `ItemPanel.tsx` and `editor/images/Focus.tsx`. No new packages.

Also fixed on the way: since M9 the + beside a line had followed only the text cursor, not the mouse.

Checked: 516 tests, typecheck and the editor build. One test rebuilds the whole sample on a blank case study using only page commands and gets the same content. In the in-app browser, on throwaway case studies deleted afterwards: the popovers, gallery move, add and remove, replace image, typing a decision, metric and prototype from blank, the four slots, and the read-only phone view. Your ten case studies and four images were unchanged.

Not checked: the whole sample rebuilt by hand in the browser; Safari, Firefox, a screen reader, input methods; the real file dialog (files were handed to the input); confirming an AI draft, choosing the point kept in view and showing a prototype on the page in the browser (tests cover the first only).

Still to come (M11): dragging to reorder, the side panel losing its fields, the outline switch, and dropping files onto the page.
