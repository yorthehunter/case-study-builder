# Handoff

For a person, or a Claude instance, picking up this project with none of the earlier conversation. Written 2026-12-30.

This file is the orientation. The detail lives in three documents beside it, and they win if this one disagrees about a decision.

## Start here

1. Read this file. In Claude Code it is already loaded, through `CLAUDE.md` at the top of the project.
2. Read [editor-plan.md](editor-plan.md): milestones, what each one built, what was and was not checked. The section "Write on the page" is the current plan.
3. Read [decision-log.md](decision-log.md) (D-001 to D-169; the next one is D-170). Skim it all once. From D-141 on is the current direction.
4. Read [product-spec.md](product-spec.md) for the content model, page architecture, typography and AI-readiness. Parts of it are out of date (see [Stale places](#stale-places-in-the-other-documents)).
5. Check your copy and run it:

```bash
pnpm install
```

```bash
pnpm test && pnpm typecheck
```

Expect 498 tests in 27 files. pnpm may warn that it ignored the `esbuild` build script; tests, typecheck and builds passed that way. If `editor/compose/` is missing, you have an old copy: it arrived with commit `d1630f8` (M6 to M9).

In these documents, **Stated** means the project's owner said it and **Defaulted** means Claude proposed it. A "Defaulted, Proposed" decision has not been confirmed, so it can change, but raise it with the owner and log the change rather than changing it silently.

## What this is

A web-based builder for product design case studies. It guides the writer through the right content, offers the right page pieces, and publishes one opinionated, very readable layout.

The owner's own requirements, which shape everything:

- **No AI inside the product, but AI-ready:** an outside tool can fill a case study correctly using a schema and a brief.
- **A checklist** of what is covered, with necessary and optional content.
- **Very opinionated typography.** Not a rich text editor with customization. Simple over configurable.
- **The output reads like Notion or Medium:** very readable, not heavily branded.
- **The goal for the editor:** writing feels like a composition editor, "allowing for more fluid creation of the work". All text is edited on the page, and the side panel becomes outline and guidance.

The content sections and page pieces came from research done in conversation. The research notes are not in the repo; their conclusions are in the spec.

## Where it stands

| Milestone | What | State | Commit |
|---|---|---|---|
| Phase 1 | `core/` logic and the static reader page | Done | `682ed55` |
| (extra) | Debug overlay naming every part of the page | Done | `406d8ab` |
| M0 | Editor plan and preview proof | Done | `7840661` |
| M1 | Document operations, saving, live preview | Done | `4b0b472` |
| M2 | Header and frame forms, checklist | Done | `3347c79` |
| M3 | Sections and text blocks, in-place paragraph prototype | Done | `0777231` |
| M5 | Images (built before M4, at the owner's request) | Done | `e8fae23` |
| M4 | Decision, metric and prototype forms | Done | `5d5aecb` |
| M4.5 | Outline-rail redesign, cover image, styling pass | Done | `6e72ffd` |
| M6 | Export and import | Done | `d1630f8` |
| M7 | Writing on the page: proof. The owner approved the feel. | Done | `d1630f8` |
| M8 | Writing text on the page | Done | `d1630f8` |
| M9 | Adding and pasting on the page | Done | `d1630f8` |
| **M10** | **Images and structured blocks on the page** | **Next** | |
| M11 | Switch over to page editing | After M10 | |

The repo is **public** on GitHub at [yorthehunter/case-study-builder](https://github.com/yorthehunter/case-study-builder): remote `origin`, branch `main`, first pushed 2026-12-30.

Two editors exist side by side until M11:

| Address | What you get |
|---|---|
| `http://localhost:4410` | The current editor: forms in an outline rail, read-only preview. |
| `http://localhost:4410/?compose` | The new one: type on the page itself. Desktop width only; the phone view stays read-only. |
| `http://localhost:4410/?plain` | Current editor with a plain text box for paragraphs, for comparing. |

## Run it

Node 20 or newer (`.nvmrc` pins 22; last used 22.14.0) and pnpm (last used 10.13.1).

| Command | Does |
|---|---|
| `pnpm dev` | The editor at http://localhost:4410. The port is fixed (`strictPort`). |
| `pnpm test` | Unit tests (vitest). |
| `pnpm typecheck` | Both TypeScript projects. |
| `pnpm build:editor` | Builds the editor to `dist-editor/`. A chunk-size warning is expected. |
| `pnpm build` | Regenerates `schema/` and builds the sample reader page to `dist/`. |
| `pnpm build:debug` | Like `build`, with a Debug button on the page. |
| `pnpm serve` | Serves `dist/` at http://localhost:4400 (needs `python3`). |
| `pnpm check file.json` | Validates a case study and lists what is missing. |
| `pnpm build:reader file.json` | Renders one case study; images come from `images/` beside the JSON. |

The Claude Code launch entry used so far lives **outside this repo**, in a parent folder, with machine-specific paths. To recreate it, add `.claude/launch.json` in the project folder:

```json
{
  "version": "0.0.1",
  "configurations": [
    { "name": "case-study-editor", "runtimeExecutable": "pnpm", "runtimeArgs": ["dev"], "port": 4410 }
  ]
}
```

If `pnpm` is not found (common with nvm), use `"runtimeExecutable": "env"` and put a `PATH=...` argument before `pnpm`.

## How it is built

TypeScript, React 19, Vite 8, Tiptap 3, zod 4, vitest.

| Folder | What is in it |
|---|---|
| `core/` | Pure logic, no UI. `schema.ts` (the format), `sections.ts` and `frame.ts` (registries), `edit.ts` (document operations), `checklist.ts`, `hints.ts`, `integrity.ts`, `brief.ts` (the AI brief), `package.ts` and `zip.ts` (export format). |
| `reader/` | `render.ts` turns a document into static HTML. `reader.css` holds the typography and color tokens. `debug.*` is the overlay. |
| `editor/` | `App.tsx`; `store/` (saving, import/export); `rail/` (outline); `forms/` (side-panel fields, removed in M11); `preview/`; `images/`; `rich/` (the in-field text editor); `compose/` (writing on the page). |
| `editor/compose/` | `ComposeView.tsx` (the view), `shape.ts` (JSON to editor document and back), `schema.ts` (page shape and keys), `keys.ts`, `prompts.ts`, `insert.ts`, `slash.ts`, `AddMenu.tsx`, `pictures.ts`, `page.css`. |
| `schema/` | Generated JSON Schema and AI brief. Do not edit by hand. |
| `sample-data/` | A fictional case study and its generated images. |
| `scripts/`, `tests/` | Build and check scripts; unit tests. |

### Rules the code depends on

- **The stored `case-study/1` JSON is the truth.** The compose view builds its Tiptap document from it and writes back onto it. Untouched content comes back exactly as stored.
- **Only a change from outside the page rebuilds the compose editor** (for example a side-panel edit), and that loses the cursor and undo history.
- **Typing cannot remove fixed or locked parts.** Changes that add them carry the `pageAdd` mark (`insert.ts`).
- **The published page stays byte-identical** when the editor-only render options are off. Tests enforce this.
- **`core/` and `reader/` import nothing from Node.** They run in the browser.
- **The AI brief and JSON Schema are generated** from the same registries as the product. If a test says they are stale, run `pnpm build`.
- **Colors are tested for contrast** from the CSS tokens, for both reader and editor.
- **The editor never holds a document the schema rejects.** For example, an image block cannot exist before its image (D-059).
- **Edits keep `origin`, `status`, provenance and `sourceNotes`.**

### Where work is saved

In the browser, not in the repo: IndexedDB database `case-study-builder` (stores `documents` and `images`), plus `localStorage` keys `csb-last-document` and `csb-rescue`.

Storage belongs to one browser and one address, so another machine, browser or port starts empty. To move a case study, use **Export** (a zip of the JSON and images) and **Import a file…**.

## What is next

**M10: images and structured blocks on the page.** Cover, hero, image, before and after, gallery, decision, metric, prototype, break, footer links. Text inside them is typed in place. Things the page does not show go in a popover on the item (D-143): alt text, "decoration only", link addresses, crop and focus point, hero fit, the chosen option, "feature this number", embed, shipped status, list style, and confirming an AI draft. Done when the whole sample can be rebuilt on the page.

Limits that must hold while editing: 2 to 5 decision options, 3 to 8 gallery images, a metric value of 10 characters (a note, not a block), and image-first creation.

**M11: switch over.** The side panel loses its text fields, drag to reorder, an on/off switch for the outlines that follow the cursor, old forms removed, then keyboard, screen reader, contrast and documentation passes. Done when no text field is left in the side panel.

**Later, not started:** "Copy brief for AI" and import with a per-section review (spec Phase 3); project-type presets, PDF export, CLI or MCP access (Phase 4); static HTML export from the editor; Markdown export; hint suggestions in the editor; a screen for `sourceNotes`; phone-width editing.

Not yet decided: the product's name ("Case Study Builder" is a placeholder).

## Known gaps

- **Not tested at all:** Safari, Firefox, a real screen reader, input methods (Japanese, Chinese), a phone-width editor.
- **Only simulated:** the file picker, the real clipboard, the download dialog, dragging files in from the desktop.
- **On the page today:** dropping files does nothing; a block is removed only by undo or from the side panel; pictures and structured blocks open in the side panel to be filled in.
- **M6 leftover:** the whole sample was never rebuilt by hand in the editor; the round trip was tested from the sample file.
- **Two tabs** on one case study: last write wins.
- **Images are stored as given** (no resizing), and the browser can clear its storage. Export is the safeguard.

## Stale places in the other documents

| Where | What it says | Now |
|---|---|---|
| Spec header and section 7 | The editor is not built; three regions | Built; outline rail plus preview, moving to page editing |
| Spec section 6 | A Copy button and source-notes field come with the editor | Not built |
| Spec section 8 | "Proposed" stack and folders | Built as described above |
| Spec section 11, question 6 | Structured forms, no editor library | Superseded by D-141 (Tiptap, one document) |
| Plan, "Decisions already made" and "How it is built" | Forms plus live preview | Superseded from "Write on the page" on |
| README "Layout" | No `editor/` folder | See the table above |

## How the owner likes to work

Taken from how the project has gone so far.

- **Ask before assuming** on new features and design changes. Questions with concrete options have worked well.
- **Plan, then wait.** Each milestone or step starts when the owner says so ("Start M10"). One milestone at a time.
- **Finish a milestone** with tests and typecheck passing, a check in the browser at desktop and 375px, the plan, decision log and README updated, and a plain list of what was not checked.
- **Commit only when asked. Never push without asking.**
- **Ask before installing a package or add-on.** None were needed for M6 to M9.
- **Sample data is synthetic.** No employer or private content in the repo.
- **Show, don't only describe:** the owner tries things in the browser and decides on feel. Keep explanations short and plain.
- **Keep labels and UI quiet.** For example, the debug tags show the name and tier, not the layer.
- **Stop only the processes you started,** unless asked.

## Testing in the browser

- **The owner's case studies are real work.** Test in a new throwaway case study, delete it ("Delete", then "Delete for good"), and reopen the one that was open. Check that the others did not change.
- The owner may use the same browser pane between turns. Look before assuming its state.
- Browser tools that type a whole string at once do not fire the typing shortcuts. Press `/`, `-`, `>` and space as keys.
- The file picker and clipboard cannot be driven. Set files on the hidden input, or send synthetic paste and drop events.
- `page.css` is imported as raw text and can be served stale. Reload or restart the dev server after changing it.
- Console errors like "Invalid hook call" marked as from an earlier page load are hot-reload leftovers. Check after a fresh load.
- In development, `window.__previewMatchesFreshRender()` compares the preview with a fresh render (current editor only).
- Click links inside the preview when changing it. A table-of-contents link once loaded the editor inside itself, and checking only the content missed it.

## Outside the repo

These do not travel with a copy of the folder.

| What | Note |
|---|---|
| Figma file: [Case Study Builder](https://www.figma.com/design/mAyByY9mNz4KcqZdIDKMz4/Case-Study-Builder) | On the owner's personal Figma account; ask for access if it does not open. Has a "Design system" page (variables with light/dark and desktop/phone modes, text styles, 20 components), a "Case study" page recreating the sample at desktop and phone width, and the editor mocks (nodes 23:2712 and 23:4219). It was built partway through, so check it against the code before relying on it. |
| Case studies written in the editor | In the owner's browser. Export them if they are part of the handoff. |
| Launch configuration | See [Run it](#run-it). |
| Earlier conversations and Claude's memory | Not transferred. This file and the three documents are the record. |
