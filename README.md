# Case Study Builder

A web-based builder for product design case studies. It guides the writer through the right content (a checklist of required, recommended, and optional sections), offers the right page pieces (title, subtitle, metadata, key metrics, and so on), and publishes one opinionated, highly readable layout. It is AI-ready (structured schema, brief export, import with review) but contains no AI itself.

**Status:** Phase 1 done (core logic and the reader page). The editor is under way (`docs/editor-plan.md`): M0 (preview check), M1 (document operations, saving, live preview) and M2 (frame forms and the checklist) and M3 (sections, and paragraph, list, quote and break blocks) and M5 (images: the hero, figures, before/after and galleries, added by drop, paste or choosing a file) are done. Decisions, metrics and prototypes (M4) are done too, so every block type can be edited. The editor is now an outline of the page beside the preview (M4.5). A case study can be exported as a zip of its text and images and imported again (M6). Writing directly on the page is being built: add `?compose` to the editor's address to type the header, headlines, paragraphs, lists and quotes into the page itself (M8). Blocks, pictures and sections are added there with `/` on an empty line or the + beside a line, and pasted lists, quotes and pictures become blocks (M9). Pictures, decisions, metrics, prototypes and footer links are filled in there too, with a small popover for alt text, addresses and other things the page does not show (M10). Switching over to page editing and dropping the side panel's fields comes next (M11).

- [Handoff](docs/handoff.md): start here if you are new to the project
- [Product spec](docs/product-spec.md)
- [Decision log](docs/decision-log.md)

## Try it

Needs Node 20 or newer (`.nvmrc` pins 22) and pnpm.

```bash
pnpm install
pnpm build        # writes schema/case-study.schema.json, schema/ai-brief.md, and dist/
pnpm test         # unit tests
pnpm check path/to/case-study.json   # what is missing, warnings, suggestions
pnpm build:debug  # like build, but the page gets a Debug button that outlines and names every part
pnpm dev          # the editor (in progress) at http://localhost:4410; saves in your browser
pnpm build:editor # builds the editor to dist-editor/
# An export from the editor, unzipped, is what `pnpm check` and `pnpm build:reader` read.
pnpm typecheck
```

`pnpm build` renders `sample-data/sample-case-study.json` (a fictional case study) to `dist/index.html`. To render your own, run `pnpm build:reader path/to/case-study.json`; images are read from an `images/` folder next to the JSON file. To view it, run `pnpm serve` and open http://localhost:4400.

## Layout

```
core/         schema, section and block registries, checklist, hints, typography, validators
reader/       renderer (document to static HTML) and reader.css
scripts/      build-reader, build-schema
sample-data/  synthetic sample case study and its generated images
schema/       generated JSON Schema for AI tools
tests/
docs/
```

## Using an AI agent

Give the agent `schema/ai-brief.md`, `schema/case-study.schema.json`, your source notes, and your images. The brief tells it how to write for this layout and what never to invent; `pnpm check` lets it validate and fix its own output. Anything it could not know is marked `needsInput` for you to fill in.
