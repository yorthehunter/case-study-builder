/**
 * The shape of the on-page editor document.
 *
 * The page has a fixed shape (header, details, summary, sections, footer) that
 * typing cannot delete or reorder. The header's text, section headlines,
 * paragraphs, lists and quotes take text; every other piece is a locked node
 * that shows what the reader will see. Keys are in keys.ts.
 *
 * No DOM here: how a locked node looks is handed in by the view. So the schema,
 * keys and rules are all tested in Node on a plain editor state.
 */
import { Extension, Node, type Extensions } from '@tiptap/core';
import Bold from '@tiptap/extension-bold';
import Code from '@tiptap/extension-code';
import Document from '@tiptap/extension-document';
import Italic from '@tiptap/extension-italic';
import Link from '@tiptap/extension-link';
import Text from '@tiptap/extension-text';
import { Gapcursor, UndoRedo } from '@tiptap/extensions';
import { isHistoryTransaction } from '@tiptap/pm/history';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, type Command, type EditorState, type Transaction } from '@tiptap/pm/state';
import type { NodeView } from '@tiptap/pm/view';
import { SECTIONS, type Block, type SectionKind } from '../../core';
import { isSafeUrl } from '../../core/inline';
import { PAGE_ADD, type MenuItem } from './insert';
import { pressBackspace, pressDelete, pressEnter, selectLine, shortcut } from './keys';
import { prompts } from './prompts';
import { freshBlockId, META_FIELDS, NEW_BLOCK } from './shape';
import { chooseSlash, closeSlash, moveSlash, openSlash, slashPlugin, type PickImages } from './slash';

/** What the view provides so a locked node can be shown. Returns a DOM element. */
export type LockedElement = (node: PMNode) => NodeView['dom'];

interface LockedOptions {
  element: LockedElement | null;
}

const hidden = (value: unknown) => ({ default: value, rendered: false });
const label = (kind: unknown) => SECTIONS[kind as SectionKind]?.label ?? '';

/** A piece of the page that is shown as the reader shows it, and cannot be typed in. */
function locked(name: 'part' | 'block', attributes: Record<string, unknown>) {
  return Node.create<LockedOptions>({
    name,
    atom: true,
    selectable: false,
    marks: '',
    addOptions: () => ({ element: null }),
    addAttributes: () => Object.fromEntries(Object.entries(attributes).map(([k, v]) => [k, hidden(v)])),
    renderHTML: () => ['div', { 'data-locked': name }],
    addNodeView() {
      const element = this.options.element;
      if (!element) return null;
      return ({ node }) => ({ dom: element(node), ignoreMutation: () => true });
    },
  });
}

// ----------------------------------------------------------------- the header

// No cursor between the fixed pieces: there is nothing to write there.
const PageDocument = Document.extend({ content: 'part? header meta part? summary part* section* part?', allowGapCursor: false });

const Header = Node.create({
  name: 'header',
  content: 'title subtitle',
  isolating: true,
  renderHTML: () => ['header', { class: 'cs-header' }, 0],
});

/** One line of the header: its stored text, and whether it waits on the writer. */
const line = () => ({ source: hidden(''), waiting: hidden(false) });

const Title = Node.create({
  name: 'title',
  content: 'inline*',
  defining: true,
  addAttributes: line,
  renderHTML: () => ['h1', 0],
});

const Subtitle = Node.create({
  name: 'subtitle',
  content: 'inline*',
  defining: true,
  addAttributes: line,
  renderHTML: () => ['p', { class: 'cs-subtitle' }, 0],
});

const Meta = Node.create({
  name: 'meta',
  content: 'metaField+ metaStatus?',
  isolating: true,
  renderHTML: () => ['dl', { class: 'cs-meta wide' }, 0],
});

const detail = (field: unknown) => META_FIELDS.find((f) => f.field === field);

const MetaField = Node.create({
  name: 'metaField',
  content: 'text*',
  marks: '',
  defining: true,
  isolating: true,
  addAttributes: () => ({ ...line(), field: hidden('') }),
  renderHTML: ({ node }) => [
    'div',
    ['dt', { contenteditable: 'false' }, detail(node.attrs.field)?.label ?? ''],
    ['dd', { 'data-prompt': detail(node.attrs.field)?.prompt ?? '' }, 0],
  ],
});

/** "Shipped" or not, set in the side panel. */
const MetaStatus = Node.create({
  name: 'metaStatus',
  atom: true,
  selectable: false,
  addAttributes: () => ({ shipped: hidden(false) }),
  renderHTML: ({ node }) => [
    'div',
    { 'data-locked': 'status', contenteditable: 'false' },
    ['dt', 'Status'],
    ['dd', node.attrs.shipped ? 'Shipped' : 'Not shipped'],
  ],
});

