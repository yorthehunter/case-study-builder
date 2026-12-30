/**
 * Adding to the page: what the menu offers, and where each thing goes.
 *
 * A "line" is one direct child of a section (its label, headline, a paragraph,
 * list, quote or locked block), named by the position just before it. An
 * addition replaces an empty line and otherwise goes below the line; from the
 * headline it goes to the top of the section; a section goes after the one the
 * line is in. Plain ProseMirror, so it is tested in Node.
 */
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { BLOCKS, SECTION_LIST, newBlock, type Block, type BlockType, type SectionKind, type Tier } from '../../core';
import { blockNodes, freshBlockId, NEW_BLOCK } from './shape';

/** Marks a change that may add or remove pieces of the page. Typing never carries it. */
export const PAGE_ADD = 'pageAdd';

export type ImageKind = 'figure' | 'compare' | 'gallery';

export type MenuGroup = 'Text' | 'Pictures' | 'Blocks' | 'New section after this one';

export type MenuItem = { id: string; group: MenuGroup; name: string; description: string } & (
  | { kind: 'text'; type: 'paragraph' | 'list' | 'quote' }
  | { kind: 'image'; type: ImageKind }
  | { kind: 'block'; type: Exclude<BlockType, 'paragraph' | 'list' | 'quote' | ImageKind> }
  | { kind: 'section'; type: SectionKind }
);

/** Other words a writer might type for a block. */
const ALSO: Partial<Record<BlockType, string>> = {
  paragraph: 'text prose',
  list: 'bullet numbered',
  quote: 'testimonial',
  figure: 'image picture screenshot photo',
  compare: 'image picture comparison',
  gallery: 'images pictures screens',
  decision: 'options choice tradeoff',
  metric: 'number stat result',
  prototype: 'link embed demo',
  break: 'divider rule',
};

const TIERS: Record<Tier, string> = { required: 'Required', recommended: 'Recommended', optional: 'Optional' };

const block = <K extends MenuItem['kind']>(group: MenuGroup, kind: K, type: BlockType) =>
  ({ id: type, group, kind, type, name: BLOCKS[type].label, description: BLOCKS[type].description }) as MenuItem;

const BLOCK_ITEMS: MenuItem[] = [
  block('Text', 'text', 'paragraph'),
  block('Text', 'text', 'list'),
  block('Text', 'text', 'quote'),
  block('Pictures', 'image', 'figure'),
  block('Pictures', 'image', 'compare'),
  block('Pictures', 'image', 'gallery'),
  block('Blocks', 'block', 'decision'),
  block('Blocks', 'block', 'metric'),
  block('Blocks', 'block', 'prototype'),
  block('Blocks', 'block', 'break'),
];

/** What can be added, narrowed by what has been typed after "/". Each word typed must begin a word of the item. */
export function menuItems(doc: PMNode, query = ''): MenuItem[] {
  const present = new Set<string>();
  doc.forEach((child) => {
    if (child.type.name === 'section') present.add(child.attrs.kind as string);
  });
  const sections: MenuItem[] = SECTION_LIST.filter((def) => !present.has(def.kind)).map((def) => ({
    id: `section-${def.kind}`,
    group: 'New section after this one',
    kind: 'section',
    type: def.kind,
    name: def.label,
    description: `${TIERS[def.tier]} section. ${def.readerQuestion}`,
  }));
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);
  return [...BLOCK_ITEMS, ...sections].filter((item) => {
    const also = item.kind === 'section' ? 'section' : (ALSO[item.type as BlockType] ?? '');
    const words = `${item.name} ${item.type} ${also}`.toLowerCase().split(/[^a-z0-9]+/);
    return wanted.every((w) => words.some((word) => word.startsWith(w)));
  });
}

// --------------------------------------------------------------------- places

/** Empty a line that only held what was typed to find an item. It is then a new line again, and not stored. */
export function clearLine(tr: Transaction, line: number): Transaction {
  const node = tr.doc.nodeAt(line)!;
  return tr.delete(line + 1, line + 1 + node.content.size).setNodeMarkup(line, undefined, { ...NEW_BLOCK, source: '' });
}

const isWritten = (node: PMNode | null | undefined) => !!node && ['paragraph', 'list', 'quote'].includes(node.type.name);
const isEmptyParagraph = (node: PMNode | null | undefined) => node?.type.name === 'paragraph' && node.content.size === 0;

/** The line the position is in, if it is in a section. */
export function lineOf(doc: PMNode, pos: number): number | null {
  const $pos = doc.resolve(pos);
  if ($pos.depth >= 2 && $pos.node(1).type.name === 'section') return $pos.before(2);
  // Just before a line: between the children of a section.
  if ($pos.depth === 1 && $pos.parent.type.name === 'section' && $pos.nodeAfter) return pos;
  return null;
}

/** The range an addition at `line` fills: the line itself if empty, else the space below it. */
function place(doc: PMNode, line: number, replace: boolean): { from: number; to: number } {
  const node = doc.nodeAt(line)!;
  if (replace || isEmptyParagraph(node)) return { from: line, to: line + node.nodeSize };
  if (node.type.name === 'eyebrow' || node.type.name === 'headline') {
    let top = line + node.nodeSize;
    if (node.type.name === 'eyebrow') top += doc.nodeAt(top)!.nodeSize;
    const first = doc.nodeAt(top);
    return { from: top, to: isEmptyParagraph(first) ? top + first!.nodeSize : top };
  }
  return { from: line + node.nodeSize, to: line + node.nodeSize };
}

