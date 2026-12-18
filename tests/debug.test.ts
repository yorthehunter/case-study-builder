import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLOCKS, FRAME_PIECES, SECTIONS } from '../core';
import { DEBUG_SCRIPT, PARTS, blockInfo, frameInfo, sectionInfo, tag, tagCaptions } from '../reader/debug';
import { renderArticle, renderPage } from '../reader/render';
import { root, sample } from './helpers';

const normal = () => renderPage(sample(), { cssHref: 'reader.css' });
const debug = () => renderPage(sample(), { cssHref: 'reader.css', debug: true });
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe('debug overlay: a normal page contains none of it', () => {
  it('adds no attributes, stylesheet, button, panel, or script', () => {
    const out = normal();
    expect(out).not.toContain('data-cs-');
    expect(out).not.toContain('debug.css');
    expect(out).not.toContain('cs-debug');
    expect(count(out, /<script>/g)).toBe(2);
  });

  it('renders the same article whether debug is omitted or false', () => {
    expect(renderArticle(sample(), { debug: false })).toBe(renderArticle(sample()));
  });

  it('adds nothing but attributes: stripping them gives back the normal article', () => {
    const stripped = renderArticle(sample(), { debug: true }).replace(/ data-cs-[a-z]+="[^"]*"/g, '');
    expect(stripped).toBe(renderArticle(sample()));
  });
});

describe('debug overlay: a debug page', () => {
  it('links the debug stylesheet and adds the toggle, inspector, and script', () => {
    const out = debug();
    expect(out).toContain('<link rel="stylesheet" href="debug.css">');
    expect(out).toContain('class="cs-debug-toggle" type="button" aria-pressed="false" hidden');
    expect(out).toContain('class="cs-debug-panel"');
    expect(count(out, /<script>/g)).toBe(3);
  });

  it('starts hidden so it needs the script, and the overlay stays off until toggled', () => {
    expect(debug()).not.toMatch(/<html[^>]*data-debug/);
  });

  it('builds the inspector without innerHTML', () => {
    expect(DEBUG_SCRIPT).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write/);
  });
});

describe('debug overlay: names come from the registries', () => {
  it('describes every frame piece, section, and block exactly as the registries do', () => {
    for (const p of Object.values(FRAME_PIECES)) {
      expect(frameInfo(p.id)).toMatchObject({ layer: 'frame', name: p.label, key: p.id, what: p.purpose });
    }
    for (const s of Object.values(SECTIONS)) {
      expect(sectionInfo(s.kind)).toMatchObject({ layer: 'section', name: s.label, key: s.kind, ask: s.readerQuestion, what: s.prompt });
    }
    for (const b of Object.values(BLOCKS)) {
      expect(blockInfo(b.type)).toMatchObject({ layer: 'block', name: b.label, key: b.type, what: b.description });
    }
  });

  it('writes a short tag: name and tier, with no layer name (the color shows the layer)', () => {
    const out = renderArticle(sample(), { debug: true });
    expect(out).toContain('data-cs-tag="Impact · Required"');
    expect(out).toContain('data-cs-tag="Research &amp; discovery · Recommended"');
    expect(out).toContain('data-cs-tag="Title · Required"');
    expect(out).toContain('data-cs-tag="Hero image · Optional"');
    expect(out).toContain('data-cs-tag="Decision"');
    expect(out).toContain('data-cs-tag="Caption · Authored"');
    expect(out).toContain('data-cs-tag="Quote"');
    // No tag starts with a layer name.
    const tags = [...out.matchAll(/data-cs-tag="([^"]*)"/g)].map((m) => m[1]!);
    expect(tags.length).toBeGreaterThan(30);
    for (const t of tags) expect(t, t).not.toMatch(/^(Frame piece|Section|Block|Part) · /);
  });

  it('tags every frame piece the sample has, plus the automatic parts', () => {
    const out = renderArticle(sample(), { debug: true });
    for (const id of ['title', 'subtitle', 'hero', 'summary', 'keyMetrics', 'footer'] as const) {
      expect(out, id).toContain(`data-cs-layer="frame" data-cs-name="${FRAME_PIECES[id].label}" data-cs-key="${id}"`);
    }
    expect(out).toContain(`data-cs-name="${PARTS.meta.name}"`);
    expect(out).toContain(`data-cs-name="${PARTS.toc.name}"`);
    expect(out).toContain(`data-cs-name="${PARTS.tocInline.name}"`);
    expect(out).toContain(`data-cs-name="${PARTS.eyebrow.name}"`);
    expect(out).toContain(`data-cs-name="${PARTS.headline.name}"`);
    expect(out).toContain(`data-cs-name="${PARTS.caption.name}"`);
  });

  it('tags a section for each one in the document, and each carries its reader question', () => {
    const doc = sample();
    const out = renderArticle(doc, { debug: true });
    expect(count(out, /<section data-cs-layer="section"/g)).toBe(doc.sections.length);
    for (const s of doc.sections) {
      expect(out, s.kind).toContain(`data-cs-ask="${SECTIONS[s.kind].readerQuestion.replace(/&/g, '&amp;')}"`);
    }
  });

  it('tags every block type the sample uses', () => {
    const out = renderArticle(sample(), { debug: true });
    const used = new Set(sample().sections.flatMap((s) => s.blocks.map((b) => b.type)));
    expect(used.size).toBe(Object.keys(BLOCKS).length);
    for (const type of used) expect(out, type).toContain(`data-cs-layer="block" data-cs-name="${BLOCKS[type].label.replace(/&/g, '&amp;')}" data-cs-key="${type}"`);
  });

  it('groups consecutive metrics into one tagged row', () => {
    const out = renderArticle(sample(), { debug: true });
    expect(out).toMatch(/<ul data-cs-layer="block" data-cs-name="Metric"[^>]*data-cs-what="[^"]*shown together as one row[^>]*class="cs-metrics wide"/);
  });

  it('does not tag blocks that are still waiting on the author (they are not shown)', () => {
    const doc = sample();
    const before = count(renderArticle(doc, { debug: true }), /data-cs-layer="block"/g);
    doc.sections[0]!.blocks[0]!.status = 'needsInput';
    expect(count(renderArticle(doc, { debug: true }), /data-cs-layer="block"/g)).toBe(before - 1);
  });

  it('calls a heading with no headline a section label, not a headline', () => {
    const doc = sample();
    delete doc.sections[0]!.headline;
    expect(renderArticle(doc, { debug: true })).toContain(`data-cs-name="${PARTS.labelAsHeading.name}"`);
  });
});

