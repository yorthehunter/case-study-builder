/** Pictures and structured blocks on the page. */
import { getSchema } from '@tiptap/core';
import { history, undo } from '@tiptap/pm/history';
import { Fragment } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Command, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { newDocument, parseCaseStudy, type Block, type BlockOf, type CaseStudyDoc, type ImageData } from '../core';
import { insertBlocks, insertSection, insertWriting, lineOf, makeBlocks } from '../editor/compose/insert';
import { pressBackspace, pressEnter } from '../editor/compose/keys';
import { composeExtensions, pageRules } from '../editor/compose/schema';
import { fromCompose, toCompose, type ComposeNode } from '../editor/compose/shape';
import {
  addGalleryItems,
  canRemove,
  chooseOption,
  confirmAt,
  insertFooterLink,
  insertFramePicture,
  moveGalleryItem,
  removeAt,
  setNodeAttrs,
  setShipped,
  topLevel,
} from '../editor/compose/structure';
import { toDoc } from '../editor/rich/markdown';
import { parseOrThrow, sample } from './helpers';

const schema = getSchema(composeExtensions());

const image = (n: string): ImageData => ({ src: `images/${n}.png`, alt: n, width: 1200, height: 800, caption: n });

function page(doc: CaseStudyDoc) {
  let base = doc;
  let state = EditorState.create({ doc: schema.nodeFromJSON(toCompose(doc)), plugins: [history(), pageRules()] });
  const dispatch = (tr: Transaction) => {
    state = state.apply(tr);
    state.doc.check();
    base = fromCompose(state.doc.toJSON() as ComposeNode, base);
  };
  /** The position just before the nth node of a type. */
  const node = (type: string, n = 0) => {
    const found: number[] = [];
    state.doc.descendants((inner, pos) => {
      if (inner.type.name === type) found.push(pos);
    });
    if (found[n] === undefined) throw new Error(`No ${type} ${n}`);
    return found[n]!;
  };
  const end = (pos: number) => pos + 1 + state.doc.nodeAt(pos)!.content.size;
  return {
    get doc() {
      return base;
    },
    get state() {
      return state;
    },
    node,
    /** Put the cursor at the end of a line. */
    go(type: string, n = 0) {
      dispatch(state.tr.setSelection(TextSelection.create(state.doc, end(node(type, n)))));
    },
    get here() {
      const { parent } = state.selection.$from;
      return [parent.type.name, parent.textContent];
    },
    type(text: string) {
      dispatch(state.tr.insertText(text));
    },
    /** Replace a line with text as stored, marks and all. */
    fill(type: string, n: number, source: string) {
      const pos = node(type, n);
      const content = source ? Fragment.fromJSON(state.schema, toDoc(source).content) : Fragment.empty;
      dispatch(state.tr.replaceWith(pos + 1, end(pos), content));
    },
    press(command: Command) {
      return command(state, dispatch);
    },
    set(type: string, n: number, attrs: Record<string, unknown>) {
      return setNodeAttrs(node(type, n), attrs)(state, dispatch);
    },
    dispatch,
  };
}

type Page = ReturnType<typeof page>;

const block = <T extends Block['type']>(doc: CaseStudyDoc, id: string) => doc.sections.flatMap((s) => s.blocks).find((b) => b.id === id) as BlockOf<T>;

