/**
 * Changes to pictures and structured blocks that are not typing: what the
 * popovers, the "+" tile and the page's slots do, and which item the cursor or
 * pointer is on. Plain ProseMirror, so it is tested in Node.
 *
 * A node is named by the position just before it.
 */
import { closeHistory } from '@tiptap/pm/history';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Selection, TextSelection, type Command, type EditorState, type Transaction } from '@tiptap/pm/state';
import {
  DECISION_MAX_OPTIONS,
  DECISION_MIN_OPTIONS,
  GALLERY_MAX_ITEMS,
  GALLERY_MIN_ITEMS,
  type CaseStudyDoc,
  type FooterLinkKey,
  type ImageData,
} from '../../core';
import { PAGE_ADD } from './insert';
import { footerNode, coverNode, heroNode, optionNode, pictured, NEW_BLOCK } from './shape';

/** The pieces that have settings of their own, or can be removed. */
const ITEMS = new Set([
  'cover',
  'hero',
  'header',
  'meta',
  'summary',
  'paragraph',
  'list',
  'quote',
  'figure',
  'compare',
  'compareSide',
  'gallery',
  'galleryItem',
  'decision',
  'metric',
  'prototype',
  'breakBlock',
  'footerNext',
  'footerContact',
]);

/** The smallest item holding `pos`, or starting at it. */
export function itemAt(doc: PMNode, pos: number): number | null {
  const after = doc.nodeAt(pos);
  if (after && ITEMS.has(after.type.name)) return pos;
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth >= 1; depth--) {
    if (ITEMS.has($pos.node(depth).type.name)) return $pos.before(depth);
  }
  return null;
}

/** The block an item belongs to: a gallery for one of its pictures, else the item itself. */
export function blockOf(doc: PMNode, pos: number): number {
  const name = doc.nodeAt(pos)?.type.name;
  return name === 'galleryItem' || name === 'compareSide' ? doc.resolve(pos).before() : pos;
}

/** The position of the first child of a type, or null. */
export function childAt(doc: PMNode, pos: number, type: string): number | null {
  const node = doc.nodeAt(pos);
  let found: number | null = null;
  node?.forEach((child, offset) => {
    if (found === null && child.type.name === type) found = pos + 1 + offset;
  });
  return found;
}

/** The start of the first line of text inside the node at `pos`, or null. */
export function firstField(doc: PMNode, pos: number): number | null {
  const node = doc.nodeAt(pos);
  if (!node) return null;
  if (node.isTextblock) return pos + 1;
  let found: number | null = null;
  node.descendants((inner, at) => {
    if (found === null && inner.isTextblock) found = pos + 1 + at + 1;
    return found === null;
  });
  return found;
}

/** Where the cursor goes when a picture is clicked: the caption under it. */
export function captionOf(doc: PMNode, picture: number): number | null {
  const next = picture + 1;
  return doc.nodeAt(next)?.type.name === 'caption' ? next + 1 + doc.nodeAt(next)!.content.size : null;
}

/** What an item is called, on its button and popover. */
export function itemName(doc: PMNode, pos: number): string {
  const node = doc.nodeAt(pos);
  if (!node) return 'item';
  const $pos = doc.resolve(pos);
  switch (node.type.name) {
    case 'cover':
      return 'Cover image';
    case 'hero':
      return 'Hero image';
    case 'compareSide':
      return $pos.index() === 0 ? 'Before image' : 'After image';
    case 'galleryItem':
      return `Image ${$pos.index() + 1} of ${$pos.parent.childCount}`;
    case 'footerNext':
      return 'Next case study link';
    case 'footerContact':
      return 'Contact link';
    case 'meta':
      return 'Details';
    case 'header':
      return 'Title and subtitle';
    case 'breakBlock':
      return 'Break';
    case 'compare':
      return 'Before and after';
    default:
      return node.type.name.charAt(0).toUpperCase() + node.type.name.slice(1);
  }
}

/** Frame fields an AI tool or import drafted, that this item shows. */
export function draftedFields(doc: CaseStudyDoc, node: PMNode): string[] {
  const keys = Object.entries(doc.frame.provenance ?? {})
    .filter(([, value]) => value.status === 'draft')
    .map(([key]) => key);
  const name = node.type.name;
  if (name === 'header') return keys.filter((k) => k === 'title' || k === 'subtitle');
  if (name === 'meta') return keys.filter((k) => k.startsWith('meta.'));
  return keys.filter((k) => k === name);
}

