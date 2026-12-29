/**
 * What the help card at the bottom of the rail says (D-100): about the open
 * item, else about the selected card, else how the rail works. Pure.
 *
 * The words come from core's registries where they exist, so the help card,
 * the checklist and the AI brief cannot drift apart.
 */
import { BLOCKS, FRAME_PIECES, SECTIONS, has, type CaseStudyDoc, type Checklist, type SectionKind, type Tier } from '../../core';
import { findRow, type Card, type RailModel, type Row } from './model';
import type { Selection } from './selection';

export interface Help {
  title: string;
  tier?: Tier;
  /** What this is for, from the reader's side. */
  purpose: string;
  /** How to write or format it. */
  advice: string[];
  example?: string;
  /** What is still missing, as next actions. */
  todo: string[];
  /** Shapes a good answer often takes. */
  formats?: string[];
  /** Its fields take the bold, italic and link shortcuts. */
  shortcuts?: true;
}

/** From the design mock (Figma node 23:4219). */
const TITLE_FORMATS = [
  '[Action/Metric] + [Product/Artifact]',
  '[What] for [Who] to [Result]',
  '[Solving/Streamlining/Unifying] + [Specific Pain Point] + [for Target User]',
];

/** Items with a field that understands bold, italic and links. */
const TAKES_SHORTCUTS: ReadonlySet<Row['type']> = new Set(['title', 'subtitle', 'summary', 'heading', 'paragraph', 'list', 'quote', 'decision']);

export const INTRO: Help = {
  title: 'How this works',
  purpose: 'Pick a card to see that part of the page, then open a row to edit it.',
  advice: ['One row is open at a time. Press Escape to close it.'],
  todo: [],
};

const todoOf = (checklist: Checklist, id: string): string[] => {
  const item = checklist.items.find((i) => i.id === id);
  return item && item.state !== 'covered' ? item.missing : [];
};

function pieceHelp(checklist: Checklist, id: keyof typeof FRAME_PIECES): Help {
  const def = FRAME_PIECES[id];
  return {
    title: def.label,
    tier: def.tier,
    purpose: def.purpose,
    advice: [def.prompt],
    example: def.example,
    todo: todoOf(checklist, `frame:${id}`),
  };
}

function metaHelp(doc: CaseStudyDoc): Help {
  const todo: string[] = [];
  if (!has(doc.frame.meta.role)) todo.push('Add your role.');
  if (!has(doc.frame.meta.product)) todo.push('Add the product or system the work was for.');
  return {
    title: 'Metadata',
    tier: 'required',
    purpose: 'Instant scope and ownership.',
    advice: ['Short facts, not sentences: your role, the product, the team, how long it took, the platform and the tools.'],
    example: 'Lead product designer · 6 months, 2025',
    todo,
  };
}

function sectionHelp(checklist: Checklist, kind: SectionKind): Help {
  const def = SECTIONS[kind];
  return {
    title: def.label,
    tier: def.tier,
    purpose: def.readerQuestion,
    advice: [def.prompt],
    example: def.example,
    todo: todoOf(checklist, `section:${kind}`),
  };
}

function rowHelp(doc: CaseStudyDoc, checklist: Checklist, card: Card, row: Row): Help {
  const help: Help = { ...itemHelp(doc, checklist, card, row) };
  if (row.type === 'title') {
    help.formats = TITLE_FORMATS;
    help.advice = []; // The field's own hint already says it.
  }
  if (TAKES_SHORTCUTS.has(row.type)) help.shortcuts = true;
  return help;
}

function itemHelp(doc: CaseStudyDoc, checklist: Checklist, card: Card, row: Row): Help {
  if (row.type === 'meta') return metaHelp(doc);
  if (row.key.startsWith('frame:')) return pieceHelp(checklist, row.type as keyof typeof FRAME_PIECES);

  const section = sectionHelp(checklist, card.sectionKind!);
  if (row.type === 'heading') {
    return {
      title: 'Heading',
      purpose: 'State the finding, not the topic.',
      advice: [`Optional. Left empty, the page shows "${section.title}".`],
      todo: [],
    };
  }
  // A block: what this kind of block is for, then what its section still wants.
  const block = BLOCKS[row.type as keyof typeof BLOCKS];
  return {
    title: block.label,
    purpose: block.description,
    advice: [`In ${section.title}: ${SECTIONS[card.sectionKind!].prompt}`],
    example: section.example,
    todo: section.todo,
  };
}

function cardHelp(checklist: Checklist, card: Card): Help {
  if (card.sectionKind) return sectionHelp(checklist, card.sectionKind);
  if (card.id === 'footer') return pieceHelp(checklist, 'footer');
  const header = card.id === 'header';
  return {
    title: card.name,
    purpose: header ? 'The first screen: what this was, and why it matters.' : 'Let a skimmer get the point before the story.',
    advice: [
      header
        ? 'Cover, title, subtitle, metadata and hero image, in the order they appear on the page.'
        : 'Write the summary last. Key metrics are picked from the metrics you write under Impact.',
    ],
    todo: card.rows.flatMap((r) => (r.type === 'meta' ? [] : todoOf(checklist, r.key))),
  };
}

export function resolveHelp(doc: CaseStudyDoc, checklist: Checklist, model: RailModel, selection: Selection): Help {
  if (selection.open) {
    const found = findRow(model, selection.open);
    if (found) return rowHelp(doc, checklist, found.card, found.row);
  }
  const card = model.cards.find((c) => c.id === selection.card);
  return card ? cardHelp(checklist, card) : INTRO;
}
