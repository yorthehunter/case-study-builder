import { describe, expect, it } from 'vitest';
import {
  addBlock,
  addSection,
  buildChecklist,
  moveBlock,
  moveSection,
  newDocument,
  removeBlock,
  removeSection,
  setFrameText,
  setMetaText,
  setSectionHeadline,
  type CaseStudyDoc,
} from '../core';
import { INTRO, resolveHelp } from '../editor/rail/help';
import { buildRail, findRow, sectionCardId, type CardId, type RailModel, type RowKey } from '../editor/rail/model';
import { NOTHING, select, type Selection } from '../editor/rail/selection';
import { sample } from './helpers';

const rail = (doc: CaseStudyDoc) => buildRail(doc, buildChecklist(doc));
const card = (model: RailModel, id: CardId) => model.cards.find((c) => c.id === id)!;
const ids = (doc: CaseStudyDoc) => rail(doc).cards.map((c) => c.id);
const names = (doc: CaseStudyDoc, id: CardId) => card(rail(doc), id).rows.map((r) => r.name);
const row = (doc: CaseStudyDoc, key: RowKey) => findRow(rail(doc), key)!.row;
const help = (doc: CaseStudyDoc, selection: Selection) => resolveHelp(doc, buildChecklist(doc), rail(doc), selection);
/** A new document with a process section holding the given blocks, in order. */
function withBlocks(...types: ('paragraph' | 'quote' | 'break')[]) {
  let doc = newDocument('cs_r');
  const process = doc.sections.find((s) => s.kind === 'process')!.id;
  types.forEach((t, i) => (doc = addBlock(doc, process, t, { id: `b_${i + 1}` })));
  return { doc, process };
}

describe('rail model: cards', () => {
  it('runs in page order: header, summary, sections, footer', () => {
    expect(ids(newDocument('cs_r'))).toEqual([
      'header',
      'page',
      'section:overview',
      'section:role',
      'section:research',
      'section:process',
      'section:solution',
      'section:validation',
      'section:impact',
      'section:reflection',
      'footer',
    ]);
    expect(card(rail(newDocument('cs_r')), 'page').name).toBe('Summary and key metrics');
  });

  it('shows missing Required and Recommended sections as placeholders, and keeps optional ones for Add Section', () => {
    const model = rail(newDocument('cs_r'));
    expect(card(model, 'section:research')).toMatchObject({ present: false, tier: 'recommended', rows: [] });
    expect(card(model, 'section:overview').present).toBe(true);
    expect(model.cards.some((c) => c.id === 'section:appendix')).toBe(false);
    expect(model.addable.map((a) => a.kind)).toEqual(['research', 'validation', 'reflection', 'accessibility', 'tools', 'credits', 'appendix']);
    // A removed Required section does not vanish: it becomes a placeholder.
    const doc = newDocument('cs_r');
    const gone = removeSection(doc, doc.sections.find((s) => s.kind === 'impact')!.id);
    expect(card(rail(gone), 'section:impact').present).toBe(false);
  });

  it('puts each placeholder where adding it would put the section, even after moving sections', () => {
    let doc = newDocument('cs_r');
    const impact = doc.sections.find((s) => s.kind === 'impact')!.id;
    doc = moveSection(moveSection(doc, impact, 'up'), impact, 'up');
    for (const kind of ['research', 'validation', 'reflection'] as const) {
      const before = ids(doc).indexOf(sectionCardId(kind));
      const added = addSection(doc, kind);
      const present = (d: CaseStudyDoc) => ids(d).filter((id) => d.sections.some((s) => sectionCardId(s.kind) === id) || id === sectionCardId(kind));
      expect(present(added)).toEqual(present(doc));
      expect(ids(added).indexOf(sectionCardId(kind))).toBe(before);
    }
  });

  it('lets a section move only among the sections the document has', () => {
    const model = rail(newDocument('cs_r'));
    expect(card(model, 'section:overview')).toMatchObject({ canMoveUp: false, canMoveDown: true });
    expect(card(model, 'section:impact')).toMatchObject({ canMoveUp: true, canMoveDown: false });
    expect(card(model, 'section:research')).toMatchObject({ canMoveUp: false, canMoveDown: false });
    expect(card(model, 'header')).toMatchObject({ canMoveUp: false, canMoveDown: false });
  });

  it('says so when a section that still wants content has none', () => {
    const doc = addSection(newDocument('cs_r'), 'appendix');
    expect(card(rail(doc), 'section:process').emptyNote).toBe('No content yet, required');
    expect(card(rail(doc), 'section:appendix').emptyNote).toBe('No content yet');
    expect(card(rail(withBlocks('paragraph').doc), 'section:process').emptyNote).toBeUndefined();
    expect(card(rail(sample()), 'section:role').emptyNote).toBeUndefined();
  });
});

