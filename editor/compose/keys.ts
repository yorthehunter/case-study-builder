/**
 * How the keys behave on the page. Plain ProseMirror commands, tested in Node.
 *
 * The header's parts, a section's headline, a quote's two lines and the text of
 * pictures, structured blocks and the footer are fields: Enter moves on from
 * them, and Backspace and Delete never join them to anything.
 * Paragraphs and list items are writing: they split and join as in any editor.
 */
import { Slice, type Node as PMNode } from '@tiptap/pm/model';
import { Selection, TextSelection, type Command, type EditorState, type Transaction } from '@tiptap/pm/state';
import { toDoc } from '../rich/markdown';
import { NEW_BLOCK } from './shape';
import { addOptionAfter, removeOption } from './structure';

/** What a section's body is made of. */
const BODY = new Set(['paragraph', 'list', 'quote', 'figure', 'compare', 'gallery', 'decision', 'metrics', 'prototype', 'breakBlock']);

/** The pieces whose fields the browser's own arrows would skip while they are empty and closed. */
const CLOSED = new Set(['cover', 'hero', 'footer', 'figure', 'compare', 'gallery', 'decision', 'metrics', 'prototype']);

function bodyCount(section: PMNode): number {
  let n = 0;
  section.forEach((child) => {
    if (BODY.has(child.type.name)) n++;
  });
  return n;
}

/** The start of the first line of text at or after `from`. */
function lineAfter(doc: PMNode, from: number): number | null {
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found === null && node.isTextblock && pos >= from) found = pos + 1;
    return found === null;
  });
  return found;
}

/** The end of the last line of text that finishes at or before `to`. */
function lineBefore(doc: PMNode, to: number): number | null {
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (node.isTextblock && pos + node.nodeSize <= to) found = pos + 1 + node.content.size;
    return pos < to;
  });
  return found;
}

const cursorAt = (tr: Transaction, pos: number) => tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView();

/** The same words in a new shape keep who wrote them and whether they are confirmed. */
const sameWriter = (node: PMNode) => ({ ...NEW_BLOCK, origin: node.attrs.origin, status: node.attrs.status });

// ------------------------------------------------------------------- Enter

const enterInList: Command = (state, dispatch) => {
  const tr = state.tr.deleteSelection();
  const $at = tr.selection.$from;
  const { listItem, paragraph } = state.schema.nodes;
  if ($at.parent.type !== listItem) {
    dispatch?.(tr);
    return true;
  }
  if ($at.parent.content.size) {
    // At the start, an empty item opens above and the cursor stays with its words.
    if ($at.parentOffset === 0) tr.insert($at.before(), listItem!.create());
    else tr.split($at.pos, 1, [{ type: listItem!, attrs: { source: '' } }]);
    dispatch?.(tr.scrollIntoView());
    return true;
  }
  // Enter on an empty item leaves the list, splitting it if there are items below.
  const list = $at.node(-1);
  const index = $at.index(-1);
  const at = $at.before(-1);
  const items: PMNode[] = [];
  list.forEach((item) => items.push(item));
  const above = items.slice(0, index);
  const below = items.slice(index + 1);
  const nodes: PMNode[] = [];
  if (above.length) nodes.push(list.type.create(list.attrs, above));
  const cursor = at + (nodes[0]?.nodeSize ?? 0) + 1;
  nodes.push(paragraph!.create({ ...sameWriter(list), source: '' }));
  if (below.length) nodes.push(list.type.create(above.length ? { ...list.attrs, blockId: null } : list.attrs, below));
  tr.replaceWith(at, at + list.nodeSize, nodes);
  dispatch?.(cursorAt(tr, cursor));
  return true;
};

/** Enter in an option starts the next one. An empty one is where the list ends. */
const enterInOption: Command = (state, dispatch, view) => {
  const { $from } = state.selection;
  const depth = $from.depth - 1;
  const option = $from.node(depth);
  const options = $from.node(depth - 1);
  const at = $from.before(depth);
  if (option.textContent && addOptionAfter(at)(state, dispatch, view)) return true;
  // On to why it won: past the last option, which goes if nothing was written in it.
  const next = lineAfter(state.doc, $from.after(depth - 1));
  if (next === null) return true;
  const spare = !option.textContent && $from.index(depth - 1) === options.childCount - 1 && options.childCount > 2;
  if (!spare) {
    dispatch?.(cursorAt(state.tr, next));
    return true;
  }
  return removeOption(at)(state, (tr) => dispatch?.(cursorAt(tr, tr.mapping.map(next))), view);
};

