/**
 * Automated checks on the reader stylesheet: color contrast (WCAG) for the
 * light and dark tokens, and the minimum type sizes. Parses reader.css so a
 * careless edit to a token fails the build instead of shipping.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './helpers';

const css = readFileSync(join(root, 'reader/reader.css'), 'utf8');

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]!] = m[2]!;
  return out;
}

const light = tokens(css.slice(css.indexOf(':root {'), css.indexOf('/* Dark tokens appear twice')));
const mediaStart = css.indexOf('@media (prefers-color-scheme: dark)');
const dark = tokens(css.slice(mediaStart, css.indexOf(':root[data-theme="dark"]')));
const darkExplicitStart = css.indexOf(':root[data-theme="dark"]');
const darkExplicit = tokens(css.slice(darkExplicitStart, css.indexOf(':root[data-theme="light"]')));

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('%s theme contrast', (_name, t) => {
  it('defines every token', () => {
    for (const k of ['bg', 'text', 'text-2', 'surface', 'accent', 'rule', 'muted']) expect(t[k], k).toBeDefined();
  });

  it('body text meets AAA (7:1) on the page and on panels', () => {
    expect(ratio(t.text!, t.bg!)).toBeGreaterThanOrEqual(7);
    expect(ratio(t.text!, t.surface!)).toBeGreaterThanOrEqual(7);
  });

  it('secondary text meets AA (4.5:1) on the page and on panels', () => {
    expect(ratio(t['text-2']!, t.bg!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['text-2']!, t.surface!)).toBeGreaterThanOrEqual(4.5);
  });

  it('decorative marks meet the 3:1 non-text minimum on the page', () => {
    expect(ratio(t.muted!, t.bg!)).toBeGreaterThanOrEqual(3);
  });

  it('keeps primary text clearly stronger than secondary text', () => {
    expect(ratio(t.text!, t.bg!)).toBeGreaterThan(ratio(t['text-2']!, t.bg!));
  });

  it('links and the accent meet AA on the page and on panels', () => {
    expect(ratio(t.accent!, t.bg!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.accent!, t.surface!)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('theme switching', () => {
  it('keeps the system-dark and chosen-dark tokens identical', () => {
    expect(Object.keys(dark).length).toBeGreaterThanOrEqual(7);
    expect(darkExplicit).toEqual(dark);
  });

  it('lets an explicit light choice win over a dark system setting', () => {
    expect(css).toContain(':root:not([data-theme="light"])');
  });

  it('hides the toggle in print', () => {
    expect(css.slice(css.indexOf('@media print'))).toContain('.cs-theme');
  });
});

describe('type sizes', () => {
  it('keeps body text at 18px or larger', () => {
    const m = css.match(/--step-0:\s*clamp\(\s*([\d.]+)rem/);
    expect(Number(m![1])).toBeGreaterThanOrEqual(1.125);
  });

  it('never sets a rem font size below 14px', () => {
    const sizes = [...css.matchAll(/font-size:\s*(?:clamp\(\s*)?([\d.]+)rem/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(4);
    for (const s of sizes) expect(s).toBeGreaterThanOrEqual(0.875);
  });

  it('never defines a scale token below 14px', () => {
    const steps = [...css.matchAll(/--step-[a-z0-9]+:\s*(?:clamp\(\s*)?([\d.]+)rem/g)].map((m) => Number(m[1]));
    expect(steps.length).toBeGreaterThan(6);
    for (const s of steps) expect(s).toBeGreaterThanOrEqual(0.875);
  });

  it('respects reduced motion and the system color scheme', () => {
    expect(css).toContain('prefers-reduced-motion: no-preference');
    expect(css).toContain('prefers-color-scheme: dark');
  });
});
