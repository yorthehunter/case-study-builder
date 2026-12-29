import { describe, expect, it } from 'vitest';
import { buildChecklist, findSection, type Block, type CaseStudyDoc } from '../core';
import { emptyDoc, parseOrThrow, sample, words } from './helpers';

const item = (doc: CaseStudyDoc, id: string) => buildChecklist(doc).items.find((i) => i.id === id)!;

function withSection(doc: CaseStudyDoc, kind: string, blocks: unknown[], headline?: string): CaseStudyDoc {
  const sections = doc.sections.filter((s) => s.kind !== kind);
  return parseOrThrow({
    ...doc,
    sections: [...sections, { id: `s_${kind}`, kind, headline, blocks }],
  });
}
const para = (id: string, text: string) => ({ id, type: 'paragraph', text });

describe('checklist: whole document', () => {
  it('starts not started and not ready', () => {
    const c = buildChecklist(emptyDoc());
    expect(c.readyToPublish).toBe(false);
    expect(c.strong).toBe(false);
    expect(c.progress.required).toEqual({ covered: 0, total: 6 });
    expect(c.groups.required.map((i) => i.label)).toEqual([
      'Title',
      'Context & problem',
      'Role & ownership',
      'Process & decisions',
      'Solution',
      'Impact',
    ]);
    expect(c.items.every((i) => i.state === 'notStarted')).toBe(true);
  });

  it('is ready and strong for the complete sample', () => {
    const c = buildChecklist(sample());
    expect(c.progress.required.covered).toBe(c.progress.required.total);
    expect(c.progress.recommended.covered).toBe(c.progress.recommended.total);
    expect(c.readyToPublish).toBe(true);
    expect(c.strong).toBe(true);
    expect(c.warnings).toEqual([]);
  });

  it('groups items by tier in reading order', () => {
    const c = buildChecklist(sample());
    expect(c.groups.recommended.map((i) => i.key)).toEqual(['subtitle', 'summary', 'research', 'validation', 'reflection']);
    expect(c.groups.optional.map((i) => i.key)).toEqual([
      'cover',
      'hero',
      'keyMetrics',
      'accessibility',
      'tools',
      'credits',
      'appendix',
      'footer',
    ]);
  });

  it('does not count a missing optional section against the document', () => {
    const doc = sample();
    doc.sections = doc.sections.filter((s) => s.kind !== 'accessibility');
    const c = buildChecklist(doc);
    expect(c.readyToPublish).toBe(true);
    expect(item(doc, 'section:accessibility')).toMatchObject({ present: false, state: 'notStarted' });
  });

  it('becomes ready but not strong when only recommended parts are missing', () => {
    const doc = sample();
    doc.sections = doc.sections.filter((s) => s.kind !== 'research' && s.kind !== 'reflection');
    doc.frame.summary = undefined;
    const c = buildChecklist(doc);
    expect(c.readyToPublish).toBe(true);
    expect(c.strong).toBe(false);
  });
});

describe('checklist: section rules', () => {
  it('overview needs a named product and enough prose', () => {
    const doc = withSection(emptyDoc(), 'overview', [para('b1', words(30))]);
    expect(item(doc, 'section:overview')).toMatchObject({ state: 'inProgress' });
    expect(item(doc, 'section:overview').missing[0]).toMatch(/Name the product/);

    doc.frame.meta.product = 'Marlow';
    expect(item(doc, 'section:overview').state).toBe('covered');

    const short = withSection(doc, 'overview', [para('b1', words(5))]);
    expect(item(short, 'section:overview')).toMatchObject({ state: 'inProgress' });
  });

  it('role needs a title in the metadata and an ownership statement', () => {
    let doc = withSection(emptyDoc(), 'role', [para('b1', words(20))]);
    expect(item(doc, 'section:role').missing[0]).toMatch(/role title/);
    doc.frame.meta.role = 'Lead designer';
    expect(item(doc, 'section:role').state).toBe('covered');
  });

  it('process needs a decision with a matching choice and a reason', () => {
    const decision = (over: Record<string, unknown> = {}) => ({
      id: 'd1',
      type: 'decision',
      question: 'Where?',
      options: [{ label: 'A' }, { label: 'B' }],
      choice: 'A',
      reason: words(8),
      ...over,
    });
    expect(item(withSection(emptyDoc(), 'process', [para('p', words(40))]), 'section:process')).toMatchObject({
      state: 'inProgress',
    });
    expect(item(withSection(emptyDoc(), 'process', [decision()]), 'section:process').state).toBe('covered');

    const mismatch = item(withSection(emptyDoc(), 'process', [decision({ choice: 'Z' })]), 'section:process');
    expect(mismatch.state).toBe('inProgress');
    expect(mismatch.missing[0]).toMatch(/must match one of the options/);

    const noReason = item(withSection(emptyDoc(), 'process', [decision({ reason: 'because' })]), 'section:process');
    expect(noReason.missing[0]).toMatch(/say why/);
  });

  it('solution needs a captioned image with alt text and a rationale', () => {
    const fig = (over: Record<string, unknown> = {}) => ({
      id: 'f1',
      type: 'figure',
      src: 'a.png',
      alt: 'A screen',
      caption: 'Look here',
      width: 10,
      height: 10,
      ...over,
    });
    const ok = withSection(emptyDoc(), 'solution', [fig(), para('p', words(25))]);
    expect(item(ok, 'section:solution').state).toBe('covered');

    const noAlt = withSection(emptyDoc(), 'solution', [fig({ alt: '' }), para('p', words(25))]);
    expect(item(noAlt, 'section:solution').missing[0]).toMatch(/alt text/);

    const decorative = withSection(emptyDoc(), 'solution', [fig({ alt: '', decorative: true }), para('p', words(25))]);
    expect(item(decorative, 'section:solution').state).toBe('covered');

    const noWhy = withSection(emptyDoc(), 'solution', [fig()]);
    expect(item(noWhy, 'section:solution').missing[0]).toMatch(/Explain why/);
  });

  it('impact accepts a metric with context, a quote, or a before/after, plus interpretation', () => {
    const metric = (over: Record<string, unknown> = {}) => ({ id: 'm1', type: 'metric', value: '-23%', label: 'No-shows', baseline: 'vs. last year', ...over });
    const interp = para('p', words(10));

    expect(item(withSection(emptyDoc(), 'impact', [metric(), interp]), 'section:impact').state).toBe('covered');

    const bare = item(withSection(emptyDoc(), 'impact', [metric({ baseline: undefined }), interp]), 'section:impact');
    expect(bare.state).toBe('inProgress');
    expect(bare.missing[0]).toMatch(/baseline or time frame/);

    const quote = { id: 'q1', type: 'quote', text: 'It helped.', speaker: 'Ops lead' };
    expect(item(withSection(emptyDoc(), 'impact', [quote, interp]), 'section:impact').state).toBe('covered');

    expect(item(withSection(emptyDoc(), 'impact', [metric()]), 'section:impact').missing[0]).toMatch(/interpreting/);
  });

  it('recommended sections need a minimum amount of prose', () => {
    expect(item(withSection(emptyDoc(), 'reflection', [para('p', words(10))]), 'section:reflection').state).toBe('inProgress');
    expect(item(withSection(emptyDoc(), 'reflection', [para('p', words(30))]), 'section:reflection').state).toBe('covered');
  });
});

