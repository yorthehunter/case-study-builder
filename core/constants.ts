/**
 * Every tunable threshold lives here so rules are easy to adjust.
 * The research gives no hard numbers for most of these (sources disagree),
 * so treat them as starting values, not truths.
 */

// Page architecture
export const TOC_MIN_SECTIONS = 4;
export const KEY_METRICS_SOFT_MAX = 3;
export const KEY_METRICS_HARD_MAX = 4;

// Length and reading
export const READING_WPM = 220;
export const LONG_DOCUMENT_WORDS = 2000;
export const WALL_OF_TEXT_PARAGRAPHS = 4;
export const LONG_PARAGRAPH_WORDS = 90;

// Frame pieces
export const TITLE_WEAK_MAX_WORDS = 3;
export const SUBTITLE_MIN_WORDS = 4;
export const SUMMARY_MIN_WORDS = 15;
export const SUMMARY_MAX_WORDS = 80;
export const SUMMARY_SUGGEST_AFTER_COVERED = 3;

// "Covered" thresholds (narrative words in a section)
export const OVERVIEW_MIN_WORDS = 25;
export const ROLE_MIN_WORDS = 15;
export const DECISION_REASON_MIN_WORDS = 5;
/** A decision lists 2 to 5 real options. The schema says the same. */
export const DECISION_MIN_OPTIONS = 2;
export const DECISION_MAX_OPTIONS = 5;
export const SOLUTION_RATIONALE_MIN_WORDS = 20;
export const IMPACT_INTERPRETATION_MIN_WORDS = 8;
export const RESEARCH_MIN_WORDS = 40;
export const VALIDATION_MIN_WORDS = 25;
export const REFLECTION_MIN_WORDS = 25;
export const ACCESSIBILITY_MIN_WORDS = 20;
export const TOOLS_MIN_WORDS = 15;
export const CREDITS_MIN_WORDS = 3;

/** Headlines that name a topic instead of stating a finding. Lowercase. */
export const GENERIC_HEADLINES = new Set([
  'overview',
  'context',
  'background',
  'problem',
  'the problem',
  'role',
  'my role',
  'research',
  'discovery',
  'process',
  'design process',
  'solution',
  'the solution',
  'final design',
  'design',
  'validation',
  'testing',
  'usability testing',
  'impact',
  'results',
  'outcome',
  'outcomes',
  'reflection',
  'learnings',
  'lessons learned',
  'next steps',
  'conclusion',
  'accessibility',
  'tools',
  'credits',
  'appendix',
]);

/** A gallery holds this many images, at fewest and at most. The schema says the same. */
export const GALLERY_MIN_ITEMS = 3;
export const GALLERY_MAX_ITEMS = 8;

/** Images shown full width are up to 960 CSS px wide. Narrower raster files get blurry. */
export const MIN_IMAGE_WIDTH = 1000;
/** Gallery and compare cells are about half that wide. */
export const MIN_CELL_IMAGE_WIDTH = 600;
/** Taller than this (height / width) and detail is hard to read at a capped height. */
export const TALL_IMAGE_RATIO = 1.6;
/** Wider than this (width / height) and text inside shrinks to nothing on phones. */
export const WIDE_IMAGE_RATIO = 3;

/**
 * The optional cover is a wide band above the title, always cropped to fill it.
 * At 1440px wide the band is close to this shape, so an image of this size or
 * larger stays sharp.
 */
export const COVER_RECOMMENDED_WIDTH = 1500;
export const COVER_RECOMMENDED_HEIGHT = 600;

/** Shape of the optional hero banner crop (width / height), on desktop. */
export const HERO_BANNER_RATIO = 2;
/** Warn when a banner crop would show less than this share of the image. */
export const HERO_CROP_MIN_VISIBLE = 0.6;

/** The big number on a metric is set at about 64px. Longer than this and it wraps or overflows its column. */
export const METRIC_VALUE_MAX_CHARS = 10;
