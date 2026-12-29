/**
 * Document operations: the only way the editor changes a case study.
 *
 * Every function is pure. It takes a document and returns a new one, never
 * changing the input, and shares unchanged parts with it so a UI can tell what
 * moved by comparing references. Nothing here touches a browser, so all of it
 * is tested in Node, and a command-line tool or an AI tool can use it later.
 *
 * Rules the operations keep, so a document the editor produces stays valid:
 *
 * - **Nothing is dropped.** Fields an operation does not mention (`origin`,
 *   `status`, `frame.provenance`, `sourceNotes`, `lang`) come through unchanged.
 * - **Ids stay unique.** New ids are generated from the document, never reused
 *   while another item holds them.
 * - **One section per kind.** `addSection` refuses a kind the document has.
 * - **Key metrics point at metric blocks.** Removing a metric block (or the
 *   section holding it) also removes it from `frame.keyMetrics`.
 * - **A decision's choice is always one of its options.** Renaming the chosen
 *   option moves the choice with it; removing it falls back to the first option.
 *
 * A call that cannot apply (an unknown id, a second section of one kind)
 * throws `EditError`: it means the caller is wrong, not the writer. A call
 * that has nothing to do (moving the first block up) returns the same
 * document it was given.
 */
import { BLOCKS } from './blocks';
import { DECISION_MAX_OPTIONS, DECISION_MIN_OPTIONS, GALLERY_MAX_ITEMS, GALLERY_MIN_ITEMS, KEY_METRICS_SOFT_MAX } from './constants';
import { allBlocks } from './doc';
import {
  Block as BlockSchema,
  type Block,
  type BlockOf,
  type BlockType,
  type CaseStudyDoc,
  type Frame,
  type CoverData,
  type HeroData,
  type ImageData,
  type Section,
  type SectionKind,
  SCHEMA_VERSION,
} from './schema';
import { SECTIONS } from './sections';

export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}

export type Direction = 'up' | 'down';

// ----------------------------------------------------------------------- ids

/**
 * An id not used by any section or block, such as `b_7`. Counts up from the
 * highest number already in use, so deleting the last block and adding another
 * does not hand a stale reference the same id by accident.
 */
