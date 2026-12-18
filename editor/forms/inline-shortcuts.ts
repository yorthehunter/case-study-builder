/**
 * Keyboard shortcuts for the inline text syntax the reader understands:
 * `**bold**`, `*italic*`, `` `code` `` and `[text](address)`.
 *
 * Pure functions from (text, selection) to (text, selection), so they are
 * tested in Node. The text field applies the result and restores the selection.
 */
export interface TextEdit {
  value: string;
  start: number;
  end: number;
}

export type Mark = '**' | '*' | '`';

/** Move the edges of a selection inward past spaces, so "bold " does not become "**bold **". */
function trimmed(value: string, start: number, end: number): [number, number] {
  while (start < end && /\s/.test(value[start]!)) start++;
  while (end > start && /\s/.test(value[end - 1]!)) end--;
  return [start, end];
}

/** True when the selection is directly inside one pair of `mark`, and not part of a longer run of stars. */
function surroundedBy(value: string, start: number, end: number, mark: Mark): boolean {
  const n = mark.length;
  if (value.slice(start - n, start) !== mark || value.slice(end, end + n) !== mark) return false;
  if (mark === '*') return value[start - 2] !== '*' && value[end + 1] !== '*';
  if (mark === '**') return value[start - 3] !== '*' && value[end + 2] !== '*';
  return true;
}

/** True when the selection itself starts and ends with `mark` (the writer selected "**bold**"). */
function selectionIsWrapped(value: string, start: number, end: number, mark: Mark): boolean {
  const n = mark.length;
  if (end - start < 2 * n + 1) return false;
  const inner = value.slice(start, end);
  if (!inner.startsWith(mark) || !inner.endsWith(mark)) return false;
  if (mark === '*') return !inner.startsWith('**') && !inner.endsWith('**');
  return true;
}

/**
 * Wrap the selection in `mark`, or take the mark off if it is already there.
 * With nothing selected, insert an empty pair and put the cursor inside it.
 */
export function toggleMark(value: string, selStart: number, selEnd: number, mark: Mark): TextEdit {
  const n = mark.length;
  if (selStart === selEnd) {
    return {
      value: value.slice(0, selStart) + mark + mark + value.slice(selEnd),
      start: selStart + n,
      end: selStart + n,
    };
  }
  const [start, end] = trimmed(value, selStart, selEnd);
  if (start === end) return { value, start: selStart, end: selEnd };

  if (selectionIsWrapped(value, start, end, mark)) {
    return {
      value: value.slice(0, start) + value.slice(start + n, end - n) + value.slice(end),
      start,
      end: end - 2 * n,
    };
  }
  if (surroundedBy(value, start, end, mark)) {
    return {
      value: value.slice(0, start - n) + value.slice(start, end) + value.slice(end + n),
      start: start - n,
      end: end - n,
    };
  }
  return {
    value: value.slice(0, start) + mark + value.slice(start, end) + mark + value.slice(end),
    start: start + n,
    end: end + n,
  };
}

const LINK_PLACEHOLDER = 'https://';

/**
 * Make the selection a link and select the address, ready to type or paste.
 * With nothing selected, insert a link and select its text.
 */
export function insertLink(value: string, selStart: number, selEnd: number): TextEdit {
  const [start, end] = selStart === selEnd ? [selStart, selEnd] : trimmed(value, selStart, selEnd);
  const text = start === end ? 'link text' : value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  const out = `${before}[${text}](${LINK_PLACEHOLDER})${after}`;
  if (start === end) return { value: out, start: start + 1, end: start + 1 + text.length };
  const addressStart = start + 1 + text.length + 2;
  return { value: out, start: addressStart, end: addressStart + LINK_PLACEHOLDER.length };
}

/** Which shortcut, if any, a key press is. `mod` is Cmd on a Mac, Ctrl elsewhere. */
export function shortcutFor(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }, mac: boolean): 'bold' | 'italic' | 'link' | null {
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod || e.altKey || e.shiftKey) return null;
  switch (e.key.toLowerCase()) {
    case 'b':
      return 'bold';
    case 'i':
      return 'italic';
    case 'k':
      return 'link';
    default:
      return null;
  }
}