describe('typing inside pictures and blocks', () => {
  it('writes a decision, and the choice follows the chosen option', () => {
    const before = sample();
    const p = page(before);
    p.go('question');
    p.type(' Really?');
    p.go('optionLabel', 1);
    p.type(' we send');
    const decision = block<'decision'>(p.doc, 'b_pr_1');
    expect(decision.question).toBe('Where should rescheduling live? Really?');
    expect(decision.choice).toBe('Inside every reminder we send');
    expect(decision.options[1]!.label).toBe(decision.choice);
    // Nothing else moved.
    expect(block(p.doc, 'b_pr_2')).toBe(block(before, 'b_pr_2'));
    expect(p.doc.sections[0]).toBe(before.sections[0]);
  });

  it('leaves out an optional line that is emptied, and does not add one that was never there', () => {
    const p = page(sample());
    p.fill('tradeoff', 0, '');
    p.fill('metricBaseline', 0, '');
    expect(block<'decision'>(p.doc, 'b_pr_1')).not.toHaveProperty('tradeoff');
    expect(block<'metric'>(p.doc, 'b_metric_noshow')).not.toHaveProperty('baseline');
    expect(block<'metric'>(p.doc, 'b_metric_time')).not.toHaveProperty('period');
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });

  it('writes captions, a comparison’s labels and a prototype’s words', () => {
    const p = page(sample());
    p.fill('caption', 0, 'Cover words');
    p.fill('sideLabel', 1, 'Now');
    p.fill('protoTitle', 0, 'Try it');
    expect(p.doc.frame.cover!.caption).toBe('Cover words');
    expect(block<'compare'>(p.doc, 'b_so_2').afterLabel).toBe('Now');
    expect(block<'prototype'>(p.doc, 'b_so_4').title).toBe('Try it');
  });

  it('makes a block that waited on the writer theirs once typed in', () => {
    const doc = sample();
    const waiting = parseOrThrow({
      ...doc,
      sections: doc.sections.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.id === 'b_so_4' ? { ...b, url: '', title: '', origin: 'ai', status: 'needsInput' } : b)) })),
    });
    const p = page(waiting);
    p.go('protoTitle');
    p.type('Mine');
    expect(block(p.doc, 'b_so_4')).toMatchObject({ origin: 'human', status: 'confirmed' });
  });

  it('confirms a drafted block', () => {
    const doc = sample();
    const drafted = parseOrThrow({
      ...doc,
      sections: doc.sections.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.id === 'b_so_4' ? { ...b, origin: 'ai', status: 'draft' } : b)) })),
    });
    const p = page(drafted);
    p.press(confirmAt(p.node('prototype')));
    expect(block(p.doc, 'b_so_4')).toMatchObject({ origin: 'ai', status: 'confirmed' });
  });
});

describe('a decision’s options', () => {
  const options = (p: Page) => block<'decision'>(p.doc, 'b_pr_1').options.map((o) => o.label);

  it('gets another with Enter, up to five', () => {
    const p = page(sample());
    p.go('optionNote', 2);
    p.press(pressEnter);
    expect(p.here).toEqual(['optionLabel', '']);
    p.type('Fourth');
    p.press(pressEnter);
    p.type('Fifth');
    expect(options(p)).toHaveLength(5);
    // No sixth: Enter goes on to why the choice won.
    p.press(pressEnter);
    expect(options(p)).toHaveLength(5);
    expect(p.here[0]).toBe('reason');
  });

  it('drops the empty one that Enter ends the list on, and Backspace removes an empty one, down to two', () => {
    const p = page(sample());
    p.go('optionNote', 2);
    p.press(pressEnter);
    p.press(pressEnter);
    expect(options(p)).toHaveLength(3);
    expect(p.here[0]).toBe('reason');
    // With a note still written the option stays.
    p.fill('optionLabel', 2, '');
    p.go('optionLabel', 2);
    p.press(pressBackspace);
    expect(options(p)).toHaveLength(3);
    p.fill('optionNote', 2, '');
    p.go('optionLabel', 2);
    p.press(pressBackspace);
    expect(options(p)).toHaveLength(2);
    expect(p.here).toEqual(['optionLabel', 'Inside every reminder']);
    p.fill('optionLabel', 1, '');
    p.go('optionLabel', 1);
    p.press(pressBackspace);
    expect(options(p)).toHaveLength(2);
  });

  it('chooses one, and passes the choice on when the chosen one is removed', () => {
    const p = page(sample());
    p.press(chooseOption(p.node('decision'), 2));
    expect(block<'decision'>(p.doc, 'b_pr_1').choice).toBe('Only on the confirmation screen');
    p.fill('optionLabel', 2, '');
    p.fill('optionNote', 2, '');
    p.go('optionLabel', 2);
    p.press(pressBackspace);
    expect(block<'decision'>(p.doc, 'b_pr_1').choice).toBe('Inside every reminder');
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });
});

