/**
 * Contrast (WCAG) for the editor's own color tokens, light and dark, so a
 * careless edit to one fails the build. The reader's are in contrast.test.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './helpers';

const css = readFileSync(join(root, 'editor/editor.css'), 'utf8');

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]!] = m[2]!;
  return out;
}

const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
const light = tokens(css.slice(css.indexOf(':root {'), darkStart));
const dark = tokens(css.slice(darkStart, css.indexOf('* { box-sizing')));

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
] as const)('editor %s theme contrast', (_name, t) => {
  const on = (fg: string, bg: string) => ratio(t[fg]!, t[bg]!);

  it('defines every token', () => {
    for (const k of ['bg', 'surface', 'rule', 'text', 'text-2', 'accent', 'quiet', 'ring', 'ok']) expect(t[k], k).toBeDefined();
  });

  it('text meets AA (4.5:1) on the page and on panels', () => {
    for (const fg of ['text', 'text-2', 'accent']) for (const bg of ['bg', 'surface']) expect(on(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it('grayed-out rows stay readable on the outline', () => {
    expect(on('quiet', 'bg')).toBeGreaterThanOrEqual(4.5);
  });

  it('text on pill buttons meets AA', () => {
    expect(on('text', 'rule')).toBeGreaterThanOrEqual(4.5);
  });

  it('the focus ring and check mark meet 3:1', () => {
    for (const fg of ['ring', 'ok']) for (const bg of ['bg', 'surface']) expect(on(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
  });
});
