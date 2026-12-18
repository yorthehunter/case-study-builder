/**
 * Section registry. Each entry carries the section's tier, the reader's
 * question it answers, writing guidance, and the rule that decides
 * whether it is "covered". The same entry drives the checklist, the
 * editor's placeholder text, and the instructions given to an AI tool.
 *
 * Coverage rules are structural proxies: they check that the right
 * ingredients are present and long enough. They cannot judge quality;
 * the `missing` lines tell the writer the human criterion.
 */
import {
  ACCESSIBILITY_MIN_WORDS,
  CREDITS_MIN_WORDS,
  DECISION_REASON_MIN_WORDS,
  IMPACT_INTERPRETATION_MIN_WORDS,
  OVERVIEW_MIN_WORDS,
  REFLECTION_MIN_WORDS,
  RESEARCH_MIN_WORDS,
  ROLE_MIN_WORDS,
  SOLUTION_RATIONALE_MIN_WORDS,
  TOOLS_MIN_WORDS,
  VALIDATION_MIN_WORDS,
} from './constants';
import { frameFieldNeedsInput, has, liveBlocks } from './doc';
import type { Block, BlockOf, CaseStudyDoc, ImageData, Section, SectionKind } from './schema';
import { blocksWords, paragraphWords, wordCount } from './text';

export type Tier = 'required' | 'recommended' | 'optional';
export type ItemState = 'notStarted' | 'inProgress' | 'covered';

export interface Evaluation {
  state: ItemState;
  /** One line per unmet criterion, written as the next action. */
  missing: string[];
}

export interface SectionDef {
  kind: SectionKind;
  label: string;
  tier: Tier;
  /** Reading order within the checklist. Frame pieces use 1 to 9. */
  order: number;
  readerQuestion: string;
  /** What to write. Shown as placeholder text and given to AI tools. */
  prompt: string;
  example: string;
  evaluate(section: Section | undefined, doc: CaseStudyDoc): Evaluation;
}

export function verdict(missing: string[], touched: boolean): Evaluation {
  if (missing.length === 0) return { state: 'covered', missing };
  return { state: touched ? 'inProgress' : 'notStarted', missing };
}

const imageOk = (img: ImageData) => img.src !== '' && (has(img.alt) || img.decorative === true);

function metricOk(b: BlockOf<'metric'>) {
  return has(b.value) && has(b.label);
}

function isValidDecision(b: BlockOf<'decision'>): string | null {
  if (b.options.length < 2) return 'Give a decision at least two real options.';
  if (!b.options.some((o) => o.label === b.choice)) {
    return `In "${b.question}", the chosen option must match one of the options exactly.`;
  }
  if (wordCount(b.reason) < DECISION_REASON_MIN_WORDS) {
    return `In "${b.question}", say why you chose it, naming the evidence or constraint.`;
  }
  return null;
}

/** A simple "enough real prose" rule shared by several sections. */
function minWords(minimum: number, message: string) {
  return (section: Section | undefined): Evaluation => {
    const blocks = liveBlocks(section);
    const words = blocksWords(blocks);
    return verdict(words < minimum ? [message] : [], blocks.length > 0);
  };
}