describe('metrics featured at the top', () => {
  it('follow the marks on the page, three at most', () => {
    const p = page(sample());
    p.set('metric', 1, { featured: false });
    expect(p.doc.frame.keyMetrics).toEqual(['b_metric_noshow', 'b_metric_time']);
    p.set('metric', 1, { featured: true });
    expect(p.doc.frame.keyMetrics).toEqual(['b_metric_noshow', 'b_metric_time', 'b_metric_calls']);
  });

  it('forget a metric that is removed, and the row goes with the last one', () => {
    const p = page(sample());
    p.press(removeAt(p.node('metric', 0)));
    expect(p.doc.frame.keyMetrics).toEqual(['b_metric_calls', 'b_metric_time']);
    p.press(removeAt(p.node('metric', 0)));
    p.press(removeAt(p.node('metric', 0)));
    expect(() => p.node('metrics')).toThrow();
    expect(p.doc.frame.keyMetrics).toEqual([]);
  });
});

describe('a gallery', () => {
  const srcs = (p: Page) => block<'gallery'>(p.doc, 'b_so_3').items.map((i) => i.src.replace(/^images\/|\.svg$|\.png$/g, ''));

  it('takes more pictures, up to eight, and moves and removes them, down to three', () => {
    const p = page(sample());
    expect(srcs(p)).toHaveLength(4);
    p.press(addGalleryItems(p.node('gallery'), [image('e'), image('f')]));
    expect(srcs(p)).toEqual(['flow-1', 'flow-2', 'flow-3', 'flow-4', 'e', 'f']);
    // The cursor is left under the first picture added.
    expect(p.state.selection.from).toBeGreaterThan(p.node('galleryItem', 4));
    expect(p.state.selection.from).toBeLessThan(p.node('galleryItem', 5));
    expect(p.state.selection.$from.parent.type.name).toBe('caption');
    expect(p.press(addGalleryItems(p.node('gallery'), [image('g'), image('h'), image('i')]))).toBe(false);
    p.press(moveGalleryItem(p.node('galleryItem', 4), -1));
    p.press(moveGalleryItem(p.node('galleryItem', 0), 1));
    expect(srcs(p)).toEqual(['flow-2', 'flow-1', 'flow-3', 'e', 'flow-4', 'f']);
    for (let i = 0; i < 3; i++) p.press(removeAt(p.node('galleryItem', 0)));
    expect(srcs(p)).toEqual(['e', 'flow-4', 'f']);
    expect(canRemove(p.state.doc, p.node('galleryItem', 0))).toBe(false);
    expect(parseCaseStudy(p.doc).ok).toBe(true);
  });
});

describe('removing', () => {
  it('takes a block out, and undo puts it back as it was', () => {
    const before = sample();
    const p = page(before);
    p.press(removeAt(p.node('compare')));
    expect(block(p.doc, 'b_so_2')).toBeUndefined();
    p.press(undo);
    expect(block(p.doc, 'b_so_2')).toEqual(block(before, 'b_so_2'));
  });

  it('leaves a section somewhere to write', () => {
    const p = page(newDocument('cs_new'));
    p.go('paragraph');
    p.dispatch(insertBlocks(p.state, lineOf(p.state.doc, p.state.selection.from)!, makeBlocks(p.state.doc, [{ type: 'break' }])));
    p.press(removeAt(p.node('breakBlock')));
    // Only the new line below it was left, so the section keeps that.
    expect(p.state.doc.nodeAt(p.node('section'))!.lastChild!.type.name).toBe('paragraph');
    expect(p.doc.sections[0]!.blocks).toEqual([]);
  });

  it('does not offer to remove the title, details, summary or one side of a comparison', () => {
    const p = page(sample());
    for (const type of ['header', 'meta', 'summary', 'compareSide']) expect(canRemove(p.state.doc, p.node(type))).toBe(false);
  });
});