describe('checklist: frame pieces', () => {
  it('title is not covered until it says more than the product name', () => {
    const doc = emptyDoc();
    expect(item(doc, 'frame:title').state).toBe('notStarted');
    doc.frame.title = 'Marlow Health';
    expect(item(doc, 'frame:title').state).toBe('inProgress');
    doc.frame.meta.product = 'Marlow Health patient app';
    doc.frame.title = 'Cutting no-shows by 23% in Marlow Health';
    expect(item(doc, 'frame:title').state).toBe('covered');
  });

  it('summary is covered between the minimum and maximum length', () => {
    const doc = emptyDoc();
    doc.frame.summary = words(10);
    expect(item(doc, 'frame:summary').state).toBe('inProgress');
    doc.frame.summary = words(40);
    expect(item(doc, 'frame:summary').state).toBe('covered');
    doc.frame.summary = words(120);
    expect(item(doc, 'frame:summary').missing[0]).toMatch(/Shorten/);
  });

  it('key metrics resolve from impact metrics, and ignore dangling ids', () => {
    const doc = sample();
    expect(item(doc, 'frame:keyMetrics').state).toBe('covered');
    doc.frame.keyMetrics = ['nope'];
    expect(item(doc, 'frame:keyMetrics').state).toBe('notStarted');
  });
});

describe('checklist: provenance', () => {
  it('excludes needsInput blocks from coverage and warns', () => {
    const doc = sample();
    const impact = findSection(doc, 'impact')!;
    for (const b of impact.blocks) b.status = 'needsInput';
    const c = buildChecklist(doc);
    const impactItem = c.items.find((i) => i.id === 'section:impact')!;
    expect(impactItem.state).not.toBe('covered');
    expect(impactItem.needsInput).toBe(impact.blocks.length);
    expect(c.readyToPublish).toBe(false);
    expect(c.warnings.some((w) => w.code === 'needs-input')).toBe(true);
  });

  it('counts draft content as covered but unconfirmed', () => {
    const doc = sample();
    const block = findSection(doc, 'overview')!.blocks[0] as Block;
    block.origin = 'ai';
    block.status = 'draft';
    const c = buildChecklist(doc);
    const overview = c.items.find((i) => i.id === 'section:overview')!;
    expect(overview.state).toBe('covered');
    expect(overview.unconfirmed).toBe(1);
    expect(c.warnings).toContainEqual(expect.objectContaining({ code: 'unconfirmed', count: 1 }));
  });

  it('treats a frame field marked needsInput as not covered', () => {
    const doc = sample();
    doc.frame.provenance = { title: { origin: 'ai', status: 'needsInput' } };
    expect(item(doc, 'frame:title')).toMatchObject({ state: 'notStarted', needsInput: 1 });
  });
});

describe('publish warnings', () => {
  it('flags missing alt text and captions', () => {
    const doc = sample();
    const figure = findSection(doc, 'research')!.blocks.find((b) => b.type === 'figure')!;
    if (figure.type === 'figure') {
      figure.alt = '';
      figure.caption = '';
    }
    const codes = buildChecklist(doc).warnings.map((w) => w.code);
    expect(codes).toContain('missing-alt');
    expect(codes).toContain('missing-caption');
  });

  it('reports integrity problems', () => {
    const doc = sample();
    doc.frame.keyMetrics = ['does_not_exist'];
    const w = buildChecklist(doc).warnings.find((x) => x.code === 'integrity');
    expect(w?.message).toMatch(/does_not_exist/);
  });
});
