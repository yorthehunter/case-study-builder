import { describe, expect, it } from 'vitest';
import { buildChecklist } from '../core';
import { cardRoots, highlightCss, openSelector } from '../editor/rail/highlight';
import { buildRail } from '../editor/rail/model';
import { renderArticle } from '../reader/render';
import { sample } from './helpers';

/** Whether the page has an element the selector `[data-cs-layer="…"][data-cs-key="…"]` or `.cs-section[data-cs-key="…"]` would match. */
function matches(html: string, selector: string): boolean {
  const attrs = [...selector.matchAll(/\[(data-cs-\w+)="([^"]+)"\]/g)].map(([, name, value]) => `${name}="${value}"`);
  const tags = html.match(/<[a-z][^>]*data-cs-name[^>]*>/g) ?? [];
  return tags.some((t) => attrs.every((a) => t.includes(a)) && (!selector.startsWith('.cs-section') || t.includes('class="cs-section"')));
}

describe('preview highlight', () => {
  const html = renderArticle(sample(), { debug: true });

  it('finds every card that is on the page', () => {
    const cards = buildRail(sample(), buildChecklist(sample())).cards.filter((c) => c.present);
    for (const card of cards) {
      expect(cardRoots(card.id).some((s) => matches(html, s)), card.id).toBe(true);
    }
  });

  it('finds every piece of the header, summary and footer cards in the sample', () => {
    for (const card of ['header', 'page', 'footer'] as const) {
      for (const selector of cardRoots(card)) expect(matches(html, selector), selector).toBe(true);
    }
  });

  it('keeps a card to its own parts', () => {
    expect(cardRoots('section:process')).toEqual(['.cs-section[data-cs-key="process"]']);
    expect(highlightCss('section:process')).not.toContain('impact');
    expect(highlightCss('footer')).not.toContain('data-cs-key="title"');
  });

  it('leaves the small parts untagged, so tags do not cover each other', () => {
    expect(highlightCss('section:process')).toContain(':not([data-cs-layer="part"])');
  });

  it('finds every block of the sample by its id, and only in the body', () => {
    const blocks = sample().sections.flatMap((s) => s.blocks);
    for (const block of blocks) {
      expect(html.split(`data-cs-block="${block.id}"`).length - 1, block.id).toBe(1);
      expect(openSelector('section:process', `block:${block.id}`)).toBe(`[data-cs-block="${block.id}"]`);
    }
    const strip = html.slice(html.indexOf('cs-keymetrics'), html.indexOf('cs-section'));
    expect(strip).not.toContain('data-cs-block');
  });

  it('outlines the open item as well as its card', () => {
    expect(openSelector('header', 'frame:meta')).toBe('[data-cs-layer="frame"][data-cs-key="meta"]');
    expect(openSelector('section:impact', 'heading:s_1')).toBe('.cs-section[data-cs-key="impact"] > h2');
    expect(highlightCss('header', 'frame:title')).toContain('[data-cs-key="title"]{outline:3px solid');
    expect(highlightCss('header')).not.toContain('outline:3px');
  });

  it('styles nothing when no card is picked', () => {
    expect(highlightCss(null)).toBe('');
  });

  it('has nothing to match on a normal page', () => {
    expect(renderArticle(sample())).not.toContain('data-cs-');
  });
});
