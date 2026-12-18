/**
 * Inline text: a tiny Markdown subset plus the smart-typography pass.
 *
 * Writers type plain characters. Curly quotes, real dashes, ellipses,
 * minus signs, dimension signs and non-breaking spaces are applied here,
 * at render time, so the stored text stays clean and AI-friendly.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] };

/** Allow only web, mail, and in-page/relative links. Blocks javascript: and friends. */
export function isSafeUrl(url: string): boolean {
  const u = url.trim();
  if (u === '') return false;
  if (u.startsWith('#') || u.startsWith('/') || u.startsWith('./') || u.startsWith('../')) return true;
  return /^(https?:|mailto:)/i.test(u);
}

const ESCAPABLE = '\\`*[]()';

function indexOfSingleStar(s: string, from: number): number {
  for (let j = from; j < s.length; j++) {
    if (s[j] === '\\') {
      j++;
      continue;
    }
    if (s[j] === '*') {
      if (s[j + 1] === '*') {
        j++;
        continue;
      }
      return j;
    }
  }
  return -1;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  let i = 0;
  const flush = () => {
    if (buf) {
      out.push({ t: 'text', v: buf });
      buf = '';
    }
  };
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '\\' && i + 1 < src.length && ESCAPABLE.includes(src[i + 1]!)) {
      buf += src[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const j = src.indexOf('`', i + 1);
      if (j > i + 1) {
        flush();
        out.push({ t: 'code', v: src.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
    }
    if (ch === '*' && src[i + 1] === '*') {
      const j = src.indexOf('**', i + 2);
      if (j > i + 2) {
        flush();
        out.push({ t: 'strong', c: parseInline(src.slice(i + 2, j)) });
        i = j + 2;
        continue;
      }
    }
    if (ch === '*') {
      const j = indexOfSingleStar(src, i + 1);
      if (j > i + 1) {
        flush();
        out.push({ t: 'em', c: parseInline(src.slice(i + 1, j)) });
        i = j + 1;
        continue;
      }
    }
    if (ch === '[') {
      const close = src.indexOf('](', i + 1);
      if (close > i) {
        const end = src.indexOf(')', close + 2);
        if (end > close) {
          flush();
          out.push({
            t: 'link',
            href: src.slice(close + 2, end),
            c: parseInline(src.slice(i + 1, close)),
          });
          i = end + 1;
          continue;
        }
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

// ---------------------------------------------------------- smart typography

const OPENERS = new Set(['(', '[', '{', '<', '–', '—', '‘', '“', '/']);
const NBSP = '\u00a0';
const UNITS =
  'px|rem|em|ms|s|sec|min|h|hr|hrs|kb|mb|gb|pt|seconds?|minutes?|hours?|days?|weeks?|months?|years?';

function isOpeningContext(prev: string): boolean {
  return prev === '' || /\s/.test(prev) || OPENERS.has(prev);
}

/**
 * Apply typographic replacements to plain text. `prev` is the last visible
 * character before this text (across inline marks), so quote direction is
 * right even when a quote follows a bold or link boundary.
 * Idempotent: running it twice gives the same result.
 */
export function smartText(input: string, prev = ''): string {
  let s = input;

  // Dashes and ellipses first, so quote context sees final characters.
  s = s.replace(/\s*—\s*/g, ' – '); // house style: spaced en dash for asides
  s = s.replace(/\s+--\s+|\s*--\s*/g, ' – ');
  s = s.replace(/ - /g, ' – ');
  s = s.replace(/\.{3}/g, '…');
  s = s.replace(/(?<![\d-])(\d{1,4})-(\d{1,4})(?![\d-])/g, '$1–$2'); // ranges, not dates
  s = s.replace(/(^|[\s([])-(?=\d)/g, '$1−'); // minus sign
  s = s.replace(/(?<![\w.])(?!0x)(\d+(?:\.\d+)?)\s?x\s?(\d+(?:\.\d+)?)(?!\w)/g, `$1${NBSP}×${NBSP}$2`);
  s = s.replace(new RegExp(`(\\d) (?=(?:${UNITS})\\b)`, 'gi'), `$1${NBSP}`);

  // Quotes, character by character, with context.
  let out = '';
  let last = prev;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const next = s[i + 1] ?? '';
    let rep = ch;
    if (ch === '"') {
      rep = isOpeningContext(last) && next !== '' && !/\s/.test(next) ? '“' : '”';
    } else if (ch === "'") {
      if (/[\p{L}\p{N}]/u.test(last)) rep = '’'; // apostrophe or closing quote
      else if (/\d\d/.test(s.slice(i + 1, i + 3))) rep = '’'; // '90s
      else if (isOpeningContext(last) && next !== '' && !/\s/.test(next)) rep = '‘';
      else rep = '’';
    }
    out += rep;
    last = rep;
  }
  return out;
}

/** Parse, then apply smart typography to text nodes in reading order. */
export function inlineTokens(src: string): Inline[] {
  let prev = '';
  const walk = (tokens: Inline[]): Inline[] =>
    tokens.map((tok): Inline => {
      switch (tok.t) {
        case 'text': {
          const v = smartText(tok.v, prev);
          if (v) prev = v[v.length - 1]!;
          return { t: 'text', v };
        }
        case 'code':
          prev = 'x';
          return tok;
        case 'strong':
          return { t: 'strong', c: walk(tok.c) };
        case 'em':
          return { t: 'em', c: walk(tok.c) };
        case 'link':
          return { t: 'link', href: tok.href, c: walk(tok.c) };
      }
    });
  return walk(parseInline(src));
}
