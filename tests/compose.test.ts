import { getSchema } from '@tiptap/core';
import { history, redo, undo } from '@tiptap/pm/history';
import { Fragment, Slice } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Command, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { newDocument, parseCaseStudy, type CaseStudyDoc, type CaseStudyInput } from '../core';
import { insertBlocks, insertSection, insertWriting, lineOf, makeBlocks, menuItems, type ImageKind } from '../editor/compose/insert';
import { pasteLines, pressBackspace, pressDelete, pressEnter, readPasted, selectLine, shortcut, wholeBlocks } from '../editor/compose/keys';
import { promptFor, prompts } from '../editor/compose/prompts';
import { composeExtensions, pageRules } from '../editor/compose/schema';
import { fromCompose, toCompose, type ComposeNode } from '../editor/compose/shape';
import { applyItem, chooseSlash, closeSlash, moveSlash, openSlash, slashItems, slashPlugin, slashState } from '../editor/compose/slash';
import { emptyDoc, parseOrThrow, sample } from './helpers';

const schema = getSchema(composeExtensions());

const image = { src: 'images/a.png', alt: 'A', width: 1200, height: 800, caption: 'A' };

/** Every block type, and the awkward cases: waiting on the writer, emptied, and marks that could be rewritten. */
function awkward(): CaseStudyDoc {
  return parseOrThrow({
    schema: 'case-study/1',
    id: 'cs_awkward',
    sourceNotes: 'keep me',
    frame: {
      title: 'A title with *italic* and a lone * star',
      subtitle: 'Subtitle',
      meta: { role: 'Designer', shipped: false },
      summary: 'Summary.',
      footer: { contact: { label: 'Email', url: 'mailto:a@example.com' } },
      provenance: { title: { origin: 'ai', status: 'draft' } },
    },
    sections: [
      {
        id: 's_1',
        kind: 'overview',
        headline: 'People gave up at step three',
        blocks: [
          { id: 'b_1', type: 'paragraph', text: '__not bold__, a * b, [x](javascript:alert(1)) and **bold *both*** text', origin: 'ai', status: 'draft' },
          { id: 'b_2', type: 'paragraph', text: '', status: 'needsInput', origin: 'ai' },
          { id: 'b_3', type: 'figure', ...image },
          { id: 'b_4', type: 'metric', value: '1', label: 'a' },
          { id: 'b_5', type: 'metric', value: '2', label: 'b' },
          { id: 'b_6', type: 'break' },
          { id: 'b_7', type: 'paragraph', text: 'Two\nlines in the file' },
        ],
      },
      {
        id: 's_2',
        kind: 'impact',
        blocks: [
          { id: 'b_8', type: 'list', items: ['one', 'two'] },
          { id: 'b_9', type: 'quote', text: 'Said', speaker: 'Someone' },
          { id: 'b_10', type: 'compare', before: image, after: image },
          { id: 'b_11', type: 'gallery', items: [image, image, image] },
          { id: 'b_12', type: 'decision', question: 'Q', options: [{ label: 'A' }, { label: 'B' }], choice: 'A', reason: 'R' },
          { id: 'b_13', type: 'prototype', url: 'javascript:alert(1)', title: 'P' },
        ],
      },
      { id: 's_3', kind: 'tools', blocks: [] },
    ],
  } satisfies CaseStudyInput);
}