export const SECTIONS: Record<SectionKind, SectionDef> = {
  overview: {
    kind: 'overview',
    label: 'Context & problem',
    tier: 'required',
    order: 10,
    readerQuestion: 'What is this, and why does it matter?',
    prompt:
      'Say what the product is, who it is for, what problem you were asked to solve, and what it cost or put at risk if left unsolved.',
    example:
      'Marlow Health runs 40 clinics and about 60% of bookings come through its app. One in seven booked visits was never attended, leaving idle clinicians and longer waits for everyone else.',
    evaluate(section, doc) {
      const missing: string[] = [];
      const product = has(doc.frame.meta.product) && !frameFieldNeedsInput(doc, 'meta.product');
      if (!product) missing.push('Name the product in the metadata (Product).');
      const words = blocksWords(liveBlocks(section));
      if (words < OVERVIEW_MIN_WORDS) {
        missing.push('Describe the problem and what it cost, in a few sentences.');
      }
      return verdict(missing, words > 0 || product);
    },
  },

  role: {
    kind: 'role',
    label: 'Role & ownership',
    tier: 'required',
    order: 20,
    readerQuestion: 'What did you personally do?',
    prompt:
      'Separate what you owned from what the team did. Use "I" for your decisions and name the people you worked with by function.',
    example:
      'I was the only designer: I owned the flows, prototypes, and design-system additions. The researcher and I ran interviews together; the PM owned the roadmap.',
    evaluate(section, doc) {
      const missing: string[] = [];
      const role = has(doc.frame.meta.role) && !frameFieldNeedsInput(doc, 'meta.role');
      if (!role) missing.push('Add your role title in the metadata (Role).');
      const words = blocksWords(liveBlocks(section));
      if (words < ROLE_MIN_WORDS) missing.push('Add an ownership statement: what you owned versus what the team did.');
      return verdict(missing, words > 0 || role);
    },
  },

  research: {
    kind: 'research',
    label: 'Research & discovery',
    tier: 'recommended',
    order: 30,
    readerQuestion: 'Why did you believe this was the right thing to build?',
    prompt:
      'For each method, say why you chose it, what you found, and how it changed your next move. Skip definitions of the method.',
    example:
      'Interviews with 18 patients showed the problem was not forgetting: people knew they could not attend but had no easy way to change the booking.',
    evaluate: minWords(RESEARCH_MIN_WORDS, 'Say what you found and how it changed your next move.'),
  },

  process: {
    kind: 'process',
    label: 'Process & decisions',
    tier: 'required',
    order: 40,
    readerQuestion: 'How do you think when the problem is messy?',
    prompt:
      'Show the two or three decisions that shaped the outcome: the real options, what you chose, why, and what it cost.',
    example: 'Decision: where should rescheduling live? Options: a tab, inside every reminder, only at confirmation.',
    evaluate(section) {
      const blocks = liveBlocks(section);
      const decisions = blocks.filter((b): b is BlockOf<'decision'> => b.type === 'decision');
      const problems = decisions.map(isValidDecision);
      const hasValid = problems.some((p) => p === null);
      const missing: string[] = [];
      if (decisions.length === 0) {
        missing.push('Add a Decision: the options you considered, what you chose, and why.');
      } else if (!hasValid) {
        missing.push(...problems.filter((p): p is string => p !== null));
      }
      return verdict(missing, blocks.length > 0);
    },
  },

  solution: {
    kind: 'solution',
    label: 'Solution',
    tier: 'required',
    order: 50,
    readerQuestion: 'What did you ship, and why this one?',
    prompt:
      'Show the final design with a few key screens, each captioned with what to look at, and explain why this solution over the alternatives.',
    example: 'Booking now ends with a choice about reminders, and every reminder carries a one-tap reschedule.',
    evaluate(section) {
      const blocks = liveBlocks(section);
      const visual = blocks.some((b) => {
        if (b.type === 'figure') return has(b.caption) && imageOk(b);
        if (b.type === 'compare') return imageOk(b.before) && imageOk(b.after);
        if (b.type === 'gallery') return b.items.every(imageOk);
        return false;
      });
      const missing: string[] = [];
      if (!visual) missing.push('Add a captioned image of the final design (with alt text).');
      if (paragraphWords(blocks) < SOLUTION_RATIONALE_MIN_WORDS) {
        missing.push('Explain why this solution, not just what it looks like.');
      }
      return verdict(missing, blocks.length > 0);
    },
  },

  validation: {
    kind: 'validation',
    label: 'Validation',
    tier: 'recommended',
    order: 60,
    readerQuestion: 'How do you know it worked?',
    prompt: 'Name the method, what feedback you got, and what you changed because of it.',
    example: 'Moderated tests with 12 patients caught a confusing label before launch; we renamed it.',
    evaluate: minWords(VALIDATION_MIN_WORDS, 'Describe the testing and what you changed because of it.'),
  },

  impact: {
    kind: 'impact',
    label: 'Impact',
    tier: 'required',
    order: 70,
    readerQuestion: 'What changed because you were there?',
    prompt:
      'Lead with the result. Give each number a baseline and a time frame. If you cannot share numbers, use a quote or a before/after and say why it mattered.',
    example: 'No-shows fell from 14.2% to 10.9% in the first quarter after launch.',
    evaluate(section) {
      const blocks = liveBlocks(section);
      const metrics = blocks.filter((b): b is BlockOf<'metric'> => b.type === 'metric');
      const goodMetric = metrics.some((m) => metricOk(m) && (has(m.baseline) || has(m.period)));
      const evidence =
        goodMetric ||
        blocks.some((b) => b.type === 'compare' || (b.type === 'quote' && has(b.text) && has(b.speaker)));
      const missing: string[] = [];
      if (!evidence) {
        missing.push(
          metrics.length > 0
            ? 'Give each metric a baseline or time frame so the number means something.'
            : 'Add a metric, a user or stakeholder quote, or a before/after.',
        );
      }
      if (paragraphWords(blocks) < IMPACT_INTERPRETATION_MIN_WORDS) {
        missing.push('Add a sentence or two interpreting the result.');
      }
      return verdict(missing, blocks.length > 0);
    },
  },

  reflection: {
    kind: 'reflection',
    label: 'Reflection & next steps',
    tier: 'recommended',
    order: 80,
    readerQuestion: 'Are you self-aware about the work?',
    prompt: 'Say what you would do differently, what is unresolved, and what comes next.',
    example: 'I would have tested with people who book on behalf of someone else before launch.',
    evaluate: minWords(REFLECTION_MIN_WORDS, 'Say what you would do differently or what is still unresolved.'),
  },

  accessibility: {
    kind: 'accessibility',
    label: 'Accessibility',
    tier: 'optional',
    order: 90,
    readerQuestion: 'Did you design for everyone?',
    prompt: 'Describe at least one concrete accessibility decision and why it mattered for this product.',
    example: 'Reminders could not rely on color or sound alone, so each state has text and an icon.',
    evaluate: minWords(ACCESSIBILITY_MIN_WORDS, 'Describe a concrete accessibility decision.'),
  },

  tools: {
    kind: 'tools',
    label: 'Tools & AI use',
    tier: 'optional',
    order: 100,
    readerQuestion: 'How do you work with current tools?',
    prompt: 'Name the tools. For AI, say how you evaluated its output, not just which tool you used.',
    example: 'I used an AI assistant to cluster interview notes, then checked every cluster against the raw quotes.',
    evaluate: minWords(TOOLS_MIN_WORDS, 'Name the tools and how you evaluated their output.'),
  },

  credits: {
    kind: 'credits',
    label: 'Credits',
    tier: 'optional',
    order: 110,
    readerQuestion: 'Who else shaped this?',
    prompt: 'Acknowledge collaborators by name or function.',
    example: 'Thanks to the research, engineering, and clinic operations teams.',
    evaluate: minWords(CREDITS_MIN_WORDS, 'Name at least one collaborator.'),
  },

  appendix: {
    kind: 'appendix',
    label: 'Appendix',
    tier: 'optional',
    order: 120,
    readerQuestion: 'Show me more.',
    prompt: 'Extra artifacts that support the story but would slow it down.',
    example: 'Full research synthesis, edge-case flows.',
    evaluate(section) {
      const blocks: Block[] = liveBlocks(section);
      return verdict(blocks.length === 0 ? ['Add supporting material.'] : [], blocks.length > 0);
    },
  },
};

export const SECTION_LIST: SectionDef[] = Object.values(SECTIONS).sort((a, b) => a.order - b.order);

export function sectionDef(kind: SectionKind): SectionDef {
  return SECTIONS[kind];
}

