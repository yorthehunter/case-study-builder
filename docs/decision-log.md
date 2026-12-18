# Decision log

**Stated** = Brian said it. **Defaulted** = Claude's proposal; status starts as Proposed and changes when Brian confirms or replaces it. Decisions are never deleted; a replaced decision is marked Superseded and points to its replacement.

| ID | Decision | Source | Status | Date |
|---|---|---|---|---|
| D-001 | The product contains no AI features: no model calls, no API keys. | Stated | Accepted | 2026-12-17 |
| D-002 | The product is AI-ready: an outside tool like Claude can fill it out correctly (schema, brief export, import with review). | Stated | Accepted | 2026-12-17 |
| D-003 | Focus is purely on creating a case study in the proper format with the proper architecture. Not a general writing tool. | Stated | Accepted | 2026-12-17 |
| D-004 | Lean simple and user-friendly over customizable. When a choice would add a setting, make the choice. | Stated | Accepted | 2026-12-17 |
| D-005 | Typography and layout are very opinionated and not user-configurable. | Stated | Accepted | 2026-12-17 |
| D-006 | Follow web and mobile-web typographic best practices. Output should read like Notion or Medium: very readable, not heavily branded or stylized. | Stated | Accepted | 2026-12-17 |
| D-007 | A case study is a structured, typed document (frame pieces, sections, blocks), not freeform rich text. | Defaulted | Proposed | 2026-12-17 |
| D-008 | Body blocks are a small fixed set: paragraph, list, figure, compare, gallery, quote, decision, metric, prototype, break. | Defaulted | Proposed | 2026-12-17 |
| D-009 | A checklist shows which main parts are covered, built on a content hierarchy. | Stated | Accepted | 2026-12-17 |
| D-010 | Hints and checks never block writing. The only gate is a warning before publishing. | Defaulted | Proposed | 2026-12-17 |
| D-011 | Three tiers (Required, Recommended, Optional), not two. Required = context & problem, role & ownership, process & decisions, solution, impact. | Defaulted | Proposed | 2026-12-17 |
| D-012 | Dividers: automatic between sections, plus an optional in-section Break block. No research source covers dividers. | Defaulted | Proposed | 2026-12-17 |
| D-013 | Length is a soft hint only, because sources disagree and give no data. | Defaulted | Proposed | 2026-12-17 |
| D-014 | Users can add architectural pieces from a menu, and the tool suggests pieces when they make sense, in the manner of a Notion template. Implemented as ghost placeholders plus rule-based hints. | Stated (behavior), Defaulted (mechanism) | Proposed | 2026-12-17 |
| D-015 | Hints are deterministic rules in `core/`, not AI. | Defaulted | Proposed | 2026-12-17 |
| D-016 | Key metrics and the Table of contents are derived, not typed twice. | Defaulted | Proposed | 2026-12-17 |
| D-017 | Local-first browser app with autosave and static export; no accounts in v1. | Defaulted | Proposed | 2026-12-17 |
| D-018 | Build the reader output (Phase 1) before the editor. | Defaulted | Proposed | 2026-12-17 |
| D-019 | AI-imported content is marked draft until confirmed. Metrics, dates, names, and quotes are human-only: AI writes `needsInput` instead of inventing them. | Defaulted | Proposed | 2026-12-17 |
| D-020 | Default type: serif body, sans for labels and captions, self-hosted variable fonts. | Defaulted | Proposed | 2026-12-17 |
| D-021 | Sample data is synthetic. No employer or proprietary content goes in this repo. | Defaulted | Proposed | 2026-12-17 |
| D-022 | This is a new, separate project in its own folder and its own git repo, with no dependencies on other projects. | Stated | Accepted | 2026-12-17 |
| D-023 | Reader output is static HTML and CSS rendered by a pure function (`reader/render.ts`); no JavaScript needed to read it. The Phase 2 editor can show it as a preview and decide separately how to edit in place. | Defaulted | Proposed | 2026-12-17 |
| D-024 | Schema is defined once with Zod; types, validation, and `schema/case-study.schema.json` are generated from it. A test fails if the committed JSON Schema is stale. | Defaulted | Proposed | 2026-12-17 |
| D-025 | "Covered" rules are structural proxies (right ingredients, long enough), not quality judgments. | Defaulted | Proposed | 2026-12-17 |
| D-026 | Frame text fields carry provenance in `frame.provenance`; blocks carry `origin` and `status` directly. | Defaulted | Proposed | 2026-12-17 |
| D-027 | House dash style: spaced en dash for asides (an em dash typed by the writer becomes one). Real minus sign for negative numbers; en dash for numeric ranges. | Defaulted | Proposed | 2026-12-17 |
| D-028 | Body measure is 31 × the body font size (about 66 to 69 characters measured at 20px), rem-based. | Defaulted | Proposed | 2026-12-17 |
| D-029 | The table of contents is a sticky side rail only at 90rem (1440px) and wider, so it never collides with figures; below that it is a collapsible block. | Defaulted | Proposed | 2026-12-17 |
| D-030 | Accessibility is enforced in the model where possible: alt text or an explicit decorative flag, captions, no skipped heading levels, 44px touch targets, 14px minimum text, AAA body contrast tested from the CSS tokens. | Defaulted | Proposed | 2026-12-17 |
| D-031 | Section and frame-piece definitions are data in `core/` registries; thresholds are named constants in `core/constants.ts`. | Defaulted | Proposed | 2026-12-17 |
| D-032 | Reader palette is warm neutral, taken from Brian's reference swatches (#ffffff #ebeced #d3d2d3 #5b4e49 #e4e4d8 #888b88), in light and dark modes that follow the system setting. No hue accent; links are the warm brown or cream and always underlined. Replaces the earlier cool-blue accent. | Stated | Accepted | 2026-12-17 |
| D-033 | A light/dark toggle is built as progressive enhancement: the page follows the system setting with no script; with script, a button (hidden until the script runs) switches themes and the choice is saved on that device in `localStorage` (`cs-theme`). A tiny script in the head applies it before first paint. Two small inline scripts, nothing external. The button is two-state (no "back to system" option) and is hidden in print. | Stated | Accepted | 2026-12-17 |
| D-034 | Images are never cropped or stretched ("fit", not "cover" or "fill"). They show whole at their own shape, at most 80% of the screen height, centered on a quiet panel when they do not fill the frame. Compare and gallery cells share one frame (the first image's shape, limited to 4:5 to 9:5) so rows line up. | Defaulted | Proposed | 2026-12-18 |
| D-035 | The image hairline is an inset outline, not a border, so an image's height is exactly its width divided by its ratio. Fractional heights can still occur when the column width is fractional; that is normal in fluid layouts and harmless. | Defaulted | Proposed | 2026-12-18 |
| D-036 | Bad-fit images are fixed in the image, not with options: hints flag raster images under 1000px wide (600px in gallery and compare), anything taller than 1:1.6, and anything wider than 3:1, and say how to fix it. | Defaulted | Proposed | 2026-12-18 |
| D-037 | The hero may optionally crop to a banner: `hero.fit` is "fit" (default, whole image) or "banner" (2:1 on desktop, 3:2 on phones, cropped with `object-fit: cover`), with `hero.focus` (x and y, 0 to 100) choosing the point kept in view. It is the only place an image is cropped, and only when the writer chooses. Figures, compare, and gallery stay fit-only (D-034). | Stated | Accepted | 2026-12-18 |
| D-038 | A hint warns when a banner crop would show less than 60% of the hero image, and says how much it shows. Shape advice for very tall or wide images is skipped for a banner hero, since the crop is deliberate. | Defaulted | Proposed | 2026-12-18 |
| D-039 | The AI brief is generated from the product's own registries and constants (`core/brief.ts`), never hand-written, and a test fails if it drifts from them or from the committed `schema/ai-brief.md`. Layout and typography decisions that shape what an agent writes (reading measure, paragraph length, image fit and size, straight quotes, no styling, auto table of contents) are in it. | Stated | Accepted | 2026-12-18 |
| D-040 | `pnpm check` is the agent's feedback loop: same validators as the product, plain-text output, "to do" lines written as next actions, and exit codes (1 for schema or integrity errors; `--strict` also for not ready to publish). Suggestions never fail it. | Defaulted | Proposed | 2026-12-18 |
| D-041 | Some brief rules are guidance only, not enforced by any check: no emoji, no typed em dashes, first-person voice, and "do not change human-written blocks". The brief words them as guidance. | Defaulted | Proposed | 2026-12-18 |
| D-042 | A metric's big number is limited to 10 characters ("−23%", "40 s", "about 290"), because it is set at about 64px and a sentence wraps or overflows. A hint nudges when it is longer; the schema and brief say the same. | Defaulted | Proposed | 2026-12-18 |
| D-043 | The brief says how to mark a gap: a `needsInput` block keeps empty facts, a paragraph note starts with "Needs your input:", such notes are never published, and a section of only notes keeps an empty headline. Numbers are copied as given and never calculated; role titles are never invented. Added after a trial where an agent followed the old brief and had to guess these. | Defaulted | Proposed | 2026-12-18 |
| D-044 | `pnpm check` also reports how many items are still waiting on the author, because "Ready to publish: yes" alone hid six open questions in the trial. "Ready" still means every Required part is covered. | Defaulted | Proposed | 2026-12-18 |
