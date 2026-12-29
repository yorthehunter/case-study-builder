import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderArticle, renderPage } from '../reader/render';
import { emptyDoc, parseOrThrow, root, sample } from './helpers';

const html = () => renderPage(sample(), { cssHref: 'reader.css' });
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe('reader: structure and accessibility', () => {
  it('renders a complete, valid page shell', () => {
    const out = html();
    expect(out.startsWith('<!doctype html>')).toBe(true);
    expect(out).toContain('<html lang="en">');
    expect(out).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(out).toContain('<meta name="color-scheme" content="light dark">');
    expect(out).toContain('class="cs-skip" href="#main"');
    expect(out).toContain('<main id="main">');
  });

  it('has exactly one h1 and never skips a heading level', () => {
    const out = html();
    expect(count(out, /<h1[ >]/g)).toBe(1);
    const levels = [...out.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    }
  });

  it('gives every image alt text and intrinsic size', () => {
    const out = html();
    const imgs = [...out.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    expect(imgs.length).toBe(9);
    for (const tag of imgs) {
      // The sample's cover is marked decorative, so its alt text is rightly empty.
      expect(tag).toMatch(tag.includes('images/cover.svg') ? / alt=""/ : / alt="[^"]+"/);
      expect(tag).toMatch(/ width="\d+"/);
      expect(tag).toMatch(/ height="\d+"/);
    }
  });

  it('needs no script to read: the article has none and the toggle starts hidden', () => {
    expect(renderArticle(sample())).not.toMatch(/<script/i);
    expect(html()).toMatch(/<button class="cs-theme"[^>]* hidden>/);
  });

  it('uses only two small inline scripts and loads nothing external', () => {
    const out = html();
    expect(count(out, /<script>/g)).toBe(2);
    expect(out).not.toMatch(/<script[^>]* src=/i);
    // The init script must run before the stylesheet so the saved theme applies before first paint.
    expect(out.indexOf('cs-theme')).toBeGreaterThan(-1);
    expect(out.indexOf('<script>')).toBeLessThan(out.indexOf('rel="stylesheet"'));
  });

  it('the toggle is a labelled pressed-state button', () => {
    expect(html()).toContain('<button class="cs-theme" type="button" aria-pressed="false" hidden>Dark mode</button>');
  });

  it('loads one image eagerly and everything else lazily', () => {
    const out = html();
    expect(count(out, /fetchpriority="high"/g)).toBe(1);
    expect(count(out, /loading="lazy"/g)).toBe(count(out, /<img /g) - 1);
  });

  it('marks decorative images with empty alt text', () => {
    const doc = sample();
    doc.frame.hero = { ...doc.frame.hero!, alt: '', decorative: true };
    expect(renderArticle(doc)).toMatch(/<img [^>]*alt=""/);
  });

  it('places the summary and key metrics before the first section', () => {
    const out = renderArticle(sample());
    const summary = out.indexOf('class="cs-summary"');
    const metrics = out.indexOf('class="cs-keymetrics');
    const first = out.indexOf('class="cs-section"');
    expect(summary).toBeGreaterThan(-1);
    expect(metrics).toBeGreaterThan(summary);
    expect(first).toBeGreaterThan(metrics);
  });

  it('renders the table of contents twice (rail and inline) only when there are four or more sections', () => {
    expect(count(renderArticle(sample()), /aria-label="On this page"/g)).toBe(2);
    const doc = sample();
    doc.sections = doc.sections.slice(0, 3);
    expect(renderArticle(doc)).not.toContain('On this page');
  });

  it('labels each section by its heading', () => {
    const out = renderArticle(sample());
    expect(count(out, /<section class="cs-section"/g)).toBe(sample().sections.length);
    for (const m of out.matchAll(/<section class="cs-section" id="([^"]+)" aria-labelledby="([^"]+)"/g)) {
      expect(out).toContain(`id="${m[2]}"`);
    }
  });

  it('groups consecutive metric blocks into one list', () => {
    const out = renderArticle(sample());
    const impact = out.slice(out.indexOf('id="impact"'));
    expect(count(impact.slice(0, impact.indexOf('</section>')), /<ul class="cs-metrics/g)).toBe(1);
  });

  it('shows which decision option was chosen in words, not just color', () => {
    const out = renderArticle(sample());
    expect(out).toContain('<span class="cs-chosen">Chosen</span>');
  });
});

describe('reader: safety', () => {
  const evil = () =>
    parseOrThrow({
      schema: 'case-study/1',
      id: 'x',
      frame: {
        title: '<script>alert(1)</script> & "quotes"',
        subtitle: '[click](javascript:alert(1))',
        footer: { next: { title: 'n', url: 'javascript:alert(1)' }, contact: { label: 'c', url: 'https://ok.example' } },
      },
      sections: [
        {
          id: 's1',
          kind: 'overview',
          blocks: [
            { id: 'b1', type: 'paragraph', text: '<img src=x onerror=alert(1)> [a](https://ok.example) [b](data:text/html,x)' },
            { id: 'b2', type: 'prototype', url: 'javascript:alert(1)', title: 't' },
            { id: 'b3', type: 'figure', src: 'a.png"onerror="x', alt: '"><b>', caption: '', width: 1, height: 1 },
          ],
        },
      ],
    });

  it('escapes HTML in text and attributes', () => {
    const out = renderPage(evil());
    expect(out).not.toContain('<script>alert');
    expect(count(out, /<script>/g)).toBe(2); // only our own theme scripts
    expect(out).not.toContain('<img src=x');
    expect(out).toContain('&lt;script&gt;');
    expect(out).not.toMatch(/alt=""><b>/);
    expect(out).toContain('src="a.png&quot;onerror=&quot;x"');
  });

  it('drops unsafe links but keeps safe ones', () => {
    const out = renderPage(evil());
    expect(out).not.toMatch(/href="javascript:/i);
    expect(out).not.toMatch(/href="data:/i);
    expect(out).toContain('href="https://ok.example"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('skips blocks that are still waiting for the author', () => {
    const doc = sample();
    const block = doc.sections[0]!.blocks[0]!;
    if (block.type === 'paragraph') {
      block.text = 'SECRET PLACEHOLDER';
      block.status = 'needsInput';
    }
    expect(renderArticle(doc)).not.toContain('SECRET PLACEHOLDER');
  });
});

describe('reader: typography applied', () => {
  it('curls quotes and apostrophes and uses a real minus sign', () => {
    const out = renderArticle(sample());
    expect(out).toContain('Health’s');
    expect(out).toContain('−23%');
    expect(out).not.toContain('Health&#39;s');
  });

  it('renders an empty document without throwing', () => {
    const out = renderPage(emptyDoc());
    expect(out).toContain('Untitled case study');
  });
});

describe('reader: images that do not fit', () => {
  const css = readFileSync(join(root, 'reader/reader.css'), 'utf8');
  const rule = (selector: string) => {
    const start = css.indexOf(selector + ' {');
    return css.slice(start, css.indexOf('}', start));
  };

  it('never crops or stretches content images, and caps their height', () => {
    const r = rule('.cs-figure img,\n.cs-compare img,\n.cs-gallery img');
    expect(r).toContain('object-fit: contain');
    expect(r).not.toMatch(/object-fit:\s*(cover|fill)/);
    expect(r).toMatch(/max-height:\s*80vh/);
    expect(r).toContain('width: 100%');
  });

  it('draws the hairline without a border, so height is exactly width / ratio', () => {
    const r = rule('.cs-figure img,\n.cs-compare img,\n.cs-gallery img');
    expect(r).not.toMatch(/\bborder:/);
    expect(r).toContain('outline: 1px solid var(--rule)');
    expect(r).toContain('outline-offset: -1px');
  });

  it('gives compare and gallery cells one shared frame from the first image', () => {
    const doc = sample();
    const out = renderArticle(doc);
    expect(out).toMatch(/class="cs-compare[^"]*" style="--ar:1\.3333"/);
    expect(out).toMatch(/class="cs-gallery[^"]*" style="--ar:1\.3333"/);
  });

  it('limits an extreme first image to between 4:5 and 9:5', () => {
    const doc = sample();
    const solution = doc.sections.find((s) => s.kind === 'solution')!;
    const compare = solution.blocks.find((b) => b.type === 'compare')!;
    if (compare.type === 'compare') compare.before = { ...compare.before, width: 3000, height: 300 };
    expect(renderArticle(doc)).toContain('style="--ar:1.8000"');
    if (compare.type === 'compare') compare.before = { ...compare.before, width: 300, height: 3000 };
    expect(renderArticle(doc)).toContain('style="--ar:0.8000"');
  });
});

describe('reader: hero crop', () => {
  const banner = (focus = { x: 30, y: 70 }) => {
    const d = sample();
    d.frame.hero = { ...d.frame.hero!, fit: 'banner', focus };
    return d;
  };

  it('shows the whole hero by default', () => {
    const out = renderArticle(sample());
    expect(out).not.toContain('cs-hero--banner');
    expect(out.match(/<figure class="cs-figure cs-hero[^>]*>/)![0]).not.toContain('--fx');
  });

  it('marks a banner hero and passes the focal point to CSS', () => {
    const out = renderArticle(banner());
    expect(out).toContain('cs-hero cs-hero--banner wide');
    expect(out).toContain('style="--fx:30%;--fy:70%"');
  });

  it('clamps an out-of-range focal point so it cannot break the style attribute', () => {
    const out = renderArticle(banner({ x: 999, y: -5 }));
    expect(out).toContain('--fx:100%;--fy:0%');
  });

  it('crops only the cover and, on request, the hero (2:1, 3:2 on phones)', () => {
    const css = readFileSync(join(root, 'reader/reader.css'), 'utf8');
    const rule = css.slice(css.indexOf('.cs-hero--banner img {'));
    expect(rule.slice(0, rule.indexOf('}'))).toMatch(/aspect-ratio:\s*2 \/ 1[\s\S]*object-fit:\s*cover[\s\S]*object-position:\s*var\(--fx/);
    expect(css).toMatch(/@media \(max-width: 40rem\)[\s\S]*\.cs-hero--banner img \{\s*aspect-ratio: 3 \/ 2;/);
    expect(css.match(/object-fit:\s*cover/g)).toHaveLength(2); // the cover band and the banner hero
    expect(css).toMatch(/\.cs-cover img \{[^}]*object-fit:\s*cover/);
  });
});
