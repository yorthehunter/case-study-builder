/**
 * The case study document schema. One definition produces the TypeScript
 * types, runtime validation, and the JSON Schema that AI tools read.
 *
 * Field `.describe()` text is guidance for both people and AI tools, so
 * keep it short, concrete, and about what the reader needs.
 *
 * The schema checks *structure*. Whether a section is "covered" is the
 * checklist's job (checklist.ts), and style nudges are the hints' job.
 */
import { z } from 'zod';

export const SCHEMA_VERSION = 'case-study/1' as const;

export const SECTION_KINDS = [
  'overview',
  'role',
  'research',
  'process',
  'solution',
  'validation',
  'impact',
  'reflection',
  'accessibility',
  'tools',
  'credits',
  'appendix',
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const BLOCK_TYPES = [
  'paragraph',
  'list',
  'figure',
  'compare',
  'gallery',
  'quote',
  'decision',
  'metric',
  'prototype',
  'break',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

// ---------------------------------------------------------------- provenance

export const Origin = z
  .enum(['human', 'ai', 'import'])
  .describe('Who produced this content. AI tools should set "ai".');

export const Status = z
  .enum(['draft', 'needsInput', 'confirmed'])
  .describe(
    'confirmed = the author has verified it. draft = written but not yet verified (all AI-written content starts here). needsInput = a fact only the author knows; leave the content empty rather than inventing it.',
  );

const provenance = {
  origin: Origin.default('human'),
  status: Status.default('confirmed'),
};

const id = z.string().min(1).describe('Stable id, unique within the document.');

// -------------------------------------------------------------------- images

const imageFields = {
  src: z.string().min(1).describe('Path or URL of the image.'),
  alt: z
    .string()
    .describe(
      'Describes the image for people who cannot see it: what it shows and why it matters. Empty only when decorative is true.',
    ),
  width: z.number().int().positive().describe('Intrinsic width in pixels. Prevents layout shift.'),
  height: z.number().int().positive().describe('Intrinsic height in pixels. Prevents layout shift.'),
  decorative: z.boolean().optional().describe('True only if the image adds no information.'),
};

export const ImageShape = z.object({
  ...imageFields,
  caption: z.string().default('').describe('Tells the reader what to look at. Every image needs one.'),
});
export type ImageData = z.output<typeof ImageShape>;

/** The point to keep in view when an image is cropped, as percentages from the left and top. */
const focusPoint = (description: string) =>
  z
    .object({
      x: z.number().min(0).max(100).describe('Percent from the left edge, 0 to 100.'),
      y: z.number().min(0).max(100).describe('Percent from the top edge, 0 to 100.'),
    })
    .default({ x: 50, y: 50 })
    .describe(description);

/** The cover is a wide band above the title. It is always cropped to fill the band, around a focal point. */
export const CoverShape = ImageShape.extend({
  focus: focusPoint('The point to keep in view. The band crops the edges, more on narrow screens.'),
});
export type CoverData = z.output<typeof CoverShape>;

/** The hero may also be cropped, to a banner, around a focal point. Every other image shows whole. */
export const HERO_FITS = ['fit', 'banner'] as const;
export const HeroShape = ImageShape.extend({
  fit: z
    .enum(HERO_FITS)
    .default('fit')
    .describe(
      '"fit" (default) shows the whole image. "banner" crops it to a wide banner so the opening screen stays short; use only when the middle or a chosen area of the image carries the message.',
    ),
  focus: focusPoint('The point to keep in view when fit is "banner". Ignored for "fit".'),
});
export type HeroData = z.output<typeof HeroShape>;

// -------------------------------------------------------------------- blocks

const text = z.string().describe(
  'Plain text with a tiny Markdown subset: **bold**, *italic*, `code`, [link](https://…). Type straight quotes and hyphens; typography is applied at render time.',
);

export const ParagraphBlock = z.object({
  id,
  type: z.literal('paragraph'),
  text,
  ...provenance,
});

export const ListBlock = z.object({
  id,
  type: z.literal('list'),
  style: z.enum(['bullet', 'numbered']).default('bullet'),
  items: z.array(text).min(1),
  ...provenance,
});

export const FigureBlock = ImageShape.extend({
  id,
  type: z.literal('figure'),
  ...provenance,
});

export const CompareBlock = z.object({
  id,
  type: z.literal('compare'),
  before: ImageShape,
  after: ImageShape,
  beforeLabel: z.string().default('Before'),
  afterLabel: z.string().default('After'),
  ...provenance,
});

export const GalleryBlock = z.object({
  id,
  type: z.literal('gallery'),
  items: z.array(ImageShape).min(3).max(8).describe('3 to 8 related screens, in reading order.'),
  ...provenance,
});

export const QuoteBlock = z.object({
  id,
  type: z.literal('quote'),
  text: z.string().describe('The words as spoken or written. Never invent a quote.'),
  speaker: z
    .string()
    .describe('Who said it, by role ("Clinic operations lead", "Patient, interview 7") rather than by name.'),
  ...provenance,
});

export const DecisionBlock = z.object({
  id,
  type: z.literal('decision'),
  question: z.string().describe('The choice that had to be made, phrased as a question.'),
  options: z
    .array(z.object({ label: z.string(), note: z.string().optional() }))
    .min(2)
    .max(5)
    .describe('The real alternatives you considered.'),
  choice: z.string().describe('The label of the option you chose. Must match one option exactly.'),
  reason: z.string().describe('Why this option won. Name the evidence or constraint.'),
  tradeoff: z.string().optional().describe('What you gave up by choosing it.'),
  ...provenance,
});

export const MetricBlock = z.object({
  id,
  type: z.literal('metric'),
  value: z
    .string()
    .describe(
      'The number as it should read ("−23%", "40 s", "62%"), shown very large, so keep it short (10 characters or fewer). Put the unit context in label and the comparison in baseline. Copy it from the author\'s notes; never estimate or calculate one. Human-only.',
    ),
  label: z.string().describe('What was measured.'),
  baseline: z.string().optional().describe('What it is compared to. A number without a baseline means little.'),
  period: z.string().optional().describe('The time frame measured.'),
  ...provenance,
});

export const PrototypeBlock = z.object({
  id,
  type: z.literal('prototype'),
  url: z.string().describe('Link to a live prototype or product.'),
  title: z.string(),
  note: z.string().optional().describe('One line saying where to click.'),
  embed: z.boolean().optional().describe('Show inline instead of as a link.'),
  ...provenance,
});

export const BreakBlock = z.object({
  id,
  type: z.literal('break'),
  ...provenance,
});

export const Block = z.discriminatedUnion('type', [
  ParagraphBlock,
  ListBlock,
  FigureBlock,
  CompareBlock,
  GalleryBlock,
  QuoteBlock,
  DecisionBlock,
  MetricBlock,
  PrototypeBlock,
  BreakBlock,
]);
export type Block = z.output<typeof Block>;
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;

// ------------------------------------------------------------------ sections

export const Section = z.object({
  id,
  kind: z.enum(SECTION_KINDS),
  headline: z
    .string()
    .optional()
    .describe('States the finding, not the topic: "Users abandoned at step 3", not "Research".'),
  blocks: z.array(Block),
});
export type Section = z.output<typeof Section>;

// --------------------------------------------------------------------- frame

const Meta = z.object({
  role: z.string().optional().describe('Your role title.'),
  product: z.string().optional().describe('The product or system this work was for.'),
  team: z.string().optional().describe('Who you worked with, by function and headcount.'),
  timeline: z.string().optional().describe('Duration and year.'),
  platform: z.string().optional(),
  tools: z.string().optional(),
  shipped: z.boolean().optional().describe('Whether the work shipped to real users.'),
});

const Footer = z.object({
  next: z.object({ title: z.string(), url: z.string() }).optional(),
  contact: z.object({ label: z.string(), url: z.string() }).optional(),
});

export const Frame = z.object({
  title: z
    .string()
    .default('')
    .describe('Says what was done and why it mattered: impact + scope + product.'),
  subtitle: z.string().optional().describe('One line: what the product is or what the project was.'),
  cover: CoverShape.optional().describe(
    'A wide mood or context image above the title. Cropped to a band, so nothing important near the edges. Not the place for final screens: use hero.',
  ),
  hero: HeroShape.optional().describe('A final-design "spoiler". Alt text required.'),
  meta: Meta.default({}),
  summary: z
    .string()
    .optional()
    .describe('2 to 4 sentences a skimmer can read in 10 seconds: the problem, what you did, the result. Write it last.'),
  keyMetrics: z
    .array(z.string())
    .max(4)
    .default([])
    .describe('Ids of up to 3 metric blocks (from the impact section) to feature at the top.'),
  footer: Footer.optional(),
  provenance: z
    .record(z.string(), z.object({ origin: Origin, status: Status }))
    .optional()
    .describe('Provenance for frame fields, keyed by field name ("title", "meta.role", …).'),
});
export type Frame = z.output<typeof Frame>;

// ------------------------------------------------------------------ document

export const CaseStudy = z.object({
  schema: z.literal(SCHEMA_VERSION),
  id: z.string().min(1),
  lang: z.string().default('en'),
  sourceNotes: z
    .string()
    .optional()
    .describe('Raw material from the author (notes, excerpts, numbers). Never rendered. Draw content from here; do not invent.'),
  frame: Frame,
  sections: z.array(Section),
});
export type CaseStudyDoc = z.output<typeof CaseStudy>;
export type CaseStudyInput = z.input<typeof CaseStudy>;

export type ParseResult =
  | { ok: true; doc: CaseStudyDoc }
  | { ok: false; issues: string[] };

export function parseCaseStudy(data: unknown): ParseResult {
  const result = CaseStudy.safeParse(data);
  if (result.success) return { ok: true, doc: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

/** The JSON Schema AI tools read. Generated, never hand-edited. */
export function caseStudyJsonSchema(): unknown {
  return z.toJSONSchema(CaseStudy, { io: 'input' });
}