/** What the item's button says: what is still missing, or just that there is more. Null when it has no popover. */
export function itemButton(doc: PMNode, pos: number, frame: CaseStudyDoc): string | null {
  const node = doc.nodeAt(pos);
  if (!node) return null;
  const name = node.type.name;
  if (node.attrs.status === 'draft' || draftedFields(frame, node).length) return 'Check draft';
  if (name === 'header' || name === 'summary' || name === 'paragraph') return null;
  const picture = childAt(doc, pos, 'picture');
  if (picture !== null) {
    const { alt, decorative } = doc.nodeAt(picture)!.attrs as { alt: string; decorative: boolean | null };
    if (!alt.trim() && !decorative) return 'Add alt text';
  }
  if (name === 'prototype' && !(doc.nodeAt(childAt(doc, pos, 'protoHead')!)!.attrs.url as string).trim()) return 'Add address';
  if ((name === 'footerNext' || name === 'footerContact') && !(node.attrs.url as string).trim()) return 'Add address';
  return '…';
}

/** A change made on purpose, one step to undo. */
const done = (tr: Transaction) => closeHistory(tr).setMeta(PAGE_ADD, true);

const command =
  (change: (state: EditorState) => Transaction | null): Command =>
  (state, dispatch) => {
    const tr = change(state);
    if (tr) dispatch?.(tr);
    return tr !== null;
  };

export const setNodeAttrs = (pos: number, attrs: Record<string, unknown>): Command =>
  command((state) => {
    const node = state.doc.nodeAt(pos);
    if (!node) return null;
    // Setting a value is not typing: the cursor and the selection stay where they are.
    return state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
  });

/** Replace the words of a field, for one the page does not show (an embedded prototype's title). */
export const setFieldText = (pos: number, text: string): Command =>
  command((state) => {
    const node = state.doc.nodeAt(pos);
    if (!node?.isTextblock) return null;
    return state.tr.replaceWith(pos + 1, pos + 1 + node.content.size, text ? state.schema.text(text) : []);
  });

/** A section must keep somewhere to type. */
const BODY = new Set(['paragraph', 'list', 'quote', 'figure', 'compare', 'gallery', 'decision', 'metrics', 'prototype', 'breakBlock']);

/** Whether an item may be removed: a gallery keeps three pictures, and a comparison keeps both sides. */
export function canRemove(doc: PMNode, pos: number): boolean {
  const name = doc.nodeAt(pos)?.type.name;
  if (!name || ['header', 'meta', 'summary', 'compareSide'].includes(name)) return false;
  return name !== 'galleryItem' || doc.resolve(pos).parent.childCount > GALLERY_MIN_ITEMS;
}

export const removeAt = (pos: number): Command =>
  command((state) => {
    if (!canRemove(state.doc, pos)) return null;
    let from = pos;
    let node = state.doc.nodeAt(pos)!;
    const parent = state.doc.resolve(pos).parent;
    // The last metric takes its row with it, and the last link its footer.
    if ((node.type.name === 'metric' || node.type.name.startsWith('footer')) && parent.childCount === 1) {
      from = state.doc.resolve(pos).before();
      node = state.doc.nodeAt(from)!;
    }
    const tr = state.tr;
    const $from = state.doc.resolve(from);
    let body = 0;
    if ($from.parent.type.name === 'section') {
      $from.parent.forEach((child) => {
        if (BODY.has(child.type.name)) body++;
      });
    }
    if (body === 1) tr.replaceWith(from, from + node.nodeSize, state.schema.nodes.paragraph!.create());
    else tr.delete(from, from + node.nodeSize);
    tr.setSelection(Selection.near(tr.doc.resolve(from), -1));
    return done(tr).scrollIntoView();
  });

export const moveGalleryItem = (pos: number, step: 1 | -1): Command =>
  command((state) => {
    const node = state.doc.nodeAt(pos);
    const $pos = state.doc.resolve(pos);
    const to = $pos.index() + step;
    if (node?.type.name !== 'galleryItem' || to < 0 || to >= $pos.parent.childCount) return null;
    const other = $pos.parent.child(to);
    const at = step < 0 ? pos - other.nodeSize : pos + other.nodeSize;
    const tr = state.tr.delete(pos, pos + node.nodeSize).insert(at, node);
    return done(tr.setSelection(TextSelection.create(tr.doc, captionOf(tr.doc, at + 1)!)));
  });

export const addGalleryItems = (pos: number, images: readonly ImageData[]): Command =>
  command((state) => {
    const gallery = state.doc.nodeAt(pos);
    if (gallery?.type.name !== 'gallery' || !images.length || gallery.childCount + images.length > GALLERY_MAX_ITEMS) return null;
    const items = images.map((image) => state.schema.nodeFromJSON({ type: 'galleryItem', content: pictured(image) }));
    const at = pos + gallery.nodeSize - 1;
    const tr = state.tr.insert(at, items);
    return done(tr.setSelection(TextSelection.create(tr.doc, captionOf(tr.doc, at + 1)!))).scrollIntoView();
  });

// ----------------------------------------------------------------- decision

