/**
 * The AI brief: one self-contained set of instructions for an outside tool
 * (Claude or any agent) that fills in a case study.
 *
 * It is generated from the same registries and constants the product itself
 * uses (sections, frame pieces, blocks, thresholds), so the rules an agent is
 * given can never drift from the rules the checklist and hints enforce.
 * Pure function: no file or network access. The app and the scripts decide
 * where the text goes.
 */
import { buildChecklist } from './checklist';
import {
  COVER_RECOMMENDED_HEIGHT,
  COVER_RECOMMENDED_WIDTH,
  GENERIC_HEADLINES,
  HERO_BANNER_RATIO,
  KEY_METRICS_HARD_MAX,
  KEY_METRICS_SOFT_MAX,
  LONG_DOCUMENT_WORDS,
  LONG_PARAGRAPH_WORDS,
  METRIC_VALUE_MAX_CHARS,
  MIN_CELL_IMAGE_WIDTH,
  MIN_IMAGE_WIDTH,
  READING_WPM,
  SUBTITLE_MIN_WORDS,
  SUMMARY_MAX_WORDS,
  SUMMARY_MIN_WORDS,
  TALL_IMAGE_RATIO,
  TITLE_WEAK_MAX_WORDS,
  TOC_MIN_SECTIONS,
  WALL_OF_TEXT_PARAGRAPHS,
  WIDE_IMAGE_RATIO,
} from './constants';
import { BLOCKS } from './blocks';
import { FRAME_PIECES } from './frame';
import { caseStudyJsonSchema, SCHEMA_VERSION, type CaseStudyDoc } from './schema';
import { SECTIONS, type Tier } from './sections';

export interface BriefOptions {
  /** Include the current document and what is still unmet, so the agent edits instead of starting over. */
  doc?: CaseStudyDoc;
  /** Embed the full JSON Schema. Off by default: the file is next to the brief. */
  includeSchema?: boolean;
  /** How the agent runs the check command. */
  checkCommand?: string;
}

const TIER_LABEL: Record<Tier, string> = {
  required: 'Required',
  recommended: 'Recommended',
  optional: 'Optional',
};

const minutes = (words: number) => Math.round(words / READING_WPM);
const bullets = (lines: string[]) => lines.map((l) => `- ${l}`).join('\n');

function layoutRules(): string {
  return bullets([
    `**Write for a narrow reading column** (about 66 characters per line). Keep paragraphs short: under ${LONG_PARAGRAPH_WORDS} words each, and never ${WALL_OF_TEXT_PARAGRAPHS} paragraphs in a row. Break the run with a figure, list, decision, quote, or metric.`,
    `**Keep the whole case study readable in one sitting.** Aim under about ${LONG_DOCUMENT_WORDS} words (about ${minutes(LONG_DOCUMENT_WORDS)} minutes). Cut before you add.`,
    `**Do not style anything.** There are no fields for fonts, colors, sizes, spacing, layout, or HTML, and you must not put markup in text. The page is rendered in one fixed, readable layout.`,
    `**Plain text with a tiny Markdown subset:** \`**bold**\`, \`*italic*\`, \`code\`, and \`[link](https://…)\`. No headings, tables, images, or HTML inside text. Do not use emoji.`,
    `**Type straight quotes, apostrophes, and hyphens.** Curly quotes, dashes, minus signs, and ellipses are applied when the page renders. Do not type em dashes; use a comma, a colon, or a new sentence.`,
    `**A table of contents is built for you** from the sections (shown when there are ${TOC_MIN_SECTIONS} or more). Do not write one.`,
    `**Section headlines state the finding, not the topic.** "Patients could not change a booking without calling" beats "Research". Avoid bare topic labels such as ${[...GENERIC_HEADLINES].slice(0, 6).map((h) => `"${h}"`).join(', ')}.`,
  ]);
}

