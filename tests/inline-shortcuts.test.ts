import { describe, expect, it } from 'vitest';
import { setFrameText } from '../core';
import { renderArticle } from '../reader/render';
import { emptyDoc } from './helpers';
import { insertLink, shortcutFor, toggleMark } from '../editor/forms/inline-shortcuts';

/** Select the part of `text` between ⟦ and ⟧, as a text field would report it. */
function sel(marked: string) {
  const start = marked.indexOf('⟦');
  const end = marked.indexOf('⟧') - 1;
  return { text: marked.replace('⟦', '').replace('⟧', ''), start, end };
}
/** The reader's HTML for a title written with this inline text. */
const inlineHtml = (text: string) => renderArticle(setFrameText(emptyDoc(), 'title', text));
const run = (marked: string, mark: '**' | '*' | '`') => {
  const { text, start, end } = sel(marked);
  const r = toggleMark(text, start, end, mark);
  return { ...r, selected: r.value.slice(r.start, r.end) };
};

describe('toggleMark', () => {
  it('wraps the selection and keeps it selected', () => {
    const r = run('I made ⟦the flow⟧ shorter', '**');
    expect(r.value).toBe('I made **the flow** shorter');
    expect(r.selected).toBe('the flow');
  });

  it('wraps italic and code', () => {
    expect(run('a ⟦b⟧ c', '*').value).toBe('a *b* c');
    expect(run('a ⟦b⟧ c', '`').value).toBe('a `b` c');
  });

  it('keeps the marks off surrounding spaces (a double-click often selects the trailing space)', () => {
    expect(run('a ⟦word ⟧c', '**').value).toBe('a **word** c');
    expect(run('a⟦ word⟧ c', '*').value).toBe('a *word* c');
  });

  it('takes the mark off when the marks are just outside the selection', () => {
    const r = run('a **⟦b⟧** c', '**');
    expect(r.value).toBe('a b c');
    expect(r.selected).toBe('b');
  });

  it('takes the mark off when the selection includes the marks', () => {
    const r = run('a ⟦**b**⟧ c', '**');
    expect(r.value).toBe('a b c');
    expect(r.selected).toBe('b');
  });

  it('italic does not mistake bold for itself, in either direction', () => {
    expect(run('a **⟦b⟧** c', '*').value).toBe('a ***b*** c');
    expect(run('a *⟦b⟧* c', '**').value).toBe('a ***b*** c');
  });

  it('with nothing selected, inserts a pair and puts the cursor inside', () => {
    const r = toggleMark('ab', 1, 1, '**');
    expect(r.value).toBe('a****b');
    expect(r.start).toBe(3);
    expect(r.end).toBe(3);
  });

  it('does nothing for a selection of only spaces', () => {
    const r = toggleMark('a   b', 1, 4, '**');
    expect(r.value).toBe('a   b');
  });

  it('what it writes, the reader understands', () => {
    expect(inlineHtml(run('so ⟦this⟧ worked', '**').value)).toContain('<strong>this</strong>');
    expect(inlineHtml(run('so ⟦this⟧ worked', '*').value)).toContain('<em>this</em>');
    expect(inlineHtml(run('so ⟦this⟧ worked', '`').value)).toContain('<code>this</code>');
  });
});

describe('insertLink', () => {
  it('turns the selection into a link and selects the address', () => {
    const { text, start, end } = sel('read ⟦the study⟧ now');
    const r = insertLink(text, start, end);
    expect(r.value).toBe('read [the study](https://) now');
    expect(r.value.slice(r.start, r.end)).toBe('https://');
  });

  it('with nothing selected, inserts a link and selects its text', () => {
    const r = insertLink('ab', 1, 1);
    expect(r.value).toBe('a[link text](https://)b');
    expect(r.value.slice(r.start, r.end)).toBe('link text');
  });

  it('once the address is typed, the reader makes it a link', () => {
    const r = insertLink('see the study', 4, 13);
    const typed = r.value.replace('https://', 'https://example.com/a');
    expect(inlineHtml(typed)).toContain('<a href="https://example.com/a"');
  });
});

describe('shortcutFor', () => {
  const key = (k: string, o: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
    key: k,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...o,
  });

  it('uses Cmd on a Mac and Ctrl elsewhere', () => {
    expect(shortcutFor(key('b', { metaKey: true }), true)).toBe('bold');
    expect(shortcutFor(key('b', { ctrlKey: true }), true)).toBeNull();
    expect(shortcutFor(key('i', { ctrlKey: true }), false)).toBe('italic');
    expect(shortcutFor(key('k', { metaKey: true }), false)).toBeNull();
    expect(shortcutFor(key('K', { metaKey: true }), true)).toBe('link');
  });

  it('leaves other combinations alone', () => {
    expect(shortcutFor(key('b'), true)).toBeNull();
    expect(shortcutFor(key('b', { metaKey: true, shiftKey: true }), true)).toBeNull();
    expect(shortcutFor(key('b', { metaKey: true, altKey: true }), true)).toBeNull();
    expect(shortcutFor(key('z', { metaKey: true }), true)).toBeNull();
  });
});
