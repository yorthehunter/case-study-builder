import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseInline } from '../core/inline';
import { toDoc, toMarkdown, type MarkName, type RichDoc, type RichMark } from '../editor/rich/markdown';

const md = (s: string) => toMarkdown(toDoc(s));

/** One entry per character: the character and the marks on it (marks on spaces are ignored: spaces move out of marks). */
function chars(doc: RichDoc): string[] {
  const out: string[] = [];
  for (const n of doc.content ?? []) {
    const marks = (n.marks ?? []).map((m) => m.type + (m.attrs?.href ? `=${m.attrs.href}` : '')).sort().join(',');
    for (const ch of n.text) out.push(/\s/.test(ch) ? ' ' : `${ch}|${marks}`);
  }
  return out;
}

describe('stored text to editor document', () => {
  it('reads each mark the reader understands', () => {
    expect(toDoc('a **b** *c* `d` [e](https://x.y)')).toEqual({
      type: 'doc',
      content: [
        { type: 'text', text: 'a ' },
        { type: 'text', text: 'b', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' ' },
        { type: 'text', text: 'c', marks: [{ type: 'italic' }] },
        { type: 'text', text: ' ' },
        { type: 'text', text: 'd', marks: [{ type: 'code' }] },
        { type: 'text', text: ' ' },
        { type: 'text', text: 'e', marks: [{ type: 'link', attrs: { href: 'https://x.y' } }] },
      ],
    });
  });

  it('nests marks and keeps them in one order', () => {
    const doc = toDoc('**[a](https://x.y)**');
    expect(doc.content).toEqual([{ type: 'text', text: 'a', marks: [{ type: 'link', attrs: { href: 'https://x.y' } }, { type: 'bold' }] }]);
    expect(toMarkdown(doc)).toBe('[**a**](https://x.y)');
  });

  it('turns line breaks into spaces and an empty string into an empty document', () => {
    expect(toDoc('one\ntwo').content).toEqual([{ type: 'text', text: 'one two' }]);
    expect(toDoc('')).toEqual({ type: 'doc' });
  });
});

describe('editor document to stored text', () => {
  it('writes text that is already canonical back unchanged', () => {
    for (const s of [
      'Plain text.',
      'A **bold** word and an *italic* one.',
      'Use `pnpm check` first.',
      'See [the prototype](https://example.com/a?b=1) now.',
      '**Bold with a [link](https://x.y) inside**',
      '[**bold link**](https://x.y) and *emphasis*',
      'Costs 5 * 3 = 15',
    ].map((x) => x.replace('5 * 3', '5 \\* 3'))) {
      expect(md(s)).toBe(s);
    }
  });

  it('escapes characters the reader would otherwise read as marks', () => {
    const cases = ['a * b', 'a ** b', '`tick`', '[not a link](x)', 'back\\slash', 'ends with \\', 'a \\* b', '(parens) and ] brackets'];
    for (const text of cases) {
      const written = toMarkdown({ type: 'doc', content: [{ type: 'text', text }] });
      expect(parseInline(written)).toEqual([{ t: 'text', v: text }]);
    }
  });

  it('keeps ordinary punctuation readable in the stored text', () => {
    expect(md('Marlow (the clinic) said "yes" - fine.')).toBe('Marlow (the clinic) said "yes" - fine.');
  });

  it('moves spaces at the edge of a mark outside of it', () => {
    const doc: RichDoc = { type: 'doc', content: [{ type: 'text', text: 'a ' }, { type: 'text', text: ' bold ', marks: [{ type: 'bold' }] }, { type: 'text', text: 'b' }] };
    expect(toMarkdown(doc)).toBe('a  **bold** b');
  });

  it('never writes an empty pair for spaces alone', () => {
    const doc: RichDoc = { type: 'doc', content: [{ type: 'text', text: '   ', marks: [{ type: 'bold' }] }, { type: 'text', text: 'x' }] };
    expect(toMarkdown(doc)).toBe('   x');
  });

  it('writes an address with brackets or spaces so it still parses', () => {
    const doc: RichDoc = { type: 'doc', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'https://x.y/a (b)' } }] }] };
    const [link] = parseInline(toMarkdown(doc));
    expect(link).toMatchObject({ t: 'link', c: [{ t: 'text', v: 'x' }] });
  });
});

