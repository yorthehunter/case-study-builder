import { describe, expect, it } from 'vitest';
import { inlineTokens, isSafeUrl, parseInline, smartText } from '../core';

const NBSP = '\u00a0';

describe('smartText', () => {
  it('curls double quotes by context', () => {
    expect(smartText('He said "hello" to us.')).toBe('He said “hello” to us.');
    expect(smartText('"Start" and "end"')).toBe('“Start” and “end”');
    expect(smartText('(see "this")')).toBe('(see “this”)');
  });

  it('curls single quotes and apostrophes', () => {
    expect(smartText("Marlow Health's app")).toBe('Marlow Health’s app');
    expect(smartText("'quoted' text")).toBe('‘quoted’ text');
    expect(smartText("the '90s")).toBe('the ’90s');
    expect(smartText("rock 'n' roll")).toBe('rock ‘n’ roll');
  });

  it('uses the previous character to resolve quotes across inline marks', () => {
    expect(smartText('"quoted"', ' ')).toBe('“quoted”');
    expect(smartText('"quoted"', 'x')).toBe('”quoted”');
  });

  it('turns three dots into an ellipsis', () => {
    expect(smartText('Wait...')).toBe('Wait…');
  });

  it('applies house dash style: spaced en dash for asides', () => {
    expect(smartText('one - two')).toBe('one – two');
    expect(smartText('one -- two')).toBe('one – two');
    expect(smartText('one—two')).toBe('one – two');
    expect(smartText('one — two')).toBe('one – two');
  });

  it('uses en dashes for numeric ranges but leaves dates and words alone', () => {
    expect(smartText('3-5 sentences')).toBe('3–5 sentences');
    expect(smartText('pages 10-20')).toBe('pages 10–20');
    expect(smartText('2026-12-17')).toBe('2026-12-17');
    expect(smartText('COVID-19')).toBe('COVID-19');
    expect(smartText('well-known')).toBe('well-known');
  });

  it('uses a real minus sign for negative numbers', () => {
    expect(smartText('-23%')).toBe('−23%');
    expect(smartText('fell (-4)')).toBe('fell (−4)');
    expect(smartText('a-b')).toBe('a-b');
  });

  it('uses a multiplication sign for dimensions, not hex or lone numbers', () => {
    expect(smartText('1440x900')).toBe(`1440${NBSP}×${NBSP}900`);
    expect(smartText('1440 x 900')).toBe(`1440${NBSP}×${NBSP}900`);
    expect(smartText('0x10')).toBe('0x10');
    expect(smartText('2x faster')).toBe('2x faster');
  });

  it('keeps numbers and units together', () => {
    expect(smartText('40 s median')).toBe(`40${NBSP}s median`);
    expect(smartText('6 months')).toBe(`6${NBSP}months`);
    expect(smartText('5 sentences')).toBe('5 sentences');
  });

  it('is idempotent', () => {
    const samples = [
      'He said "hi" - then left... 3-5 times, -4% on 1440x900 at 40 s.',
      "Marlow Health's '90s app — it's fine",
    ];
    for (const s of samples) {
      const once = smartText(s);
      expect(smartText(once)).toBe(once);
    }
  });
});

describe('parseInline', () => {
  it('parses bold, italic, code and links', () => {
    expect(parseInline('a **b** *c* `d` [e](https://x.y)')).toEqual([
      { t: 'text', v: 'a ' },
      { t: 'strong', c: [{ t: 'text', v: 'b' }] },
      { t: 'text', v: ' ' },
      { t: 'em', c: [{ t: 'text', v: 'c' }] },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'd' },
      { t: 'text', v: ' ' },
      { t: 'link', href: 'https://x.y', c: [{ t: 'text', v: 'e' }] },
    ]);
  });

  it('nests marks', () => {
    expect(parseInline('**a *b* c**')).toEqual([
      {
        t: 'strong',
        c: [
          { t: 'text', v: 'a ' },
          { t: 'em', c: [{ t: 'text', v: 'b' }] },
          { t: 'text', v: ' c' },
        ],
      },
    ]);
  });

  it('treats unmatched marks and escapes as literal text', () => {
    expect(parseInline('2 * 3 and **open')).toEqual([{ t: 'text', v: '2 * 3 and **open' }]);
    expect(parseInline('\\*not em\\*')).toEqual([{ t: 'text', v: '*not em*' }]);
  });

  it('does not apply typography inside code', () => {
    const tokens = inlineTokens('use `"x"` and "y"');
    expect(tokens).toEqual([
      { t: 'text', v: 'use ' },
      { t: 'code', v: '"x"' },
      { t: 'text', v: ' and “y”' },
    ]);
  });

  it('gets quote direction right after a bold boundary', () => {
    const tokens = inlineTokens('**"Bold"** text');
    expect(tokens).toEqual([
      { t: 'strong', c: [{ t: 'text', v: '“Bold”' }] },
      { t: 'text', v: ' text' },
    ]);
  });
});

describe('isSafeUrl', () => {
  it('allows web, mail and relative links', () => {
    for (const u of ['https://a.b', 'http://a.b', 'mailto:a@b.c', '#top', '/x', './x', '../x']) {
      expect(isSafeUrl(u)).toBe(true);
    }
  });
  it('blocks script and data URLs and empty strings', () => {
    for (const u of ['javascript:alert(1)', 'JaVaScRiPt:x', 'data:text/html,x', 'vbscript:x', '', '  ']) {
      expect(isSafeUrl(u)).toBe(false);
    }
  });
});
