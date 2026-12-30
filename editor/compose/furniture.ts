/**
 * What stands on the page without being part of the case study: the faint slots
 * for a cover, a hero and the footer's links, the "+" tile of a gallery, and the
 * places for what the page works out for itself (key metrics, "On this page").
 *
 * They are drawings laid over the editor document, so none of them is stored.
 * A button says what it does in `data-action`; the view carries it out.
 */
import { Plugin, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { GALLERY_MAX_ITEMS } from '../../core';
import { childAt, topLevel } from './structure';

export type Action = 'add-cover' | 'add-hero' | 'add-next' | 'add-contact' | 'add-image';
export type Generated = 'keyMetrics' | 'toc';

function button(page: Document, action: Action, words: string): HTMLButtonElement {
  const el = page.createElement('button');
  el.type = 'button';
  el.dataset.action = action;
  el.textContent = words;
  return el;
}

/** A widget that the editor leaves alone: clicks in it are the view's. */
function widget(pos: number, key: string, make: (page: Document) => HTMLElement, side = -1): Decoration {
  return Decoration.widget(
    pos,
    (view) => {
      const el = make(view.dom.ownerDocument);
      el.contentEditable = 'false';
      return el;
    },
    { key, side, stopEvent: () => true, ignoreSelection: true },
  );
}

const slot = (pos: number, key: string, ...actions: [Action, string][]) =>
  widget(pos, `slot-${key}`, (page) => {
    const el = page.createElement('div');
    el.className = `compose-slot compose-slot--${key}`;
    el.append(...actions.map(([action, words]) => button(page, action, words)));
    return el;
  });

/** Empty until the view fills it from the case study. */
const generated = (pos: number, name: Generated, tag: string, className: string) =>
  widget(pos, `generated-${name}`, (page) => {
    const el = page.createElement(tag);
    el.className = className;
    el.dataset.generated = name;
    el.hidden = true;
    return el;
  });

function draw(state: EditorState): DecorationSet {
  const { doc } = state;
  const out: Decoration[] = [];
  if (topLevel(doc, 'cover') === null) out.push(slot(0, 'cover', ['add-cover', 'Add a cover image']));
  const summary = topLevel(doc, 'summary')!;
  if (topLevel(doc, 'hero') === null) out.push(slot(summary, 'hero', ['add-hero', 'Add a hero image']));
  const afterSummary = summary + doc.nodeAt(summary)!.nodeSize;
  out.push(generated(afterSummary, 'keyMetrics', 'section', 'cs-keymetrics wide'));
  out.push(generated(afterSummary, 'toc', 'details', 'cs-toc-inline'));

  const footer = topLevel(doc, 'footer');
  const missing: [Action, string][] = [];
  if (footer === null || childAt(doc, footer, 'footerNext') === null) missing.push(['add-next', 'Add a next case study link']);
  if (footer === null || childAt(doc, footer, 'footerContact') === null) missing.push(['add-contact', 'Add a contact link']);
  if (missing.length) out.push(slot(doc.content.size, `footer-${missing.map(([a]) => a).join('-')}`, ...missing));

  doc.descendants((node, pos) => {
    if (node.type.name !== 'gallery') return !node.isTextblock;
    if (node.childCount < GALLERY_MAX_ITEMS) {
      // Inside the list, after the last picture, so it takes the next cell of the grid.
      out.push(
        widget(
          pos + node.nodeSize - 1,
          `tile-${node.attrs.blockId as string}`,
          (page) => {
            const el = page.createElement('li');
            el.className = 'compose-tile';
            el.append(button(page, 'add-image', '+ Add images'));
            return el;
          },
          1,
        ),
      );
    }
    return false;
  });
  return DecorationSet.create(doc, out);
}

export const furniture = () => new Plugin({ props: { decorations: draw } });
