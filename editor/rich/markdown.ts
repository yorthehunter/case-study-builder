/**
 * Converting between the stored text (the reader's tiny Markdown subset) and
 * the inline-only document the rich text field edits.
 *
 * - Reading uses the reader's own `parseInline`, so the editor and the page
 *   agree on what a string means.
 * - Writing is the inverse: `**bold**`, `*italic*`, `` `code` `` and
 *   `[text](address)`, escaped so the reader reads the text back unchanged.
 *
 * No DOM and no editor library, so it is tested in Node. The shapes below are
 * the subset of ProseMirror JSON the field uses.
 */
import { parseInline, type Inline } from '../../core/inline';

export type MarkName = 'link' | 'bold' | 'italic' | 'code';

export interface RichMark {
  type: MarkName;
  attrs?: { href?: string };
}

export interface RichText {
  type: 'text';
  text: string;
  marks?: RichMark[];
}

/** The whole document: one run of inline text, no paragraphs or other blocks. */
export interface RichDoc {
  type: 'doc';
  content?: RichText[];
}

/** Nesting order when writing: a link wraps bold, which wraps italic, which wraps code. */
const ORDER: readonly MarkName[] = ['link', 'bold', 'italic', 'code'];

// ------------------------------------------------------------------ reading

/**
 * Stored text to editor document. Line breaks become spaces: the reader folds
 * them into one space anyway, and a paragraph here is a single run of text.
 */
export function toDoc(src: string): RichDoc {
  const content: RichText[] = [];
  const walk = (tokens: Inline[], marks: RichMark[]) => {
    for (const tok of tokens) {
      switch (tok.t) {
        case 'text':
          push(tok.v, marks);
          break;
        case 'code':
          push(tok.v, [...marks, { type: 'code' }]);
          break;
        case 'strong':
          walk(tok.c, [...marks, { type: 'bold' }]);
          break;
        case 'em':
          walk(tok.c, [...marks, { type: 'italic' }]);
          break;
        case 'link':
          walk(tok.c, [...marks, { type: 'link', attrs: { href: tok.href } }]);
          break;
      }
    }
  };
  const push = (raw: string, marks: RichMark[]) => {
    const text = raw.replace(/\s*\n\s*/g, ' ');
    if (!text) return;
    const sorted = sortMarks(marks);
    const last = content[content.length - 1];
    if (last && sameMarks(last.marks ?? [], sorted)) last.text += text;
    else content.push(sorted.length ? { type: 'text', text, marks: sorted } : { type: 'text', text });
  };
  walk(parseInline(src), []);
  return content.length ? { type: 'doc', content } : { type: 'doc' };
}

function sortMarks(marks: RichMark[]): RichMark[] {
  const seen = new Set<MarkName>();
  const unique = marks.filter((m) => (seen.has(m.type) ? false : (seen.add(m.type), true)));
  return unique.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
}

function sameMark(a: RichMark, b: RichMark): boolean {
  return a.type === b.type && (a.attrs?.href ?? '') === (b.attrs?.href ?? '');
}

function sameMarks(a: RichMark[], b: RichMark[]): boolean {
  return a.length === b.length && a.every((m, i) => sameMark(m, b[i]!));
}

// ------------------------------------------------------------------ writing

const SPECIAL = '\\`*[]()';

/** Escape text so `parseInline` reads it back as the same characters. */
function escapeText(text: string, inLink: boolean): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (ch === '\\') {
      // A backslash only needs doubling when it would otherwise escape what follows,
      // which includes a mark that closes after trailing spaces move out of it.
      out += next === undefined || SPECIAL.includes(next) || text.slice(i + 1).trim() === '' ? '\\\\' : '\\';
    } else if (ch === '`' || ch === '*' || ch === '[') {
      out += '\\' + ch;
    } else if (inLink && ch === ']') {
      out += '\\]';
    } else if (inLink && ch === '(' && out.endsWith(']')) {
      out += '\\(';
    } else {
      out += ch;
    }
  }
  return out;
}

function open(mark: RichMark): string {
  switch (mark.type) {
    case 'link':
      return '[';
    case 'bold':
      return '**';
    case 'italic':
      return '*';
    case 'code':
      return '`';
  }
}

function close(mark: RichMark): string {
  switch (mark.type) {
    case 'link':
      return `](${(mark.attrs?.href ?? '').replace(/\)/g, '%29').replace(/\s/g, '%20')})`;
    default:
      return open(mark);
  }
}

/**
 * Editor document to stored text. Spaces at the edge of a marked run are moved
 * outside the marks, so it writes `**bold** text` and never `**bold **text`.
 */
export function toMarkdown(doc: RichDoc): string {
  const nodes = doc.content ?? [];
  let out = '';
  let stack: RichMark[] = [];

  const closeTo = (keep: number) => {
    if (stack.length <= keep) return;
    const trailing = /\s*$/.exec(out)![0];
    out = out.slice(0, out.length - trailing.length);
    for (let i = stack.length - 1; i >= keep; i--) out += close(stack[i]!);
    out += trailing;
    stack = stack.slice(0, keep);
  };

  /** How many runs in a row, from `from`, still carry this mark. */
  const extent = (m: RichMark, from: number): number => {
    let n = 0;
    while (from + n < nodes.length && (nodes[from + n]!.marks ?? []).some((x) => sameMark(x, m))) n++;
    return n;
  };

  nodes.forEach((node, k) => {
    const marks = sortMarks(node.marks ?? []);
    let text = node.text;
    const spacesOnly = text.trim() === '';

    // Marks already open stay open while the next run still has them, whatever
    // their canonical order, so a link inside bold does not split the bold in two.
    let common = 0;
    while (common < stack.length && marks.some((m) => sameMark(m, stack[common]!))) common++;
    // Code is always the innermost mark: nothing can be written inside a code span.
    const codeAt = stack.findIndex((m) => m.type === 'code');
    if (codeAt >= 0 && codeAt < common && marks.some((m) => m.type !== 'code' && !stack.some((s) => sameMark(s, m)))) common = codeAt;
    closeTo(common);

    // Spaces alone never open a mark: that would write an empty pair.
    const fresh = spacesOnly ? [] : marks.filter((m) => !stack.some((s) => sameMark(s, m)));
    if (fresh.length > 0) {
      // The mark that lasts longest goes outermost, so the others close first and do not need reopening.
      // Code stays innermost, and ties keep the usual order.
      fresh.sort((a, b) => (a.type === 'code' ? 1 : b.type === 'code' ? -1 : extent(b, k) - extent(a, k)));
      // Bold and italic opened together are read as `***`: bold first, then italic. The other way round is not readable.
      const bi = fresh.findIndex((m) => m.type === 'bold');
      const ii = fresh.findIndex((m) => m.type === 'italic');
      if (bi >= 0 && ii >= 0 && ii < bi) fresh.splice(ii, 0, ...fresh.splice(bi, 1));
      const lead = /^\s*/.exec(text)![0];
      out += lead;
      text = text.slice(lead.length);
      for (const m of fresh) {
        out += open(m);
        stack.push(m);
      }
    }
    const inCode = stack.some((m) => m.type === 'code');
    const inLink = stack.some((m) => m.type === 'link');
    out += inCode ? text.replace(/`/g, "'") : escapeText(text, inLink);
  });
  closeTo(0);
  return out;
}
