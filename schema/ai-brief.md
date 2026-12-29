# Brief: fill in a case study

You are filling in a product design case study using a fixed framework. The output is **one JSON document** that follows `case-study/1`. A person will review it, then it is published in a single fixed, easy-to-read layout. You write content; you never design the page.

This brief is generated from the same rules and thresholds the product uses. Most of them are checked automatically (you can run the check yourself, see part 1); the rest are guidance, marked as such by their wording.

## 1. How to work

1. Read the author's **source notes** (and any files they give you). Everything you write must come from them.
2. Write the document as JSON that matches the schema (`schema/case-study.schema.json`). Put the sections in the order listed in part 5.
3. Run `pnpm check path/to/case-study.json`. It validates the document and lists what is missing, plus suggestions.
4. Fix every **error**. Cover every **Required** item, or mark it `needsInput` when the notes do not contain the facts. Treat suggestions as advice, not rules.
5. Re-run until there are no errors. Then hand it back and list what you marked `needsInput`.

## 2. Rules of the format

### Writing and layout
- **Write for a narrow reading column** (about 66 characters per line). Keep paragraphs short: under 90 words each, and never 4 paragraphs in a row. Break the run with a figure, list, decision, quote, or metric.
- **Keep the whole case study readable in one sitting.** Aim under about 2000 words (about 9 minutes). Cut before you add.
- **Do not style anything.** There are no fields for fonts, colors, sizes, spacing, layout, or HTML, and you must not put markup in text. The page is rendered in one fixed, readable layout.
- **Plain text with a tiny Markdown subset:** `**bold**`, `*italic*`, `code`, and `[link](https://…)`. No headings, tables, images, or HTML inside text. Do not use emoji.
- **Type straight quotes, apostrophes, and hyphens.** Curly quotes, dashes, minus signs, and ellipses are applied when the page renders. Do not type em dashes; use a comma, a colon, or a new sentence.
- **A table of contents is built for you** from the sections (shown when there are 4 or more). Do not write one.
- **Section headlines state the finding, not the topic.** "Patients could not change a booking without calling" beats "Research". Avoid bare topic labels such as "overview", "context", "background", "problem", "the problem", "role".