/** A writer at the page: the editor state with the same rules the view uses. */
function page(doc: CaseStudyDoc) {
  let base = doc;
  let state = EditorState.create({ doc: schema.nodeFromJSON(toCompose(doc)), plugins: [history(), pageRules(), slashPlugin()] });
  const dispatch = (tr: Transaction) => {
    state = state.apply(tr);
    base = fromCompose(state.doc.toJSON() as ComposeNode, base);
  };
  /** The position inside the nth line of a kind, `offset` characters in (-1 for its end). */
  const at = (type: string, n = 0, offset = -1) => {
    const found: { pos: number; size: number }[] = [];
    state.doc.descendants((node, pos) => {
      if (node.type.name === type) found.push({ pos: pos + 1, size: node.content.size });
    });
    const line = found[n]!;
    return line.pos + (offset < 0 ? line.size : offset);
  };
  return {
    get doc() {
      return base;
    },
    get state() {
      return state;
    },
    at,
    /** Put the cursor at the end of a line, or `offset` characters into it. */
    go(type: string, n = 0, offset = -1) {
      this.select(at(type, n, offset));
    },
    /** The kind and words of the line the cursor is on. */
    get here() {
      const { parent } = state.selection.$from;
      return [parent.type.name, parent.textContent];
    },
    select(from: number, to = from) {
      dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    },
    type(text: string) {
      // The space after "-" and the like is what the view would hand to the shortcuts.
      for (const ch of text) {
        const { from, to } = state.selection;
        dispatch(openSlash(state, from, to, ch) ?? shortcut(state, from, to, ch) ?? state.tr.insertText(ch));
      }
    },
    press(command: Command) {
      return command(state, dispatch);
    },
    dispatch,
  };
}

const blocks = (doc: CaseStudyDoc, section = 0) => doc.sections[section]!.blocks;
const texts = (doc: CaseStudyDoc, section = 0) => blocks(doc, section).map((b) => (b.type === 'paragraph' ? b.text : b.type));

describe('the case study on the page and back', () => {
  it.each([
    ['the sample', sample()],
    ['an empty one', emptyDoc()],
    ['a new one', newDocument('cs_new')],
    ['every block type and awkward text', awkward()],
  ])('comes back as the same object: %s', (_name, doc) => {
    const node = schema.nodeFromJSON(toCompose(doc));
    node.check(); // the built page has the shape the editor allows
    expect(fromCompose(node.toJSON() as ComposeNode, doc)).toBe(doc);
    // Opening it does not count as an edit, even with the rules running.
    expect(page(doc).doc).toBe(doc);
  });

  it('has a place to type in an empty section, stored only once something is typed', () => {
    const p = page(newDocument('cs_new'));
    expect(blocks(p.doc)).toEqual([]);
    p.go('paragraph');
    p.type('Hello');
    expect(blocks(p.doc)).toEqual([{ id: 'b_1', type: 'paragraph', text: 'Hello', origin: 'human', status: 'confirmed' }]);
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });
});

describe('typing', () => {
  it('writes the title, and leaves the rest as the same objects', () => {
    const before = sample();
    const p = page(before);
    p.go('title');
    p.type('!');
    expect(p.doc.frame.title).toBe(`${before.frame.title}!`);
    expect(p.doc.sections).toBe(before.sections);
  });

  it('writes the header, and removes what is emptied', () => {
    const p = page(newDocument('cs_new'));
    p.go('subtitle');
    p.type('A booking app');
    p.go('metaField', 0);
    p.type('Designer');
    p.go('metaField', 3);
    p.type('6 months');
    p.go('summary');
    p.type('It worked.');
    expect(p.doc.frame).toMatchObject({ subtitle: 'A booking app', meta: { role: 'Designer', timeline: '6 months' }, summary: 'It worked.' });
    expect(parseCaseStudy(p.doc).ok).toBe(true);
    p.select(p.at('subtitle', 0, 0), p.at('subtitle'));
    p.dispatch(p.state.tr.deleteSelection());
    expect('subtitle' in p.doc.frame).toBe(false);
  });

  it('writes a headline, and removes it when emptied', () => {
    const p = page(newDocument('cs_new'));
    p.go('headline');
    p.type('People gave up');
    expect(p.doc.sections[0]!.headline).toBe('People gave up');
    p.select(p.at('headline', 0, 0), p.at('headline'));
    p.dispatch(p.state.tr.deleteSelection());
    expect('headline' in p.doc.sections[0]!).toBe(false);
  });

  it('writes a paragraph, keeps who wrote it, and touches only its section', () => {
    const before = awkward();
    const p = page(before);
    p.go('paragraph');
    p.type(' more');
    expect(blocks(p.doc)[0]).toMatchObject({ id: 'b_1', origin: 'ai', status: 'draft' });
    expect((blocks(p.doc)[0] as { text: string }).text).toContain('more');
    expect(p.doc.sections[1]).toBe(before.sections[1]);
    expect(blocks(p.doc)[2]).toBe(blocks(before)[2]);
    expect(p.doc.sourceNotes).toBe('keep me');
  });

  it('writes list items and a quote, and keeps their other fields', () => {
    const before = awkward();
    const p = page(before);
    p.go('listItem', 1);
    p.type('!');
    p.go('quoteSpeaker');
    p.type(' Else');
    expect(blocks(p.doc, 1)[0]).toEqual({ ...blocks(before, 1)[0], items: ['one', 'two!'] });
    expect(blocks(p.doc, 1)[1]).toEqual({ ...blocks(before, 1)[1], speaker: 'Someone Else' });
    expect(blocks(p.doc, 1)[2]).toBe(blocks(before, 1)[2]);
  });

  it('stores bold as the reader reads it', () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('very good');
    p.dispatch(p.state.tr.addMark(p.at('paragraph', 0, 0), p.at('paragraph', 0, 4), schema.marks.bold!.create()));
    expect(texts(p.doc)).toEqual(['**very** good']);
  });

  it('makes a block that waited on the writer theirs', () => {
    const p = page(awkward());
    p.go('paragraph', 1);
    p.type('I watched five people do it.');
    expect(blocks(p.doc)[1]).toMatchObject({ id: 'b_2', origin: 'human', status: 'confirmed' });
  });
});

