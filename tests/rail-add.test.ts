import { describe, expect, it } from 'vitest';
import { addBlock, addSection, buildChecklist, newDocument, updateHero, type CaseStudyDoc, type SectionKind } from '../core';
import { resolveHelp } from '../editor/rail/help';
import { buildRail, warningTarget, type CardId, type RowKey } from '../editor/rail/model';
import { sample } from './helpers';

const rail = (doc: CaseStudyDoc) => buildRail(doc, buildChecklist(doc));
const help = (doc: CaseStudyDoc, card: CardId, open: RowKey | null) => resolveHelp(doc, buildChecklist(doc), rail(doc), { card, open });
const kinds = (doc: CaseStudyDoc) => doc.sections.map((s) => s.kind);

describe('adding a section at a place', () => {
  const blank = newDocument('cs_r');

  it('goes where the writer asked', () => {
    expect(kinds(addSection(blank, 'appendix', 's_x', 0))[0]).toBe('appendix');
    expect(kinds(addSection(blank, 'credits', 's_x', 2))[2]).toBe('credits');
  });

  it('keeps to the ends when asked for somewhere past them', () => {
    expect(kinds(addSection(blank, 'appendix', 's_x', 99)).at(-1)).toBe('appendix');
    expect(kinds(addSection(blank, 'appendix', 's_x', -1))[0]).toBe('appendix');
  });
});

describe('help card: the open item', () => {
  it('offers title shapes and the shortcuts', () => {
    const h = help(sample(), 'header', 'frame:title');
    expect(h.formats).toHaveLength(3);
    expect(h.shortcuts).toBe(true);
  });

  it('leaves the shortcuts out where fields are plain', () => {
    expect(help(sample(), 'header', 'frame:meta').shortcuts).toBeUndefined();
    expect(help(sample(), 'header', 'frame:hero').formats).toBeUndefined();
  });
});

describe('publish warnings lead to their row', () => {
  const targets = (doc: CaseStudyDoc) =>
    buildChecklist(doc)
      .warnings.filter((w) => w.code === 'missing-alt')
      .map((w) => warningTarget(rail(doc), w)?.row.key);

  it('opens a hero image with no alt text', () => {
    expect(targets(updateHero(sample(), { alt: '' }))).toEqual(['frame:hero']);
  });

  it('opens a prototype with no address', () => {
    const doc = addBlock(sample(), sample().sections[0]!.id, 'prototype', { id: 'b_new' });
    const warning = buildChecklist(doc).warnings.find((w) => w.code === 'integrity')!;
    expect(warningTarget(rail(doc), warning)?.row.blockId).toBe('b_new');
  });

  it('has nowhere to go for a problem that is not one row', () => {
    expect(warningTarget(rail(sample()), { code: 'integrity', message: 'x' })).toBeUndefined();
  });
});

describe('placeholders and optional sections', () => {
  const blank = newDocument('cs_p');
  const order = (doc: CaseStudyDoc) => rail(doc).cards.filter((c) => c.sectionKind).map((c) => c.sectionKind);
  const without = (doc: CaseStudyDoc, kind: SectionKind) => order(doc).filter((k) => k !== kind);

  it('stay put when an optional section is added out of its usual place', () => {
    const next = addSection(blank, 'appendix', 's_x', 2);
    expect(without(next, 'appendix')).toEqual(order(blank));
    // The new section is just above the placeholder that shared its line.
    expect(order(next).slice(2, 4)).toEqual(['appendix', 'research']);
  });

  it('come before an optional section left at the end', () => {
    const next = addSection(blank, 'appendix', 's_x');
    expect(order(next).at(-1)).toBe('appendix');
    expect(order(next).at(-2)).toBe('reflection');
  });
});
