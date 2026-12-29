# Case Study Builder: Product Spec

Working name: **Case Study Builder** (placeholder, see open question 1).
Status: **Draft v0.2, 2026-12-17.** Phase 0 and Phase 1 are built (core logic and the reader page); the editor is not. This spec turns the case-study research into the product's rules.

Decisions are tracked in [decision-log.md](decision-log.md) (D-xxx). **Stated** = said by Brian. **Defaulted** = my proposal, change freely.

---

## 1. What this is

A web-based tool for writing a product design case study in the proper format, with the proper page architecture, and publishing it as a page that is very pleasant to read. It guides the writer instead of giving them a blank canvas.

It is **not** a rich text editor, a website builder, or a branding tool. The output looks the same for everyone, the way a Medium or Notion page does. Quality comes from the format and the typography, not from customization.

### Principles

1. **Guide, don't decorate.** Every feature either helps the writer cover the right content or helps the reader consume it. No feature exists to personalize looks. (D-003, D-004)
2. **One reading experience.** One opinionated reader layout, tuned for desktop and mobile web. The writer cannot change fonts, sizes, colors, or spacing. (D-005, D-006)
3. **Structure first, prose second.** A case study is a typed document (frame pieces + sections + blocks), not freeform HTML. This is what makes the checklist, the hints, and the AI-readiness possible. (D-007)
4. **Hints, never gates.** The tool suggests and checks. It never blocks writing. The only gate is a warning before publishing. (D-010)
5. **AI-ready, not AI-powered.** The product contains no model calls and no API keys. It is built so an outside tool like Claude can read the schema, fill the document, and hand it back for review. (D-001, D-002)
6. **Simple over configurable.** When a choice would add a setting, make the choice instead. (D-004)

---

## 2. Content model: sections and tiers

The research converged on one arc: **context, process, outcome, reflection.** Sources disagree on how many sections there are (3 to 7), so this spec uses a registry of sections, each with a tier.

### Tiers

| Tier | Meaning in the checklist | Effect |
|---|---|---|
| **Required** | "Core" group. A case study without it fails the reader's basic questions (what, who, how, result). | Publishing shows a warning if any is incomplete. |
| **Recommended** | "Strengthen" group. Most strong case studies have it; reviewers notice when it's absent. | Counts toward a "strong" state, never warns. |
| **Optional** | "Add if it fits" group. Situational. | Hidden under an "Add a section" menu until used or suggested. |

Two states are shown: **Ready to publish** (all Required complete) and **Strong** (all Required and Recommended complete).

### Sections

| # | Section | Tier | The reader's question | "Covered" when (checked deterministically) |
|---|---|---|---|---|
| 1 | **Context & problem** | Required | What is this, and why does it matter? | Product named; problem stated in at least one sentence; stakes stated (who is affected or what it costs). |
| 2 | **Role & ownership** | Required | What did *you* personally do? | Role title set; one ownership statement separating what you owned from what the team did. |
| 3 | **Process & decisions** | Required | How do you think when it's messy? | At least one **Decision** block with options considered, the choice, and the reason. |
| 4 | **Solution** | Required | What did you ship, and why this one? | At least one captioned figure plus a rationale paragraph. |
| 5 | **Impact** | Required | What changed because you were there? | At least one **Metric** (value plus baseline or context) or one evidence block (user/stakeholder quote, or before/after) with one interpretation sentence. |
| 6 | Research & discovery | Recommended | Why did you believe this was the right thing? | Each method states what you found and how it changed your next move (not a definition of the method). |
| 7 | Validation | Recommended | How do you know it worked? | Method named; what feedback changed. |
| 8 | Reflection & next steps | Recommended | Are you self-aware? | At least one "what I'd do differently" or unresolved item. |
| 9 | Accessibility | Optional | Did you design for everyone? | At least one concrete decision. |
| 10 | Tools & AI use | Optional | How do you work with current tools? | Tools named; for AI, how you evaluated the output (not just the tool name). |
| 11 | Credits | Optional | Who else shaped this? | At least one named collaborator. |
| 12 | Appendix | Optional | Show me more. | Any block. |