describe('rail model: rows', () => {
  it('lists the header pieces in page order, and the footer by its own name', () => {
    expect(names(sample(), 'header')).toEqual(['Cover image', 'Title', 'Subtitle', 'Metadata', 'Hero image']);
    expect(names(sample(), 'page')).toEqual(['Summary', 'Key metrics']);
    expect(names(sample(), 'footer')).toEqual(['Footer links']);
  });

  it('numbers blocks by type within their section, after the heading', () => {
    const { doc } = withBlocks('paragraph', 'quote', 'paragraph', 'break');
    expect(names(doc, 'section:process')).toEqual(['Heading', 'Paragraph 1', 'Quote 1', 'Paragraph 2', 'Break 1']);
  });

  it('names an image by its file', () => {
    const figure = sample().sections.flatMap((s) => s.blocks).find((b) => b.type === 'figure')!;
    expect(row(sample(), `block:${figure.id}`).name).toMatch(/^Image \([^/]+\.svg\)$/);
  });

  it('shows how much a frame row is needed until it is covered', () => {
    const blank = newDocument('cs_r');
    expect(row(blank, 'frame:title').status).toBe('required');
    expect(row(blank, 'frame:subtitle').status).toBe('recommended');
    expect(row(blank, 'frame:cover').status).toBe('optional');
    expect(row(blank, 'frame:meta').status).toBe('required');
    const filled = setMetaText(setMetaText(setFrameText(blank, 'title', 'Cutting no-shows by a quarter'), 'role', 'Lead'), 'product', 'App');
    expect(row(filled, 'frame:title').status).toBe('covered');
    expect(row(filled, 'frame:meta').status).toBe('covered');
    expect(row(setMetaText(filled, 'product', ''), 'frame:meta').status).toBe('required');
  });

  it('flags AI drafts and facts waiting on the author, including any metadata field', () => {
    const base = withBlocks('paragraph', 'quote').doc;
    const doc: CaseStudyDoc = {
      ...base,
      frame: {
        ...base.frame,
        provenance: { title: { origin: 'ai', status: 'draft' }, 'meta.team': { origin: 'ai', status: 'needsInput' } },
      },
      sections: base.sections.map((s) => ({
        ...s,
        blocks: s.blocks.map((b) => ({ ...b, status: b.type === 'quote' ? ('needsInput' as const) : ('draft' as const) })),
      })),
    };
    expect(row(doc, 'frame:title')).toMatchObject({ draft: true, needsInput: false });
    expect(row(doc, 'frame:meta')).toMatchObject({ draft: false, needsInput: true });
    expect(row(doc, 'block:b_1')).toMatchObject({ draft: true, needsInput: false });
    expect(row(doc, 'block:b_2')).toMatchObject({ draft: false, needsInput: true });
  });

  it('knows which rows are empty and which can move', () => {
    const { doc, process } = withBlocks('paragraph', 'break');
    expect(row(doc, `heading:${process}`).empty).toBe(true);
    expect(row(setSectionHeadline(doc, process, 'We cut a step'), `heading:${process}`).empty).toBe(false);
    expect(row(doc, 'block:b_1')).toMatchObject({ empty: true, canMoveUp: false, canMoveDown: true });
    expect(row(doc, 'block:b_2')).toMatchObject({ empty: false, canMoveUp: true, canMoveDown: false });
  });
});

