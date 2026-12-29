/**
 * Hints: quiet, dismissible, deterministic suggestions. Never AI, never
 * blocking. Each hint says what to do next and, where it can, offers the
 * piece or block that does it. Thresholds live in constants.ts.
 */
import { buildChecklist } from './checklist';
import {
  COVER_RECOMMENDED_WIDTH,
  GENERIC_HEADLINES,
  HERO_BANNER_RATIO,
  HERO_CROP_MIN_VISIBLE,
  KEY_METRICS_SOFT_MAX,
  LONG_DOCUMENT_WORDS,
  LONG_PARAGRAPH_WORDS,
  METRIC_VALUE_MAX_CHARS,
  MIN_CELL_IMAGE_WIDTH,
  MIN_IMAGE_WIDTH,
  SUMMARY_SUGGEST_AFTER_COVERED,
  TALL_IMAGE_RATIO,
  TITLE_WEAK_MAX_WORDS,
  WALL_OF_TEXT_PARAGRAPHS,
  WIDE_IMAGE_RATIO,
} from './constants';
import { allBlocks, findSection, has, liveBlocks } from './doc';
import { SECTIONS } from './sections';
import type { Block, BlockType, CaseStudyDoc, Section } from './schema';
import { blocksWords, documentWords, plain, wordCount } from './text';

export type HintRule =
  | 'title-formula'
  | 'title-weak'
  | 'add-subtitle'
  | 'fill-metadata'
  | 'promote-metrics'
  | 'too-many-key-metrics'
  | 'write-summary-last'
  | 'generic-headline'
  | 'figure-needs-words'
  | 'image-low-res'
  | 'image-extreme-shape'
  | 'hero-crop'
  | 'metric-value-long'
  | 'wall-of-text'
  | 'long-paragraph'
  | 'quote-candidate'
  | 'compare-candidate'
  | 'method-definition'
  | 'vague-ownership'
  | 'prototype'
  | 'length';

export interface HintTarget {
  /** A frame field: "title", "subtitle", "summary", "meta.role". */
  frame?: string;
  sectionId?: string;
  blockId?: string;
}

export interface HintOffer {
  label: string;
  action: 'addFrame' | 'addBlock' | 'prefill' | 'promoteMetrics' | 'convertBlock';
  piece?: string;
  blockType?: BlockType;
  sectionId?: string;
  blockId?: string;
}

export interface Hint {
  /** Stable: the same situation yields the same id, so dismissals stick. */
  id: string;
  rule: HintRule;
  /** "suggest" offers something new; "nudge" improves what is there. */
  level: 'suggest' | 'nudge';
  message: string;
  target: HintTarget;
  offer?: HintOffer;
}

