/**
 * What the outline rail shows: its cards, their rows, and what each row says.
 * Pure function of the document and its checklist, with no browser code, so it
 * is tested on its own (D-096 to D-107).
 */
import {
  BLOCKS,
  FRAME_PIECES,
  SECTIONS,
  SECTION_LIST,
  allBlocks,
  blockIsEmpty,
  frameFieldIsDraft,
  frameFieldNeedsInput,
  has,
  type Block,
  type BlockType,
  type CaseStudyDoc,
  type Checklist,
  type ChecklistItem,
  type FramePieceId,
  type ItemState,
  type PublishWarning,
  type Section,
  type SectionKind,
  type Tier,
} from '../../core';

export type CardId = 'header' | 'page' | 'footer' | `section:${SectionKind}`;

/** The pieces at the top and bottom of the page. Metadata is edited here but is not a frame piece in core. */
export type FrameRowType = FramePieceId | 'meta';

/** Stable while the thing it names exists: moving a block or section keeps its key. */
export type RowKey = `frame:${FrameRowType}` | `heading:${string}` | `block:${string}`;

export interface Row {
  key: RowKey;
  type: FrameRowType | 'heading' | BlockType;
  name: string;
  /** Frame rows only: "covered" once done, else how much the page needs it. */
  status?: 'covered' | Tier;
  /** Page pieces only: how much the page needs it, done or not. */
  tier?: Tier;
  /** Written by an AI tool and not yet confirmed. Offers "Confirm draft". */
  draft: boolean;
  /** Waiting for a fact only the author knows. */
  needsInput: boolean;
  /** Blocks and headings only: nothing typed in it yet. */
  empty: boolean;
  blockId?: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export interface Card {
  id: CardId;
  name: string;
  /** Section cards: the question the section answers for the reader. */
  guidance?: string;
  /** False for a placeholder: a section the document does not have yet. */
  present: boolean;
  sectionId?: string;
  sectionKind?: SectionKind;
  tier?: Tier;
  state?: ItemState;
  /** Shown instead of rows when a section has no blocks and still wants some. */
  emptyNote?: string;
  rows: Row[];
  canMoveUp: boolean;
  canMoveDown: boolean;
}

/** A section the document does not have, as "Add Section" offers it. */
export interface Addable {
  kind: SectionKind;
  name: string;
  tier: Tier;
  guidance: string;
}

export interface RailModel {
  cards: Card[];
  addable: Addable[];
}

export const sectionCardId = (kind: SectionKind): CardId => `section:${kind}`;

const CARD_NAMES = { header: 'Header', page: 'Summary and key metrics', footer: 'Footer links' } as const;

/** The page pieces each fixed card holds, in page order. */
export const FRAME_CARDS = {
  header: ['cover', 'title', 'subtitle', 'meta', 'hero'],
  page: ['summary', 'keyMetrics'],
  footer: ['footer'],
} as const satisfies Record<keyof typeof CARD_NAMES, readonly FrameRowType[]>;

/** Meta fields are tracked one by one ("meta.role"); the single Metadata row speaks for all of them. */
function metaFlags(doc: CaseStudyDoc) {
  const entries = Object.entries(doc.frame.provenance ?? {}).filter(([key]) => key.startsWith('meta.'));
  return {
    draft: entries.some(([, p]) => p.status === 'draft'),
    needsInput: entries.some(([, p]) => p.status === 'needsInput'),
  };
}

function frameRow(doc: CaseStudyDoc, checklist: Checklist, type: FrameRowType): Row {
  const base = { key: `frame:${type}` as const, type, empty: false, canMoveUp: false, canMoveDown: false };
  if (type === 'meta') {
    // Required like the role and product it holds, and done when both are filled in.
    const done = (['role', 'product'] as const).every((f) => has(doc.frame.meta[f]) && !frameFieldNeedsInput(doc, `meta.${f}`));
    return { ...base, name: 'Metadata', tier: 'required', status: done ? 'covered' : 'required', ...metaFlags(doc) };
  }
  const item = checklist.items.find((i) => i.id === `frame:${type}`);
  return {
    ...base,
    name: FRAME_PIECES[type].label,
    tier: FRAME_PIECES[type].tier,
    status: item?.state === 'covered' ? 'covered' : FRAME_PIECES[type].tier,
    draft: frameFieldIsDraft(doc, type),
    needsInput: frameFieldNeedsInput(doc, type),
  };
}

function frameCard(doc: CaseStudyDoc, checklist: Checklist, id: keyof typeof FRAME_CARDS): Card {
  return {
    id,
    name: CARD_NAMES[id],
    present: true,
    rows: FRAME_CARDS[id].map((t) => frameRow(doc, checklist, t)),
    canMoveUp: false,
    canMoveDown: false,
  };
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** "Paragraph 2" counts paragraphs in this section only. An image is named by its file, which says more. */
function blockName(block: Block, nth: number): string {
  if (block.type === 'figure') return `Image (${fileName(block.src)})`;
  return `${BLOCKS[block.type].label} ${nth}`;
}

function blockRows(section: Section): Row[] {
  const seen = new Map<BlockType, number>();
  return section.blocks.map((block, i) => {
    const nth = (seen.get(block.type) ?? 0) + 1;
    seen.set(block.type, nth);
    return {
      key: `block:${block.id}`,
      type: block.type,
      name: blockName(block, nth),
      draft: block.status === 'draft',
      needsInput: block.status === 'needsInput',
      // A break has nothing to type, so it is never "empty".
      empty: block.type !== 'break' && blockIsEmpty(block),
      blockId: block.id,
      canMoveUp: i > 0,
      canMoveDown: i < section.blocks.length - 1,
    };
  });
}

function emptyNote(tier: Tier, state: ItemState, blocks: number): string | undefined {
  if (blocks > 0 || state === 'covered') return undefined;
  return tier === 'optional' ? 'No content yet' : `No content yet, ${tier}`;
}

function sectionCard(checklist: Checklist, kind: SectionKind, section: Section | undefined, index: number, count: number): Card {
  const def = SECTIONS[kind];
  const item: ChecklistItem | undefined = checklist.items.find((i) => i.id === `section:${kind}`);
  const card: Card = {
    id: sectionCardId(kind),
    name: def.label,
    guidance: def.readerQuestion,
    present: section !== undefined,
    sectionKind: kind,
    tier: def.tier,
    state: item?.state ?? 'notStarted',
    rows: [],
    canMoveUp: false,
    canMoveDown: false,
  };
  if (!section) return card;
  const heading: Row = {
    key: `heading:${section.id}`,
    type: 'heading',
    name: 'Heading',
    draft: false,
    needsInput: false,
    empty: !has(section.headline),
    canMoveUp: false,
    canMoveDown: false,
  };
  return {
    ...card,
    sectionId: section.id,
    emptyNote: emptyNote(def.tier, card.state!, section.blocks.length),
    rows: [heading, ...blockRows(section)],
    canMoveUp: index > 0,
    canMoveDown: index < count - 1,
  };
}

/**
 * Where a missing section's placeholder sits: before the first Required or
 * Recommended section that normally comes later. Optional sections can be put
 * anywhere, so one that was moved up does not drag the placeholders with it; one
 * left at the end still follows them.
 */
function placeFor(present: Section[], order: number): number {
  const fixed = (s: Section) => SECTIONS[s.kind].tier !== 'optional';
  const later = (s: Section) => SECTIONS[s.kind].order > order;
  const anchor = present.findIndex((s) => fixed(s) && later(s));
  if (anchor >= 0) return anchor;
  let tail = present.length;
  while (tail > 0 && !fixed(present[tail - 1]!)) tail--;
  const i = present.findIndex((s, at) => at >= tail && later(s));
  return i < 0 ? present.length : i;
}

/**
 * The sections in page order. A Required or Recommended section the document
 * lacks gets a placeholder, and adding from it puts the section right there.
 */
function sectionCards(doc: CaseStudyDoc, checklist: Checklist): Card[] {
  const present = doc.sections;
  const missing = SECTION_LIST.filter((def) => def.tier !== 'optional' && !present.some((s) => s.kind === def.kind));
  const placeholdersAt = (at: number) =>
    missing
      .filter((def) => placeFor(present, def.order) === at)
      .map((def) => sectionCard(checklist, def.kind, undefined, 0, 0));

  const cards = present.flatMap((section, i) => [
    ...placeholdersAt(i),
    sectionCard(checklist, section.kind, section, i, present.length),
  ]);
  return [...cards, ...placeholdersAt(present.length)];
}

export function buildRail(doc: CaseStudyDoc, checklist: Checklist): RailModel {
  return {
    cards: [
      frameCard(doc, checklist, 'header'),
      frameCard(doc, checklist, 'page'),
      ...sectionCards(doc, checklist),
      frameCard(doc, checklist, 'footer'),
    ],
    addable: SECTION_LIST.filter((def) => !doc.sections.some((s) => s.kind === def.kind)).map((def) => ({
      kind: def.kind,
      name: def.label,
      tier: def.tier,
      guidance: def.readerQuestion,
    })),
  };
}

/** The card a row is in, and the row, if it still exists. */
export function findRow(model: RailModel, key: RowKey): { card: Card; row: Row } | undefined {
  for (const card of model.cards) {
    const row = card.rows.find((r) => r.key === key);
    if (row) return { card, row };
  }
  return undefined;
}

export type RowAction = 'up' | 'down' | 'remove' | 'confirm';

/** What the open item's "…" menu offers (D-099). Empty means no menu. */
export function rowActions(doc: CaseStudyDoc, row: Row): RowAction[] {
  const confirm: RowAction[] = row.draft ? ['confirm'] : [];
  if (row.blockId) return ['up', 'down', 'remove', ...confirm];
  const removable = (row.type === 'cover' && doc.frame.cover) || (row.type === 'hero' && doc.frame.hero);
  return removable ? ['remove', ...confirm] : confirm;
}

/** Whether removing this item would throw away something the writer typed. */
export function removeAsksFirst(doc: CaseStudyDoc, row: Row): boolean {
  if (row.blockId) {
    const found = allBlocks(doc).find((x) => x.block.id === row.blockId);
    return !!found && !blockIsEmpty(found.block);
  }
  const image = row.type === 'cover' ? doc.frame.cover : row.type === 'hero' ? doc.frame.hero : undefined;
  return !!image && (has(image.alt) || has(image.caption));
}

/** The row a publish warning is about, so it can be opened from the warning. */
export function warningTarget(model: RailModel, warning: PublishWarning): { card: Card; row: Row } | undefined {
  const first = (wanted: (row: Row) => boolean) => {
    for (const card of model.cards) {
      const row = card.rows.find(wanted);
      if (row) return { card, row };
    }
    return undefined;
  };
  switch (warning.code) {
    case 'integrity':
      if (warning.blockId === undefined) return undefined;
    // falls through
    case 'missing-alt':
    case 'missing-caption':
      return first((r) => r.blockId === warning.blockId || r.key === `frame:${warning.blockId}`);
    case 'needs-input':
      return first((r) => r.needsInput);
    case 'unconfirmed':
      return first((r) => r.draft);
    default:
      return undefined;
  }
}