function imageRules(): string {
  return bullets([
    `**Only use images the author gave you.** Never invent a file name. If a section needs an image you were not given, write a short \`paragraph\` with \`"status": "needsInput"\` saying which image is missing instead. A figure cannot be left without a file.`,
    `**Describe an image only from what you can see or what the notes say it shows.** If you cannot see it, write alt text and a caption from the notes alone and do not add visual details you cannot know.`,
    `**A before and after that arrives as one combined image** cannot be a before / after block (that needs two images). Use a \`figure\` and add a \`needsInput\` note asking for two separate images.`,
    `**You may use the hero image again** in the Solution section when the author gave no other image of the final design. Prefer a different image when there is one.`,
    `**Set \`width\` and \`height\` to the file's real pixel size**, so the page does not jump while loading. Read them from the file; do not guess.`,
    `**Every image needs alt text** (what it shows and why it matters) and a **caption** (what to look at; the cover's caption is optional). Set \`"decorative": true\` with empty alt text only for an image that adds no information.`,
    `**Images are never stretched, and only the cover (and a banner hero) is cropped.** Every other image shows whole, at its own shape, and no taller than the screen. So fix a bad fit by choosing or asking for a better image, not by describing a crop.`,
    `**Cover:** optional, a wide band above the title. Use it only for an image the author meant as a cover (a photo or illustration), never for a screenshot that carries information, because the edges are cut off. ${COVER_RECOMMENDED_WIDTH} × ${COVER_RECOMMENDED_HEIGHT} or larger; set \`focus\` to the point that must stay in view. Do not reuse the hero image as the cover.`,
    `**Size and shape:** at least ${MIN_IMAGE_WIDTH}px wide for a figure or hero (${MIN_CELL_IMAGE_WIDTH}px for gallery and before/after images); not taller than 1:${TALL_IMAGE_RATIO} and not wider than ${WIDE_IMAGE_RATIO}:1. Vector (SVG) images are exempt from the width rule. If an image breaks these, still use it, then add a short \`paragraph\` with \`"status": "needsInput"\` right after it naming the file and the problem. A \`needsInput\` block is a note to the author and is never shown on the published page.`,
    `**Hero:** shows the whole image by default (\`"fit": "fit"\`). Only choose \`"fit": "banner"\` (a ${HERO_BANNER_RATIO}:1 crop on desktop) if the author asked for it or the image is clearly wide and its key content sits in the middle band; then set \`focus\` (x and y, 0 to 100) to the point that must stay in view.`,
    `**Gallery** is 3 to 8 related screens in reading order. **Before / after** is exactly two images with labels.`,
  ]);
}

function frameRules(): string {
  return bullets([
    `**Title:** impact + scope + product, more than ${TITLE_WEAK_MAX_WORDS} words, not just the product name.`,
    `**Subtitle:** one line, at least ${SUBTITLE_MIN_WORDS} words: what the product is or how long it took.`,
    `**Summary:** ${SUMMARY_MIN_WORDS} to ${SUMMARY_MAX_WORDS} words. Write it last, after the sections, so it matches them.`,
    `**Key metrics:** point \`frame.keyMetrics\` at ids of metric blocks you wrote in the Impact section. At most ${KEY_METRICS_SOFT_MAX} is best (${KEY_METRICS_HARD_MAX} is the limit). Do not retype the numbers.`,
  ]);
}

function honestyRules(): string {
  return bullets([
    `**Never invent facts.** Metrics, dates, durations, team sizes, names, role titles, and quotes come only from the author's source notes. If one is not there, mark it \`needsInput\` and leave the value empty rather than guessing or rounding. For a **role title** the notes do not give, leave \`meta.role\` out and describe what the author did in the Role section.`,
    `**Copy numbers exactly as the author gave them**, including words like "about". Do not calculate new ones (no percentage changes, totals, or averages) unless the notes state them. Put both the before and after numbers in the text instead.`,
    `**A metric's \`value\` is the big number only:** ${METRIC_VALUE_MAX_CHARS} characters or fewer, like "−23%" or "40 s" ("about 290" is fine). Put what was measured in \`label\`, the comparison in \`baseline\`, and the time frame in \`period\`.`,
    `**How to mark a gap (\`needsInput\`):** the block keeps its required fields but leaves facts empty (an empty \`value\`, \`text\`, or \`speaker\`). For a paragraph, \`text\` is a short note to the author that starts with "Needs your input:" and says what to add. A section that is only \`needsInput\` notes keeps an empty \`headline\`; do not make one up.`,
    `**Mark the top of the page too.** For each frame field you write (\`title\`, \`subtitle\`, \`summary\`, \`cover\`, \`hero\`, and \`meta.*\` such as \`meta.role\`), add an entry to \`frame.provenance\` with \`"origin": "ai"\` and \`"status": "draft"\`, or \`"needsInput"\` for a field you had to leave out.`,
    `**Be consistent with the author's words.** If the notes call the same people "patients" and "customers", pick the one the notes use most and keep it for the whole document.`,
    `**Mark your own work.** Everything you write gets \`"origin": "ai"\` and \`"status": "draft"\`, so the author sees it as unconfirmed. Do not mark anything \`confirmed\`.`,
    `**Keep what the author wrote.** In an existing document, do not change blocks with \`"origin": "human"\`. Add or improve around them.`,
    `**Use the author's voice and the author's claims.** First person for what the author did ("I led…"), "we" for the team's work. Do not claim credit for anything the notes do not support.`,
    `**Ids are stable.** Every section and block has a unique, short id (for example \`b_impact_1\`). Keep existing ids; never reuse one.`,
  ]);
}