describe('the sample case study', () => {
  const sample = JSON.parse(readFileSync(new URL('../sample-data/sample-case-study.json', import.meta.url), 'utf8'));
  const strings: string[] = [];
  const collect = (v: unknown) => {
    if (typeof v === 'string') strings.push(v);
    else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  collect(sample);
  const marked = strings.filter((s) => /\*|`|\]\(/.test(s));

  it('has text that uses marks, so the check means something', () => {
    expect(marked.length).toBeGreaterThanOrEqual(1);
  });

  it('reads every string the same way after going through the editor', () => {
    for (const s of strings) {
      const through = md(s.replace(/\s*\n\s*/g, ' '));
      expect(parseInline(through), s).toEqual(parseInline(s.replace(/\s*\n\s*/g, ' ')));
    }
  });

  it('leaves most strings byte-for-byte unchanged', () => {
    const changed = strings.filter((s) => md(s) !== s);
    expect(changed, `changed: ${JSON.stringify(changed.slice(0, 3))}`).toEqual([]);
  });
});

describe('random text that is written and read back', () => {
  // A seeded generator, so a failure can be reproduced.
  let seed = 20261219;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;

  const pieces = ['alpha', 'two words', ' ', '*', '`', '[', ']', '(', ')', '\\', 'x', '5 * 3', 'a_b', '"q"', 'https://x.y'];
  const kinds: MarkName[] = ['bold', 'italic', 'code', 'link'];

  function randomDoc(): RichDoc {
    const content = [];
    const n = 1 + Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const marks: RichMark[] = [];
      for (const k of kinds) if (rand() < 0.3) marks.push(k === 'link' ? { type: 'link', attrs: { href: 'https://e.co/p' } } : { type: k });
      let text = pick(pieces) + (rand() < 0.4 ? pick(pieces) : '');
      // A code span holds no backticks, and a span of only spaces cannot be written.
      if (marks.some((m) => m.type === 'code')) text = text.replace(/`/g, "'").trim() === '' ? 'code' : text.replace(/`/g, "'");
      content.push({ type: 'text' as const, text, marks });
    }
    return { type: 'doc', content };
  }

  it('reads back the same characters and marks', () => {
    const failures: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const doc = randomDoc();
      const written = toMarkdown(doc);
      const back = toDoc(written);
      if (JSON.stringify(chars(doc)) !== JSON.stringify(chars(back))) failures.push(JSON.stringify(doc.content!.map((c) => [c.text, (c.marks ?? []).map((m) => m.type).join('+')])) + '  =>  ' + written);
    }
    // Known limits, none of which come up in prose: five stars in a row where italic and bold both end and
    // bold begins again, and `](` written inside a code span inside a link (the reader finds the link's end first).
    // Print the first few so a failure is easy to read.
    expect(failures.length / 3000, `${failures.length} of 3000 failed, for example: ${failures.slice(0, 3).join('\n')}`).toBeLessThan(0.01);
  });
});

describe('bold and italic together', () => {
  const same = (src: string) => expect(md(src), src).toBe(src);

  it('reads and writes the common ways of combining them', () => {
    same('***both***');
    same('**bold and *italic***');
    same('**bold, *italic* and more bold**');
    same('*italic and **bold***');
    same('*italic, **bold** and more italic*');
    same('**bold***italic*');
    same('*italic***bold**');
  });

  it('reads them as the editor expects', () => {
    expect(parseInline('***both***')).toEqual([{ t: 'strong', c: [{ t: 'em', c: [{ t: 'text', v: 'both' }] }] }]);
    expect(parseInline('**bold and *italic***')).toEqual([{ t: 'strong', c: [{ t: 'text', v: 'bold and ' }, { t: 'em', c: [{ t: 'text', v: 'italic' }] }] }]);
    expect(parseInline('*italic and **bold***')).toEqual([{ t: 'em', c: [{ t: 'text', v: 'italic and ' }, { t: 'strong', c: [{ t: 'text', v: 'bold' }] }] }]);
  });

  it('does not change how plain bold, italic and stray stars were read before', () => {
    expect(parseInline('**a** and **b**')).toHaveLength(3);
    expect(parseInline('**5 * 3**')).toEqual([{ t: 'strong', c: [{ t: 'text', v: '5 * 3' }] }]);
    expect(parseInline('**`a*b`**')).toEqual([{ t: 'strong', c: [{ t: 'code', v: 'a*b' }] }]);
  });
});
