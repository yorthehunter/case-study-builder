/**
 * Frame pieces: the page-level pieces that appear once, in a fixed place.
 * Metadata is not listed here: its role field is checked by the Role &
 * ownership section, and its product field by Context & problem.
 */
import {
  COVER_RECOMMENDED_HEIGHT,
  COVER_RECOMMENDED_WIDTH,
  SUBTITLE_MIN_WORDS,
  SUMMARY_MAX_WORDS,
  SUMMARY_MIN_WORDS,
  TITLE_WEAK_MAX_WORDS,
} from './constants';
import { frameFieldNeedsInput, has, liveBlocks } from './doc';
import type { BlockOf, CaseStudyDoc } from './schema';
import { verdict, type Evaluation, type Tier } from './sections';
import { wordCount } from './text';

export type FramePieceId = 'cover' | 'title' | 'subtitle' | 'hero' | 'summary' | 'keyMetrics' | 'footer';

export interface FramePieceDef {
  id: FramePieceId;
  label: string;
  tier: Tier;
  order: number;
  purpose: string;
  /** Guidance shown as placeholder text and given to AI tools. */
  prompt: string;
  example: string;
  evaluate(doc: CaseStudyDoc): Evaluation;
}

/** The metric blocks the frame's key metrics point at, in order, if they exist. */
export function resolveKeyMetrics(doc: CaseStudyDoc) {
  const metrics = new Map<string, BlockOf<'metric'>>();
  for (const s of doc.sections) {
    for (const b of liveBlocks(s)) if (b.type === 'metric') metrics.set(b.id, b);
  }
  return doc.frame.keyMetrics.map((id) => metrics.get(id)).filter((m) => m !== undefined);
}

export const FRAME_PIECES: Record<FramePieceId, FramePieceDef> = {
  cover: {
    id: 'cover',
    label: 'Cover image',
    tier: 'optional',
    order: 0,
    purpose: 'Set the scene before the title.',
    prompt: `A wide image above the title, ${COVER_RECOMMENDED_WIDTH} × ${COVER_RECOMMENDED_HEIGHT} or larger. Its edges are cropped, so keep what matters near the middle.`,
    example: 'A calm illustration or a photo of the place the product is used.',
    evaluate(doc) {
      const cover = doc.frame.cover;
      if (!cover) return verdict(['Add a cover image, if you have one made for it.'], false);
      const ok = cover.src !== '' && (has(cover.alt) || cover.decorative === true);
      return verdict(ok ? [] : ['Add alt text to the cover image, or mark it decorative.'], true);
    },
  },

  title: {
    id: 'title',
    label: 'Title',
    tier: 'required',
    order: 1,
    purpose: 'Tell the reader what was done and why it mattered.',
    prompt: 'Impact + scope + product. Say what you did and what changed.',
    example: "Cutting appointment no-shows by 23% in Marlow Health's booking app",
    evaluate(doc) {
      const title = doc.frame.title.trim();
      if (title === '' || frameFieldNeedsInput(doc, 'title')) {
        return verdict(['Write a title: impact + scope + product.'], false);
      }
      const product = (doc.frame.meta.product ?? '').trim().toLowerCase();
      const weak = wordCount(title) <= TITLE_WEAK_MAX_WORDS || title.toLowerCase() === product;
      return verdict(weak ? ['Say what you did and why it mattered, not just the product name.'] : [], true);
    },
  },

  subtitle: {
    id: 'subtitle',
    label: 'Subtitle',
    tier: 'recommended',
    order: 2,
    purpose: 'One line on what the product is or what the project was.',
    prompt: 'One sentence: what the product is, or what the project was and how long it took.',
    example: 'A six-month redesign of booking and reminders for a regional clinic network',
    evaluate(doc) {
      const words = wordCount(doc.frame.subtitle ?? '');
      const needs = frameFieldNeedsInput(doc, 'subtitle');
      return verdict(words < SUBTITLE_MIN_WORDS || needs ? ['Add a one-line subtitle.'] : [], words > 0);
    },
  },

  hero: {
    id: 'hero',
    label: 'Hero image',
    tier: 'optional',
    order: 3,
    purpose: 'A first look at the outcome.',
    prompt: 'A "spoiler": the final screens you are proudest of. Alt text required.',
    example: 'Two phone screens from the final booking flow.',
    evaluate(doc) {
      const hero = doc.frame.hero;
      if (!hero) return verdict(['Add a final-design image.'], false);
      const ok = hero.src !== '' && (has(hero.alt) || hero.decorative === true);
      return verdict(ok ? [] : ['Add alt text to the hero image.'], true);
    },
  },

  summary: {
    id: 'summary',
    label: 'Summary',
    tier: 'recommended',
    order: 4,
    purpose: 'Let a skimmer get the point in ten seconds.',
    prompt: 'Two to four sentences: the problem, what you did, the result. Write it last.',
    example: 'One in seven booked visits was missed. I moved reminders and rescheduling into booking. No-shows fell 23%.',
    evaluate(doc) {
      const words = wordCount(doc.frame.summary ?? '');
      const missing: string[] = [];
      if (frameFieldNeedsInput(doc, 'summary') || words < SUMMARY_MIN_WORDS) {
        missing.push('Write a two to four sentence summary: problem, what you did, result.');
      } else if (words > SUMMARY_MAX_WORDS) {
        missing.push('Shorten the summary to two to four sentences.');
      }
      return verdict(missing, words > 0);
    },
  },

  keyMetrics: {
    id: 'keyMetrics',
    label: 'Key metrics',
    tier: 'optional',
    order: 5,
    purpose: 'Proof before the story.',
    prompt: 'Promote up to three metrics from Impact to the top of the page.',
    example: '−23% no-shows · −34% reschedule calls · 40 s median reschedule',
    evaluate(doc) {
      const n = resolveKeyMetrics(doc).length;
      return verdict(n === 0 ? ['Promote one to three metrics from Impact.'] : [], false);
    },
  },

  footer: {
    id: 'footer',
    label: 'Footer links',
    tier: 'optional',
    order: 130,
    purpose: 'Give the reader somewhere to go next.',
    prompt: 'A link to your next case study and a way to get in touch.',
    example: 'Next case study → · Get in touch',
    evaluate(doc) {
      const f = doc.frame.footer;
      const ok = !!(f?.next || f?.contact);
      return verdict(ok ? [] : ['Add a next case study or contact link.'], false);
    },
  },
};

export const FRAME_PIECE_LIST: FramePieceDef[] = Object.values(FRAME_PIECES).sort((a, b) => a.order - b.order);