describe('Enter', () => {
  const written = () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('OneTwo');
    return p;
  };

  it('at the end starts a new paragraph, which is stored once typed in', () => {
    const p = written();
    p.press(pressEnter);
    expect(texts(p.doc)).toEqual(['OneTwo']);
    p.type('Three');
    expect(texts(p.doc)).toEqual(['OneTwo', 'Three']);
    expect(blocks(p.doc).map((b) => b.id)).toEqual(['b_1', 'b_2']);
  });

  it('in the middle splits, and the second half keeps who wrote it', () => {
    const p = page(awkward());
    p.go('paragraph', 0, 4);
    p.press(pressEnter);
    const [first, second] = blocks(p.doc);
    expect(first).toMatchObject({ id: 'b_1', origin: 'ai', status: 'draft' });
    expect(second).toMatchObject({ type: 'paragraph', origin: 'ai', status: 'draft' });
    expect(second!.id).not.toBe('b_1');
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('at the start leaves the text its id', () => {
    const p = written();
    p.go('paragraph', 0, 0);
    p.press(pressEnter);
    expect(blocks(p.doc).map((b) => b.id)).toEqual(['b_1']);
    expect(texts(p.doc)).toEqual(['OneTwo']);
  });

  it('moves from each part of the header to the next, then into the first section', () => {
    const p = page(newDocument('cs_new'));
    p.go('title');
    const seen = [];
    for (let i = 0; i < 10; i++) {
      p.press(pressEnter);
      seen.push(p.here[0]);
    }
    expect(seen).toEqual(['subtitle', ...Array(6).fill('metaField'), 'summary', 'headline', 'paragraph']);
    expect(p.doc).toEqual(newDocument('cs_new'));
  });

  it('under a headline that sits on a picture opens a line', () => {
    const base = newDocument('cs_new');
    const p = page({ ...base, sections: [{ ...base.sections[0]!, blocks: [{ id: 'b_1', type: 'break', origin: 'human', status: 'confirmed' }] }] });
    p.go('headline');
    p.press(pressEnter);
    p.type('Above the break');
    expect(blocks(p.doc).map((x) => x.type)).toEqual(['paragraph', 'break']);
  });
});

describe('lists', () => {
  const list = () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('- One');
    p.press(pressEnter);
    p.type('Two');
    return p;
  };

  it('starts from "- " or "1. ", and Enter adds an item', () => {
    const p = list();
    expect(blocks(p.doc)).toEqual([{ id: 'b_1', type: 'list', style: 'bullet', items: ['One', 'Two'], origin: 'human', status: 'confirmed' }]);
    const n = page(newDocument('cs_new'));
    n.go('paragraph');
    n.type('1. First');
    expect(blocks(n.doc)[0]).toMatchObject({ type: 'list', style: 'numbered', items: ['First'] });
  });

  it('is left with Enter on an empty item', () => {
    const p = list();
    p.press(pressEnter);
    p.press(pressEnter);
    p.type('After');
    expect(blocks(p.doc).map((b) => b.type)).toEqual(['list', 'paragraph']);
    expect(blocks(p.doc)[0]).toMatchObject({ items: ['One', 'Two'] });
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('splits in two when an empty item in the middle is left', () => {
    const p = list();
    p.go('listItem', 0);
    p.press(pressEnter);
    p.press(pressEnter);
    p.type('Between');
    expect(blocks(p.doc).map((b) => b.type)).toEqual(['list', 'paragraph', 'list']);
    expect(new Set(blocks(p.doc).map((b) => b.id)).size).toBe(3);
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('joins items with Backspace, and turns the first back into a paragraph', () => {
    const p = list();
    p.go('listItem', 1, 0);
    p.press(pressBackspace);
    expect(blocks(p.doc)[0]).toMatchObject({ items: ['OneTwo'] });
    p.go('listItem', 0, 0);
    p.press(pressBackspace);
    expect(blocks(p.doc)).toMatchObject([{ type: 'paragraph', text: 'OneTwo' }]);
  });

  it('takes the words of a paragraph under it with Backspace', () => {
    const p = list();
    p.press(pressEnter);
    p.press(pressEnter);
    p.type('!');
    p.go('paragraph', 0, 0);
    p.press(pressBackspace);
    expect(blocks(p.doc)).toMatchObject([{ type: 'list', items: ['One', 'Two!'] }]);
    expect(p.here).toEqual(['listItem', 'Two!']);
    expect(p.state.selection.$from.parentOffset).toBe(3);
  });

  it('gives each pasted line its own item', () => {
    const p = list();
    p.dispatch(pasteLines(p.state, ' and\nThree\n\nFour')!);
    expect(blocks(p.doc)[0]).toMatchObject({ items: ['One', 'Twoand', 'Three', 'Four'] });
  });
});

describe('quotes', () => {
  const quote = () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('> I gave up');
    p.press(pressEnter);
    p.type('Patient 7');
    return p;
  };

  it('starts from "> ", and Enter moves to who said it, then on', () => {
    const p = quote();
    p.press(pressEnter);
    p.type('Then');
    expect(blocks(p.doc)).toMatchObject([
      { type: 'quote', text: 'I gave up', speaker: 'Patient 7' },
      { type: 'paragraph', text: 'Then' },
    ]);
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('is not broken apart by Backspace or Delete', () => {
    const p = quote();
    const before = p.doc;
    p.go('quoteText', 0, 0);
    expect(p.press(pressBackspace)).toBe(true);
    p.go('quoteSpeaker', 0, 0);
    expect(p.press(pressBackspace)).toBe(true);
    expect(p.here).toEqual(['quoteText', 'I gave up']);
    p.go('quoteText');
    expect(p.press(pressDelete)).toBe(true);
    expect(p.doc).toBe(before);
  });

  it('goes with Backspace once it is empty', () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('> ');
    expect(blocks(p.doc)).toEqual([]);
    p.press(pressBackspace);
    expect(p.here).toEqual(['paragraph', '']);
  });
});

describe('Backspace and Delete', () => {
  it('joins a paragraph to the one above', () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('One');
    p.press(pressEnter);
    p.type('Two');
    p.go('paragraph', 1, 0);
    expect(p.press(pressBackspace)).toBe(false); // the editor's usual join takes it
  });

  it('never takes a picture or a heading with it', () => {
    const p = page(awkward());
    const before = p.doc;
    p.go('paragraph', 2, 0); // "Two lines", right after the break
    expect(p.press(pressBackspace)).toBe(true);
    expect(p.doc).toBe(before);
    p.go('paragraph', 0, 0); // the first paragraph, under the headline
    expect(p.press(pressBackspace)).toBe(true);
    expect(p.doc).toBe(before);
    p.go('headline', 0, 0);
    expect(p.press(pressBackspace)).toBe(true);
    expect(p.doc).toBe(before);
  });

  it('removes an empty paragraph under a picture or break', () => {
    const p = page(awkward());
    p.go('paragraph', 2, 0);
    p.press(pressEnter); // an empty paragraph between the break and "Two lines"
    const size = p.state.doc.content.size;
    p.go('paragraph', 2, 0);
    expect(p.press(pressBackspace)).toBe(true);
    expect(p.state.doc.content.size).toBe(size - 2);
    expect(blocks(p.doc).map((b) => b.id)).toEqual(['b_1', 'b_2', 'b_3', 'b_4', 'b_5', 'b_6', 'b_7']);
  });
});

describe('the fixed shape', () => {
  it('refuses a deletion that would take locked pieces', () => {
    const p = page(sample());
    const before = p.doc;
    p.dispatch(p.state.tr.delete(0, p.state.doc.content.size));
    expect(p.doc).toBe(before);
    // From a paragraph to one in a later section, across pictures and section edges.
    p.select(p.at('paragraph', 0, 0), p.at('paragraph', 4));
    p.dispatch(p.state.tr.deleteSelection());
    expect(p.doc).toBe(before);
  });

  it('selects only the current line with select all', () => {
    const p = page(sample());
    p.go('paragraph', 0, 2);
    p.press(selectLine);
    expect([p.state.selection.from, p.state.selection.to]).toEqual([p.at('paragraph', 0, 0), p.at('paragraph')]);
  });

  it('gives a pasted copy of a paragraph its own id', () => {
    const p = page(awkward());
    const copy = schema.nodes.paragraph!.create({ blockId: 'b_1', origin: 'ai', status: 'draft' }, schema.text('copy'));
    p.dispatch(p.state.tr.insert(p.at('paragraph', 2) + 1, copy));
    const ids = p.doc.sections.flatMap((s) => s.blocks.map((b) => b.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe('b_1');
    expect(blocks(p.doc).at(-1)).toMatchObject({ text: 'copy', origin: 'ai', status: 'draft' });
  });
});

describe('undo', () => {
  it('brings back what was removed, block and all', () => {
    const before = awkward();
    const p = page(before);
    const quote = p.state.doc.content;
    let at = 0;
    p.state.doc.descendants((node, pos) => {
      if (node.type.name === 'quote') at = pos;
    });
    p.dispatch(p.state.tr.delete(at, at + p.state.doc.nodeAt(at)!.nodeSize));
    expect(blocks(p.doc, 1).map((b) => b.type)).not.toContain('quote');
    p.press(undo);
    expect(p.state.doc.content.eq(quote)).toBe(true);
    expect(blocks(p.doc, 1)).toEqual(blocks(before, 1));
  });
});

describe('prompts', () => {
  const asked = (doc: CaseStudyDoc) => {
    const state = EditorState.create({ doc: schema.nodeFromJSON(toCompose(doc)), plugins: [prompts()] });
    const out: string[] = [];
    state.doc.descendants((node, pos) => {
      if (node.isTextblock && !node.content.size) out.push(`${node.type.name}: ${promptFor(node, state.doc.resolve(pos), false)}`);
    });
    return out;
  };

  it('ask an empty section for what it needs', () => {
    const lines = asked(newDocument('cs_new'));
    expect(lines[0]).toMatch(/^title: Title/);
    expect(lines.filter((l) => l.startsWith('paragraph: ') && l.length > 40)).toHaveLength(5);
  });

  it('say when a block waits on the writer', () => {
    expect(asked(awkward()).some((l) => l.startsWith('paragraph: Waiting on you'))).toBe(true);
  });
});

describe('adding from the page', () => {
  const fresh = () => newDocument('cs_new');
  /** The line the cursor is on. */
  const line = (p: ReturnType<typeof page>) => lineOf(p.state.doc, p.state.selection.from)!;
  const add = (p: ReturnType<typeof page>, ...types: Parameters<typeof makeBlocks>[1][number]['type'][]) =>
    p.dispatch(insertBlocks(p.state, line(p), makeBlocks(p.state.doc, types.map((type) => ({ type })))));
  const types = (doc: CaseStudyDoc, section = 0) => blocks(doc, section).map((b) => b.type);

  it('offers the side panel’s blocks, and the sections the page does not have', () => {
    const items = menuItems(page(fresh()).state.doc);
    expect(items.filter((i) => i.kind !== 'section').map((i) => i.type)).toEqual(['paragraph', 'list', 'quote', 'figure', 'compare', 'gallery', 'decision', 'metric', 'prototype', 'break']);
    const sections = items.filter((i) => i.kind === 'section').map((i) => i.type);
    expect(sections).toContain('validation');
    expect(sections).not.toContain('impact');
  });

  it('narrows the list by the start of words', () => {
    const doc = page(fresh()).state.doc;
    const found = (q: string) => menuItems(doc, q).map((i) => i.type);
    expect(found('qu')).toEqual(['quote']);
    expect(found('image')).toEqual(['figure', 'compare', 'gallery']);
    expect(found('divider')).toEqual(['break']);
    expect(found('zzz')).toEqual([]);
  });

  it('puts a block in place of an empty line, with a line to write on after it', () => {
    const p = page(fresh());
    p.go('paragraph');
    add(p, 'decision');
    expect(types(p.doc)).toEqual(['decision']);
    // The cursor starts in the block, and the line below it is there to write on.
    expect(p.here).toEqual(['question', '']);
    p.type('Which?');
    p.go('paragraph');
    p.type('Then');
    expect(types(p.doc)).toEqual(['decision', 'paragraph']);
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('puts a block below a line that has words', () => {
    const p = page(fresh());
    p.go('paragraph');
    p.type('First');
    add(p, 'break');
    p.type('Second');
    expect(types(p.doc)).toEqual(['paragraph', 'break', 'paragraph']);
    expect(texts(p.doc)).toEqual(['First', 'break', 'Second']);
  });

  it('puts a block added at the headline at the top of the section', () => {
    const p = page(fresh());
    p.go('paragraph');
    p.type('Body');
    p.go('headline');
    add(p, 'metric');
    expect(types(p.doc)).toEqual(['metric', 'paragraph']);
  });

  it('joins a metric to the row it lands beside', () => {
    const p = page(fresh());
    p.go('paragraph');
    add(p, 'metric');
    add(p, 'metric');
    expect(types(p.doc)).toEqual(['metric', 'metric']);
    let rows = 0;
    p.state.doc.descendants((n) => void (n.type.name === 'metrics' && rows++));
    expect(rows).toBe(1);
  });

  it('adds several pictures at once', () => {
    const p = page(fresh());
    p.go('paragraph');
    p.dispatch(insertBlocks(p.state, line(p), makeBlocks(p.state.doc, [{ type: 'figure', with: image }, { type: 'figure', with: image }])));
    expect(blocks(p.doc).map((b) => [b.id, b.type])).toEqual([['b_1', 'figure'], ['b_2', 'figure']]);
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('adds a new list or quote, stored once it has words', () => {
    const p = page(fresh());
    p.go('paragraph');
    p.type('Intro');
    p.dispatch(insertWriting(p.state, line(p), 'list'));
    expect(types(p.doc)).toEqual(['paragraph']);
    p.type('one');
    expect(types(p.doc)).toEqual(['paragraph', 'list']);
    p.dispatch(insertWriting(p.state, line(p), 'quote'));
    p.type('Said');
    expect(types(p.doc)).toEqual(['paragraph', 'list', 'quote']);
  });

  it('adds a section after this one, and undo takes it away', () => {
    const p = page(fresh());
    const kinds = () => p.doc.sections.map((s) => s.kind);
    const was = kinds();
    p.go('paragraph');
    p.dispatch(insertSection(p.state, line(p), 'validation'));
    expect(kinds()).toEqual([was[0], 'validation', ...was.slice(1)]);
    expect(p.here).toEqual(['headline', '']);
    p.type('It held up');
    expect(p.doc.sections[1]!.headline).toBe('It held up');
    expect(parseCaseStudy(p.doc).ok).toBe(true);
    p.press(undo);
    p.press(undo);
    expect(kinds()).toEqual(was);
  });

  it('undoes and redoes an added block, apart from the typing before it', () => {
    const p = page(fresh());
    p.go('paragraph');
    p.type('Before');
    add(p, 'decision');
    p.press(undo);
    expect(texts(p.doc)).toEqual(['Before']);
    p.press(redo);
    expect(types(p.doc)).toEqual(['paragraph', 'decision']);
  });

  it('forgets a key metric that undo takes off the page', () => {
    const p = page(fresh());
    p.go('paragraph');
    add(p, 'metric');
    const id = blocks(p.doc)[0]!.id;
    const featured = { ...p.doc, frame: { ...p.doc.frame, keyMetrics: [id] } };
    const without = fromCompose(toCompose(fresh()), featured);
    expect(without.frame.keyMetrics).toEqual([]);
  });

  it('still refuses a deletion that would take a locked piece', () => {
    const p = page(fresh());
    p.go('paragraph');
    add(p, 'break');
    p.dispatch(p.state.tr.delete(p.at('headline'), p.at('paragraph', 0)));
    expect(types(p.doc)).toEqual(['break']);
  });
});

describe('the “/” menu', () => {
  const none = () => {};
  const open = () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('/');
    return p;
  };

  it('opens on an empty paragraph only', () => {
    expect(slashState(open().state)).not.toBeNull();
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('and/');
    expect(slashState(p.state)).toBeNull();
  });

  it('narrows with what is typed, and chooses with Enter in place of the line', () => {
    const p = open();
    p.type('dec');
    expect(slashItems(p.state).map((i) => i.type)).toEqual(['decision']);
    expect(p.press(chooseSlash(none))).toBe(true);
    expect(blocks(p.doc).map((b) => b.type)).toEqual(['decision']);
    expect(slashState(p.state)).toBeNull();
  });

  it('moves through the list, round the ends', () => {
    const p = open();
    p.press(moveSlash(-1));
    expect(slashState(p.state)!.index).toBe(slashItems(p.state).length - 1);
    p.press(moveSlash(1));
    p.press(moveSlash(1));
    expect(slashState(p.state)!.index).toBe(1);
    p.type('q');
    expect(slashState(p.state)!.index).toBe(0);
  });

  it('turns the line into a list', () => {
    const p = open();
    p.type('list');
    p.press(chooseSlash(none));
    p.type('one');
    expect(blocks(p.doc)).toMatchObject([{ type: 'list', items: ['one'] }]);
  });

  it('closes on Escape, leaving what was typed, and leaves Enter alone', () => {
    const p = open();
    p.press(closeSlash);
    expect(slashState(p.state)).toBeNull();
    expect(texts(p.doc)).toEqual(['/']);
    expect(p.press(chooseSlash(none))).toBe(false);
  });

  it('closes when the “/” is deleted or the cursor leaves', () => {
    const p = open();
    p.go('headline');
    expect(slashState(p.state)).toBeNull();
    const q = open();
    q.dispatch(q.state.tr.delete(q.state.selection.from - 1, q.state.selection.from));
    expect(slashState(q.state)).toBeNull();
  });

  it('gives Enter back when nothing matches', () => {
    const p = open();
    p.type('zzz');
    expect(p.press(chooseSlash(none))).toBe(false);
    expect(p.press(moveSlash(1))).toBe(false);
  });

  it('asks for files for a picture, on the line it was typed on', () => {
    const p = open();
    p.type('gall');
    const asked: [ImageKind, string][] = [];
    p.press(chooseSlash((kind, at) => asked.push([kind, p.state.doc.nodeAt(at)!.type.name])));
    expect(asked).toEqual([['gallery', 'paragraph']]);
    expect(p.here).toEqual(['paragraph', '']);
    expect(blocks(p.doc)).toEqual([]);
  });

  it('adds a section in place of the line', () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('Words');
    p.press(pressEnter);
    p.type('/valid');
    p.press(chooseSlash(none));
    expect(p.doc.sections[1]!.kind).toBe('validation');
    expect(texts(p.doc)).toEqual(['Words']);
  });

  it('adds from the + button without touching the line’s words', () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.type('Keep');
    const item = menuItems(p.state.doc).find((i) => i.type === 'break')!;
    p.press(applyItem(item, lineOf(p.state.doc, p.state.selection.from)!, none));
    expect(texts(p.doc)).toEqual(['Keep', 'break']);
  });
});

describe('smart paste', () => {
  const at = () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    return p;
  };
  const paste = (p: ReturnType<typeof page>, text: string) => {
    const tr = pasteLines(p.state, text);
    if (tr) p.dispatch(tr);
    return tr !== null;
  };

  it('reads lists, quotes and paragraphs written as plain text', () => {
    expect(readPasted('## Findings\n\nPeople gave up.\n- one\n* two\n1. first\n2) second\n> I just\n> stopped.\n> — A patient')).toEqual([
      { type: 'paragraph', text: 'Findings' },
      { type: 'paragraph', text: 'People gave up.' },
      { type: 'bullet', items: ['one', 'two'] },
      { type: 'numbered', items: ['first', 'second'] },
      { type: 'quote', text: 'I just stopped.', speaker: 'A patient' },
    ]);
    expect(readPasted('Two\nplain lines')).toBeNull();
  });

  it('makes the matching blocks, keeping bold and links', () => {
    const p = at();
    expect(paste(p, 'Intro **here**\n- [a](https://a.example)\n- b\n> Said')).toBe(true);
    expect(blocks(p.doc)).toMatchObject([
      { type: 'paragraph', text: 'Intro **here**' },
      { type: 'list', style: 'bullet', items: ['[a](https://a.example)', 'b'] },
      { type: 'quote', text: 'Said' },
    ]);
    expect(new Set(blocks(p.doc).map((b) => b.id)).size).toBe(3);
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('goes between the halves of a paragraph', () => {
    const p = at();
    p.type('AB');
    p.go('paragraph', 0, 1);
    paste(p, '- x');
    expect(blocks(p.doc).map((b) => (b.type === 'paragraph' ? b.text : b.type))).toEqual(['A', 'list', 'B']);
  });

  it('leaves ordinary text to the editor', () => {
    expect(paste(at(), 'One\nTwo')).toBe(false);
  });

  it('keeps a list copied with its formatting a list', () => {
    const p = at();
    const { paragraph, list, listItem } = schema.nodes;
    const item = (text: string) => listItem!.create(null, schema.text(text));
    // Open at both ends, as a browser hands over a copied selection.
    const copied = new Slice(Fragment.from([paragraph!.create(null, schema.text('From a doc.')), list!.create(null, [item('one'), item('two')])]), 1, 2);
    p.dispatch(p.state.tr.replaceSelection(wholeBlocks(copied)));
    expect(blocks(p.doc)).toMatchObject([
      { type: 'paragraph', text: 'From a doc.' },
      { type: 'list', items: ['one', 'two'] },
    ]);
  });

  it('drops the markers when pasting into a list', () => {
    const p = at();
    p.type('- ');
    paste(p, '- one\n- two');
    expect(blocks(p.doc)).toMatchObject([{ type: 'list', items: ['one', 'two'] }]);
  });
});

