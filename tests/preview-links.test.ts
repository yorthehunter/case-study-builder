import { describe, expect, it } from 'vitest';
import { classifyHref } from '../editor/preview/link-kind';

describe('classifyHref', () => {
  it('treats a bare fragment as a link within the page', () => {
    expect(classifyHref('#process')).toBe('page');
    expect(classifyHref('#main')).toBe('page');
    expect(classifyHref('  #impact ')).toBe('page');
  });

  it('sends http and https links to a new tab', () => {
    expect(classifyHref('https://example.com/study')).toBe('external');
    expect(classifyHref('HTTP://example.com')).toBe('external');
  });

  it('leaves everything else to the browser', () => {
    expect(classifyHref('mailto:hi@example.com')).toBe('other');
    expect(classifyHref('tel:+15551234')).toBe('other');
    expect(classifyHref('/relative')).toBe('other');
    expect(classifyHref(null)).toBe('other');
  });

  it('does not mistake a link to another page with a fragment for an in-page link', () => {
    expect(classifyHref('https://example.com/#top')).toBe('external');
  });
});