describe('rail selection', () => {
  const { doc, process } = withBlocks('paragraph', 'quote');
  const at = sectionCardId('process');
  const open: Selection = { card: at, open: 'block:b_1' };
  const sync = (state: Selection, next: CaseStudyDoc) => select(state, { type: 'sync', model: rail(next) });

  it('keeps one item open at a time', () => {
    const first = select(NOTHING, { type: 'toggleRow', card: at, row: 'block:b_1' });
    expect(first).toEqual(open);
    expect(select(first, { type: 'toggleRow', card: 'header', row: 'frame:title' })).toEqual({ card: 'header', open: 'frame:title' });
    expect(select(first, { type: 'toggleRow', card: at, row: 'block:b_1' })).toEqual({ card: at, open: null });
    expect(select(first, { type: 'openRow', card: at, row: 'block:b_1' })).toBe(first);
  });

  it('selects cards, keeping the open item only within its own card', () => {
    expect(select(open, { type: 'selectCard', card: at })).toBe(open);
    expect(select(open, { type: 'selectCard', card: 'header' })).toEqual({ card: 'header', open: null });
  });

  it('closes on Escape but stays on the card, and resets for another case study', () => {
    expect(select(open, { type: 'close' })).toEqual({ card: at, open: null });
    expect(select(open, { type: 'reset' })).toEqual(NOTHING);
    expect(select(NOTHING, { type: 'close' })).toBe(NOTHING);
  });

  it('keeps the open item through edits and moves', () => {
    expect(sync(open, doc)).toBe(open);
    expect(sync(open, moveBlock(doc, 'b_1', 'down'))).toBe(open);
    expect(sync(open, moveSection(doc, process, 'up'))).toBe(open);
  });

  it('closes when the open item is removed, and stays on the card', () => {
    expect(sync(open, removeBlock(doc, 'b_1'))).toEqual({ card: at, open: null });
  });

  it('keeps a required section selected as a placeholder, and lets go of a removed optional one', () => {
    expect(sync(open, removeSection(doc, process))).toEqual({ card: at, open: null });
    const extra = addSection(doc, 'appendix');
    const picked: Selection = { card: 'section:appendix', open: null };
    expect(sync(picked, extra)).toBe(picked);
    expect(sync(picked, doc)).toEqual(NOTHING);
  });
});

describe('rail help', () => {
  const { doc, process } = withBlocks('paragraph');
  const at = sectionCardId('process');

  it('falls back to how the rail works when nothing is selected', () => {
    expect(help(doc, NOTHING)).toBe(INTRO);
  });

  it('follows the selected card when no item is open', () => {
    expect(help(doc, { card: at, open: null })).toMatchObject({ title: 'Process & decisions', tier: 'required' });
    expect(help(doc, { card: 'section:research', open: null }).title).toBe('Research & discovery');
    expect(help(doc, { card: 'footer', open: null }).title).toBe('Footer links');
    expect(help(doc, { card: 'header', open: null }).todo).toContain('Write a title: impact + scope + product.');
  });

  it('follows the open item', () => {
    expect(help(doc, { card: 'header', open: 'frame:title' })).toMatchObject({
      title: 'Title',
      tier: 'required',
      todo: ['Write a title: impact + scope + product.'],
    });
    expect(help(doc, { card: 'header', open: 'frame:meta' }).todo).toHaveLength(2);
    expect(help(doc, { card: at, open: `heading:${process}` }).advice[0]).toContain('Process & decisions');
    const block = help(doc, { card: at, open: 'block:b_1' });
    expect(block.title).toBe('Paragraph');
    expect(block.advice[0]).toMatch(/^In Process & decisions: /);
    expect(block.todo.length).toBeGreaterThan(0);
  });

  it('drops the to-do once the item is covered, and ignores an item that is gone', () => {
    expect(help(sample(), { card: 'header', open: 'frame:title' }).todo).toEqual([]);
    expect(help(doc, { card: at, open: 'block:b_9' }).title).toBe('Process & decisions');
  });
});