export const pressEnter: Command = (state, dispatch, view) => {
  const { $from, $to } = state.selection;
  const here = $from.parent.type.name;
  // A gap between two pictures: the editor's usual Enter does the right thing.
  if (!$from.parent.isTextblock) return false;
  if (here === 'listItem') return enterInList(state, dispatch, view);
  if (here === 'optionLabel' || here === 'optionNote') return enterInOption(state, dispatch, view);
  const paragraph = state.schema.nodes.paragraph!;

  if (here === 'paragraph') {
    if (!$from.sameParent($to)) return false;
    const tr = state.tr.deleteSelection();
    const $at = tr.selection.$from;
    if ($at.parentOffset === $at.parent.content.size) {
      const pos = $at.after();
      tr.insert(pos, paragraph.create());
      cursorAt(tr, pos + 1);
    } else if ($at.parentOffset === 0) {
      tr.insert($at.before(), paragraph.create());
    } else {
      tr.split($at.pos, 1, [{ type: paragraph, attrs: { ...sameWriter($at.parent), source: '' } }]);
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  }

  // Under a headline that sits on a picture, and after a block's last line, Enter opens a line to write on.
  let open: number | null = null;
  if (here === 'headline' && $from.node(-1).child($from.index(-1) + 1).type.name !== 'paragraph') {
    const under = $from.node(-1).child($from.index(-1) + 1).type.name;
    if (under !== 'list' && under !== 'quote') open = $from.after();
  }
  const next = lineAfter(state.doc, $from.after());
  const inBlock = $from.depth > 2 && $from.node(1).type.name === 'section';
  if (inBlock && (next === null || next > $from.after(2))) {
    const end = $from.after(2);
    const below = state.doc.nodeAt(end);
    if (below?.type !== paragraph || below.content.size) open = end;
  }
  if (open !== null) {
    const tr = state.tr.insert(open, paragraph.create());
    dispatch?.(cursorAt(tr, open + 1));
    return true;
  }
  if (next !== null) dispatch?.(cursorAt(state.tr, next));
  return true;
};

/**
 * Up and down into a picture or structured block. Its empty lines are closed
 * until the cursor is in it, so the browser's own arrows would pass it by.
 */
export const arrowInto =
  (step: 1 | -1): Command =>
  (state, dispatch, view) => {
    const { $from, empty } = state.selection;
    if (!view || !empty || !$from.parent.isTextblock || !view.endOfTextblock(step > 0 ? 'down' : 'up')) return false;
    const target = step > 0 ? lineAfter(state.doc, $from.after()) : lineBefore(state.doc, $from.before());
    if (target === null) return false;
    const $to = state.doc.resolve(target);
    const depth = $to.node(1).type.name === 'section' ? 2 : 1;
    if ($to.depth < depth || !CLOSED.has($to.node(depth).type.name)) return false;
    // Within one block everything is open already.
    if ($from.depth >= depth && $from.before(depth) === $to.before(depth)) return false;
    dispatch?.(cursorAt(state.tr, target));
    return true;
  };

// ------------------------------------------------------ Backspace and Delete

/**
 * Backspace at the start of a line. It joins writing to the writing above, turns
 * the first list item back into a paragraph, and otherwise at most removes an
 * empty line, so it never takes a picture or a heading with it.
 */
export const pressBackspace: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || !$from.parent.isTextblock) return false;
  const here = $from.parent.type.name;
  const { paragraph } = state.schema.nodes;

  if (here === 'listItem') {
    const list = $from.node(-1);
    const index = $from.index(-1);
    if (index > 0) {
      dispatch?.(state.tr.join($from.before()).scrollIntoView());
      return true;
    }
    const at = $from.before(-1);
    const lifted = paragraph!.create({ ...sameWriter(list), source: '' }, $from.parent.content);
    const rest: PMNode[] = [];
    list.forEach((item, _offset, i) => {
      if (i > 0) rest.push(item);
    });
    const tr = state.tr.replaceWith(at, at + list.nodeSize, rest.length ? [lifted, list.type.create(list.attrs, rest)] : lifted);
    dispatch?.(cursorAt(tr, at + 1));
    return true;
  }

  if (here === 'quoteText') {
    const quote = $from.node(-1);
    if (!quote.textContent) {
      const at = $from.before(-1);
      const tr = state.tr.replaceWith(at, at + quote.nodeSize, paragraph!.create({ ...sameWriter(quote), source: '' }));
      dispatch?.(cursorAt(tr, at + 1));
    }
    return true;
  }

  if (here === 'optionLabel' && !$from.node(-1).textContent && removeOption($from.before(-1))(state, dispatch)) return true;

  if (here !== 'paragraph') {
    // A field: an empty one hands the cursor back, and nothing is ever joined to it.
    const back = $from.parent.content.size === 0 || here === 'quoteSpeaker' ? lineBefore(state.doc, $from.before()) : null;
    if (back !== null) dispatch?.(cursorAt(state.tr, back));
    return true;
  }

  const section = $from.node(-1);
  const index = $from.index(-1);
  const above = index > 0 ? section.child(index - 1) : null;
  const at = $from.before();
  if (above?.type === paragraph) return false; // the editor's usual join
  if (above?.type.name === 'list') {
    // The words go on the end of the last item.
    const end = at - 2;
    const tr = state.tr.delete(at, $from.after());
    tr.insert(end, $from.parent.content);
    dispatch?.(cursorAt(tr, end));
    return true;
  }
  if ($from.parent.content.size === 0 && bodyCount(section) > 1) {
    const tr = state.tr.delete(at, $from.after());
    tr.setSelection(Selection.near(tr.doc.resolve(at), -1));
    dispatch?.(tr.scrollIntoView());
  }
  return true;
};