function frameGuide(): string {
  return Object.values(FRAME_PIECES)
    .sort((a, b) => a.order - b.order)
    .map(
      (p) =>
        `### ${p.label} (${TIER_LABEL[p.tier]})\n${p.purpose}\n\n**What to write:** ${p.prompt}\n\n**Example:** ${p.example}`,
    )
    .join('\n\n');
}

function sectionGuide(): string {
  return Object.values(SECTIONS)
    .sort((a, b) => a.order - b.order)
    .map(
      (s) =>
        `### \`${s.kind}\`: ${s.label} (${TIER_LABEL[s.tier]})\n**The reader is asking:** ${s.readerQuestion}\n\n**What to write:** ${s.prompt}\n\n**Example:** ${s.example}`,
    )
    .join('\n\n');
}

function blockGuide(): string {
  return bullets(Object.values(BLOCKS).map((b) => `\`${b.type}\` (${b.label}): ${b.description}`));
}

function currentState(doc: CaseStudyDoc): string {
  const c = buildChecklist(doc);
  const unmet = c.items.filter((i) => i.state !== 'covered' && (i.tier !== 'optional' || i.present));
  const lines = unmet.length
    ? unmet.map((i) => `- **${i.label}** (${TIER_LABEL[i.tier]}, ${i.state}): ${i.missing.join(' ') || 'Not written yet.'}`)
    : ['- Everything required and recommended is covered.'];
  return `## 9. The current document\n\nEdit this document; do not start over.\n\n**Still to do:**\n${lines.join('\n')}\n\n\`\`\`json\n${JSON.stringify(doc, null, 2)}\n\`\`\`\n`;
}

/** Build the brief as Markdown. */
export function buildBrief(options: BriefOptions = {}): string {
  const check = options.checkCommand ?? 'pnpm check path/to/case-study.json';
  const parts = [
    `# Brief: fill in a case study

You are filling in a product design case study using a fixed framework. The output is **one JSON document** that follows \`${SCHEMA_VERSION}\`. A person will review it, then it is published in a single fixed, easy-to-read layout. You write content; you never design the page.

This brief is generated from the same rules and thresholds the product uses. Most of them are checked automatically (you can run the check yourself, see part 1); the rest are guidance, marked as such by their wording.`,

    `## 1. How to work

1. Read the author's **source notes** (and any files they give you). Everything you write must come from them.
2. Write the document as JSON that matches the schema (\`schema/case-study.schema.json\`). Put the sections in the order listed in part 5.
3. Run \`${check}\`. It validates the document and lists what is missing, plus suggestions.
4. Fix every **error**. Cover every **Required** item, or mark it \`needsInput\` when the notes do not contain the facts. Treat suggestions as advice, not rules.
5. Re-run until there are no errors. Then hand it back and list what you marked \`needsInput\`.`,

    `## 2. Rules of the format\n\n### Writing and layout\n${layoutRules()}\n\n### Images\n${imageRules()}\n\n### The top of the page\n${frameRules()}`,

    `## 3. Honesty and provenance\n${honestyRules()}`,

    `## 4. Tiers\n\n- **Required:** the case study is not ready to publish until each is covered.\n- **Recommended:** it is strong when these are covered too.\n- **Optional:** add only when the notes support it and it helps the reader. Do not pad.\n\nCovered means the right ingredients are present and long enough. It is a floor, not a quality bar; write for the reader's question.`,

    `## 5. Sections, in order\n\nUse each \`kind\` at most once.\n\n${sectionGuide()}`,

    `## 6. Top-of-page pieces\n\n${frameGuide()}`,

    `## 7. Blocks\n\nSection bodies use only these block types:\n\n${blockGuide()}`,

    `## 8. When the source notes are thin\n\nA short, honest case study beats a padded one. Write what the notes support, mark the gaps \`needsInput\`, and say in your hand-back what the author should add. Do not fill space with generic process descriptions.`,
  ];
  if (options.doc) parts.push(currentState(options.doc));
  if (options.includeSchema) {
    parts.push(`## ${options.doc ? 10 : 9}. JSON Schema\n\n\`\`\`json\n${JSON.stringify(caseStudyJsonSchema(), null, 2)}\n\`\`\`\n`);
  }
  return parts.join('\n\n') + '\n';
}