const QUOTED = /["“][^"”]{25,}["”]/;
const METHOD_DEFINITION = /\b(?:is|are)\s+(?:a|an|the)\s+(?:\w+\s+){0,3}(?:method|technique|approach|framework)\b/i;

function blockImages(block: Block): { alt: string; decorative?: boolean }[] {
  if (block.type === 'figure') return [block];
  if (block.type === 'compare') return [block.before, block.after];
  if (block.type === 'gallery') return block.items;
  return [];
}

interface Pic {
  src: string;
  width: number;
  height: number;
}

/**
 * Hints about the picture itself. The reader never crops or stretches an
 * image, so the fix for a bad fit is always to change the image: these say how.
 */
function imageHints(pic: Pic, target: HintTarget, key: string, minWidth: number): Hint[] {
  const out: Hint[] = [];
  const vector = /\.svg(?:$|[?#])/i.test(pic.src);
  if (!vector && pic.width < minWidth) {
    out.push({
      id: `image-low-res:${key}`,
      rule: 'image-low-res',
      level: 'nudge',
      message: `This image is ${pic.width}px wide and will look soft when shown at full size. Export it at ${minWidth}px wide or more.`,
      target,
    });
  }
  const ratio = pic.height / pic.width;
  if (ratio > TALL_IMAGE_RATIO) {
    out.push({
      id: `image-extreme-shape:${key}`,
      rule: 'image-extreme-shape',
      level: 'nudge',
      message:
        'This image is very tall. It will be shown no taller than the screen, so small detail may be hard to read. Crop to the part that matters, or split it into several images.',
      target,
    });
  } else if (1 / ratio > WIDE_IMAGE_RATIO) {
    out.push({
      id: `image-extreme-shape:${key}`,
      rule: 'image-extreme-shape',
      level: 'nudge',
      message:
        'This image is very wide. On a phone any text inside it will be tiny. Crop to the part that matters, or split it into two images.',
      target,
    });
  }
  return out;
}

export function hintsFor(doc: CaseStudyDoc): Hint[] {
  const hints: Hint[] = [];
  const checklist = buildChecklist(doc);
  const { frame } = doc;
  const title = frame.title.trim();
  const titleWords = wordCount(title);

  // ----- Frame
  // The cover is always cropped to its band, so only its sharpness is worth a note.
  if (frame.cover) {
    const found = imageHints(frame.cover, { frame: 'cover' }, 'cover', COVER_RECOMMENDED_WIDTH);
    hints.push(...found.filter((h) => h.rule === 'image-low-res'));
  }
  if (frame.hero) {
    const banner = frame.hero.fit === 'banner';
    const found = imageHints(frame.hero, { frame: 'hero' }, 'hero', MIN_IMAGE_WIDTH);
    // A banner crop deliberately changes the shape, so shape advice does not apply.
    hints.push(...(banner ? found.filter((h) => h.rule !== 'image-extreme-shape') : found));
    if (banner) {
      const r = frame.hero.width / frame.hero.height;
      const visible = Math.min(r / HERO_BANNER_RATIO, HERO_BANNER_RATIO / r);
      if (visible < HERO_CROP_MIN_VISIBLE) {
        hints.push({
          id: 'hero-crop',
          rule: 'hero-crop',
          level: 'nudge',
          message: `The banner crop will show only about ${Math.round(visible * 100)}% of this image. Check the focus point keeps what matters in view, or switch the hero back to showing the whole image.`,
          target: { frame: 'hero' },
        });
      }
    }
  }
  if (title === '') {
    hints.push({
      id: 'title-formula',
      rule: 'title-formula',
      level: 'suggest',
      message:
        'Title: impact + scope + product. For example, "Cutting appointment no-shows by 23% in Marlow Health\'s booking app".',
      target: { frame: 'title' },
    });
  } else {
    const product = (frame.meta.product ?? '').trim().toLowerCase();
    if (titleWords <= TITLE_WEAK_MAX_WORDS || title.toLowerCase() === product) {
      hints.push({
        id: 'title-weak',
        rule: 'title-weak',
        level: 'nudge',
        message: 'Say what you did and why it mattered, not just what the product is called.',
        target: { frame: 'title' },
      });
    }
    if (!has(frame.subtitle)) {
      hints.push({
        id: 'add-subtitle',
        rule: 'add-subtitle',
        level: 'suggest',
        message: 'A one-line subtitle tells readers what the product is or how long the project took.',
        target: { frame: 'subtitle' },
        offer: { label: 'Add subtitle', action: 'addFrame', piece: 'subtitle' },
      });
    }
  }

  const role = findSection(doc, 'role');
  if (role && blocksWords(liveBlocks(role)) >= 10 && !has(frame.meta.role)) {
    hints.push({
      id: 'fill-metadata',
      rule: 'fill-metadata',
      level: 'suggest',
      message: 'Add your role title to the metadata strip so readers see it at a glance.',
      target: { frame: 'meta.role' },
      offer: { label: 'Add role', action: 'prefill', piece: 'meta.role' },
    });
  }

  const impact = findSection(doc, 'impact');
  const impactMetrics = liveBlocks(impact).filter((b) => b.type === 'metric');
  if (impactMetrics.length > 0 && frame.keyMetrics.length === 0) {
    hints.push({
      id: 'promote-metrics',
      rule: 'promote-metrics',
      level: 'suggest',
      message: 'Promote up to three of your impact metrics to the top, so readers see the result first.',
      target: { sectionId: impact?.id },
      offer: { label: 'Promote metrics', action: 'promoteMetrics' },
    });
  }
  if (frame.keyMetrics.length > KEY_METRICS_SOFT_MAX) {
    hints.push({
      id: 'too-many-key-metrics',
      rule: 'too-many-key-metrics',
      level: 'nudge',
      message: `Three key metrics read at a glance; more than ${KEY_METRICS_SOFT_MAX} start to blur.`,
      target: { frame: 'keyMetrics' },
    });
  }

  const coveredSections = checklist.items.filter((i) => i.scope === 'section' && i.state === 'covered').length;
  if (!has(frame.summary) && coveredSections >= SUMMARY_SUGGEST_AFTER_COVERED) {
    hints.push({
      id: 'write-summary-last',
      rule: 'write-summary-last',
      level: 'suggest',
      message: 'You have enough written to summarize. Two to four sentences: problem, what you did, result.',
      target: { frame: 'summary' },
      offer: { label: 'Add summary', action: 'addFrame', piece: 'summary' },
    });
  }

  // ----- Sections and blocks
  for (const section of doc.sections) {
    hintsForSection(doc, section, hints);
  }

  const solution = findSection(doc, 'solution');
  const solutionItem = checklist.items.find((i) => i.id === 'section:solution');
  const hasPrototype = allBlocks(doc).some((x) => x.block.type === 'prototype');
  if (solution && solutionItem?.state === 'covered' && !hasPrototype) {
    hints.push({
      id: 'prototype',
      rule: 'prototype',
      level: 'suggest',
      message: 'If you can share one, a live prototype with a line on where to click gets used.',
      target: { sectionId: solution.id },
      offer: { label: 'Add prototype', action: 'addBlock', blockType: 'prototype', sectionId: solution.id },
    });
  }

  if (documentWords(doc) > LONG_DOCUMENT_WORDS) {
    hints.push({
      id: 'length',
      rule: 'length',
      level: 'nudge',
      message: 'This is long. Readers skim: cut what is not needed to understand the solution.',
      target: {},
    });
  }

  return hints;
}

function hintsForSection(doc: CaseStudyDoc, section: Section, hints: Hint[]) {
  const def = SECTIONS[section.kind];
  const blocks = section.blocks;

  // Headline states the finding, not the topic.
  if (blocks.length > 0) {
    const headline = (section.headline ?? '').trim().toLowerCase().replace(/[.:]$/, '');
    if (headline === '') {
      hints.push({
        id: `generic-headline:${section.id}`,
        rule: 'generic-headline',
        level: 'nudge',
        message: `Add a headline to ${def.label} that states the finding, not the topic.`,
        target: { sectionId: section.id },
      });
    } else if (GENERIC_HEADLINES.has(headline) || headline === def.label.toLowerCase()) {
      hints.push({
        id: `generic-headline:${section.id}`,
        rule: 'generic-headline',
        level: 'nudge',
        message: 'State the finding instead of the topic. "Users abandoned at step 3" beats "Research".',
        target: { sectionId: section.id },
      });
    }
  }

  // Images need words.
  blocks.forEach((block) => {
    const imgs = blockImages(block);
    const missingAlt = imgs.some((i) => i.alt.trim() === '' && i.decorative !== true);
    const missingCaption = block.type === 'figure' && block.caption.trim() === '';
    if (missingAlt || missingCaption) {
      hints.push({
        id: `figure-needs-words:${block.id}`,
        rule: 'figure-needs-words',
        level: 'nudge',
        message: missingAlt
          ? 'Add alt text describing what this image shows. Screen readers and slow connections depend on it.'
          : 'Every image needs a caption that says what to look at.',
        target: { sectionId: section.id, blockId: block.id },
      });
    }
  });

  // Metric values are set very large.
  blocks.forEach((block) => {
    if (block.type === 'metric' && block.status !== 'needsInput' && block.value.trim().length > METRIC_VALUE_MAX_CHARS) {
      hints.push({
        id: `metric-value-long:${block.id}`,
        rule: 'metric-value-long',
        level: 'nudge',
        message: `"${block.value.trim()}" is too long for the big number. Keep it to the figure and its unit, like "−23%" or "40 s", and move the rest into the label or baseline.`,
        target: { sectionId: section.id, blockId: block.id },
      });
    }
  });

  // Image fit and quality.
  blocks.forEach((block) => {
    const target = { sectionId: section.id, blockId: block.id };
    if (block.type === 'figure') hints.push(...imageHints(block, target, block.id, MIN_IMAGE_WIDTH));
    if (block.type === 'compare') {
      hints.push(...imageHints(block.before, target, `${block.id}:before`, MIN_CELL_IMAGE_WIDTH));
      hints.push(...imageHints(block.after, target, `${block.id}:after`, MIN_CELL_IMAGE_WIDTH));
    }
    if (block.type === 'gallery') {
      block.items.forEach((item, n) => hints.push(...imageHints(item, target, `${block.id}:${n}`, MIN_CELL_IMAGE_WIDTH)));
    }
  });

  // Walls of text.
  let run = 0;
  blocks.forEach((block) => {
    if (block.type === 'paragraph') {
      run++;
      if (run === WALL_OF_TEXT_PARAGRAPHS) {
        hints.push({
          id: `wall-of-text:${block.id}`,
          rule: 'wall-of-text',
          level: 'nudge',
          message: 'Several paragraphs in a row. A figure, decision, or quote would give the reader a place to rest.',
          target: { sectionId: section.id, blockId: block.id },
          offer: { label: 'Add figure', action: 'addBlock', blockType: 'figure', sectionId: section.id },
        });
      }
      if (wordCount(block.text) > LONG_PARAGRAPH_WORDS) {
        hints.push({
          id: `long-paragraph:${block.id}`,
          rule: 'long-paragraph',
          level: 'nudge',
          message: 'This paragraph is long. Consider splitting it or turning part of it into a list.',
          target: { sectionId: section.id, blockId: block.id },
        });
      }
    } else {
      run = 0;
    }
  });

  // Adjacent before/after figures.
  for (let i = 0; i + 1 < blocks.length; i++) {
    const a = blocks[i]!;
    const b = blocks[i + 1]!;
    if (a.type === 'figure' && b.type === 'figure' && /\bbefore\b/i.test(a.caption) && /\bafter\b/i.test(b.caption)) {
      hints.push({
        id: `compare-candidate:${a.id}`,
        rule: 'compare-candidate',
        level: 'suggest',
        message: 'These two figures read as before and after. A comparison block puts them side by side.',
        target: { sectionId: section.id, blockId: a.id },
        offer: { label: 'Make comparison', action: 'convertBlock', blockType: 'compare', sectionId: section.id, blockId: a.id },
      });
    }
  }

  if (section.kind === 'research') {
    for (const block of blocks) {
      if (block.type !== 'paragraph') continue;
      if (QUOTED.test(block.text)) {
        hints.push({
          id: `quote-candidate:${block.id}`,
          rule: 'quote-candidate',
          level: 'suggest',
          message: 'A strong user quote deserves its own block, attributed by role.',
          target: { sectionId: section.id, blockId: block.id },
          offer: { label: 'Make quote', action: 'convertBlock', blockType: 'quote', sectionId: section.id, blockId: block.id },
        });
      }
      if (METHOD_DEFINITION.test(plain(block.text))) {
        hints.push({
          id: `method-definition:${block.id}`,
          rule: 'method-definition',
          level: 'nudge',
          message: 'Say what you found, not what the method is. Readers know what an interview is.',
          target: { sectionId: section.id, blockId: block.id },
        });
      }
    }
  }

  if (section.kind === 'role') {
    const text = blocks
      .filter((b) => b.type === 'paragraph' || b.type === 'list')
      .map((b) => (b.type === 'paragraph' ? b.text : b.items.join(' ')))
      .join(' ');
    if (/\bwe\b/i.test(text) && !/\bI\b/.test(text) && !/\b(?:my|me)\b/i.test(text)) {
      hints.push({
        id: `vague-ownership:${section.id}`,
        rule: 'vague-ownership',
        level: 'nudge',
        message: 'Say what you personally owned. "We" hides your contribution.',
        target: { sectionId: section.id },
      });
    }
  }
}
