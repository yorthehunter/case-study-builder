/**
 * Writing on the page (a trial, behind `?compose`): the reader's page in a
 * frame, with its text typed straight into it.
 *
 * The case study in the store stays the truth. Typing writes onto it
 * (shape.ts); a change from anywhere else, such as the side panel, rebuilds the
 * page from it. Things are added from the "/" menu, the + beside a line, and
 * by pasting.
 */
import { Editor } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';
import { useEffect, useRef, useState } from 'react';
import { allBlocks, BLOCKS, blockIsEmpty, SECTIONS, type Block, type CaseStudyDoc } from '../../core';
import { renderArticle, renderBlocks, renderPage } from '../../reader/render';
import { announce, jumpAfterRender } from '../focus';
import { imageLibrary } from '../images/browser';
import { ACCEPT_ATTRIBUTE } from '../images/intake';
import { imageNotice } from '../images/notice';
import { readerCssForPreview } from '../preview/assets';
import { handlePreviewLinks } from '../preview/links';
import type { Reveal } from '../preview/Preview';
import type { CardId } from '../rail/model';
import { FormatBar } from '../rich/RichTextField';
import { AddMenu } from './AddMenu';
import { insertBlocks, lineOf, makeBlocks, menuItems, PAGE_ADD, type ImageKind, type MenuItem } from './insert';
import { pasteLines, wholeBlocks } from './keys';
import pageCss from './page.css?raw';
import { takePictures } from './pictures';
import { composeExtensions } from './schema';
import { fromCompose, toCompose, type ComposeNode, type PartName } from './shape';
import { applyItem, chooseSlash, slashItems, slashState } from './slash';

interface Props {
  doc: CaseStudyDoc;
  /** Image path in the document to the URL the browser can load it from. */
  images: Map<string, string>;
  /** Write an edit made on the page into the store. */
  onChange: (change: (doc: CaseStudyDoc) => CaseStudyDoc) => void;
  /** The rail card picked, and the request to scroll to it. */
  highlight?: CardId | null;
  reveal?: Reveal;
}

const PART_SELECTOR: Record<PartName, string> = {
  cover: 'figure.cs-cover',
  hero: 'figure.cs-hero',
  keyMetrics: 'section.cs-keymetrics',
  toc: 'details.cs-toc-inline',
  footer: 'footer.cs-footer',
};

function parse(page: Document, html: string): DocumentFragment {
  const template = page.createElement('template');
  template.innerHTML = html;
  return page.importNode(template.content, true);
}