Each section is a registry entry carrying its id, tier, reader question, writing prompt, example, and "covered" rule (`core/sections.ts`). The same entry drives the checklist, the placeholder text in the editor, and the instructions given to an AI tool (section 6).

Notes on the tiers (my judgment, from the research; see D-011):
- Required follows the reviewer signals UXfolio lists: relevance, ownership, problem framing, decision quality, impact, clarity. Research and validation are Recommended rather than Required because they read differently for design-system, visual, or infrastructure work where little user research exists.
- Reflection is near-universal in the guides but is a growth signal, not a core question, so it is Recommended.
- Optional "Tools & AI use" reflects one recruiter's view (Toptal) that documenting AI use is increasingly expected. It is opinion, so it is Optional.
- **Project type presets** (e.g. new feature, redesign, design system, 0 to 1) could shift tiers. Deferred to a later phase (open question 4).

**The "covered" rules are structural proxies, not quality judgments.** The tool can check that a Decision has two options, a matching choice, and a reason; it cannot tell whether the reason is good. Each rule's `missing` line tells the writer the human criterion. Thresholds (minimum word counts and so on) live in `core/constants.ts`.

### Section headings state the finding

Each section has a **topic label** (fixed, drives the TOC and checklist) and an optional **headline** the writer authors, which should state the finding ("Users abandoned at step 3, not step 1"). Two sources recommend this. The editor hints when a headline is missing or generic (section 4).

---

## 3. Page architecture: pieces

Two kinds of pieces: **frame pieces** (page-level, appear once, fixed position) and **body blocks** (repeatable, inside sections).

### Frame pieces

| Piece | Tier | Purpose | Rules |
|---|---|---|---|
| **Cover image** | Optional | Set the scene before the title. | A wide band above the title, 1500 × 600 or larger. Always cropped to fill, around a focus point. Alt text required unless decorative; caption optional. Not for final screens (use the hero). |
| **Title** | Required | Tell the reader what was done and why it mattered. | Hint formula: impact + scope + product. Flagged when it is only the product name or 3 words or fewer. |
| **Subtitle** | Recommended | One line: what the product is, or what the project was. | One sentence. Could include project length. |
| **Hero image** | Optional | First impression. | Suggested: a "spoiler" of the final design. Alt text required. |
| **Metadata strip** | Required fields: role. Recommended: team, timeline, platform, tools, shipped status. | Instant scope and ownership. | Structured fields, not prose. 4 to 6 items. Source of truth for these facts. |
| **Summary** | Recommended | Let a skimmer get the point in 10 seconds. | 2 to 4 sentences. Hint: write it last. No source names this as a standard piece; it is the best answer to the skim problem all sources describe. |
| **Key metrics** | Optional | Proof before the story. | Up to 3 (hard cap 4). **Derived**: the writer promotes metrics from the Impact section; nothing is typed twice. |
| **Table of contents** | Automatic | Support non-linear reading. | Built from section labels. Shown when there are 4 or more sections. A sticky side rail at 90rem (1440px) and wider, where it has room beside the widest figures; a collapsible "On this page" block below that. Not authored. |
| **Closing** | n/a in v1 | End with learnings. | Not a separate piece: the Reflection section is the closing, in the order the writer places it, and Footer links end the page. |
| **Footer links** | Optional | Give the reader a next move. | Next case study link; contact link. |

### Body blocks

Deliberately a small set. Anything not here is not supported. (D-008)

