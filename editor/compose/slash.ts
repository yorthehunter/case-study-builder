/**
 * The "/" menu: typing "/" on an empty paragraph opens it, what follows narrows
 * it, the arrows move through it, Enter chooses and Escape puts it away. The
 * typed characters stay in the line until something is chosen.
 *
 * Only the state and the keys are here; the view draws the list (AddMenu.tsx).
 * Pictures need a file, so choosing one hands the line back to the view.
 */
import { Plugin, PluginKey, type Command, type EditorState, type Transaction } from '@tiptap/pm/state';
import { clearLine, insertBlocks, insertSection, insertWriting, makeBlocks, menuItems, type ImageKind, type MenuItem } from './insert';

export interface Slash {
  /** The position just before the paragraph the "/" is in. */
  line: number;
  /** Which item is highlighted. */
  index: number;
}

type Meta = { open: number } | { close: true } | { index: number };

const key = new PluginKey<Slash | null>('slash');

export const slashState = (state: EditorState): Slash | null => key.getState(state) ?? null;

const queryOf = (state: EditorState, line: number) => state.doc.nodeAt(line)?.textContent.slice(1) ?? '';

/** What the open menu offers. */
export function slashItems(state: EditorState): MenuItem[] {
  const slash = slashState(state);
  return slash ? menuItems(state.doc, queryOf(state, slash.line)) : [];
}

export const slashPlugin = () =>
  new Plugin<Slash | null>({
    key,
    state: {
      init: () => null,
      apply(tr, value, before, state) {
        const meta = tr.getMeta(key) as Meta | undefined;
        if (meta && 'close' in meta) return null;
        if (meta && 'open' in meta) return { line: meta.open, index: 0 };
        if (!value) return null;
        const line = tr.mapping.map(value.line);
        const node = state.doc.nodeAt(line);
        const { selection } = state;
        const stillThere = node?.type.name === 'paragraph' && node.textContent.startsWith('/') && selection.empty && selection.from > line && selection.from <= line + node.nodeSize - 1;
        if (!stillThere) return null;
        if (meta && 'index' in meta) return { line, index: meta.index };
        // A new search starts at the top.
        return { line, index: queryOf(before, value.line) === queryOf(state, line) ? value.index : 0 };
      },
    },
  });

/** The change for typing "/" on an empty paragraph, or null when it is only a character. */
export function openSlash(state: EditorState, from: number, to: number, text: string): Transaction | null {
  if (text !== '/' || from !== to) return null;
  const $from = state.doc.resolve(from);
  if ($from.parent.type.name !== 'paragraph' || $from.parent.content.size) return null;
  return state.tr.insertText('/', from).setMeta(key, { open: $from.before() } satisfies Meta);
}

export const closeSlash: Command = (state, dispatch) => {
  if (!slashState(state)) return false;
  dispatch?.(state.tr.setMeta(key, { close: true } satisfies Meta));
  return true;
};

export const moveSlash =
  (step: 1 | -1): Command =>
  (state, dispatch) => {
    const slash = slashState(state);
    const count = slashItems(state).length;
    if (!slash || !count) return false;
    dispatch?.(state.tr.setMeta(key, { index: (slash.index + step + count) % count } satisfies Meta).scrollIntoView());
    return true;
  };

/** Asks the view for files, for the line a picture was asked for on. */
export type PickImages = (kind: ImageKind, line: number) => void;

/**
 * Add the chosen item at a line. `replace` says the line only holds what was
 * typed to find it, so the addition takes its place.
 */
export function applyItem(item: MenuItem, line: number, pick: PickImages, replace = false): Command {
  return (state, dispatch) => {
    if (!dispatch) return true;
    if (item.kind === 'image') {
      const node = state.doc.nodeAt(line);
      const tr = state.tr.setMeta(key, { close: true } satisfies Meta);
      if (replace && node?.content.size) clearLine(tr, line);
      dispatch(tr);
      pick(item.type, line);
      return true;
    }
    const tr =
      item.kind === 'text'
        ? insertWriting(state, line, item.type, replace)
        : item.kind === 'block'
          ? insertBlocks(state, line, makeBlocks(state.doc, [{ type: item.type }]), replace)
          : insertSection(state, line, item.type, replace);
    dispatch(tr.setMeta(key, { close: true } satisfies Meta));
    return true;
  };
}

/** Choose the highlighted item, or `at` when one was clicked. False when the menu is closed or offers nothing. */
export const chooseSlash =
  (pick: PickImages, onAdded: (item: MenuItem) => void = () => {}, at?: number): Command =>
  (state, dispatch, view) => {
    const slash = slashState(state);
    const item = slash && slashItems(state)[at ?? slash.index];
    if (!slash || !item) return false;
    applyItem(item, slash.line, pick, true)(state, dispatch, view);
    if (dispatch) onAdded(item);
    return true;
  };
