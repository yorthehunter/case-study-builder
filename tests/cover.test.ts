import { describe, expect, it } from 'vitest';
import {
  EditError,
  buildBrief,
  buildChecklist,
  confirmFrameField,
  hintsFor,
  imagePaths,
  newDocument,
  parseCaseStudy,
  setCover,
  updateCover,
  type CaseStudyDoc,
  type CoverData,
} from '../core';
import { renderArticle, renderPage } from '../reader/render';
import { sample } from './helpers';

const cover: CoverData = {
  src: 'images/c.png',
  alt: 'A clinic waiting room.',
  caption: '',
  width: 2400,
  height: 960,
  focus: { x: 50, y: 50 },
};
const withCover = (over: Partial<CoverData> = {}): CaseStudyDoc => setCover(newDocument('cs_c'), { ...cover, ...over });
const without = (doc: CaseStudyDoc): CaseStudyDoc => setCover(doc, undefined);
const item = (doc: CaseStudyDoc) => buildChecklist(doc).items.find((i) => i.id === 'frame:cover')!;
const rules = (doc: CaseStudyDoc) => hintsFor(doc).filter((h) => h.target.frame === 'cover').map((h) => h.rule);

describe('the cover in the document', () => {
  it('is optional, and takes a centre focus and an empty caption by default', () => {
    const r = parseCaseStudy({
      schema: 'case-study/1',
      id: 'x',
      frame: { cover: { src: 'images/c.png', alt: '', decorative: true, width: 1500, height: 600 } },
      sections: [],
    });
    expect(r.ok && r.doc.frame.cover).toMatchObject({ focus: { x: 50, y: 50 }, caption: '' });
    expect(parseCaseStudy({ schema: 'case-study/1', id: 'x', frame: {}, sections: [] }).ok).toBe(true);
  });

  it('refuses a focus point off the image, and a cover without a size', () => {
    const bad = (extra: object) =>
      parseCaseStudy({ schema: 'case-study/1', id: 'x', frame: { cover: { ...cover, ...extra } }, sections: [] }).ok;
    expect(bad({ focus: { x: 101, y: 50 } })).toBe(false);
    expect(bad({ width: 0 })).toBe(false);
  });

  it('sets, updates and clears, and counts as an image in use', () => {
    let doc = withCover();
    doc = updateCover(doc, { focus: { x: 20, y: 80 }, caption: 'The waiting room.' });
    expect(doc.frame.cover).toMatchObject({ src: 'images/c.png', focus: { x: 20, y: 80 } });
    expect(imagePaths(doc).has('images/c.png')).toBe(true);
    doc = without(doc);
    expect('cover' in doc.frame).toBe(false);
    expect(imagePaths(doc).has('images/c.png')).toBe(false);
    expect(() => updateCover(doc, { alt: 'x' })).toThrow(EditError);
  });

  it('keeps an AI draft mark until the writer confirms it', () => {
    let doc = withCover();
    doc = { ...doc, frame: { ...doc.frame, provenance: { cover: { origin: 'ai', status: 'draft' } } } };
    expect(item(doc).unconfirmed).toBe(1);
    expect(item(confirmFrameField(doc, 'cover')).unconfirmed).toBe(0);
  });
});

describe('the cover in the checklist and hints', () => {
  it('is optional: missing it never holds the case study back', () => {
    expect(item(newDocument('cs_c'))).toMatchObject({ tier: 'optional', state: 'notStarted' });
    const full = buildChecklist(sample());
    const bare = buildChecklist(without(sample()));
    expect(bare.readyToPublish).toBe(full.readyToPublish);
    expect(bare.strong).toBe(full.strong);
    expect(bare.progress.required).toEqual(full.progress.required);
    expect(bare.progress.recommended).toEqual(full.progress.recommended);
  });

  it('wants alt text unless it is decorative', () => {
    expect(item(withCover()).state).toBe('covered');
    const noAlt = withCover({ alt: '' });
    expect(item(noAlt).state).toBe('inProgress');
    expect(buildChecklist(noAlt).warnings).toContainEqual(expect.objectContaining({ code: 'missing-alt', blockId: 'cover' }));
    const decorative = withCover({ alt: '', decorative: true });
    expect(item(decorative).state).toBe('covered');
    expect(buildChecklist(decorative).warnings.filter((w) => w.code === 'missing-alt')).toEqual([]);
  });

  it('notes a soft image, but not its shape, which the band crops anyway', () => {
    expect(rules(withCover({ width: 1499, height: 600 }))).toEqual(['image-low-res']);
    expect(rules(withCover({ width: 1500, height: 600 }))).toEqual([]);
    expect(rules(withCover({ width: 1600, height: 4000 }))).toEqual([]);
    expect(rules(withCover({ src: 'images/c.svg', width: 300, height: 100 }))).toEqual([]);
  });

  it('is described to AI tools', () => {
    const brief = buildBrief();
    expect(brief).toContain('### Cover image (Optional)');
    expect(brief).toContain('1500 × 600 or larger');
    expect(brief).toContain('`cover`, `hero`');
  });
});

describe('the cover on the page', () => {
  it('sits above the title, keeping the focus point in view', () => {
    const out = renderArticle(withCover({ focus: { x: 20, y: 80 }, caption: 'The waiting room.' }));
    expect(out).toContain('<figure class="cs-cover" style="--fx:20%;--fy:80%">');
    expect(out).toContain('<figcaption>The waiting room.</figcaption>');
    expect(out.indexOf('cs-cover')).toBeLessThan(out.indexOf('<h1>'));
  });

  it('is the one image fetched first, so the hero waits', () => {
    const out = renderArticle(sample());
    expect(out.match(/fetchpriority="high"/g)).toHaveLength(1);
    expect(out).toMatch(/src="images\/cover\.svg"[^>]*fetchpriority="high"/);
    expect(out).toMatch(/src="images\/hero\.svg"[^>]*loading="lazy"/);
  });

  it('leaves a page without a cover as it was', () => {
    const out = renderPage(without(sample()), { cssHref: 'reader.css' });
    expect(out).not.toContain('cs-cover');
    expect(out).toMatch(/src="images\/hero\.svg"[^>]*fetchpriority="high"/);
  });

  it('gives a decorative cover empty alt text, and is named in a debug build only', () => {
    expect(renderArticle(sample())).toMatch(/src="images\/cover\.svg" alt=""/);
    expect(renderArticle(sample(), { debug: true })).toMatch(/<figure[^>]*data-[^>]*Cover image[^>]*class="cs-cover"/);
    expect(renderArticle(sample())).not.toContain('Cover image');
  });
});
