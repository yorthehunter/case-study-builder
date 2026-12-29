import { describe, expect, it } from 'vitest';
import { addBlock, addSection, buildChecklist, newDocument, updateBlock, type CaseStudyDoc } from '../core';
import { panelId, rowForAnchor } from '../editor/rail/anchors';
import { buildRail, findRow, removeAsksFirst, rowActions, type RowKey } from '../editor/rail/model';
import { sample } from './helpers';

const rail = (doc: CaseStudyDoc) => buildRail(doc, buildChecklist(doc));
const row = (doc: CaseStudyDoc, key: RowKey) => findRow(rail(doc), key)!.row;

function doc() {
  let d = addSection(newDocument('cs_r'), 'appendix', 's_x');
  d = addBlock(d, 's_x', 'paragraph', { id: 'b_1' });
  d = addBlock(d, 's_x', 'decision', { id: 'b_1-2' });
  return d;
}

describe('rail: opening the row a jump points into', () => {
  const model = rail(doc());

  it('opens a new block, and the block whose field is named', () => {
    expect(rowForAnchor(model, 'block-b_1')).toEqual({ card: 'section:appendix', row: 'block:b_1' });
    expect(rowForAnchor(model, 'b-b_1-text')).toEqual({ card: 'section:appendix', row: 'block:b_1' });
  });

  it('takes the longest block id when one begins another', () => {
    expect(rowForAnchor(model, 'b-b_1-2-question')?.row).toBe('block:b_1-2');
  });

  it('opens the heading of a section just added, and a new image piece', () => {
    expect(rowForAnchor(model, 'section-appendix')?.row).toBe('heading:s_x');
    expect(rowForAnchor(model, 'hero-alt')).toEqual({ card: 'header', row: 'frame:hero' });
    expect(rowForAnchor(model, 'cover-alt')).toEqual({ card: 'header', row: 'frame:cover' });
  });

  it('leaves everything closed for places that are not in a row', () => {
    expect(rowForAnchor(model, 'add-s_x')).toBeUndefined();
    expect(rowForAnchor(model, 'row-frame:hero')).toBeUndefined();
    expect(rowForAnchor(model, 'b-b_9-text')).toBeUndefined();
  });

  it('gives every row an editor id that leads back to it', () => {
    for (const card of rail(sample()).cards) {
      for (const r of card.rows) expect(rowForAnchor(rail(sample()), panelId(card, r)), r.key).toEqual({ card: card.id, row: r.key });
    }
  });
});

describe('rail: what the … menu offers', () => {
  it('moves and removes blocks, and asks first only when something was typed', () => {
    let d = doc();
    expect(rowActions(d, row(d, 'block:b_1'))).toEqual(['up', 'down', 'remove']);
    expect(removeAsksFirst(d, row(d, 'block:b_1'))).toBe(false);
    d = updateBlock<'paragraph'>(d, 'b_1', { text: 'Something.' });
    expect(removeAsksFirst(d, row(d, 'block:b_1'))).toBe(true);
  });

  it('removes only the image pieces that are there, and offers nothing on a heading or title', () => {
    const empty = newDocument('cs_r');
    expect(rowActions(empty, row(empty, 'frame:hero'))).toEqual([]);
    const full = sample();
    expect(rowActions(full, row(full, 'frame:hero'))).toEqual(['remove']);
    expect(rowActions(full, row(full, 'frame:cover'))).toEqual(['remove']);
    expect(removeAsksFirst(full, row(full, 'frame:hero'))).toBe(true);
    expect(rowActions(full, row(full, 'frame:title'))).toEqual([]);
    expect(rowActions(doc(), row(doc(), 'heading:s_x'))).toEqual([]);
  });

  it('offers to confirm a draft', () => {
    const d = doc();
    expect(rowActions(d, { ...row(d, 'block:b_1'), draft: true })).toContain('confirm');
    const full = sample();
    expect(rowActions(full, { ...row(full, 'frame:title'), draft: true })).toEqual(['confirm']);
  });
});