export function nextId(doc: CaseStudyDoc, prefix: 'b' | 's'): string {
  const used = new Set<string>([...doc.sections.map((s) => s.id), ...allBlocks(doc).map((x) => x.block.id)]);
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let n = 0;
  for (const id of used) {
    const m = pattern.exec(id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  let id = `${prefix}_${n + 1}`;
  while (used.has(id)) id = `${prefix}_${++n + 1}`;
  return id;
}

// ------------------------------------------------------------------ new items

const emptyImage = (): ImageData => ({ src: '', alt: '', width: 1, height: 1, caption: '' });

/**
 * A new, empty block of the given type. Created by the writer, so origin is
 * `human` and status `confirmed`: "draft" means written but not yet verified by
 * the author, which would flag every block they type as unconfirmed.
 *
 * Image blocks (figure, compare, gallery) have an empty `src` here, which the
 * schema rejects: an image block cannot exist before its image. `addBlock`
 * enforces that, so the editor picks the image first and adds the block after.
 */
export function newBlock(type: BlockType, id: string): Block {
  const base = { id, origin: 'human', status: 'confirmed' } as const;
  switch (type) {
    case 'paragraph':
      return { ...base, type, text: '' };
    case 'list':
      return { ...base, type, style: 'bullet', items: [''] };
    case 'figure':
      return { ...base, type, ...emptyImage() };
    case 'compare':
      return { ...base, type, before: emptyImage(), after: emptyImage(), beforeLabel: 'Before', afterLabel: 'After' };
    case 'gallery':
      return { ...base, type, items: [emptyImage(), emptyImage(), emptyImage()] };
    case 'quote':
      return { ...base, type, text: '', speaker: '' };
    case 'decision':
      return {
        ...base,
        type,
        question: '',
        options: [{ label: '' }, { label: '' }],
        choice: '',
        reason: '',
      };
    case 'metric':
      return { ...base, type, value: '', label: '' };
    case 'prototype':
      return { ...base, type, url: '', title: '' };
    case 'break':
      return { ...base, type };
  }
}

/**
 * A new document: the five Required sections, in reading order, with no
 * content. The prompts that tell the writer what each section needs are
 * placeholder text in the editor, not content here, so nothing the reader
 * would see (or the checklist would count) exists until the writer writes it.
 */
export function newDocument(id: string): CaseStudyDoc {
  const required = (Object.values(SECTIONS) as (typeof SECTIONS)[SectionKind][])
    .filter((def) => def.tier === 'required')
    .sort((a, b) => a.order - b.order);
  return {
    schema: SCHEMA_VERSION,
    id,
    lang: 'en',
    frame: { title: '', meta: {}, keyMetrics: [] },
    sections: required.map((def, i): Section => ({ id: `s_${i + 1}`, kind: def.kind, blocks: [] })),
  };
}

// ------------------------------------------------------------------ internals

function sectionIndex(doc: CaseStudyDoc, sectionId: string): number {
  const i = doc.sections.findIndex((s) => s.id === sectionId);
  if (i < 0) throw new EditError(`No section with id "${sectionId}".`);
  return i;
}

function locate(doc: CaseStudyDoc, blockId: string): { si: number; bi: number } {
  for (let si = 0; si < doc.sections.length; si++) {
    const bi = doc.sections[si]!.blocks.findIndex((b) => b.id === blockId);
    if (bi >= 0) return { si, bi };
  }
  throw new EditError(`No block with id "${blockId}".`);
}

function replaceAt<T>(list: readonly T[], index: number, item: T): T[] {
  const copy = list.slice();
  copy[index] = item;
  return copy;
}

function withSection(doc: CaseStudyDoc, si: number, section: Section): CaseStudyDoc {
  return { ...doc, sections: replaceAt(doc.sections, si, section) };
}

/** Move one item by one place. Returns the same array when it is already at the edge. */
function moved<T>(list: readonly T[], index: number, dir: Direction): readonly T[] {
  const to = dir === 'up' ? index - 1 : index + 1;
  if (to < 0 || to >= list.length) return list;
  const copy = list.slice();
  const [item] = copy.splice(index, 1);
  copy.splice(to, 0, item!);
  return copy;
}

function metricIds(blocks: readonly Block[]): string[] {
  return blocks.filter((b) => b.type === 'metric').map((b) => b.id);
}

function withoutKeyMetrics(doc: CaseStudyDoc, removed: string[]): CaseStudyDoc {
  if (!doc.frame.keyMetrics.some((id) => removed.includes(id))) return doc;
  return { ...doc, frame: { ...doc.frame, keyMetrics: doc.frame.keyMetrics.filter((id) => !removed.includes(id)) } };
}

// ------------------------------------------------------------------- sections

/**
 * Add a section of a kind the document does not have yet. It goes at `at` when
 * the writer chose a place, else where the reader expects it (before the first
 * section that normally comes later). Either way it can be moved from there.
 */
export function addSection(doc: CaseStudyDoc, kind: SectionKind, id: string = nextId(doc, 's'), at?: number): CaseStudyDoc {
  if (doc.sections.some((s) => s.kind === kind)) {
    throw new EditError(`The document already has a "${kind}" section.`);
  }
  if (doc.sections.some((s) => s.id === id) || allBlocks(doc).some((x) => x.block.id === id)) {
    throw new EditError(`Id "${id}" is already in use.`);
  }
  const order = SECTIONS[kind].order;
  let usual = doc.sections.findIndex((s) => SECTIONS[s.kind].order > order);
  if (usual < 0) usual = doc.sections.length;
  const sections = doc.sections.slice();
  sections.splice(at === undefined ? usual : Math.max(0, Math.min(at, sections.length)), 0, { id, kind, blocks: [] });
  return { ...doc, sections };
}

export function removeSection(doc: CaseStudyDoc, sectionId: string): CaseStudyDoc {
  const si = sectionIndex(doc, sectionId);
  const gone = metricIds(doc.sections[si]!.blocks);
  const next = { ...doc, sections: doc.sections.filter((_, i) => i !== si) };
  return withoutKeyMetrics(next, gone);
}

export function moveSection(doc: CaseStudyDoc, sectionId: string, dir: Direction): CaseStudyDoc {
  const si = sectionIndex(doc, sectionId);
  const sections = moved(doc.sections, si, dir);
  return sections === doc.sections ? doc : { ...doc, sections: sections as Section[] };
}

/** Set or clear a section's headline. Empty clears it, so the label is used instead. */
export function setSectionHeadline(doc: CaseStudyDoc, sectionId: string, headline: string): CaseStudyDoc {
  const si = sectionIndex(doc, sectionId);
  const section = doc.sections[si]!;
  if ((section.headline ?? '') === headline) return doc;
  const { headline: _old, ...rest } = section;
  return withSection(doc, si, headline === '' ? rest : { ...rest, headline });
}

// --------------------------------------------------------------------- blocks

export interface AddBlockOptions {
  /** Position in the section. Defaults to the end; out-of-range values are clamped. */
  index?: number;
  /** Defaults to a fresh id. */
  id?: string;
  /**
   * Fields to start the block with. Required for figure, compare and gallery,
   * whose images must exist before the block does.
   */
  with?: BlockPatch;
}

/**
 * Add a block to a section. Throws if the result would not pass the schema,
 * which today means an image block added without its image(s): the editor
 * never holds a document the schema rejects, so it cannot be exported broken.
 */
export function addBlock(doc: CaseStudyDoc, sectionId: string, type: BlockType, options: AddBlockOptions = {}): CaseStudyDoc {
  if (!(type in BLOCKS)) throw new EditError(`Unknown block type "${type}".`);
  const id = options.id ?? nextId(doc, 'b');
  if (doc.sections.some((s) => s.id === id) || allBlocks(doc).some((x) => x.block.id === id)) {
    throw new EditError(`Id "${id}" is already in use.`);
  }
  const si = sectionIndex(doc, sectionId);
  const section = doc.sections[si]!;
  const { id: _id, type: _type, ...start } = (options.with ?? {}) as Record<string, unknown>;
  const block = { ...newBlock(type, id), ...start } as Block;
  const valid = BlockSchema.safeParse(block);
  if (!valid.success) {
    throw new EditError(`A ${type} block needs more before it can be added: ${valid.error.issues[0]?.path.join('.')} ${valid.error.issues[0]?.message}`);
  }
  const index = options.index;
  const at = index === undefined ? section.blocks.length : Math.max(0, Math.min(index, section.blocks.length));
  const blocks = section.blocks.slice();
  blocks.splice(at, 0, block);
  return withSection(doc, si, { ...section, blocks });
}

export function removeBlock(doc: CaseStudyDoc, blockId: string): CaseStudyDoc {
  const { si, bi } = locate(doc, blockId);
  const section = doc.sections[si]!;
  const removed = section.blocks[bi]!;
  const next = withSection(doc, si, { ...section, blocks: section.blocks.filter((_, i) => i !== bi) });
  return removed.type === 'metric' ? withoutKeyMetrics(next, [removed.id]) : next;
}

/** Move a block one place within its section. */
export function moveBlock(doc: CaseStudyDoc, blockId: string, dir: Direction): CaseStudyDoc {
  const { si, bi } = locate(doc, blockId);
  const section = doc.sections[si]!;
  const blocks = moved(section.blocks, bi, dir);
  return blocks === section.blocks ? doc : withSection(doc, si, { ...section, blocks: blocks as Block[] });
}

/** Move a block to another section (at the end), for when it was added in the wrong place. */
export function moveBlockToSection(doc: CaseStudyDoc, blockId: string, sectionId: string): CaseStudyDoc {
  const from = locate(doc, blockId);
  const to = sectionIndex(doc, sectionId);
  if (from.si === to) return doc;
  const block = doc.sections[from.si]!.blocks[from.bi]!;
  const sections = doc.sections.map((s, i) => {
    if (i === from.si) return { ...s, blocks: s.blocks.filter((b) => b.id !== blockId) };
    if (i === to) return { ...s, blocks: [...s.blocks, block] };
    return s;
  });
  return { ...doc, sections };
}

/** What may change on a block: everything but its identity. */
export type BlockPatch<T extends BlockType = BlockType> = T extends T
  ? Partial<Omit<BlockOf<T>, 'id' | 'type'>>
  : never;

/**
 * Change fields of a block. The type and id never change.
 *
 * Provenance follows what a person would expect:
 * - Editing a block an AI wrote keeps `origin: ai` and its `draft` status, until
 *   the writer confirms it (`confirmBlock`).
 * - Filling in a block waiting on the writer (`needsInput`) makes it theirs:
 *   `origin: human`, `status: confirmed`.
 * - A patch that sets `origin` or `status` itself is applied as given.
 */
export function updateBlock<T extends BlockType>(doc: CaseStudyDoc, blockId: string, patch: BlockPatch<T>): CaseStudyDoc {
  const { si, bi } = locate(doc, blockId);
  const section = doc.sections[si]!;
  const prev = section.blocks[bi]!;
  // The type and id are the block's identity; ignore them if a caller passes them anyway.
  const { id: _id, type: _type, ...change } = patch as Record<string, unknown>;
  const keys = Object.keys(change);
  if (keys.length === 0 || keys.every((k) => Object.is((prev as Record<string, unknown>)[k], change[k]))) return doc;

  let next = { ...prev, ...change } as Block;
  if (!('origin' in change) && !('status' in change) && prev.status === 'needsInput') {
    next = { ...next, origin: 'human', status: 'confirmed' };
  }
  if (prev.type === 'decision' && next.type === 'decision') next = keepChoiceOnAnOption(prev, next, 'choice' in change);
  return withSection(doc, si, { ...section, blocks: replaceAt(section.blocks, bi, next) });
}

/**
 * Split a paragraph in two at the cursor: the block keeps `before` and a new
 * paragraph right after it gets `after`. The new block inherits who wrote the
 * text and whether it is confirmed, since it is the same words.
 */
export function splitParagraph(doc: CaseStudyDoc, blockId: string, before: string, after: string, newId: string = nextId(doc, 'b')): CaseStudyDoc {
  const { si, bi } = locate(doc, blockId);
  if (doc.sections[si]!.blocks[bi]!.type !== 'paragraph') throw new EditError('Only a paragraph can be split.');
  const edited = updateBlock<'paragraph'>(doc, blockId, { text: before });
  const kept = edited.sections[si]!.blocks[bi]!;
  return addBlock(edited, edited.sections[si]!.id, 'paragraph', {
    id: newId,
    index: bi + 1,
    with: { text: after, origin: kept.origin, status: kept.status },
  });
}

/**
 * Whether a block holds nothing the writer has written yet, so removing it
 * loses nothing. Image blocks always hold an image, so they are never empty.
 */
export function blockIsEmpty(block: Block): boolean {
  const blank = (s: string | undefined) => (s ?? '').trim() === '';
  switch (block.type) {
    case 'paragraph':
      return blank(block.text);
    case 'list':
      return block.items.every(blank);
    case 'quote':
      return blank(block.text) && blank(block.speaker);
    case 'decision':
      return (
        blank(block.question) &&
        blank(block.reason) &&
        blank(block.tradeoff) &&
        block.options.every((o) => blank(o.label) && blank(o.note))
      );
    case 'metric':
      return blank(block.value) && blank(block.label) && blank(block.baseline) && blank(block.period);
    case 'prototype':
      return blank(block.url) && blank(block.title) && blank(block.note);
    case 'break':
      return true;
    default:
      return false;
  }
}

function listItems(doc: CaseStudyDoc, blockId: string): readonly string[] {
  const { si, bi } = locate(doc, blockId);
  const block = doc.sections[si]!.blocks[bi]!;
  if (block.type !== 'list') throw new EditError(`Block "${blockId}" is not a list.`);
  return block.items;
}

/** Change the text of one list item. */
export function setListItem(doc: CaseStudyDoc, blockId: string, index: number, text: string): CaseStudyDoc {
  const items = listItems(doc, blockId);
  if (index < 0 || index >= items.length) throw new EditError(`List "${blockId}" has no item ${index}.`);
  if (items[index] === text) return doc;
  return updateBlock<'list'>(doc, blockId, { items: replaceAt(items, index, text) });
}

/** Add an empty item so it sits at `index` (the end if past it). */
export function insertListItem(doc: CaseStudyDoc, blockId: string, index: number): CaseStudyDoc {
  const items = listItems(doc, blockId).slice();
  items.splice(Math.max(0, Math.min(index, items.length)), 0, '');
  return updateBlock<'list'>(doc, blockId, { items });
}

/** Remove a list item. A list keeps at least one item, as the schema requires. */
export function removeListItem(doc: CaseStudyDoc, blockId: string, index: number): CaseStudyDoc {
  const items = listItems(doc, blockId);
  if (items.length <= 1) throw new EditError('A list needs at least one item. Remove the block instead.');
  if (index < 0 || index >= items.length) throw new EditError(`List "${blockId}" has no item ${index}.`);
  return updateBlock<'list'>(doc, blockId, { items: items.filter((_, i) => i !== index) });
}

/** The writer has checked this block: it is no longer a draft or waiting for input. */
export function confirmBlock(doc: CaseStudyDoc, blockId: string): CaseStudyDoc {
  const { si, bi } = locate(doc, blockId);
  const section = doc.sections[si]!;
  const prev = section.blocks[bi]!;
  if (prev.status === 'confirmed') return doc;
  return withSection(doc, si, { ...section, blocks: replaceAt(section.blocks, bi, { ...prev, status: 'confirmed' }) });
}

/**
 * After a decision changed, make sure `choice` still names an option.
 *
 * When options were only edited (the same number as before), the choice follows
 * its option by position: renaming the chosen one renames the choice, and
 * typing into another option never steals it, even when two options still have
 * the same (empty) label. A choice the caller sets itself is taken as given,
 * as long as it names an option. When the number changed, the choice stays if it still
 * names an option, and otherwise falls to the option now in its place, or the
 * first one.
 */
function keepChoiceOnAnOption(prev: BlockOf<'decision'>, next: BlockOf<'decision'>, choiceGiven: boolean): BlockOf<'decision'> {
  const was = prev.options.findIndex((o) => o.label === prev.choice);
  if (!choiceGiven && was >= 0 && prev.options.length === next.options.length) {
    return { ...next, choice: next.options[was]!.label };
  }
  if (next.options.some((o) => o.label === next.choice)) return next;
  const renamed = was >= 0 ? next.options[was] : undefined;
  return { ...next, choice: (renamed ?? next.options[0])?.label ?? '' };
}

/** Choose an option of a decision by position. Positions, not labels, so two options still being typed cannot be confused. */
export function setDecisionChoice(doc: CaseStudyDoc, blockId: string, optionIndex: number): CaseStudyDoc {
  const { si, bi } = locate(doc, blockId);
  const block = doc.sections[si]!.blocks[bi]!;
  if (block.type !== 'decision') throw new EditError(`Block "${blockId}" is not a decision.`);
  const option = block.options[optionIndex];
  if (!option) throw new EditError(`Decision "${blockId}" has no option ${optionIndex}.`);
  return updateBlock<'decision'>(doc, blockId, { choice: option.label });
}

// ------------------------------------------------------------ decision options

type DecisionOption = BlockOf<'decision'>['options'][number];

function decisionOptions(doc: CaseStudyDoc, blockId: string): readonly DecisionOption[] {
  const { si, bi } = locate(doc, blockId);
  const block = doc.sections[si]!.blocks[bi]!;
  if (block.type !== 'decision') throw new EditError(`Block "${blockId}" is not a decision.`);
  return block.options;
}

/**
 * Change an option's label or note. The choice follows its option when that
 * option is renamed (see `keepChoiceOnAnOption`), so renaming never breaks it.
 */
export function setDecisionOption(doc: CaseStudyDoc, blockId: string, index: number, patch: Partial<DecisionOption>): CaseStudyDoc {
  const options = decisionOptions(doc, blockId);
  const prev = options[index];
  if (!prev) throw new EditError(`Decision "${blockId}" has no option ${index}.`);
  if ((Object.keys(patch) as (keyof DecisionOption)[]).every((k) => Object.is(prev[k], patch[k]))) return doc;
  return updateBlock<'decision'>(doc, blockId, { options: replaceAt(options, index, { ...prev, ...patch }) });
}

/** Add an empty option at the end. A decision lists at most 5 real options. */
export function addDecisionOption(doc: CaseStudyDoc, blockId: string): CaseStudyDoc {
  const options = decisionOptions(doc, blockId);
  if (options.length >= DECISION_MAX_OPTIONS) {
    throw new EditError(`A decision lists at most ${DECISION_MAX_OPTIONS} options. Keep the real alternatives.`);
  }
  return updateBlock<'decision'>(doc, blockId, { options: [...options, { label: '' }] });
}

/**
 * Remove an option. A decision keeps at least 2, since one option is not a
 * choice. If the chosen option goes, the choice moves to the option now in its place.
 */
export function removeDecisionOption(doc: CaseStudyDoc, blockId: string, index: number): CaseStudyDoc {
  const options = decisionOptions(doc, blockId);
  if (index < 0 || index >= options.length) throw new EditError(`Decision "${blockId}" has no option ${index}.`);
  if (options.length <= DECISION_MIN_OPTIONS) {
    throw new EditError(`A decision needs at least ${DECISION_MIN_OPTIONS} options: one option is not a choice.`);
  }
  return updateBlock<'decision'>(doc, blockId, { options: options.filter((_, i) => i !== index) });
}

/** Which option is chosen, by position: the first whose label is the choice. 0 when none match. */
export function chosenIndex(block: BlockOf<'decision'>): number {
  return Math.max(0, block.options.findIndex((o) => o.label === block.choice));
}

// --------------------------------------------------------------------- images

/** Which picture of an image block: the figure's own, either side of a comparison, or one gallery item. */
export type ImageSlot = { kind: 'figure' } | { kind: 'before' } | { kind: 'after' } | { kind: 'gallery'; index: number };

/**
 * Change fields of one picture of an image block. Replacing a picture is a
 * patch of `src`, `width` and `height`: the alt text and caption the writer
 * wrote stay, because they usually still describe the screen.
 */
export function patchImage(doc: CaseStudyDoc, blockId: string, slot: ImageSlot, patch: Partial<ImageData>): CaseStudyDoc {
  const { si, bi } = locate(doc, blockId);
  const block = doc.sections[si]!.blocks[bi]!;
  const same = (img: ImageData) => (Object.keys(patch) as (keyof ImageData)[]).every((k) => Object.is(img[k], patch[k]));
  const wrong = () => new EditError(`Block "${blockId}" has no ${slot.kind} image.`);

  if (slot.kind === 'figure') {
    if (block.type !== 'figure') throw wrong();
    return same(block) ? doc : updateBlock<'figure'>(doc, blockId, patch);
  }
  if (slot.kind === 'before' || slot.kind === 'after') {
    if (block.type !== 'compare') throw wrong();
    const prev = block[slot.kind];
    return same(prev) ? doc : updateBlock<'compare'>(doc, blockId, { [slot.kind]: { ...prev, ...patch } });
  }
  if (block.type !== 'gallery') throw wrong();
  const prev = block.items[slot.index];
  if (!prev) throw wrong();
  return same(prev) ? doc : updateBlock<'gallery'>(doc, blockId, { items: replaceAt(block.items, slot.index, { ...prev, ...patch }) });
}

function galleryItems(doc: CaseStudyDoc, blockId: string): readonly ImageData[] {
  const { si, bi } = locate(doc, blockId);
  const block = doc.sections[si]!.blocks[bi]!;
  if (block.type !== 'gallery') throw new EditError(`Block "${blockId}" is not a gallery.`);
  return block.items;
}

/** Add images to the end of a gallery. A gallery holds at most 8. */
export function addGalleryImages(doc: CaseStudyDoc, blockId: string, images: readonly ImageData[]): CaseStudyDoc {
  const items = galleryItems(doc, blockId);
  if (images.length === 0) return doc;
  if (items.length + images.length > GALLERY_MAX_ITEMS) {
    throw new EditError(`A gallery holds at most ${GALLERY_MAX_ITEMS} images; this one has ${items.length}.`);
  }
  return updateBlock<'gallery'>(doc, blockId, { items: [...items, ...images] });
}

/** Remove one image of a gallery. A gallery keeps at least 3, as the schema requires. */
export function removeGalleryImage(doc: CaseStudyDoc, blockId: string, index: number): CaseStudyDoc {
  const items = galleryItems(doc, blockId);
  if (index < 0 || index >= items.length) throw new EditError(`Gallery "${blockId}" has no image ${index}.`);
  if (items.length <= GALLERY_MIN_ITEMS) {
    throw new EditError(`A gallery needs at least ${GALLERY_MIN_ITEMS} images. Remove the block, or add a figure instead.`);
  }
  return updateBlock<'gallery'>(doc, blockId, { items: items.filter((_, i) => i !== index) });
}

/** Move one gallery image a place earlier or later in the reading order. */
export function moveGalleryImage(doc: CaseStudyDoc, blockId: string, index: number, dir: Direction): CaseStudyDoc {
  const items = galleryItems(doc, blockId);
  if (index < 0 || index >= items.length) throw new EditError(`Gallery "${blockId}" has no image ${index}.`);
  const next = moved(items, index, dir);
  return next === items ? doc : updateBlock<'gallery'>(doc, blockId, { items: next as ImageData[] });
}

// ---------------------------------------------------------------------- frame

export type FrameTextField = 'title' | 'subtitle' | 'summary';
export type MetaTextField = 'role' | 'product' | 'team' | 'timeline' | 'platform' | 'tools';

function withFrame(doc: CaseStudyDoc, frame: Frame): CaseStudyDoc {
  return frame === doc.frame ? doc : { ...doc, frame };
}

/**
 * A frame field the writer has now supplied is no longer waiting on them:
 * drop its `needsInput` marker. A `draft` marker stays until they confirm it.
 */
function suppliedFrameField(frame: Frame, key: string, value: unknown): Frame {
  const entry = frame.provenance?.[key];
  const filled = typeof value === 'string' ? value.trim() !== '' : value !== undefined;
  if (!entry || entry.status !== 'needsInput' || !filled) return frame;
  const { [key]: _gone, ...rest } = frame.provenance!;
  const { provenance: _all, ...others } = frame;
  return Object.keys(rest).length ? { ...others, provenance: rest } : others;
}

/** Title, subtitle or summary. An empty subtitle or summary is removed rather than stored as "". */
export function setFrameText(doc: CaseStudyDoc, field: FrameTextField, value: string): CaseStudyDoc {
  if ((doc.frame[field] ?? '') === value) return doc;
  const frame = { ...doc.frame } as Record<string, unknown>;
  if (field === 'title' || value !== '') frame[field] = value;
  else delete frame[field];
  return withFrame(doc, suppliedFrameField(frame as Frame, field, value));
}

/** A metadata text field. Empty removes it. */
export function setMetaText(doc: CaseStudyDoc, field: MetaTextField, value: string): CaseStudyDoc {
  if ((doc.frame.meta[field] ?? '') === value) return doc;
  const { [field]: _old, ...meta } = doc.frame.meta;
  const frame: Frame = { ...doc.frame, meta: value === '' ? meta : { ...meta, [field]: value } };
  return withFrame(doc, suppliedFrameField(frame, `meta.${field}`, value));
}

/** Whether the work shipped. `undefined` means "not stated" and shows nothing. */
export function setMetaShipped(doc: CaseStudyDoc, shipped: boolean | undefined): CaseStudyDoc {
  if (doc.frame.meta.shipped === shipped) return doc;
  const { shipped: _old, ...meta } = doc.frame.meta;
  return withFrame(doc, { ...doc.frame, meta: shipped === undefined ? meta : { ...meta, shipped } });
}

export function setCover(doc: CaseStudyDoc, cover: CoverData | undefined): CaseStudyDoc {
  if (doc.frame.cover === cover) return doc;
  const { cover: _old, ...rest } = doc.frame;
  return withFrame(doc, suppliedFrameField(cover ? { ...rest, cover } : rest, 'cover', cover));
}

export function updateCover(doc: CaseStudyDoc, patch: Partial<CoverData>): CaseStudyDoc {
  const cover = doc.frame.cover;
  if (!cover) throw new EditError('The document has no cover image to change.');
  return setCover(doc, { ...cover, ...patch });
}

export function setHero(doc: CaseStudyDoc, hero: HeroData | undefined): CaseStudyDoc {
  if (doc.frame.hero === hero) return doc;
  const { hero: _old, ...rest } = doc.frame;
  return withFrame(doc, suppliedFrameField(hero ? { ...rest, hero } : rest, 'hero', hero));
}

export function updateHero(doc: CaseStudyDoc, patch: Partial<HeroData>): CaseStudyDoc {
  const hero = doc.frame.hero;
  if (!hero) throw new EditError('The document has no hero image to change.');
  return setHero(doc, { ...hero, ...patch });
}

/**
 * Pick the metric blocks to feature at the top, in order. Ids that are not
 * metric blocks in the document, and repeats, are ignored; at most three are kept.
 */
export function setKeyMetrics(doc: CaseStudyDoc, ids: readonly string[]): CaseStudyDoc {
  const available = new Set(allBlocks(doc).filter((x) => x.block.type === 'metric').map((x) => x.block.id));
  const kept = [...new Set(ids)].filter((id) => available.has(id)).slice(0, KEY_METRICS_SOFT_MAX);
  const same = kept.length === doc.frame.keyMetrics.length && kept.every((id, i) => id === doc.frame.keyMetrics[i]);
  return same ? doc : withFrame(doc, { ...doc.frame, keyMetrics: kept });
}

export type FooterLinkKey = 'next' | 'contact';

/**
 * Set the footer's next-case-study or contact link. `undefined`, or a link with
 * no text and no address, removes it; the footer goes when both are gone.
 */
export function setFooterLink(
  doc: CaseStudyDoc,
  key: FooterLinkKey,
  link: { title: string; url: string } | { label: string; url: string } | undefined,
): CaseStudyDoc {
  const text = link ? ('title' in link ? link.title : link.label) : '';
  const empty = !link || (text.trim() === '' && link.url.trim() === '');
  const current = doc.frame.footer?.[key];
  if (empty ? current === undefined : JSON.stringify(current) === JSON.stringify(link)) return doc;
  const { [key]: _old, ...others } = doc.frame.footer ?? {};
  const footer = empty ? others : { ...others, [key]: link };
  const { footer: _footer, ...rest } = doc.frame;
  return withFrame(doc, Object.keys(footer).length ? ({ ...rest, footer } as Frame) : rest);
}

/** The writer has checked a frame field the AI drafted (`title`, `meta.role`, …). */
export function confirmFrameField(doc: CaseStudyDoc, key: string): CaseStudyDoc {
  const entry = doc.frame.provenance?.[key];
  if (!entry || entry.status === 'confirmed') return doc;
  return withFrame(doc, { ...doc.frame, provenance: { ...doc.frame.provenance, [key]: { ...entry, status: 'confirmed' } } });
}
