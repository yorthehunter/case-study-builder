import { describe, expect, it } from 'vitest';
import { renderArticle, renderPage } from '../reader/render';
import { sample } from './helpers';

const imgSrcs = (html: string) => [...html.matchAll(/<img\b[^>]*?\ssrc="([^"]*)"/g)].map((m) => m[1]!);

describe('resolveSrc (the editor shows images it holds in the browser)', () => {
  it('leaves the page unchanged when it is not set', () => {
    expect(renderPage(sample(), { cssHref: 'reader.css', resolveSrc: undefined })).toBe(renderPage(sample(), { cssHref: 'reader.css' }));
  });

  it('leaves the page unchanged when it maps every path to itself', () => {
    expect(renderArticle(sample(), { resolveSrc: (s) => s })).toBe(renderArticle(sample()));
  });

  it('rewrites every image, hero included, and nothing else', () => {
    const doc = sample();
    const before = imgSrcs(renderArticle(doc));
    expect(before.length).toBeGreaterThan(5);
    const out = renderArticle(doc, { resolveSrc: (s) => `blob:test/${s}` });
    expect(imgSrcs(out)).toEqual(before.map((s) => `blob:test/${s}`));
    // Everything except those src values is the same.
    expect(out.replaceAll('blob:test/', '')).toBe(renderArticle(doc));
  });

  it('passes the path as written in the document, and escapes what it returns', () => {
    const doc = sample();
    doc.frame.hero!.src = 'images/a&b.png';
    const seen: string[] = [];
    const out = renderArticle(doc, {
      resolveSrc: (s) => {
        seen.push(s);
        return `blob:x?"<${s}>`;
      },
    });
    expect(seen).toContain('images/a&b.png');
    expect(out).toContain('src="blob:x?&quot;&lt;images/a&amp;b.png&gt;"');
  });

  it('does not touch the URL of an embedded prototype', () => {
    const doc = sample();
    const out = renderArticle(doc, { resolveSrc: () => 'blob:nope' });
    expect(out.match(/<iframe[^>]*src="([^"]*)"/g)?.every((t) => !t.includes('blob:nope')) ?? true).toBe(true);
  });
});