/** The reader's element for a locked node, or a note where the reader would show nothing. */
function lockedElement(page: Document, article: DocumentFragment, resolve: (src: string) => string, node: PMNode): HTMLElement {
  let element: Element | null = null;
  let label = 'This piece';
  let note = 'not on the published page yet.';
  if (node.type.name === 'block') {
    const blocks = node.attrs.blocks as Block[];
    label = BLOCKS[blocks[0]!.type].label;
    // A block with nothing in it yet would draw as a few stray lines.
    const filled = blocks.filter((b) => b.type === 'break' || !blockIsEmpty(b));
    if (!filled.length) note = 'nothing in it yet. Fill it in from the side panel.';
    const html = renderBlocks(filled).replace(/(<img\b[^>]*?\ssrc=")([^"]*)(")/g, (_m, pre: string, src: string, post: string) => `${pre}${resolve(src)}${post}`);
    element = parse(page, html).firstElementChild;
  } else {
    const name = node.attrs.name as PartName;
    label = name;
    element = (article.querySelector(PART_SELECTOR[name])?.cloneNode(true) ?? null) as Element | null;
  }
  if (!element) {
    element = page.createElement('div');
    element.className = 'compose-off';
    element.textContent = `${label}: ${note}`;
  }
  element.setAttribute('data-locked', node.type.name);
  element.setAttribute('title', 'Not typed on the page yet. Use the side panel.');
  return element as HTMLElement;
}

/** The whole page as the reader draws it, for the pieces that are shown as they are. */
function readerArticle(page: Document, doc: CaseStudyDoc, images: Map<string, string>): DocumentFragment {
  return parse(page, renderArticle(doc, { resolveSrc: (src) => images.get(src) ?? src }));
}

/** The pieces above the first section. Their empty lines show while the cursor is among them. */
const HEADER = new Set(['header', 'meta', 'summary']);

/**
 * Open the header's empty lines when the cursor goes there, and close them again
 * only once the header has scrolled out of view, so nothing moves under the
 * reader's eyes or pointer.
 */
function headerLines(editor: Editor, article: HTMLElement, win: Window) {
  const update = () => {
    if (editor.isDestroyed) return;
    const { $from } = editor.state.selection;
    const inHeader = $from.depth > 0 && HEADER.has($from.node(1).type.name);
    if (inHeader && editor.view.hasFocus()) return article.setAttribute('data-header', 'open');
    if (inHeader || !article.hasAttribute('data-header')) return;
    const first = article.querySelector(':scope > section.cs-section');
    const top = first?.getBoundingClientRect().top;
    if (top === undefined || top > 0) return;
    article.removeAttribute('data-header');
    win.scrollBy({ top: first!.getBoundingClientRect().top - top, behavior: 'instant' });
  };
  // Focus arrives before a click has moved the cursor, so look once it has: else the header opens
  // under the pointer and the line that was clicked moves away.
  let pressed = false;
  const soon = () => win.setTimeout(() => !pressed && update(), 30);
  const down = () => (pressed = true);
  const up = () => {
    pressed = false;
    soon();
  };
  editor.on('selectionUpdate', update);
  editor.on('focus', soon);
  win.addEventListener('mousedown', down, true);
  win.addEventListener('mouseup', up, true);
  win.addEventListener('scroll', update);
  return () => {
    win.removeEventListener('mousedown', down, true);
    win.removeEventListener('mouseup', up, true);
    win.removeEventListener('scroll', update);
  };
}

/**
 * Documents and web pages wrap the words of a list item or a quote in a paragraph,
 * which neither holds here. So does the page's own copy of a quote.
 */
function unwrapLines(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.querySelectorAll('li > p, blockquote > p').forEach((p) => p.replaceWith(...p.childNodes, ...(p.nextElementSibling?.tagName === 'P' ? [' '] : [])));
  // A bare quote has to arrive in the shape the page's own quotes have, speaker line and all.
  parsed.querySelectorAll('blockquote').forEach((quote) => {
    if (quote.closest('figure.cs-quote')) return;
    const figure = parsed.createElement('figure');
    figure.className = 'cs-quote';
    quote.replaceWith(figure);
    figure.append(quote, parsed.createElement('figcaption'));
  });
  return parsed.body.innerHTML;
}

/** The line an element of the page belongs to: a direct child of a section. */
function lineAt(editor: Editor, target: Element): number | null {
  const child = target.closest('section.cs-section > *');
  if (!child) return null;
  let found: number | null = null;
  editor.state.doc.forEach((section, start) => {
    if (section.type.name !== 'section') return;
    section.forEach((_line, offset) => {
      if (editor.view.nodeDOM(start + 1 + offset) === child) found = start + 1 + offset;
    });
  });
  return found;
}

/** Where the + sits beside a line. A label is part of its headline. */
function spotFor(editor: Editor, line: number): Spot | null {
  let at = line;
  if (editor.state.doc.nodeAt(at)?.type.name === 'eyebrow') at += editor.state.doc.nodeAt(at)!.nodeSize;
  const element = editor.view.nodeDOM(at);
  if (!element || element.nodeType !== 1) return null;
  const rect = (element as HTMLElement).getBoundingClientRect();
  const height = editor.view.dom.ownerDocument.defaultView!.innerHeight;
  if (!rect.height || rect.bottom < 0 || rect.top > height) return null;
  const first = Math.min(rect.height, 32);
  return { line: at, left: Math.max(4, Math.round(rect.left - 40)), top: Math.round(rect.top + first / 2 - 16), rect };
}

/** Below the line where there is room for it, else above. */
function menuStyle(rect: DOMRect, height: number) {
  const below = height - rect.bottom - 12;
  const above = rect.top - 12;
  const left = Math.max(8, Math.round(rect.left));
  return below >= 280 || below >= above
    ? { left, top: Math.round(rect.bottom + 6), maxHeight: Math.min(380, Math.max(160, below)) }
    : { left, bottom: Math.round(height - rect.top + 6), maxHeight: Math.min(380, above) };
}

const formattable = (editor: Editor) => editor.state.selection.$from.parent.type.allowsMarkType(editor.schema.marks.bold!);

interface Bar {
  left: number;
  top: number;
}

interface Spot {
  line: number;
  left: number;
  top: number;
  rect: DOMRect;
}

export function ComposeView({ doc, images, onChange, highlight = null, reveal }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const barWrap = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<Document | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  // Counted up when the case study changed somewhere else, to build the page again from it.
  const [version, setVersion] = useState(0);
  const [bar, setBar] = useState<Bar | null>(null);
  const [linking, setLinking] = useState(false);
  const [, setTick] = useState(0); // the bar's buttons show what is on at the cursor
  /** Where the + is shown, and whether its list is open. */
  const [spot, setSpot] = useState<Spot | null>(null);
  const [plus, setPlus] = useState<Spot | null>(null);
  /** The "/" list, drawn from the editor's state. */
  const [menu, setMenu] = useState<{ items: MenuItem[]; index: number; rect: DOMRect } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  /** What the files being chosen are for. The line moves with any typing meanwhile. */
  const picking = useRef<{ editor: Editor; kind: ImageKind; line: number } | null>(null);

  const latest = useRef({ doc, images, onChange, linking });
  latest.current = { doc, images, onChange, linking };
  /** What the page was built from, or last wrote. Anything else arriving came from outside. */
  const shown = useRef({ doc, images });
  const openLink = useRef(() => {});
  /** Where the page was scrolled to, kept while it is built again. */
  const scrolled = useRef(0);

  const [html] = useState(() => renderPage({ ...doc, frame: { title: '', meta: {}, keyMetrics: [] }, sections: [] }, { inlineCss: `${readerCssForPreview}\n${pageCss}` }));

  // Only a change to the case study builds the page again: a picture added on the page changes `images` too,
  // and rebuilding for that would lose the cursor and the undo history.
  useEffect(() => {
    if (doc !== shown.current.doc) {
      shown.current = { doc, images };
      setVersion((v) => v + 1);
    }
  }, [doc, images]);

  const resolve = (src: string) => latest.current.images.get(src) ?? imageLibrary.getState().urls.get(src) ?? src;

  /** Ask for files for a picture block at a line. Must be called while handling the click or key. */
  /** Now, not a frame later as the editor's own focus command does. */
  const focusPage = (editor: Editor) => {
    frame.current?.contentWindow?.focus();
    editor.view.focus();
  };

  const pick = (editor: Editor, kind: ImageKind, line: number) => {
    picking.current = { editor, kind, line };
    picker.current?.click();
  };

  const addPictures = async (editor: Editor, kind: ImageKind, line: number, files: File[]) => {
    const target = { editor, kind, line };
    picking.current = target;
    const starts = await takePictures(kind, files);
    if (!starts) return;
    if (editor.isDestroyed) {
      imageNotice.set({ kind: 'error', lines: ['The page changed while the pictures were being read, so they were not added. Add them again.'] });
      return;
    }
    const at = lineOf(editor.state.doc, target.line + 1) ?? lineOf(editor.state.doc, editor.state.selection.from);
    if (at === null) return;
    // The menu or the file window may have had focus, and a page without it keeps the browser's
    // cursor on the old line. Taking it back first lets the change move that cursor too.
    focusPage(editor);
    editor.view.dispatch(insertBlocks(editor.state, at, makeBlocks(editor.state.doc, starts)));
  };

  useEffect(() => {
    if (!page) return;
    const win = page.defaultView!;
    const body = page.querySelector<HTMLElement>('main#main > .cs-body')!;
    const { doc: from, images: urls } = latest.current;
    shown.current = { doc: from, images: urls };
    const kinds = (d: CaseStudyDoc) => d.sections.map((s) => s.kind).join();

    const drawn = readerArticle(page, from, urls);
    // A fresh article each time: destroying an editor takes its element with it.
    const article = page.createElement('article');
    // The wide-screen contents list sits outside the article.
    const rail = drawn.querySelector('.cs-rail');
    body.replaceChildren(...(rail ? [rail.cloneNode(true)] : []), article);

    /** After something is added from the page: say so, and open what has to be filled in beside it. */
    const report = (before: CaseStudyDoc, after: CaseStudyDoc) => {
      for (const s of after.sections) if (!before.sections.some((b) => b.id === s.id)) announce(`${SECTIONS[s.kind].label} section added.`);
      const had = new Set(allBlocks(before).map((x) => x.block.id));
      const block = allBlocks(after).find((x) => !had.has(x.block.id))?.block;
      if (!block || block.type === 'paragraph' || block.type === 'list' || block.type === 'quote') return;
      announce(`${BLOCKS[block.type].label} added.`);
      if (block.type === 'break') return;
      const field = block.type === 'figure' ? 'alt' : block.type === 'compare' ? 'before-alt' : block.type === 'gallery' ? '0-alt' : null;
      jumpAfterRender(field ? `b-${block.id}-${field}` : `block-${block.id}`, { reveal: false });
    };

    const built = new Editor({
      element: { mount: article },
      injectCSS: false,
      extensions: [
        ...composeExtensions({
          element: (node) => lockedElement(page, drawn, resolve, node),
          onLink: () => openLink.current(),
          onPick: (kind, line) => pick(built, kind, line),
        }),
      ],
      content: toCompose(from),
      editorProps: {
        attributes: { class: 'cs', 'aria-label': 'Case study, writing view', spellcheck: 'true' },
        // Keep the line being written away from the edges of the window.
        scrollThreshold: { top: 80, bottom: 120, left: 0, right: 0 },
        scrollMargin: { top: 120, bottom: 200, left: 0, right: 0 },
        transformPastedHTML: unwrapLines,
        transformPasted: (slice, view) => (view.state.selection.$from.parent.type.name === 'paragraph' ? wholeBlocks(slice) : slice),
        handlePaste: (view, event) => {
          const text = event.clipboardData?.getData('text/plain') ?? '';
          const files = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
          // Text copied from a document often carries a picture of itself too: with text, it is a text paste.
          if (files.length && !text.trim()) {
            const line = lineOf(view.state.doc, view.state.selection.from);
            if (line === null) imageNotice.set({ kind: 'error', lines: ['Click in a section, on the line the picture belongs, then paste again.'] });
            else void addPictures(built, 'figure', line, files);
            return true;
          }
          // Formatted text keeps its formatting; text that only looks like a list or quote is read as one.
          const formatted = /<(ul|ol|li|blockquote|strong|b|em|i|a)[\s>]/i.test(event.clipboardData?.getData('text/html') ?? '');
          const tr = formatted && view.state.selection.$from.parent.type.name === 'paragraph' ? null : pasteLines(view.state, text);
          if (tr) view.dispatch(tr);
          return tr !== null;
        },
      },
      onTransaction: ({ transaction }) => {
        const waiting = picking.current;
        if (waiting && waiting.editor === built) waiting.line = transaction.mapping.map(waiting.line);
      },
      onUpdate: ({ editor, transaction }) => {
        const written = editor.getJSON() as ComposeNode;
        latest.current.onChange((current) => {
          // Changed somewhere else and about to be drawn again: this page is out of date.
          if (current !== shown.current.doc) return current;
          const next = fromCompose(written, current);
          shown.current = { ...shown.current, doc: next };
          // The contents list beside the page follows the sections.
          if (kinds(next) !== kinds(current)) {
            const list = readerArticle(page, next, latest.current.images).querySelector('.cs-rail');
            body.querySelector(':scope > .cs-rail')?.remove();
            if (list) body.insertBefore(list, article);
          }
          if (transaction.getMeta(PAGE_ADD)) report(current, next);
          return next;
        });
      },
    });
    win.scrollTo({ top: scrolled.current, behavior: 'instant' });
    const stopHeader = headerLines(built, article, win);
    setEditor(built);

    return () => {
      setEditor(null);
      setBar(null);
      setLinking(false);
      setSpot(null);
      setPlus(null);
      setMenu(null);
      scrolled.current = win.scrollY;
      stopHeader();
      built.destroy();
    };
  }, [page, version]);

  // The format bar follows the selection.
  useEffect(() => {
    if (!editor || !page) return;
    const win = page.defaultView!;
    const place = () => {
      setTick((n) => n + 1);
      if (editor.isDestroyed) return;
      const { from, to, empty } = editor.state.selection;
      const focused = editor.view.hasFocus() || latest.current.linking;
      if (!focused || !formattable(editor) || (empty && !editor.isActive('link') && !latest.current.linking)) return setBar(null);
      const a = editor.view.coordsAtPos(from);
      const b = editor.view.coordsAtPos(to);
      const top = Math.min(a.top, b.top);
      if (top < 0 || top > win.innerHeight) return setBar(null);
      const half = latest.current.linking ? 170 : 100;
      const left = Math.min(Math.max((a.left + b.right) / 2, half), Math.max(half, win.innerWidth - half));
      setBar({ left: Math.round(left), top: Math.round(Math.max(top, 56)) });
    };
    const blur = () => window.setTimeout(place, 0);
    openLink.current = () => {
      if (!formattable(editor)) return;
      if (editor.state.selection.empty && !editor.isActive('link')) {
        const at = editor.state.selection.from;
        editor.chain().insertContent('link text').setTextSelection({ from: at, to: at + 9 }).run();
      }
      latest.current.linking = true;
      setLinking(true);
      place();
    };
    editor.on('transaction', place);
    editor.on('focus', place);
    editor.on('blur', blur);
    win.addEventListener('scroll', place);
    win.addEventListener('resize', place);
    return () => {
      editor.off('transaction', place);
      editor.off('focus', place);
      editor.off('blur', blur);
      win.removeEventListener('scroll', place);
      win.removeEventListener('resize', place);
    };
  }, [editor, page]);

  // The + sits beside the line under the pointer, else the line being written. The "/" list follows its line.
  useEffect(() => {
    if (!editor || !page) return;
    const win = page.defaultView!;
    let hovered: number | null = null;
    let said = '';
    const place = () => {
      if (editor.isDestroyed) return;
      const slash = slashState(editor.state);
      const line = hovered ?? (editor.view.hasFocus() ? lineOf(editor.state.doc, editor.state.selection.from) : null);
      setSpot(line === null ? null : spotFor(editor, line));
      const element = slash ? (editor.view.nodeDOM(slash.line) as HTMLElement | null) : null;
      if (!slash || !element || !editor.view.hasFocus()) {
        said = '';
        return setMenu(null);
      }
      const items = slashItems(editor.state);
      setMenu({ items, index: slash.index, rect: element.getBoundingClientRect() });
      // The list is outside the page, so a screen reader is told what is highlighted.
      const item = items[slash.index];
      const words = item ? `${item.name}, ${slash.index + 1} of ${items.length}` : 'Nothing by that name';
      if (words !== said) announce((said = words));
    };
    const typed = () => {
      hovered = null;
      place();
    };
    const over = (e: MouseEvent) => {
      const line = e.target instanceof (win as unknown as typeof globalThis).Element ? lineAt(editor, e.target) : null;
      // In the margin the last line stays, so the + can be reached.
      if (line === null || line === hovered) return;
      hovered = line;
      place();
    };
    const blur = () => window.setTimeout(place, 0);
    editor.on('transaction', typed);
    editor.on('focus', place);
    editor.on('blur', blur);
    page.addEventListener('mousemove', over);
    win.addEventListener('scroll', place);
    win.addEventListener('resize', place);
    return () => {
      editor.off('transaction', typed);
      editor.off('focus', place);
      editor.off('blur', blur);
      page.removeEventListener('mousemove', over);
      win.removeEventListener('scroll', place);
      win.removeEventListener('resize', place);
    };
  }, [editor, page]);

  const backToPage = () => editor && focusPage(editor);

  const height = page?.defaultView?.innerHeight ?? 0;
  const run = (command: ReturnType<typeof applyItem>) => editor && command(editor.state, editor.view.dispatch, editor.view);

  // Picking a part in the side panel scrolls the page to it.
  useEffect(() => {
    if (!reveal?.n || !highlight || !page) return;
    const win = page.defaultView!;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = calm ? 'instant' : 'smooth';
    if (highlight === 'header') return win.scrollTo({ top: 0, behavior });
    const target =
      highlight === 'footer'
        ? page.querySelector('.cs-footer')
        : highlight === 'page'
          ? page.querySelector('figure.cs-hero, .cs-summary, .cs-keymetrics')
          : page.getElementById(highlight.slice('section:'.length));
    if (target) win.scrollTo({ top: target.getBoundingClientRect().top + win.scrollY - 40, behavior });
    // Only a new request scrolls.
  }, [reveal?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = () => {
    const inner = frame.current?.contentDocument;
    const win = frame.current?.contentWindow;
    if (!inner || !win) return;
    // A click in text being written places the cursor; it must not follow a link there.
    inner.addEventListener(
      'click',
      (e) => {
        const link = (e.target as Element | null)?.closest('a[href]');
        if (link && !link.closest('[data-locked]')) e.preventDefault();
      },
      true,
    );
    handlePreviewLinks(inner, win);
    // A file dropped on the page must not replace it with the file.
    for (const type of ['dragover', 'drop'] as const) {
      inner.addEventListener(type, (e) => {
        if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
      });
    }
    setPage(inner);
  };

  return (
    <div className="compose">
      <iframe ref={frame} className="preview preview--desktop" title="The case study, to write in" srcDoc={html} onLoad={load} />
      <div
        ref={barWrap}
        onBlur={(e) => {
          if (!barWrap.current?.contains(e.relatedTarget as Node | null)) setLinking(false);
        }}
      >
        {editor && bar && (
          <FormatBar
            editor={editor}
            left={bar.left}
            top={bar.top}
            linking={linking}
            onLink={() => (linking ? setLinking(false) : openLink.current())}
            onDone={() => {
              latest.current.linking = false;
              setLinking(false);
              frame.current?.contentWindow?.focus();
              editor.commands.focus(null, { scrollIntoView: false });
            }}
          />
        )}
      </div>
      {editor && spot && !menu && (
        <button
          type="button"
          className="addbtn"
          style={{ left: spot.left, top: spot.top }}
          aria-label="Add below this line"
          aria-expanded={plus !== null}
          title="Add below this line (or type / on an empty line)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setPlus(plus?.line === spot.line ? null : spot)}
        >
          +
        </button>
      )}
      {editor && menu && (
        <AddMenu
          items={menu.items}
          highlighted={menu.index}
          style={menuStyle(menu.rect, height)}
          onChoose={(i) => run(chooseSlash((kind, line) => pick(editor, kind, line), undefined, i))}
          onClose={backToPage}
        />
      )}
      {editor && plus && !menu && (
        <AddMenu
          items={menuItems(editor.state.doc)}
          highlighted={null}
          style={menuStyle(plus.rect, height)}
          onChoose={(i) => {
            const item = menuItems(editor.state.doc)[i]!;
            setPlus(null);
            // Focus first, so a new line has the cursor; a picture's files are asked for in the same click.
            if (item.kind !== 'image') backToPage();
            run(applyItem(item, plus.line, (kind, line) => pick(editor, kind, line)));
          }}
          onClose={() => {
            setPlus(null);
            backToPage();
          }}
        />
      )}
      <input
        ref={picker}
        type="file"
        hidden
        multiple
        tabIndex={-1}
        accept={ACCEPT_ATTRIBUTE}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ''; // so choosing the same file again still counts
          const want = picking.current;
          if (files.length && want && !want.editor.isDestroyed) void addPictures(want.editor, want.kind, want.line, files);
        }}
      />
    </div>
  );
}