| Block | Purpose | Rules |
|---|---|---|
| **Paragraph** | Prose. | Inline marks limited to bold, italic, link, inline code. |
| **List** | Bulleted or numbered. | Single level only. |
| **Figure** | An image with its explanation. | **Caption required**, **alt text required** (or marked decorative). Optional callout labels. |
| **Compare** | Before/after pair. | Exactly two figures, labeled. |
| **Gallery** | Multiple related screens. | 3 to 8 figures; swipeable on mobile with visible controls. |
| **Quote** | User or stakeholder quote. | Requires a speaker label (role, not name, by default). Pull-quote styling. |
| **Decision** | A choice and its reasoning. | Fields: question, options considered, choice, reason, tradeoff. This is the block that satisfies "decision quality." |
| **Metric** | A single number with context. | Fields: value, label, baseline or comparison, period. Human-only field (see section 6). |
| **Prototype** | Embed or link a live prototype or product. | Hint: place near the top with one line saying where to click. |
| **Break** | A pause inside a long section. | Between sections the renderer adds spacing and a hairline automatically; this block is only for within-section pauses. **No source covers dividers**, so this is a design choice, not a research finding. (D-012) |

---

## 4. Guidance engine: checklist and hints

All logic lives in `core/` as pure functions: `(document) → result`. No AI. The same functions run for human edits and for AI-imported content.

### Checklist

A persistent panel (side rail on desktop, bottom sheet on mobile). Groups: **Core** (Required), **Strengthen** (Recommended), **Add if it fits** (Optional, collapsed). Each item has three states: not started, in progress, covered. Clicking an item jumps to the section. Each unmet item says what is missing in one line ("Add a baseline so the metric means something").

### Hints (the Notion-template feel)

A new document is a **skeleton of ghost placeholders** in reading order: Title, Subtitle, Metadata, Summary, then the five Required sections. Each ghost shows the prompt and a short example. Typing replaces it. The `/` menu lists blocks with the ones that make sense right now at the top.

Hints are deterministic rules, shown quietly in the margin, dismissible, never modal.

| Rule | Trigger | Hint |
|---|---|---|
| Title formula | Title empty | "Impact + scope + product. e.g. 'Cutting checkout drop-off by 18% in Acme's mobile app'" |
| Weak title | Title is only the product name, or 3 words or fewer | "Say what you did and why it mattered." |
| Add subtitle | Title set, subtitle empty | Offer the Subtitle piece. |
| Fill metadata | Role section written, metadata role empty | Offer to prefill the strip from the section. |
| Promote metrics | 1 or more Metrics in Impact, Key metrics empty | "Promote up to 3 metrics to the top." |
| Write summary last | Summary empty and 3 or more sections covered | Offer the Summary piece. |
| Generic headline | Section headline is empty or matches a topic word ("Research", "Process") | "State the finding instead of the topic." |
| Figure needs words | Figure with no caption or no alt | "Every image needs a caption that says what to look at." |
| Wall of text | 4 or more consecutive paragraphs with no figure, or one paragraph over about 90 words | Offer a Figure, Decision, or split. |
| Quote candidate | A paragraph in Research contains quotation marks | Offer to turn it into a Quote. |
| Compare candidate | Two adjacent figures with "before" and "after" in captions | Offer Compare. |
| Method definition | Research text starts with a definition pattern ("X is a method…") | "Say what you found, not what the method is." |
| Vague ownership | "we" used and "I" absent across the Role section | "Say what you personally owned." |
| Prototype | Solution covered, no Prototype block | "If you can share one, a live prototype near the top gets used." |
| Length | Estimated reading time over a soft target | Soft prompt to cut. |

All thresholds are named constants in one file so they are easy to tune. The sources disagree on length (one guide says both ~600 and 800 to 1,500 words), so length is a soft hint, never a limit. (D-013)

---

## 5. Reader typography and layout

This is the most opinionated part. There are **no user controls** over any of it. (D-005) All numbers are starting values to confirm by looking at real content on real devices.

### Layout

- **One reading column**, measure **about 66 characters**. Set as 31 × the body font size, which measured 66 to 69 characters per line at 20px.
- **Figures break wider** than the text (up to about 60rem on desktop), and **go edge to edge on mobile**.
- Page padding: **1.25rem** minimum each side on mobile.
- Metadata strip: grid on desktop, 2 columns on mobile. Key metrics: 3 across when short, otherwise stacked.
- TOC: sticky left or right rail on wide screens; collapsible "On this page" at the top on narrow screens.

### Type

