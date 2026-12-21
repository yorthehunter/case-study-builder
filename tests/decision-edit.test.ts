import { describe, expect, it } from 'vitest';
import {
  EditError,
  addBlock,
  addDecisionOption,
  chosenIndex,
  integrityIssues,
  newDocument,
  parseCaseStudy,
  removeBlock,
  removeDecisionOption,
  setDecisionChoice,
  setDecisionOption,
  setKeyMetrics,
  updateBlock,
  type BlockOf,
  type CaseStudyDoc,
} from '../core';

const decision = (doc: CaseStudyDoc): BlockOf<'decision'> => {
  const b = doc.sections.flatMap((s) => s.blocks).find((x) => x.id === 'b_d');
  if (b?.type !== 'decision') throw new Error('no decision');
  return b;
};
const fresh = () => addBlock(newDocument('cs_d'), 's_3', 'decision', { id: 'b_d' });
const withOptions = (labels: string[], choice?: string) =>
  updateBlock<'decision'>(fresh(), 'b_d', { options: labels.map((label) => ({ label })), choice: choice ?? labels[0]! });

describe('a new decision', () => {
  it('starts with two empty options, the first one chosen, and passes the document checks', () => {
    const d = decision(fresh());
    expect(d.options).toHaveLength(2);
    expect(chosenIndex(d)).toBe(0);
    expect(integrityIssues(fresh())).toEqual([]);
    expect(parseCaseStudy(fresh()).ok).toBe(true);
  });
});

describe('typing the options', () => {
  it('moves the choice along when the chosen option is typed into', () => {
    let doc = fresh();
    doc = setDecisionOption(doc, 'b_d', 0, { label: 'A button in every reminder' });
    expect(decision(doc).choice).toBe('A button in every reminder');
    doc = setDecisionOption(doc, 'b_d', 1, { label: 'A link in the footer' });
    expect(decision(doc).choice).toBe('A button in every reminder');
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('can choose another option once it has a name, and keep the choice through renames', () => {
    let doc = withOptions(['A', 'B']);
    doc = setDecisionChoice(doc, 'b_d', 1);
    expect(chosenIndex(decision(doc))).toBe(1);
    doc = setDecisionOption(doc, 'b_d', 1, { label: 'Bee' });
    expect(decision(doc).choice).toBe('Bee');
    expect(chosenIndex(decision(doc))).toBe(1);
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('keeps a note, and changes nothing when nothing changed', () => {
    const doc = withOptions(['A', 'B']);
    const noted = setDecisionOption(doc, 'b_d', 0, { note: 'cheap' });
    expect(decision(noted).options[0]).toEqual({ label: 'A', note: 'cheap' });
    expect(setDecisionOption(noted, 'b_d', 0, { note: 'cheap' })).toBe(noted);
  });

  it('refuses an option that is not there, and a block that is not a decision', () => {
    const doc = fresh();
    expect(() => setDecisionOption(doc, 'b_d', 5, { label: 'x' })).toThrow(EditError);
    const p = addBlock(doc, 's_3', 'paragraph', { id: 'b_p' });
    expect(() => addDecisionOption(p, 'b_p')).toThrow(/not a decision/);
  });
});

describe('adding and removing options', () => {
  it('adds up to five, then says so', () => {
    let doc = fresh();
    for (let i = 0; i < 3; i++) doc = addDecisionOption(doc, 'b_d');
    expect(decision(doc).options).toHaveLength(5);
    expect(() => addDecisionOption(doc, 'b_d')).toThrow(/at most 5/);
    expect(parseCaseStudy(doc).ok).toBe(true);
  });

  it('removes down to two, and no further', () => {
    let doc = withOptions(['A', 'B', 'C']);
    doc = removeDecisionOption(doc, 'b_d', 2);
    expect(decision(doc).options.map((o) => o.label)).toEqual(['A', 'B']);
    expect(() => removeDecisionOption(doc, 'b_d', 0)).toThrow(/at least 2/);
  });

  it('moves the choice to the option now in its place when the chosen one is removed', () => {
    let doc = withOptions(['A', 'B', 'C'], 'B');
    doc = removeDecisionOption(doc, 'b_d', 1);
    expect(decision(doc).choice).toBe('C');
    expect(integrityIssues(doc)).toEqual([]);
    // Removing the last one, when it is chosen, falls back to the first.
    let last = withOptions(['A', 'B', 'C'], 'C');
    last = removeDecisionOption(last, 'b_d', 2);
    expect(decision(last).choice).toBe('A');
  });

  it('leaves the choice alone when another option is removed', () => {
    const doc = removeDecisionOption(withOptions(['A', 'B', 'C'], 'C'), 'b_d', 0);
    expect(decision(doc).choice).toBe('C');
  });
});

describe('chosenIndex', () => {
  it('is the first option with the choice as its label, and 0 when none match', () => {
    const d = decision(withOptions(['A', 'B', 'B'], 'B'));
    expect(chosenIndex(d)).toBe(1);
    expect(chosenIndex({ ...d, choice: 'zzz' })).toBe(0);
  });
});

describe('metrics and prototypes, as the forms edit them', () => {
  it('a new metric and prototype pass the document checks once filled in', () => {
    let doc = addBlock(newDocument('cs_m'), 's_5', 'metric', { id: 'b_m' });
    doc = updateBlock<'metric'>(doc, 'b_m', { value: '−23%', label: 'No-shows', baseline: 'from 14.2%', period: 'first quarter' });
    doc = addBlock(doc, 's_4', 'prototype', { id: 'b_pr' });
    doc = updateBlock<'prototype'>(doc, 'b_pr', { url: 'https://example.com/proto', title: 'Try it', embed: true });
    expect(parseCaseStudy(doc).ok).toBe(true);
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('a prototype with no address is reported, so the writer is told', () => {
    const doc = addBlock(newDocument('cs_m'), 's_4', 'prototype', { id: 'b_pr' });
    expect(integrityIssues(doc).map((i) => i.code)).toContain('unsafe-url');
  });

  it('features a metric at the top, and drops it from there when the block goes', () => {
    let doc = addBlock(newDocument('cs_m'), 's_5', 'metric', { id: 'b_m' });
    doc = setKeyMetrics(doc, ['b_m']);
    expect(doc.frame.keyMetrics).toEqual(['b_m']);
    expect(removeBlock(doc, 'b_m').frame.keyMetrics).toEqual([]);
  });
});