### Images
- **Only use images the author gave you.** Never invent a file name. If a section needs an image you were not given, write a short `paragraph` with `"status": "needsInput"` saying which image is missing instead. A figure cannot be left without a file.
- **Describe an image only from what you can see or what the notes say it shows.** If you cannot see it, write alt text and a caption from the notes alone and do not add visual details you cannot know.
- **A before and after that arrives as one combined image** cannot be a before / after block (that needs two images). Use a `figure` and add a `needsInput` note asking for two separate images.
- **You may use the hero image again** in the Solution section when the author gave no other image of the final design. Prefer a different image when there is one.
- **Set `width` and `height` to the file's real pixel size**, so the page does not jump while loading. Read them from the file; do not guess.
- **Every image needs alt text** (what it shows and why it matters) and a **caption** (what to look at; the cover's caption is optional). Set `"decorative": true` with empty alt text only for an image that adds no information.
- **Images are never stretched, and only the cover (and a banner hero) is cropped.** Every other image shows whole, at its own shape, and no taller than the screen. So fix a bad fit by choosing or asking for a better image, not by describing a crop.
- **Cover:** optional, a wide band above the title. Use it only for an image the author meant as a cover (a photo or illustration), never for a screenshot that carries information, because the edges are cut off. 1500 × 600 or larger; set `focus` to the point that must stay in view. Do not reuse the hero image as the cover.
- **Size and shape:** at least 1000px wide for a figure or hero (600px for gallery and before/after images); not taller than 1:1.6 and not wider than 3:1. Vector (SVG) images are exempt from the width rule. If an image breaks these, still use it, then add a short `paragraph` with `"status": "needsInput"` right after it naming the file and the problem. A `needsInput` block is a note to the author and is never shown on the published page.
- **Hero:** shows the whole image by default (`"fit": "fit"`). Only choose `"fit": "banner"` (a 2:1 crop on desktop) if the author asked for it or the image is clearly wide and its key content sits in the middle band; then set `focus` (x and y, 0 to 100) to the point that must stay in view.
- **Gallery** is 3 to 8 related screens in reading order. **Before / after** is exactly two images with labels.

### The top of the page
- **Title:** impact + scope + product, more than 3 words, not just the product name.
- **Subtitle:** one line, at least 4 words: what the product is or how long it took.
- **Summary:** 15 to 80 words. Write it last, after the sections, so it matches them.
- **Key metrics:** point `frame.keyMetrics` at ids of metric blocks you wrote in the Impact section. At most 3 is best (4 is the limit). Do not retype the numbers.

## 3. Honesty and provenance
- **Never invent facts.** Metrics, dates, durations, team sizes, names, role titles, and quotes come only from the author's source notes. If one is not there, mark it `needsInput` and leave the value empty rather than guessing or rounding. For a **role title** the notes do not give, leave `meta.role` out and describe what the author did in the Role section.
- **Copy numbers exactly as the author gave them**, including words like "about". Do not calculate new ones (no percentage changes, totals, or averages) unless the notes state them. Put both the before and after numbers in the text instead.
- **A metric's `value` is the big number only:** 10 characters or fewer, like "−23%" or "40 s" ("about 290" is fine). Put what was measured in `label`, the comparison in `baseline`, and the time frame in `period`.
- **How to mark a gap (`needsInput`):** the block keeps its required fields but leaves facts empty (an empty `value`, `text`, or `speaker`). For a paragraph, `text` is a short note to the author that starts with "Needs your input:" and says what to add. A section that is only `needsInput` notes keeps an empty `headline`; do not make one up.
- **Mark the top of the page too.** For each frame field you write (`title`, `subtitle`, `summary`, `cover`, `hero`, and `meta.*` such as `meta.role`), add an entry to `frame.provenance` with `"origin": "ai"` and `"status": "draft"`, or `"needsInput"` for a field you had to leave out.
- **Be consistent with the author's words.** If the notes call the same people "patients" and "customers", pick the one the notes use most and keep it for the whole document.
- **Mark your own work.** Everything you write gets `"origin": "ai"` and `"status": "draft"`, so the author sees it as unconfirmed. Do not mark anything `confirmed`.
- **Keep what the author wrote.** In an existing document, do not change blocks with `"origin": "human"`. Add or improve around them.
- **Use the author's voice and the author's claims.** First person for what the author did ("I led…"), "we" for the team's work. Do not claim credit for anything the notes do not support.
- **Ids are stable.** Every section and block has a unique, short id (for example `b_impact_1`). Keep existing ids; never reuse one.

## 4. Tiers

- **Required:** the case study is not ready to publish until each is covered.
- **Recommended:** it is strong when these are covered too.
- **Optional:** add only when the notes support it and it helps the reader. Do not pad.

Covered means the right ingredients are present and long enough. It is a floor, not a quality bar; write for the reader's question.

## 5. Sections, in order

Use each `kind` at most once.

### `overview`: Context & problem (Required)
**The reader is asking:** What is this, and why does it matter?

**What to write:** Say what the product is, who it is for, what problem you were asked to solve, and what it cost or put at risk if left unsolved.

**Example:** Marlow Health runs 40 clinics and about 60% of bookings come through its app. One in seven booked visits was never attended, leaving idle clinicians and longer waits for everyone else.

### `role`: Role & ownership (Required)
**The reader is asking:** What did you personally do?

**What to write:** Separate what you owned from what the team did. Use "I" for your decisions and name the people you worked with by function.

**Example:** I was the only designer: I owned the flows, prototypes, and design-system additions. The researcher and I ran interviews together; the PM owned the roadmap.

### `research`: Research & discovery (Recommended)
**The reader is asking:** Why did you believe this was the right thing to build?

**What to write:** For each method, say why you chose it, what you found, and how it changed your next move. Skip definitions of the method.

**Example:** Interviews with 18 patients showed the problem was not forgetting: people knew they could not attend but had no easy way to change the booking.

### `process`: Process & decisions (Required)
**The reader is asking:** How do you think when the problem is messy?

**What to write:** Show the two or three decisions that shaped the outcome: the real options, what you chose, why, and what it cost.

**Example:** Decision: where should rescheduling live? Options: a tab, inside every reminder, only at confirmation.

### `solution`: Solution (Required)
**The reader is asking:** What did you ship, and why this one?

**What to write:** Show the final design with a few key screens, each captioned with what to look at, and explain why this solution over the alternatives.

**Example:** Booking now ends with a choice about reminders, and every reminder carries a one-tap reschedule.

### `validation`: Validation (Recommended)
**The reader is asking:** How do you know it worked?

**What to write:** Name the method, what feedback you got, and what you changed because of it.

**Example:** Moderated tests with 12 patients caught a confusing label before launch; we renamed it.

### `impact`: Impact (Required)
**The reader is asking:** What changed because you were there?

**What to write:** Lead with the result. Give each number a baseline and a time frame. If you cannot share numbers, use a quote or a before/after and say why it mattered.

**Example:** No-shows fell from 14.2% to 10.9% in the first quarter after launch.

### `reflection`: Reflection & next steps (Recommended)
**The reader is asking:** Are you self-aware about the work?

**What to write:** Say what you would do differently, what is unresolved, and what comes next.

**Example:** I would have tested with people who book on behalf of someone else before launch.

### `accessibility`: Accessibility (Optional)
**The reader is asking:** Did you design for everyone?

**What to write:** Describe at least one concrete accessibility decision and why it mattered for this product.

**Example:** Reminders could not rely on color or sound alone, so each state has text and an icon.

### `tools`: Tools & AI use (Optional)
**The reader is asking:** How do you work with current tools?

**What to write:** Name the tools. For AI, say how you evaluated its output, not just which tool you used.

**Example:** I used an AI assistant to cluster interview notes, then checked every cluster against the raw quotes.

### `credits`: Credits (Optional)
**The reader is asking:** Who else shaped this?

**What to write:** Acknowledge collaborators by name or function.

**Example:** Thanks to the research, engineering, and clinic operations teams.

### `appendix`: Appendix (Optional)
**The reader is asking:** Show me more.

**What to write:** Extra artifacts that support the story but would slow it down.

**Example:** Full research synthesis, edge-case flows.

## 6. Top-of-page pieces

### Cover image (Optional)
Set the scene before the title.

**What to write:** A wide image above the title, 1500 × 600 or larger. Its edges are cropped, so keep what matters near the middle.

**Example:** A calm illustration or a photo of the place the product is used.

### Title (Required)
Tell the reader what was done and why it mattered.

**What to write:** Impact + scope + product. Say what you did and what changed.

**Example:** Cutting appointment no-shows by 23% in Marlow Health's booking app

### Subtitle (Recommended)
One line on what the product is or what the project was.

**What to write:** One sentence: what the product is, or what the project was and how long it took.

**Example:** A six-month redesign of booking and reminders for a regional clinic network

### Hero image (Optional)
A first look at the outcome.

**What to write:** A "spoiler": the final screens you are proudest of. Alt text required.

**Example:** Two phone screens from the final booking flow.

### Summary (Recommended)
Let a skimmer get the point in ten seconds.

**What to write:** Two to four sentences: the problem, what you did, the result. Write it last.

**Example:** One in seven booked visits was missed. I moved reminders and rescheduling into booking. No-shows fell 23%.

### Key metrics (Optional)
Proof before the story.

**What to write:** Promote up to three metrics from Impact to the top of the page.

**Example:** −23% no-shows · −34% reschedule calls · 40 s median reschedule

### Footer links (Optional)
Give the reader somewhere to go next.

**What to write:** A link to your next case study and a way to get in touch.

**Example:** Next case study → · Get in touch

## 7. Blocks

Section bodies use only these block types:

- `paragraph` (Paragraph): Prose. Bold, italic, links, inline code.
- `list` (List): A single-level bulleted or numbered list.
- `figure` (Figure): An image with a caption saying what to look at.
- `compare` (Before / after): Two labeled images side by side.
- `gallery` (Gallery): 3 to 8 related screens in reading order.
- `quote` (Quote): A user or stakeholder quote, attributed by role.
- `decision` (Decision): A choice: the options you weighed, what you chose, why, and what it cost.
- `metric` (Metric): One number with its baseline and time frame.
- `prototype` (Prototype): A link or embed of a live prototype or product.
- `break` (Break): A pause inside a long section.

## 8. When the source notes are thin

A short, honest case study beats a padded one. Write what the notes support, mark the gaps `needsInput`, and say in your hand-back what the author should add. Do not fill space with generic process descriptions.