/** Delete at the end of a line pulls up the next paragraph or list item, and nothing else. */
export const pressDelete: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parentOffset !== $from.parent.content.size) return false;
  const here = $from.parent.type.name;
  if (here === 'listItem') {
    if ($from.index(-1) + 1 < $from.node(-1).childCount) dispatch?.(state.tr.join($from.after()).scrollIntoView());
    return true;
  }
  if (here !== 'paragraph') return true;
  const section = $from.node(-1);
  const index = $from.index(-1);
  if (index + 1 < section.childCount && section.child(index + 1).type.name === 'paragraph') return false;
  if ($from.parent.content.size === 0 && bodyCount(section) > 1) {
    const at = $from.before();
    const tr = state.tr.delete(at, $from.after());
    tr.setSelection(Selection.near(tr.doc.resolve(at), 1));
    dispatch?.(tr.scrollIntoView());
  }
  return true;
};

/** Cmd/Ctrl+A selects the line the cursor is in, not the whole case study. */
export const selectLine: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.isTextblock) return true;
  dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, $from.start(), $from.end())));
  return true;
};

// ------------------------------------------------------- shortcuts and paste

const SHORTCUTS: Record<string, 'bullet' | 'numbered' | 'quote'> = { '-': 'bullet', '*': 'bullet', '1.': 'numbered', '>': 'quote' };

/** "- ", "1. " and "> " at the start of a paragraph turn it into a list or a quote. */
export function shortcut(state: EditorState, from: number, to: number, text: string): Transaction | null {
  if (text !== ' ' || from !== to) return null;
  const $from = state.doc.resolve(from);
  const node = $from.parent;
  if (node.type.name !== 'paragraph') return null;
  const kind = SHORTCUTS[node.textBetween(0, $from.parentOffset)];
  if (!kind) return null;
  const { list, listItem, quote, quoteText, quoteSpeaker } = state.schema.nodes;
  const rest = node.content.cut($from.parentOffset);
  const made =
    kind === 'quote'
      ? quote!.create(sameWriter(node), [quoteText!.create(null, rest), quoteSpeaker!.create()])
      : list!.create({ ...sameWriter(node), listStyle: kind }, listItem!.create(null, rest));
  const at = $from.before();
  const tr = state.tr.replaceWith(at, $from.after(), made);
  return cursorAt(tr, at + 2);
}

type Pasted =
  | { type: 'paragraph'; text: string }
  | { type: 'bullet' | 'numbered'; items: string[] }
  | { type: 'quote'; text: string; speaker: string };

const BULLET = /^[-*•]\s+/;
const NUMBER = /^\d{1,3}[.)]\s+/;
const QUOTED = /^>\s?/;