describe('debug overlay: tagging helpers', () => {
  it('escapes everything it writes into attributes', () => {
    const out = tag('<p>x</p>', { layer: 'block', name: 'A "B" <c>', key: 'k', what: '1 < 2 & "3"' });
    expect(out).not.toContain('<c>');
    expect(out).toContain('A &quot;B&quot; &lt;c&gt;');
    expect(out).toContain('1 &lt; 2 &amp; &quot;3&quot;');
    expect(out.startsWith('<p data-cs-layer="block"')).toBe(true);
  });

  it('leaves empty input empty', () => {
    expect(tag('', { layer: 'part', name: 'x', key: 'x', what: 'x' })).toBe('');
  });

  it('tells a caption from a quote attribution', () => {
    const out = tagCaptions('<figure><figcaption>c</figcaption></figure><figure class="cs-quote"><blockquote><p>q</p></blockquote><figcaption>s</figcaption></figure>');
    expect(out).toMatch(/<figcaption[^>]*data-cs-name="Caption"/);
    expect(out).toMatch(/<\/blockquote><figcaption[^>]*data-cs-name="Quote attribution"/);
  });
});

describe('debug stylesheet', () => {
  const css = readFileSync(join(root, 'reader/debug.css'), 'utf8');

  it('does nothing until the toggle sets data-debug', () => {
    const selectors = [...css.matchAll(/^([^\s@/}][^{]*)\{/gm)].map((m) => m[1]!.trim());
    for (const sel of selectors.filter((s) => s.includes('data-cs-'))) {
      for (const part of sel.split(',').map((p) => p.trim())) expect(part, part).toMatch(/^html\[data-debug\]/);
    }
  });

  it('keeps the tags readable: white text on each layer color is at least 4.5:1', () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    };
    const colors = [...css.matchAll(/data-cs-layer="[a-z]+"\] \{\s*--dbg: (#[0-9a-f]{6})/g)].map((m) => m[1]!);
    expect(colors).toHaveLength(4);
    for (const c of colors) expect(1.05 / (lum(c) + 0.05), c).toBeGreaterThanOrEqual(4.5);
  });

  it('is hidden in print', () => {
    expect(css.slice(css.indexOf('@media print'))).toContain('.cs-debug-toggle');
  });
});