| Role | Size (fluid) | Line height | Notes |
|---|---|---|---|
| Body | 1.125rem to 1.25rem (18 to 20px) | 1.6 | Never below 18px on mobile. |
| H1 (title) | about 2.25rem to 3.5rem | 1.1 | Balanced wrapping. |
| H2 (section) | about 1.625rem to 2.25rem | 1.2 | Space above clearly larger than below. |
| H3 | about 1.25rem to 1.5rem | 1.3 | |
| Caption, metadata label | 0.9375rem (15px), never below 14px | 1.45 | Secondary color, still passes contrast. |
| Metric numeral | about 2.5rem to 4rem | 1 | Tabular, lining figures. |

- Units are **rem**, so the reader's browser font-size setting is respected. Text must stay usable at 200% zoom.
- Scale is fluid (`clamp()`), roughly a 1.25 ratio, so there are no breakpoint jumps.
- **Fonts** (default): Source Serif 4 (with its optical-size axis) for body and headings, and Inter for labels, captions, metadata, and UI. Both are self-hosted variable fonts, preloaded, with `font-display: swap`. Size-matched fallback fonts are not done yet (a small layout shift on first load is possible). Evidence that serif or sans reads better on screen is mixed, as I understand it, so this is a taste call, not a rule (open question 3).
- **Rhythm:** paragraph spacing about 1.25em with no first-line indent; H2 gets roughly 3 to 4rem above and 0.75rem below.
- **Wrapping:** `text-wrap: balance` for headings and `text-wrap: pretty` for paragraphs; avoid auto-hyphenation; no widows or orphans in headings.
- **Numbers:** tabular figures in metrics and tables; non-breaking spaces between a number and its unit.
- **Smart typography pass at render time** (the writer types plain characters): curly quotes, real ellipses, `×` for dimensions, en dashes for ranges, one consistent dash style (default: spaced en dash for asides). Also applied to AI-imported text.
- **Color:** a warm neutral palette in two modes, light and dark, following the system setting (`prefers-color-scheme`). Light is white page, warm off-white panels (#f1f1eb), and warm brown-black text (#3d322e). Dark is a warm near-black page (#1f1b19) with soft grey-white text (#ebeced). Links and emphasis use the warm brown (light) or warm cream (dark) with an underline, so there is no hue accent. A warm grey (#888b88) is used only for decorative marks such as list markers and the break. Body contrast targets **7:1 (AAA)**, everything else at least **4.5:1**, decorative marks at least 3:1. A "Dark mode" button at the top right switches modes and remembers the choice on that device; without JavaScript the page simply follows the system setting (D-033). Both modes are verified by an automated contrast test, not by eye. The palette was chosen by Brian from a reference swatch set (D-032).
- **Images:** never cropped, never stretched. Every image shows whole at its own aspect ratio, full column width, and no taller than 80% of the screen (portrait images and phone screenshots sit centered on a quiet panel). Width and height are required so the page does not jump while loading. Compare and gallery cells share one frame so rows line up. There are no cover, fill, or fit options for writers; a bad fit is fixed by changing the image, and hints say how (too small, very tall, very wide). There are two exceptions. The hero may be cropped to a banner (2:1 on desktop, 3:2 on phones) around a focal point the writer chooses; the default is still the whole image (D-034 to D-038). The optional cover is always cropped to a full-width band around its focal point (D-101, D-108).
- **Links:** underlined, never distinguished by color alone. Visible focus rings.
- **Images:** `width` and `height` always set to prevent layout shift, responsive `srcset`, lazy-load below the fold, alt text required.
- **Mobile:** touch targets at least 44px; no hover-only interactions; no horizontal scrolling at 320px; tables reflow; galleries swipe, with the next slide peeking as the cue (arrow buttons would need JavaScript and are not built yet).
- **Motion:** minimal; honors `prefers-reduced-motion`.
- **No-JS reading:** the published page is static HTML and CSS and reads fully without JavaScript (the Prototype embed excepted). The only script is the optional light/dark toggle.

The editor shows **this same renderer** while you write (WYSIWYG), so what you type is what readers get.

---

### Debug overlay

For checking that the page matches this spec. A **debug build** (`pnpm build:debug`) adds a "Debug" button next to "Dark mode". Turned on, it outlines every part of the page in a dashed line, colored by layer, with a small tag giving its name and tier (for example "Impact · Required" or "Decision"). The color shows the layer; the inspector names it. Hovering a part opens an inspector with what it represents, the reader's question (for sections), and its path (for example "Section: Process & decisions › Block: Decision").

- **Layers:** frame pieces (Cover image, Title, Subtitle, Metadata strip, Hero image, Summary, Key metrics, Footer links), the 12 sections, the 10 blocks, and parts (contents list, section label, section headline, captions, quote attribution).
- **Names come from the registries** in `core/`, the same ones the checklist and the AI brief use.
- **Never in a published page.** Normal builds contain no debug markup, stylesheet, or script. (D-045 to D-048)
- **Not covered:** the skip link (it is off screen until focused) and the inside of a block, such as a decision's options.

---

## 6. AI-ready design

Goal: Claude (or any tool) can fill the document correctly with no special integration. (D-001, D-002)

1. **One schema, three uses.** A typed schema defines every field. From it we generate (a) TypeScript types, (b) validation, (c) a JSON Schema file. Field descriptions in the schema (reader question, constraints, examples) are the same text the editor uses for hints.
2. **Stable ids** on every section and block, so an AI tool can address "the Impact section, third block" and propose changes to it without rewriting the document.
3. **Source notes.** The document has an unrendered `sourceNotes` area where the writer pastes raw material (project notes, Slack excerpts, metrics). An AI tool fills the document *from this*.
4. **"Copy brief for AI" export.** One self-contained packet: instructions, the schema, per-section guidance and "covered" rules, the current document, the unmet checklist items, and the source notes. It works pasted into any chat or file-capable agent.
   - **Built (Phase 1):** the brief text is generated by `core/brief.ts` from the same registries and constants as the checklist, hints, and reader, so the layout and writing rules an agent is given cannot drift from the product's. A test compares it with `schema/ai-brief.md`. The "Copy" button and the source-notes field come with the editor.
   - **`pnpm check file.json`** validates a document and prints what is missing, warnings, and suggestions, so an agent can loop until it passes. It exits 1 on schema or integrity errors (and with `--strict`, when not ready to publish).
5. **Import with review.** The writer pastes the result back. The tool validates it against the schema, then shows a **per-section diff to accept or reject**. Nothing is merged silently.
6. **Provenance and honesty.**
   - Every block records `origin` (human, ai, import) and `status` (draft, needsInput, confirmed).
   - AI-added content shows as **draft** until confirmed, and the checklist shows it as "covered, unconfirmed".
   - **Human-only fields:** metrics, dates, names, and quotes. The brief tells the AI to write `needsInput` instead of inventing them. Publishing warns while any `needsInput` remains.
7. **Same validators for everyone.** The checklist and hint rules run identically on human and AI content.
8. **Later:** a small MCP wrapper over `core/` (get schema, get document, get checklist, update block) so an agent can edit directly. Not v1. (`pnpm check` is the read-only part, already built.)

Document shape (sketch, not final):

```json
{
  "schema": "case-study/1",
  "id": "cs_01",
  "sourceNotes": "raw pasted material, not rendered",
  "frame": {
    "title": "…",
    "subtitle": "…",
    "hero": { "src": "…", "alt": "…" },
    "meta": { "role": "…", "team": "…", "timeline": "…", "platform": "…", "tools": "…", "shipped": true },
    "summary": "…",
    "keyMetrics": ["b_metric_1", "b_metric_2"]
  },
  "sections": [
    {
      "id": "s_impact",
      "kind": "impact",
      "headline": "Drop-off fell 18% in the first month",
      "blocks": [
        { "id": "b_metric_1", "type": "metric", "value": "−18%", "label": "checkout drop-off", "baseline": "vs. prior month", "origin": "human", "status": "confirmed" }
      ]
    }
  ]
}
```

---

## 7. Editor experience

- **Three regions:** outline + checklist (left), the document edited in place (center), contextual hint (right on desktop; inline on mobile).
- **Skeleton first.** A new case study opens with ghost placeholders. No blank page.
- **`/` insert menu** with context-sorted suggestions. Frame pieces show only when missing.
- **Autosave locally**, no accounts in v1. Export as JSON (source of truth), Markdown, and a self-contained static HTML bundle that can be hosted anywhere.
- **Preview** toggle for desktop and mobile widths using the real renderer.
- **Images** are added by drag or paste, with the caption and alt fields appearing right there (not hidden in a panel).
- **Mobile editing** works for light edits (the checklist becomes a bottom sheet), but the primary editing target is desktop.

---

## 8. Architecture and stack (proposed)

```
case-study-builder/
  core/         pure TypeScript: schema, section + block registries,
                checklist engine, hint rules, smart-typography pass,
                validators, Markdown export. No UI, no browser APIs.
  reader/       renderer → static HTML + one CSS file. Used by the editor
                and by export.
  editor/       React app, local-first (IndexedDB), thin UI over core/.
  schema/       generated JSON Schema + AI brief template.
  sample-data/  synthetic sample case study (no real or employer content).
  docs/
```

- Sections and blocks are **registry entries** (data), so adding or retiering one is a one-line change.
- Default stack: TypeScript, Vite, React, a schema library that generates types, validation, and JSON Schema from one definition, and Vitest for `core/`.
- The block-editing layer is the one real unknown. Candidates: Tiptap, BlockNote, or a small custom editor on structured forms with `contenteditable` only for text fields. **Spike this before committing**; I have not verified any candidate's current capabilities. (open question 6)

---

## 9. Phasing

| Phase | Builds | Done looks like |
|---|---|---|
| **0** | This spec, decision log, synthetic sample document. | **Done.** Draft approved to proceed. |
| **1** | `core/` (schema, registries, checklist, hints, smart typography) and `reader/` (static page). | **Done 2026-12-17.** The sample renders on desktop and a 375px phone with no horizontal overflow; 93 unit tests cover the checklist, hints, typography, schema, reader safety, and color contrast. **Output first, because the reading experience is the product.** |
| **2** | Editor, first release: forms plus live preview, skeleton, checklist rail, all 10 block types, images, autosave, JSON export and import. The `/` menu, hint suggestions and static bundle export follow. See `docs/editor-plan.md`. | Write a full case study from scratch without touching JSON. |
| **3** | AI brief export and import-with-review. | A brief pasted into Claude fills the sample; the result imports with a per-section diff. |
| **4** | Presets by project type, PDF export, CLI/MCP, optional hosting. | Each decided separately. |

---

## 10. Out of scope (v1)

Custom fonts, colors, or layouts; themes; rich text beyond the inline marks; free HTML or embeds; collaboration; accounts; analytics; comments; multiple portfolio pages or a portfolio site builder; in-product AI.

---

## 11. Open questions

1. **Name.** "Case Study Builder" is a placeholder.
2. **Tiers.** Three tiers (Required, Recommended, Optional) instead of the two you described. Collapse to two if you'd rather: Recommended would fold into Optional.
3. **Serif or sans** for body text (default: serif body, sans labels).
4. **Project-type presets** in v1, or later (default: later).
5. ~~**Where it lives.**~~ Resolved (D-051): local browser app, no accounts.
6. ~~**Editor library.**~~ Resolved (D-050): structured forms plus a live preview, so no block-editor library.
7. **Dash and quote style** for the smart-typography pass.

---

## Evidence note

Section and piece choices come from the research summarized in the conversation. Most sources are practitioner opinion or vendor blogs (UXfolio, Uxcel); the UXfolio 2026 survey of 100+ hiring managers isn't fully public. Where no source supported a piece (dividers, next-project link, TL;DR), this spec says so. Re-check the load-bearing claims before leaning on them publicly.