describe('the top and end of the page', () => {
  it('adds and removes a cover and a hero', () => {
    const p = page(newDocument('cs_new'));
    p.press(insertFramePicture('cover', image('c')));
    p.press(insertFramePicture('hero', image('h')));
    expect(p.doc.frame.cover).toEqual({ ...image('c'), focus: { x: 50, y: 50 } });
    expect(p.doc.frame.hero).toEqual({ ...image('h'), fit: 'fit', focus: { x: 50, y: 50 } });
    p.set('hero', 0, { fit: 'banner', focus: { x: 10, y: 20 } });
    expect(p.doc.frame.hero).toMatchObject({ fit: 'banner', focus: { x: 10, y: 20 } });
    expect(parseCaseStudy(p.doc).ok).toBe(true);
    p.press(removeAt(topLevel(p.state.doc, 'cover')!));
    p.press(removeAt(topLevel(p.state.doc, 'hero')!));
    expect(p.doc.frame).not.toHaveProperty('cover');
    expect(p.doc.frame).not.toHaveProperty('hero');
  });

  it('stores a footer link once it has words or an address', () => {
    const p = page(newDocument('cs_new'));
    p.press(insertFooterLink('contact'));
    expect(p.doc.frame.footer?.contact).toBeUndefined();
    p.press(insertFooterLink('next'));
    p.type('The next one');
    p.set('footerNext', 0, { url: 'https://example.com' });
    p.go('footerContact');
    p.type('Write to me');
    expect(p.doc.frame.footer).toEqual({ next: { title: 'The next one', url: 'https://example.com' }, contact: { label: 'Write to me', url: '' } });
    p.press(removeAt(p.node('footerNext')));
    p.press(removeAt(p.node('footerContact')));
    expect(p.doc.frame.footer?.contact).toBeUndefined();
    expect(topLevel(p.state.doc, 'footer')).toBeNull();
  });

  it('states whether it shipped, or nothing', () => {
    const p = page(newDocument('cs_new'));
    p.press(setShipped(p.node('meta'), false));
    expect(p.doc.frame.meta.shipped).toBe(false);
    p.press(setShipped(p.node('meta'), true));
    expect(p.doc.frame.meta.shipped).toBe(true);
    p.press(setShipped(p.node('meta'), undefined));
    expect(p.doc.frame.meta).not.toHaveProperty('shipped');
  });
});

// ------------------------------------------------------------ the whole sample