/** Every section and block id the editor holds. */
function usedIds(doc: PMNode): Set<string> {
  const used = new Set<string>();
  doc.descendants((node) => {
    if (node.attrs.sectionId) used.add(node.attrs.sectionId as string);
    if (node.attrs.blockId) used.add(node.attrs.blockId as string);
    return !node.isTextblock;
  });
  return used;
}

/** Empty blocks of the given types, with ids nothing on the page uses. */
export function makeBlocks(doc: PMNode, wanted: readonly { type: BlockType; with?: object }[]): Block[] {
  const used = usedIds(doc);
  return wanted.map(({ type, with: start }) => {
    const id = freshBlockId(used);
    used.add(id);
    return { ...newBlock(type, id), ...start } as Block;
  });
}

/** An addition is one step to undo, apart from the typing before it. */
const added = (tr: Transaction, cursor: number) =>
  closeHistory(tr).setMeta(PAGE_ADD, true).setSelection(TextSelection.create(tr.doc, cursor)).scrollIntoView();

/** Where the cursor goes for writing that starts at `pos`. */
const inside = (node: PMNode, pos: number) => pos + (node.type.name === 'paragraph' ? 1 : 2);

function writing(schema: Schema, type: 'paragraph' | 'list' | 'quote'): PMNode {
  const { paragraph, list, listItem, quote, quoteText, quoteSpeaker } = schema.nodes;
  if (type === 'list') return list!.create(NEW_BLOCK, listItem!.create());
  if (type === 'quote') return quote!.create(NEW_BLOCK, [quoteText!.create(), quoteSpeaker!.create()]);
  return paragraph!.create();
}

/** A new paragraph, list or quote, with the cursor in it. It is stored once it has text. */
export function insertWriting(state: EditorState, line: number, type: 'paragraph' | 'list' | 'quote', replace = false): Transaction {
  const node = state.doc.nodeAt(line)!;
  // An empty line already is a new paragraph.
  if (type === 'paragraph' && isEmptyParagraph(node)) return state.tr.setSelection(TextSelection.create(state.doc, line + 1));
  const { from, to } = place(state.doc, line, replace);
  const made = writing(state.schema, type);
  const tr = state.tr.replaceWith(from, to, made);
  return added(tr, inside(made, from));
}

/**
 * Put pictures or structured blocks on the page, with the cursor in the first
 * one's first field, and a line to write on below them. A metric joins a row of
 * metrics it lands beside.
 */
export function insertBlocks(state: EditorState, line: number, blocks: readonly Block[], replace = false): Transaction {
  const { from, to } = place(state.doc, line, replace);
  const tr = state.tr;
  if (to > from) tr.delete(from, to);
  const $from = tr.doc.resolve(from);
  const [above, below] = [$from.nodeBefore, $from.nodeAfter];
  const isRow = (node: PMNode | null) => node?.type.name === 'metrics';
  const nodes = blockNodes(blocks).map((json) => state.schema.nodeFromJSON(json));

  /** Where the first block added starts, and where the last one ends. */
  let first = from;
  let end: number;
  if (blocks.every((b) => b.type === 'metric') && (isRow(above) || isRow(below))) {
    const beside = isRow(above) ? above! : below!;
    const added: PMNode[] = [];
    nodes[0]!.forEach((metric) => added.push(metric));
    first = isRow(above) ? from - 1 : from + 1;
    tr.insert(first, added);
    end = isRow(above) ? from + added.reduce((n, node) => n + node.nodeSize, 0) : from + beside.nodeSize + added.reduce((n, node) => n + node.nodeSize, 0);
  } else {
    tr.insert(from, nodes);
    end = from + nodes.reduce((n, node) => n + node.nodeSize, 0);
  }
  if (!isWritten(tr.doc.resolve(end).nodeAfter)) tr.insert(end, state.schema.nodes.paragraph!.create());
  // A break has nothing to type in: go on below it.
  return added(tr, firstLine(tr.doc, first, end) ?? inside(tr.doc.nodeAt(end)!, end));
}

/** Where to start typing between two positions: the first empty line, else the first one. */
function firstLine(doc: PMNode, from: number, to: number): number | null {
  let first: number | null = null;
  let empty: number | null = null;
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock && pos >= from && pos < to) {
      first ??= pos + 1;
      if (!node.content.size) empty ??= pos + 1;
    }
    return empty === null;
  });
  return empty ?? first;
}

/** A new section after the one the line is in, with the cursor on its headline. */
export function insertSection(state: EditorState, line: number, kind: SectionKind, replace = false): Transaction {
  const { section, eyebrow, headline, paragraph } = state.schema.nodes;
  const tr = state.tr;
  const node = state.doc.nodeAt(line)!;
  if (replace && node.type.name === 'paragraph') {
    // Take away the line the choice was typed on, unless the section would be left with nowhere to write.
    let written = 0;
    state.doc.resolve(line).parent.forEach((child) => {
      if (isWritten(child) || child.type.name === 'block') written++;
    });
    if (written > 1) tr.delete(line, line + node.nodeSize);
    else clearLine(tr, line);
  }
  const $line = state.doc.resolve(line);
  const end = tr.mapping.map($line.after());
  const used = usedIds(state.doc);
  let n = 1;
  while (used.has(`s_${n}`)) n++;
  const label = eyebrow!.create({ kind });
  const made = section!.create({ sectionId: `s_${n}`, anchor: kind, kind }, [label, headline!.create({ kind, source: '' }), paragraph!.create()]);
  tr.insert(end, made);
  return added(tr, end + 1 + label.nodeSize + 1);
}