/** Plain text written as a list or quote, read as such. Null when it holds neither. */
export function readPasted(text: string): Pasted[] | null {
  const out: Pasted[] = [];
  let open = false; // whether the next line can continue the block above
  let marked = false;
  for (const raw of text.split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (!line) {
      open = false;
      continue;
    }
    const last = open ? out[out.length - 1] : undefined;
    const list = BULLET.test(line) ? 'bullet' : NUMBER.test(line) ? 'numbered' : null;
    if (list) {
      const item = line.replace(list === 'bullet' ? BULLET : NUMBER, '');
      if (last?.type === list) last.items.push(item);
      else out.push({ type: list, items: [item] });
    } else if (QUOTED.test(line)) {
      const words = line.replace(QUOTED, '').trim();
      // "> — Who said it" names the speaker.
      const by = /^(?:—|–|--)\s*(.+)$/.exec(words)?.[1];
      if (last?.type === 'quote') {
        if (by) last.speaker = by;
        else last.text = `${last.text} ${words}`.trim();
      } else out.push({ type: 'quote', text: words, speaker: '' });
    } else {
      out.push({ type: 'paragraph', text: line.replace(/^#{1,6}\s+/, '') });
    }
    marked ||= list !== null || QUOTED.test(line);
    open = true;
  }
  return marked ? out : null;
}

const inlineNodes = (state: EditorState, source: string): PMNode[] =>
  (source.trim() ? ((toDoc(source).content ?? []) as object[]) : []).map((n) => state.schema.nodeFromJSON(n));

/**
 * A list or quote copied with its formatting stays one. Left open at an end, its
 * words are poured into the line the paste lands on and the bullets are lost.
 * A single item on its own is left open, to join the sentence it lands in.
 */
export function wholeBlocks(slice: Slice): Slice {
  const { content } = slice;
  let found = false;
  content.forEach((node) => {
    const list = node.type.name === 'list' && (content.childCount > 1 || node.childCount > 1);
    if (list || node.type.name === 'quote') found = true;
  });
  if (!found) return slice;
  const open = (node: PMNode, depth: number) => (node.type.name === 'paragraph' ? Math.min(depth, 1) : 0);
  return new Slice(content, open(content.firstChild!, slice.openStart), open(content.lastChild!, slice.openEnd));
}

/** The pasted lines as paragraphs, lists and quotes at the cursor. */
function pasteBlocks(state: EditorState, pasted: Pasted[]): Transaction {
  const { paragraph, list, listItem, quote, quoteText, quoteSpeaker } = state.schema.nodes;
  const nodes = pasted.map((p) => {
    if (p.type === 'paragraph') return paragraph!.create(null, inlineNodes(state, p.text));
    if (p.type === 'quote') {
      const who = p.speaker ? state.schema.text(p.speaker) : null;
      return quote!.create(NEW_BLOCK, [quoteText!.create(null, inlineNodes(state, p.text)), quoteSpeaker!.create(null, who)]);
    }
    return list!.create(
      { ...NEW_BLOCK, listStyle: p.type },
      p.items.map((item) => listItem!.create(null, inlineNodes(state, item))),
    );
  });
  const tr = state.tr.deleteSelection();
  const $at = tr.selection.$from;
  let from = $at.before();
  let to = $at.after();
  if ($at.parent.content.size) {
    if ($at.parentOffset === 0) to = from;
    else {
      // In the middle of a paragraph, its two halves go either side.
      if ($at.parentOffset < $at.parent.content.size) tr.split($at.pos, 1, [{ type: paragraph!, attrs: { ...sameWriter($at.parent), source: '' } }]);
      from = to = tr.doc.resolve($at.pos).after();
    }
  }
  tr.replaceWith(from, to, nodes);
  const end = from + nodes.reduce((n, node) => n + node.nodeSize, 0);
  return tr.setSelection(Selection.near(tr.doc.resolve(end), -1)).scrollIntoView();
}

/**
 * Text of several lines pasted where one line is wanted: list items each get a
 * line, and a field takes it all as one. In a paragraph, text written as a list
 * or quote becomes one. Null leaves the paste to the editor, which makes
 * paragraphs.
 */
export function pasteLines(state: EditorState, text: string): Transaction | null {
  const { $from } = state.selection;
  const here = $from.parent.type.name;
  if (!$from.parent.isTextblock) return null;
  if (here === 'paragraph') {
    const pasted = $from.sameParent(state.selection.$to) ? readPasted(text) : null;
    return pasted && pasteBlocks(state, pasted);
  }
  let lines = text.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  if (here !== 'listItem') return state.tr.insertText(lines.join(' ')).scrollIntoView();
  lines = lines.map((l) => l.replace(BULLET, '').replace(NUMBER, ''));
  const tr = state.tr.insertText(lines[0]!);
  for (const line of lines.slice(1)) {
    tr.split(tr.selection.from, 1, [{ type: state.schema.nodes.listItem!, attrs: { source: '' } }]);
    tr.insertText(line);
  }
  return tr.scrollIntoView();
}