/** Write a case study onto an empty page using only what the page offers. */
function rebuild(want: CaseStudyDoc): CaseStudyDoc {
  const p = page(newDocument(want.id));
  const { frame } = want;
  p.fill('title', 0, frame.title);
  p.fill('subtitle', 0, frame.subtitle!);
  p.fill('summary', 0, frame.summary!);
  let field = 0;
  for (const name of ['role', 'product', 'team', 'timeline', 'platform', 'tools'] as const) p.fill('metaField', field++, frame.meta[name]!);
  p.press(setShipped(p.node('meta'), frame.meta.shipped));
  const { caption, ...cover } = frame.cover!;
  p.press(insertFramePicture('cover', { ...cover, caption }));
  p.set('cover', 0, { focus: cover.focus });
  p.set('picture', 0, { decorative: cover.decorative ?? null });
  p.press(insertFramePicture('hero', frame.hero!));
  p.set('hero', 0, { fit: frame.hero!.fit, focus: frame.hero!.focus });
  p.press(insertFooterLink('next'));
  p.fill('footerTitle', 0, frame.footer!.next!.title);
  p.set('footerNext', 0, { url: frame.footer!.next!.url });
  p.press(insertFooterLink('contact'));
  p.fill('footerContact', 0, frame.footer!.contact!.label);
  p.set('footerContact', 0, { url: frame.footer!.contact!.url });

  const count = (type: string) => {
    let n = 0;
    p.state.doc.descendants((inner) => void (inner.type.name === type && n++));
    return n;
  };
  const sectionPos = (index: number) => p.node('section', index);
  const lastLine = (index: number) => {
    const section = p.state.doc.nodeAt(sectionPos(index))!;
    return sectionPos(index) + section.nodeSize - 1 - section.lastChild!.nodeSize;
  };

  want.sections.forEach((section, index) => {
    const existing = p.doc.sections[index];
    if (existing?.kind !== section.kind) p.dispatch(insertSection(p.state, lastLine(index - 1), section.kind));
    p.fill('headline', index, section.headline!);
    for (const b of section.blocks) {
      const line = lastLine(index);
      if (b.type === 'paragraph') {
        const last = p.state.doc.nodeAt(line)!;
        if (last.type.name !== 'paragraph' || last.content.size) p.dispatch(insertWriting(p.state, line, 'paragraph'));
        const here = p.state.doc.nodeAt(lastLine(index))!;
        if (here.content.size) {
          p.go('paragraph', count('paragraph') - 1);
          p.press(pressEnter);
        }
        p.dispatch(p.state.tr.insert(lastLine(index) + 1, Fragment.fromJSON(p.state.schema, toDoc(b.text).content)));
      } else if (b.type === 'list' || b.type === 'quote') {
        p.dispatch(insertWriting(p.state, line, b.type));
        if (b.type === 'quote') {
          p.fill('quoteText', count('quoteText') - 1, b.text);
          p.fill('quoteSpeaker', count('quoteSpeaker') - 1, b.speaker);
        } else {
          b.items.forEach((item, i) => {
            if (i) p.press(pressEnter);
            p.dispatch(p.state.tr.insert(p.state.selection.from, Fragment.fromJSON(p.state.schema, toDoc(item).content)));
          });
        }
      } else {
        const [made] = makeBlocks(p.state.doc, [{ type: b.type }]);
        // Pictures come first, as they do from the file window.
        const start =
          b.type === 'figure'
            ? { ...made!, src: b.src, width: b.width, height: b.height }
            : b.type === 'compare'
              ? { ...made!, before: { ...b.before, alt: '', caption: '' }, after: { ...b.after, alt: '', caption: '' } }
              : b.type === 'gallery'
                ? { ...made!, items: b.items.slice(0, 3).map((i) => ({ ...i, alt: '', caption: '' })) }
                : made!;
        p.dispatch(insertBlocks(p.state, line, [start as Block]));
        const last = (type: string) => count(type) - 1;
        if (b.type === 'figure') {
          p.set('picture', last('picture'), { alt: b.alt });
          p.fill('caption', last('caption'), b.caption);
        } else if (b.type === 'compare') {
          [b.before, b.after].forEach((side, i) => {
            p.set('picture', count('picture') - 2 + i, { alt: side.alt });
            p.fill('caption', count('caption') - 2 + i, side.caption);
          });
        } else if (b.type === 'gallery') {
          p.press(addGalleryItems(p.node('gallery'), b.items.slice(3).map((i) => ({ ...i, alt: '', caption: '' }))));
          b.items.forEach((item, i) => {
            const at = count('picture') - b.items.length + i;
            p.set('picture', at, { alt: item.alt });
            p.fill('caption', count('caption') - b.items.length + i, item.caption);
          });
        } else if (b.type === 'decision') {
          const first = count('optionLabel') - 2;
          p.fill('question', last('question'), b.question);
          b.options.forEach((option, i) => {
            if (i >= 2) {
              p.go('optionNote', first + i - 1);
              p.press(pressEnter);
            }
            p.fill('optionLabel', first + i, option.label);
            if (option.note) p.fill('optionNote', first + i, option.note);
          });
          p.press(chooseOption(p.node('decision', last('decision')), b.options.findIndex((o) => o.label === b.choice)));
          p.fill('reason', last('reason'), b.reason);
          p.fill('tradeoff', last('tradeoff'), b.tradeoff ?? '');
        } else if (b.type === 'metric') {
          p.fill('metricValue', last('metricValue'), b.value);
          p.fill('metricLabel', last('metricLabel'), b.label);
          p.fill('metricBaseline', last('metricBaseline'), b.baseline ?? '');
          p.fill('metricPeriod', last('metricPeriod'), b.period ?? '');
          if (frame.keyMetrics.includes(b.id)) p.set('metric', last('metric'), { featured: true });
        } else if (b.type === 'prototype') {
          p.set('protoHead', last('protoHead'), { url: b.url });
          p.fill('protoTitle', last('protoTitle'), b.title);
          p.fill('protoNote', last('protoNote'), b.note ?? '');
        }
      }
    }
  });
  return p.doc;
}

/** The same case study, ids and the empty line left after a block aside. */
function content(doc: CaseStudyDoc) {
  const ids = new Map<string, string>();
  const sections = doc.sections.map((s) => ({
    kind: s.kind,
    headline: s.headline,
    blocks: s.blocks.map((b, i) => {
      ids.set(b.id, `${s.kind}:${i}`);
      const { id: _id, ...rest } = b;
      return rest;
    }),
  }));
  return { frame: { ...doc.frame, keyMetrics: doc.frame.keyMetrics.map((id) => ids.get(id)) }, sections };
}

describe('the whole sample', () => {
  it('can be written on an empty page', () => {
    const want = sample();
    const built = rebuild(want);
    expect(content(built)).toEqual(content(want));
    expect(parseCaseStudy(built).ok).toBe(true);
  });
});
