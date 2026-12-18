import { describe, expect, it } from 'vitest';
import { hintsFor, type CaseStudyDoc, type HintRule } from '../core';
import { emptyDoc, parseOrThrow, sample, words } from './helpers';

const rules = (doc: CaseStudyDoc) => hintsFor(doc).map((h) => h.rule);
const has = (doc: CaseStudyDoc, rule: HintRule) => rules(doc).includes(rule);

function doc(partial: Record<string, unknown>): CaseStudyDoc {
  return parseOrThrow({ schema: 'case-study/1', id: 'x', frame: {}, sections: [], ...partial });
}
const section = (kind: string, blocks: unknown[], headline?: string) => ({ id: `s_${kind}`, kind, headline, blocks });
const para = (id: string, text: string) => ({ id, type: 'paragraph', text });

describe('hints', () => {
  it('a complete, well-formed sample raises no hints', () => {
    expect(hintsFor(sample())).toEqual([]);
  });

  it('offers the title formula on an empty document', () => {
    expect(has(emptyDoc(), 'title-formula')).toBe(true);
  });

  it('flags a weak title, then offers a subtitle for a good one', () => {
    const weak = emptyDoc();
    weak.frame.title = 'Marlow Health app';
    expect(has(weak, 'title-weak')).toBe(true);
    expect(has(weak, 'add-subtitle')).toBe(true);

    const good = emptyDoc();
    good.frame.title = 'Cutting no-shows by 23% in a clinic booking app';
    expect(has(good, 'title-weak')).toBe(false);
    expect(has(good, 'add-subtitle')).toBe(true);
    good.frame.subtitle = 'A redesign';
    expect(has(good, 'add-subtitle')).toBe(false);
  });

  it('offers to prefill the role when the role section is written but metadata is empty', () => {
    const d = doc({ sections: [section('role', [para('p', words(20))])] });
    expect(has(d, 'fill-metadata')).toBe(true);
    d.frame.meta.role = 'Designer';
    expect(has(d, 'fill-metadata')).toBe(false);
  });

  it('suggests promoting impact metrics to the top', () => {
    const d = sample();
    d.frame.keyMetrics = [];
    expect(has(d, 'promote-metrics')).toBe(true);
  });

  it('warns about more than three key metrics', () => {
    const d = sample();
    d.frame.keyMetrics = ['b_metric_noshow', 'b_metric_calls', 'b_metric_time', 'b_metric_time'];
    expect(has(d, 'too-many-key-metrics')).toBe(true);
  });

  it('suggests a summary once enough sections are covered', () => {
    const d = sample();
    d.frame.summary = undefined;
    expect(has(d, 'write-summary-last')).toBe(true);
    expect(has(emptyDoc(), 'write-summary-last')).toBe(false);
  });

  it('nudges for missing or topic-label headlines', () => {
    const missing = doc({ sections: [section('research', [para('p', words(10))])] });
    expect(hintsFor(missing).find((h) => h.rule === 'generic-headline')?.message).toMatch(/Add a headline/);

    const topic = doc({ sections: [section('research', [para('p', words(10))], 'Research')] });
    expect(hintsFor(topic).find((h) => h.rule === 'generic-headline')?.message).toMatch(/finding/);

    const finding = doc({ sections: [section('research', [para('p', words(10))], 'Patients could not change plans')] });
    expect(has(finding, 'generic-headline')).toBe(false);
  });

  it('flags figures without alt text or captions', () => {
    const fig = { id: 'f', type: 'figure', src: 'a.png', alt: '', caption: '', width: 1, height: 1 };
    expect(has(doc({ sections: [section('solution', [fig], 'x')] }), 'figure-needs-words')).toBe(true);
    expect(has(doc({ sections: [section('solution', [{ ...fig, alt: 'ok', caption: 'ok' }], 'x')] }), 'figure-needs-words')).toBe(false);
  });

  it('flags walls of text and long paragraphs', () => {
    const four = ['a', 'b', 'c', 'd'].map((id) => para(id, 'short text here.'));
    expect(has(doc({ sections: [section('overview', four, 'x')] }), 'wall-of-text')).toBe(true);
    expect(has(doc({ sections: [section('overview', four.slice(0, 3), 'x')] }), 'wall-of-text')).toBe(false);
    expect(has(doc({ sections: [section('overview', [para('p', words(120))], 'x')] }), 'long-paragraph')).toBe(true);
  });

  it('spots before/after figure pairs and quoted passages in research', () => {
    const f = (id: string, caption: string) => ({ id, type: 'figure', src: 'a.png', alt: 'x', caption, width: 1, height: 1 });
    const pair = doc({ sections: [section('solution', [f('a', 'Before: the old flow'), f('b', 'After: the new flow')], 'x')] });
    expect(has(pair, 'compare-candidate')).toBe(true);

    const quoted = doc({
      sections: [section('research', [para('q', 'One patient said "I knew I could not make it but rescheduling meant calling" and left.')], 'x')],
    });
    expect(has(quoted, 'quote-candidate')).toBe(true);
  });

  it('nudges against method definitions in research', () => {
    const d = doc({ sections: [section('research', [para('p', 'A usability test is a method for finding problems with a design.')], 'x')] });
    expect(has(d, 'method-definition')).toBe(true);
    const fine = doc({ sections: [section('research', [para('p', 'Five of 12 patients missed the reschedule note.')], 'x')] });
    expect(has(fine, 'method-definition')).toBe(false);
  });

  it('flags vague ownership when the role section says "we" but never "I"', () => {
    const vague = doc({ sections: [section('role', [para('p', 'We designed the flows and we ran the tests together as a team.')], 'x')] });
    expect(has(vague, 'vague-ownership')).toBe(true);
    const owned = doc({ sections: [section('role', [para('p', 'I owned the flows and we ran the tests together.')], 'x')] });
    expect(has(owned, 'vague-ownership')).toBe(false);
  });

  it('suggests a prototype once the solution is covered and none exists', () => {
    const d = sample();
    d.sections = d.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => b.type !== 'prototype') }));
    expect(has(d, 'prototype')).toBe(true);
  });

  it('nudges when the document is very long', () => {
    const long = doc({ sections: [section('overview', Array.from({ length: 25 }, (_, i) => para(`p${i}`, words(90))), 'x')] });
    expect(has(long, 'length')).toBe(true);
  });

  it('produces stable ids so dismissals can persist', () => {
    const d = sample();
    d.frame.summary = undefined;
    expect(hintsFor(d).map((h) => h.id)).toEqual(hintsFor(d).map((h) => h.id));
  });

  describe('image fit and quality', () => {
    const pic = (over: Record<string, unknown> = {}) => ({
      id: 'f',
      type: 'figure',
      src: 'a.png',
      alt: 'ok',
      caption: 'ok',
      width: 1600,
      height: 1000,
      ...over,
    });
    const withFigure = (over: Record<string, unknown>) => doc({ sections: [section('solution', [pic(over)], 'x')] });

    it('stays quiet for a normal image', () => {
      expect(rules(withFigure({}))).not.toContain('image-low-res');
      expect(rules(withFigure({}))).not.toContain('image-extreme-shape');
    });

    it('flags small raster images but not vectors', () => {
      expect(has(withFigure({ width: 640, height: 400 }), 'image-low-res')).toBe(true);
      expect(has(withFigure({ src: 'a.svg', width: 320, height: 200 }), 'image-low-res')).toBe(false);
    });

    it('flags very tall and very wide images, with different advice', () => {
      const tall = hintsFor(withFigure({ width: 800, height: 3000 })).find((h) => h.rule === 'image-extreme-shape');
      const wide = hintsFor(withFigure({ width: 3000, height: 600 })).find((h) => h.rule === 'image-extreme-shape');
      expect(tall?.message).toMatch(/very tall/);
      expect(wide?.message).toMatch(/very wide/);
      expect(has(withFigure({ width: 1000, height: 1400 }), 'image-extreme-shape')).toBe(false);
    });

    it('checks the hero, and uses a lower bar for gallery and compare cells', () => {
      const hero = doc({ frame: { hero: pic({ width: 500, height: 300 }) } });
      expect(hintsFor(hero).find((h) => h.rule === 'image-low-res')?.target).toEqual({ frame: 'hero' });
      const cell = (w: number) => ({ src: 'a.png', alt: 'x', caption: 'x', width: w, height: Math.round(w * 0.75) });
      const gal = (w: number) =>
        doc({ sections: [section('solution', [{ id: 'g', type: 'gallery', items: [cell(w), cell(w), cell(w)] }], 'x')] });
      expect(has(gal(700), 'image-low-res')).toBe(false);
      expect(has(gal(400), 'image-low-res')).toBe(true);
    });

    it('gives each flagged image its own stable hint id', () => {
      const ids = hintsFor(doc({ sections: [section('solution', [pic({ id: 'a', width: 500, height: 300 }), pic({ id: 'b', width: 500, height: 300 })], 'x')] }))
        .filter((h) => h.rule === 'image-low-res')
        .map((h) => h.id);
      expect(new Set(ids).size).toBe(2);
    });
  });

  describe('hero banner crop', () => {
    const hero = (over: Record<string, unknown>) =>
      doc({ frame: { hero: { src: 'a.png', alt: 'x', caption: 'x', width: 1600, height: 1000, ...over } } });

    it('stays quiet for a hero shown whole, even a tall one (shape advice applies)', () => {
      expect(has(hero({ width: 800, height: 3000 }), 'hero-crop')).toBe(false);
      expect(has(hero({ width: 800, height: 3000 }), 'image-extreme-shape')).toBe(true);
    });

    it('stays quiet when the banner keeps most of the image', () => {
      expect(has(hero({ fit: 'banner' }), 'hero-crop')).toBe(false); // 16:10 into 2:1 keeps 80%
    });

    it('warns when the banner would show little of the image, and says how much', () => {
      const h = hintsFor(hero({ fit: 'banner', width: 1000, height: 1400 })).find((x) => x.rule === 'hero-crop');
      expect(h?.message).toMatch(/about 36%/);
      expect(has(hero({ fit: 'banner', width: 4000, height: 600 }), 'hero-crop')).toBe(true);
    });

    it('drops the tall-image advice when the writer chose a banner on purpose', () => {
      expect(has(hero({ fit: 'banner', width: 800, height: 3000 }), 'image-extreme-shape')).toBe(false);
    });
  });

  describe('metric value length', () => {
    const metric = (value: string, status = 'confirmed') =>
      doc({ sections: [section('impact', [{ id: 'm', type: 'metric', value, label: 'x', status }], 'x')] });

    it('accepts a short figure, including "about 290"', () => {
      expect(has(metric('−23%'), 'metric-value-long')).toBe(false);
      expect(has(metric('about 290'), 'metric-value-long')).toBe(false);
    });

    it('nudges when the big number is really a sentence, and says what to do', () => {
      const h = hintsFor(metric('about 290 calls a month')).find((x) => x.rule === 'metric-value-long');
      expect(h?.message).toMatch(/move the rest into the label or baseline/);
    });

    it('ignores a placeholder that is waiting on the author', () => {
      expect(has(metric('', 'needsInput'), 'metric-value-long')).toBe(false);
    });
  });
});