const Summary = Node.create({
  name: 'summary',
  content: 'inline*',
  defining: true,
  addAttributes: line,
  renderHTML: () => ['section', { class: 'cs-summary', 'aria-label': 'Summary' }, ['p', { 'data-prompt': 'Summary: the problem, what you did, the result. Write it last.' }, 0]],
});

// ----------------------------------------------------------------- sections

const Section = Node.create({
  name: 'section',
  content: 'eyebrow headline (paragraph | list | quote | block)+',
  isolating: true,
  addAttributes: () => ({ sectionId: hidden(''), anchor: hidden(''), kind: hidden('') }),
  renderHTML: ({ node }) => ['section', { class: 'cs-section', id: node.attrs.anchor as string }, 0],
});

const Eyebrow = Node.create({
  name: 'eyebrow',
  atom: true,
  selectable: false,
  addAttributes: () => ({ kind: hidden('') }),
  renderHTML: ({ node }) => ['p', { class: 'cs-eyebrow', contenteditable: 'false' }, label(node.attrs.kind)],
});

const Headline = Node.create({
  name: 'headline',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({ source: hidden(''), kind: hidden('') }),
  // With no headline the page shows the section's label as the heading, as the reader does.
  renderHTML: ({ node }) => ['h2', { 'data-label': label(node.attrs.kind) }, 0],
});

/** Kept in the DOM, so cutting a block and pasting it elsewhere keeps who wrote it. */
const carried = (name: string, fallback: unknown) => ({
  default: fallback,
  parseHTML: (el: { getAttribute(name: string): string | null }) => el.getAttribute(name) ?? fallback,
  renderHTML: (attrs: Record<string, unknown>) => {
    const value = attrs[name === 'data-block' ? 'blockId' : name.slice('data-'.length)];
    return value === fallback ? {} : { [name]: String(value) };
  },
});

const writer = () => ({
  blockId: carried('data-block', NEW_BLOCK.blockId),
  origin: carried('data-origin', NEW_BLOCK.origin),
  status: carried('data-status', NEW_BLOCK.status),
});

const Paragraph = Node.create({
  name: 'paragraph',
  content: 'inline*',
  addAttributes: () => ({ ...writer(), source: hidden('') }),
  parseHTML: () => [{ tag: 'p' }],
  renderHTML: ({ HTMLAttributes }) => ['p', HTMLAttributes, 0],
});

const List = Node.create({
  name: 'list',
  content: 'listItem+',
  addAttributes: () => ({
    ...writer(),
    listStyle: {
      default: 'bullet',
      rendered: false,
      parseHTML: (el: { nodeName: string }) => (el.nodeName === 'OL' ? 'numbered' : 'bullet'),
    },
  }),
  parseHTML: () => [{ tag: 'ul' }, { tag: 'ol' }],
  renderHTML: ({ node, HTMLAttributes }) => [node.attrs.listStyle === 'numbered' ? 'ol' : 'ul', HTMLAttributes, 0],
});

const ListItem = Node.create({
  name: 'listItem',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({ source: hidden('') }),
  parseHTML: () => [{ tag: 'li' }],
  renderHTML: () => ['li', 0],
});

const Quote = Node.create({
  name: 'quote',
  content: 'quoteText quoteSpeaker',
  defining: true,
  isolating: true,
  addAttributes: writer,
  parseHTML: () => [{ tag: 'figure.cs-quote' }],
  renderHTML: ({ HTMLAttributes }) => ['figure', { ...HTMLAttributes, class: 'cs-quote' }, 0],
});

const QuoteText = Node.create({
  name: 'quoteText',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({ source: hidden('') }),
  parseHTML: () => [{ tag: 'blockquote' }],
  renderHTML: () => ['blockquote', ['p', { 'data-prompt': 'The words as spoken or written' }, 0]],
});

const QuoteSpeaker = Node.create({
  name: 'quoteSpeaker',
  content: 'text*',
  marks: '',
  defining: true,
  addAttributes: () => ({ source: hidden('') }),
  parseHTML: () => [{ tag: 'figcaption' }],
  renderHTML: () => ['figcaption', 0],
});

// ------------------------------------------------------------------- rules

/** A paragraph, list or quote: what writing may add, remove and reshape. */
const isWritten = (node: PMNode) => node.type.name === 'paragraph' || node.type.name === 'list' || node.type.name === 'quote';

/** Everything typing must not change, in order: every node that is not writing. */
function skeleton(doc: PMNode): string {
  const out: string[] = [];
  doc.descendants((node) => {
    if (node.isText || isWritten(node)) return false;
    const blocks = node.type.name === 'block' ? (node.attrs.blocks as Block[]).map((b) => b.id).join(',') : '';
    out.push(`${node.type.name}:${node.attrs.sectionId ?? ''}:${node.attrs.name ?? node.attrs.field ?? ''}:${blocks}`);
    return !node.isTextblock;
  });
  return out.join('|');
}