/** Add an empty option after the one at `pos`, with the cursor in it. Null past the most a decision lists. */
export const addOptionAfter = (pos: number): Command =>
  command((state) => {
    const node = state.doc.nodeAt(pos);
    if (node?.type.name !== 'option' || state.doc.resolve(pos).parent.childCount >= DECISION_MAX_OPTIONS) return null;
    const at = pos + node.nodeSize;
    const tr = state.tr.insert(at, state.schema.nodeFromJSON(optionNode({ label: '' })));
    return done(tr.setSelection(TextSelection.create(tr.doc, at + 2))).scrollIntoView();
  });

/** Remove an option. If it was the chosen one, the choice falls to the option now in its place. */
export const removeOption = (pos: number): Command =>
  command((state) => {
    const node = state.doc.nodeAt(pos);
    const $pos = state.doc.resolve(pos);
    if (node?.type.name !== 'option' || $pos.parent.childCount <= DECISION_MIN_OPTIONS) return null;
    const index = $pos.index();
    const tr = state.tr.delete(pos, pos + node.nodeSize);
    if (node.attrs.chosen) {
      const options = tr.doc.resolve(pos).parent;
      const at = tr.doc.resolve(pos).start() + [...Array(Math.min(index, options.childCount - 1)).keys()].reduce((n, i) => n + options.child(i).nodeSize, 0);
      tr.setNodeMarkup(at, undefined, { ...tr.doc.nodeAt(at)!.attrs, chosen: true });
    }
    // The end of the label above, or of the one now in its place.
    const before = tr.doc.resolve(pos).nodeBefore;
    const label = before ? pos - before.nodeSize + 1 : pos + 1;
    tr.setSelection(TextSelection.create(tr.doc, label + 1 + tr.doc.nodeAt(label)!.content.size));
    return done(tr).scrollIntoView();
  });

export const chooseOption = (decision: number, index: number): Command =>
  command((state) => {
    const options = childAt(state.doc, decision, 'options');
    if (options === null) return null;
    const tr = state.tr;
    state.doc.nodeAt(options)!.forEach((option, offset, i) => {
      tr.setNodeMarkup(options + 1 + offset, undefined, { ...option.attrs, chosen: i === index });
    });
    return tr;
  });

// ------------------------------------------------------- details and slots

/** "Shipped", "Not shipped", or not stated. */
export const setShipped = (meta: number, shipped: boolean | undefined): Command =>
  command((state) => {
    const node = state.doc.nodeAt(meta);
    if (node?.type.name !== 'meta') return null;
    const at = childAt(state.doc, meta, 'metaStatus');
    const tr = state.tr;
    if (shipped === undefined) {
      if (at === null) return null;
      tr.delete(at, at + 1);
    } else if (at === null) tr.insert(meta + node.nodeSize - 1, state.schema.nodes.metaStatus!.create({ shipped }));
    else tr.setNodeMarkup(at, undefined, { shipped });
    return done(tr);
  });

/** The position of a top-level node of a type, or null. */
export function topLevel(doc: PMNode, type: string): number | null {
  let found: number | null = null;
  doc.forEach((child, offset) => {
    if (found === null && child.type.name === type) found = offset;
  });
  return found;
}

const inserted = (tr: Transaction, at: number) => {
  const field = firstField(tr.doc, at);
  if (field !== null) tr.setSelection(TextSelection.create(tr.doc, field));
  return done(tr).scrollIntoView();
};

/** A cover above the title, or a hero above the summary, with the cursor in its caption. */
export const insertFramePicture = (kind: 'cover' | 'hero', image: ImageData): Command =>
  command((state) => {
    if (topLevel(state.doc, kind) !== null) return null;
    const at = kind === 'cover' ? 0 : topLevel(state.doc, 'summary')!;
    const centred = { x: 50, y: 50 };
    const json = kind === 'cover' ? coverNode({ ...image, focus: centred }) : heroNode({ ...image, fit: 'fit', focus: centred });
    return inserted(state.tr.insert(at, state.schema.nodeFromJSON({ ...json, attrs: { ...json.attrs, original: null } })), at);
  });

/** A footer link to fill in: the next case study, or how to get in touch. */
export const insertFooterLink = (key: FooterLinkKey): Command =>
  command((state) => {
    const type = key === 'next' ? 'footerNext' : 'footerContact';
    const node = state.schema.nodeFromJSON(footerNode(key, undefined));
    const footer = topLevel(state.doc, 'footer');
    if (footer === null) {
      const at = state.doc.content.size;
      const tr = state.tr.insert(at, state.schema.nodes.footer!.create(null, node));
      return inserted(tr, at + 1);
    }
    if (childAt(state.doc, footer, type) !== null) return null;
    const at = key === 'next' ? footer + 1 : footer + state.doc.nodeAt(footer)!.nodeSize - 1;
    return inserted(state.tr.insert(at, node), at);
  });

/** The writer has checked a block an AI tool or an import drafted. */
export const confirmAt = (pos: number): Command => setNodeAttrs(pos, { status: NEW_BLOCK.status });
