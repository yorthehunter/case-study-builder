import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SECTION_KINDS,
  caseStudyJsonSchema,
  integrityIssues,
  parseCaseStudy,
  sectionAnchors,
  showToc,
  tableOfContents,
} from '../core';
import { emptyDoc, root, sample } from './helpers';

const raw = () => JSON.parse(readFileSync(join(root, 'sample-data/sample-case-study.json'), 'utf8'));

describe('schema', () => {
  it('accepts the sample and applies provenance defaults', () => {
    const r = parseCaseStudy(raw());
    expect(r.ok).toBe(true);
    if (r.ok) {
      const block = r.doc.sections[0]!.blocks[0]!;
      expect(block.origin).toBe('human');
      expect(block.status).toBe('confirmed');
    }
  });

  it('accepts a minimal skeleton document', () => {
    expect(parseCaseStudy({ schema: 'case-study/1', id: 'x', frame: {}, sections: [] }).ok).toBe(true);
  });

  it('rejects the wrong schema version, unknown kinds, and short galleries', () => {
    const wrongVersion = { ...raw(), schema: 'case-study/2' };
    expect(parseCaseStudy(wrongVersion).ok).toBe(false);

    const badKind = raw();
    badKind.sections[0].kind = 'summary';
    expect(parseCaseStudy(badKind).ok).toBe(false);

    const shortGallery = raw();
    const solution = shortGallery.sections.find((s: { kind: string }) => s.kind === 'solution');
    const gallery = solution.blocks.find((b: { type: string }) => b.type === 'gallery');
    gallery.items = gallery.items.slice(0, 2);
    const r = parseCaseStudy(shortGallery);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.join('\n')).toMatch(/gallery|items/i);
  });

  it('rejects more than four key metrics and metrics without a value', () => {
    const many = raw();
    many.frame.keyMetrics = ['a', 'b', 'c', 'd', 'e'];
    expect(parseCaseStudy(many).ok).toBe(false);

    const noValue = raw();
    const impact = noValue.sections.find((s: { kind: string }) => s.kind === 'impact');
    delete impact.blocks[0].value;
    expect(parseCaseStudy(noValue).ok).toBe(false);
  });

  it('reports issues with readable paths', () => {
    const r = parseCaseStudy({ schema: 'case-study/1', id: '', frame: {}, sections: [] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]).toMatch(/^id:/);
  });
});

describe('hero crop', () => {
  const withHero = (extra: Record<string, unknown>) => {
    const d = raw();
    d.frame.hero = { ...d.frame.hero, ...extra };
    return parseCaseStudy(d);
  };

  it('defaults to showing the whole image, centered', () => {
    const r = withHero({});
    expect(r.ok && r.doc.frame.hero).toMatchObject({ fit: 'fit', focus: { x: 50, y: 50 } });
  });

  it('accepts a banner crop with a focal point', () => {
    const r = withHero({ fit: 'banner', focus: { x: 20, y: 80 } });
    expect(r.ok && r.doc.frame.hero).toMatchObject({ fit: 'banner', focus: { x: 20, y: 80 } });
  });

  it('rejects unknown fits and focal points outside the image', () => {
    expect(withHero({ fit: 'cover' }).ok).toBe(false);
    expect(withHero({ fit: 'banner', focus: { x: 120, y: 50 } }).ok).toBe(false);
    expect(withHero({ fit: 'banner', focus: { x: -1, y: 50 } }).ok).toBe(false);
  });
});

describe('JSON Schema for AI tools', () => {
  const schema = caseStudyJsonSchema() as Record<string, any>;

  it('lists every section kind', () => {
    expect(JSON.stringify(schema)).toContain(SECTION_KINDS[0]);
    for (const kind of SECTION_KINDS) expect(JSON.stringify(schema)).toContain(`"${kind}"`);
  });

  it('carries field guidance as descriptions', () => {
    const text = JSON.stringify(schema);
    expect(text).toContain('Never invent a quote');
    expect(text).toContain('needsInput');
    expect(text).toContain('Human-only');
  });

  it('matches the committed schema/case-study.schema.json (run pnpm build:schema if this fails)', () => {
    const committed = JSON.parse(readFileSync(join(root, 'schema/case-study.schema.json'), 'utf8'));
    expect(committed).toEqual(schema);
  });
});

describe('integrity', () => {
  it('finds nothing wrong in the sample', () => {
    expect(integrityIssues(sample())).toEqual([]);
  });

  it('finds duplicate ids and duplicate section kinds', () => {
    const doc = sample();
    doc.sections.push({ ...doc.sections[0]! });
    const codes = integrityIssues(doc).map((i) => i.code);
    expect(codes).toContain('duplicate-id');
    expect(codes).toContain('duplicate-section');
  });

  it('finds dangling key metrics, mismatched decisions, and unsafe URLs', () => {
    const doc = sample();
    doc.frame.keyMetrics = ['missing'];
    const process = doc.sections.find((s) => s.kind === 'process')!;
    const decision = process.blocks.find((b) => b.type === 'decision')!;
    if (decision.type === 'decision') decision.choice = 'nope';
    const proto = doc.sections.find((s) => s.kind === 'solution')!.blocks.find((b) => b.type === 'prototype')!;
    if (proto.type === 'prototype') proto.url = 'javascript:alert(1)';
    doc.frame.footer = { next: { title: 'x', url: 'data:text/html,x' } };
    const codes = integrityIssues(doc).map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining(['key-metric-missing', 'decision-choice-mismatch', 'unsafe-url']),
    );
    expect(codes.filter((c) => c === 'unsafe-url')).toHaveLength(2);
  });
});

describe('derived page structure', () => {
  it('builds a table of contents from section labels', () => {
    const toc = tableOfContents(sample());
    expect(toc[0]).toMatchObject({ anchor: 'overview', label: 'Context & problem' });
    expect(toc.map((t) => t.anchor)).toContain('impact');
  });

  it('shows the table of contents only from four sections up', () => {
    const doc = sample();
    expect(showToc(doc)).toBe(true);
    doc.sections = doc.sections.slice(0, 3);
    expect(showToc(doc)).toBe(false);
    expect(showToc(emptyDoc())).toBe(false);
  });

  it('keeps anchors unique even if a kind repeats', () => {
    const doc = sample();
    doc.sections.push({ ...doc.sections[0]!, id: 'another' });
    const anchors = [...sectionAnchors(doc).values()];
    expect(new Set(anchors).size).toBe(anchors.length);
  });
});