export const keepsShape = (tr: Transaction) =>
  !tr.docChanged ||
  // The menu and paste add pieces on purpose, and undo may take those additions away again.
  tr.getMeta(PAGE_ADD) === true ||
  isHistoryTransaction(tr) ||
  skeleton(tr.doc) === skeleton(tr.before);

/**
 * Give each written block its own id. One that shares an id (from a paste) gets
 * a new one; the first that has text keeps it.
 */
export function assignIds(state: EditorState): Transaction | null {
  const used = new Set<string>();
  const written: { node: PMNode; pos: number }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === 'section') used.add(node.attrs.sectionId as string);
    if (node.type.name === 'block') (node.attrs.blocks as Block[]).forEach((b) => used.add(b.id));
    if (isWritten(node)) {
      written.push({ node, pos });
      if (node.attrs.blockId) used.add(node.attrs.blockId as string);
      return false;
    }
    return !node.isTextblock;
  });

  const owner = new Map<string, number>();
  for (const { node, pos } of [...written.filter((w) => w.node.textContent), ...written.filter((w) => !w.node.textContent)]) {
    const id = node.attrs.blockId as string | null;
    if (id && !owner.has(id)) owner.set(id, pos);
  }

  let tr: Transaction | null = null;
  for (const { node, pos } of written) {
    const id = node.attrs.blockId as string | null;
    if (id && owner.get(id) === pos) continue;
    let next: string | null = null;
    if (node.textContent) {
      next = freshBlockId(used);
      used.add(next);
    }
    if (next === id) continue;
    tr ??= state.tr;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, blockId: next });
  }
  return tr?.setMeta('addToHistory', false) ?? null;
}

export const pageRules = () =>
  new Plugin({
    filterTransaction: keepsShape,
    appendTransaction: (transactions, _before, state) => (transactions.some((t) => t.docChanged) ? assignIds(state) : null),
  });

// -------------------------------------------------------------- extensions

export interface ComposeOptions {
  /** How locked pieces look. Left out in tests, which only need the shape. */
  element?: LockedElement;
  /** Cmd/Ctrl+K. */
  onLink?: () => void;
  /** A picture was chosen from the "/" menu: ask for its files. */
  onPick?: PickImages;
  /** Something was added from the "/" menu. */
  onAdded?: (item: MenuItem) => void;
}

export function composeExtensions({ element, onLink, onPick = () => {}, onAdded }: ComposeOptions = {}): Extensions {
  const Keys = Extension.create({
    name: 'pageKeys',
    priority: 1000,
    addProseMirrorPlugins: () => [
      pageRules(),
      prompts(),
      slashPlugin(),
      new Plugin({
        props: {
          handleTextInput(view, from, to, text) {
            if (view.composing) return false;
            const tr = openSlash(view.state, from, to, text) ?? shortcut(view.state, from, to, text);
            if (tr) view.dispatch(tr);
            return tr !== null;
          },
        },
      }),
    ],
    addKeyboardShortcuts() {
      const run = (command: Command) => () => {
        const { view } = this.editor;
        return command(view.state, view.dispatch, view);
      };
      return {
        // While the "/" menu is open these keys belong to it.
        Enter: () => (this.editor.view.composing ? false : run(chooseSlash(onPick, onAdded))() || run(pressEnter)()),
        Tab: run(chooseSlash(onPick, onAdded)),
        ArrowDown: run(moveSlash(1)),
        ArrowUp: run(moveSlash(-1)),
        Escape: run(closeSlash),
        'Shift-Enter': () => true,
        Backspace: run(pressBackspace),
        Delete: run(pressDelete),
        'Mod-a': run(selectLine),
        'Mod-k': () => {
          onLink?.();
          return true;
        },
      };
    },
  });

  const pieces = { element: element ?? null };
  return [
    PageDocument,
    Header,
    Title,
    Subtitle,
    Meta,
    MetaField,
    MetaStatus,
    Summary,
    Section,
    Eyebrow,
    Headline,
    Paragraph,
    List,
    ListItem,
    Quote,
    QuoteText,
    QuoteSpeaker,
    Text,
    locked('part', { name: '' }).configure(pieces),
    locked('block', { blocks: [] }).configure(pieces),
    Bold,
    Italic,
    Code.extend({ excludes: '' }),
    Link.configure({
      openOnClick: false,
      autolink: false,
      defaultProtocol: 'https',
      isAllowedUri: (url) => isSafeUrl(url),
      HTMLAttributes: { rel: null, target: null },
    }),
    UndoRedo,
    Gapcursor,
    Keys,
  ];
}
