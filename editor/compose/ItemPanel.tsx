/**
 * The popover of one item on the page: what the page does not show as text
 * (alt text, addresses, the point kept in view, the chosen option…), and what
 * can be done to the item, such as removing it. Everything is written into the
 * editor document, so it can be undone like typing.
 */
import type { Editor } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';
import { useEffect, useRef, type CSSProperties } from 'react';
import { KEY_METRICS_SOFT_MAX, type CaseStudyDoc } from '../../core';
import { UrlField } from '../forms/UrlField';
import { FocusPicker, FocusSliders } from '../images/Focus';
import {
  blockOf,
  canRemove,
  childAt,
  chooseOption,
  confirmAt,
  draftedFields,
  itemName,
  moveGalleryItem,
  removeAt,
  setFieldText,
  setNodeAttrs,
  setShipped,
} from './structure';

interface Props {
  editor: Editor;
  pos: number;
  doc: CaseStudyDoc;
  /** Image path to the address the browser loads it from. */
  resolve: (src: string) => string;
  /** Picture quality and metric length notes, by the key the hints use. */
  hints: Map<string, string[]>;
  style: CSSProperties;
  onReplace: (picture: number) => void;
  /** Confirm drafted title, details and other frame fields. */
  onConfirmFrame: (keys: string[]) => void;
  /** The item moved: follow it. */
  onMoved: () => void;
  /** Close, and give the page the cursor back. */
  onClose: (focusPage: boolean) => void;
}

export function ItemPanel({ editor, pos, doc, resolve, hints, style, onReplace, onConfirmFrame, onMoved, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const page = editor.state.doc;
  const node = page.nodeAt(pos);

  // Opening moves to the first control, so the popover works from the keyboard.
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('input, textarea, select, button:not(.itempanel__done)')?.focus({ preventScroll: true });
  }, [pos]);

  if (!node) return null;
  const name = node.type.name;
  const title = itemName(page, pos);
  const block = blockOf(page, pos);
  const blockNode = page.nodeAt(block)!;
  const run = (command: ReturnType<typeof removeAt>) => command(editor.state, editor.view.dispatch, editor.view);
  const set = (at: number, attrs: Record<string, unknown>) => run(setNodeAttrs(at, attrs));
  const id = (what: string) => `item-${what}`;

  const picture = childAt(page, pos, 'picture');
  const image = picture === null ? null : (page.nodeAt(picture)!.attrs as { src: string; alt: string; width: number; height: number; decorative: boolean | null });
  const blockId = blockNode.attrs.blockId as string | undefined;
  const hintsKey =
    name === 'compareSide' ? `${blockId}:${page.resolve(pos).index() === 0 ? 'before' : 'after'}` : name === 'galleryItem' ? `${blockId}:${page.resolve(pos).index()}` : name === 'cover' || name === 'hero' ? name : blockId;
  const notes = hints.get(hintsKey ?? '') ?? [];
  const drafts = draftedFields(doc, node);
  const featured = () => {
    let n = 0;
    page.descendants((inner) => {
      if (inner.type.name === 'metric' && inner.attrs.featured) n++;
      return !inner.isTextblock;
    });
    return n;
  };

  const remove = (at: number, words: string) =>
    canRemove(page, at) && (
      <button
        type="button"
        className="danger"
        onClick={() => {
          // Closed first: the position is about to name something else.
          onClose(true);
          run(removeAt(at));
        }}
      >
        {words}
      </button>
    );

  return (
    <div
      ref={panel}
      className="itempanel"
      role="dialog"
      aria-label={title}
      style={style}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        // A field that saves when it is left gets to save.
        (document.activeElement as HTMLElement | null)?.blur();
        onClose(true);
      }}
    >
      <div className="itempanel__head">
        <strong>{title}</strong>
        <button type="button" className="itempanel__done" onClick={() => onClose(true)}>
          Done
        </button>
      </div>

      {(blockNode.attrs.status === 'draft' || drafts.length > 0) && (
        <p className="prov prov--draft">
          Drafted by an AI tool or an import. Check it, then confirm.
          <button type="button" onClick={() => (drafts.length ? onConfirmFrame(drafts) : run(confirmAt(block)))}>
            Confirm
          </button>
        </p>
      )}
      {blockNode.attrs.status === 'needsInput' && <p className="prov prov--needs">Waiting for a fact only you know. Type it on the page.</p>}
      {notes.map((n) => (
        <p key={n} className="imgfield__hint">
          {n}
        </p>
      ))}

      {picture !== null && image && (
        <>
          <div className="field">
            <label htmlFor={id('alt')}>Alt text</label>
            <textarea
              id={id('alt')}
              rows={3}
              value={image.alt}
              placeholder="What the image shows and why it matters, for people who cannot see it."
              onChange={(e) => set(picture, { alt: e.target.value })}
            />
          </div>
          <label className="check">
            <input type="checkbox" checked={image.decorative === true} onChange={(e) => set(picture, { decorative: e.target.checked ? true : null })} />
            Only decoration (no alt text needed)
          </label>
          {name === 'hero' && (
            <div className="field">
              <label htmlFor={id('fit')}>Shape</label>
              <select id={id('fit')} value={node.attrs.fit as string} onChange={(e) => set(pos, { fit: e.target.value })}>
                <option value="fit">Show the whole image</option>
                <option value="banner">Crop to a banner</option>
              </select>
            </div>
          )}
          {(name === 'cover' || (name === 'hero' && node.attrs.fit === 'banner')) && (
            <>
              <FocusPicker src={resolve(image.src)} focus={node.attrs.focus as { x: number; y: number }} active onFocus={(focus) => set(pos, { focus })} />
              <FocusSliders focus={node.attrs.focus as { x: number; y: number }} onFocus={(focus) => set(pos, { focus })} />
            </>
          )}
          <div className="itempanel__row">
            <button type="button" onClick={() => onReplace(picture)}>
              Replace image
            </button>
            <span className="muted">
              {image.width} × {image.height} px
            </span>
          </div>
        </>
      )}

      {name === 'galleryItem' && (
        <div className="itempanel__row">
          {([-1, 1] as const).map((step) => (
            <button
              key={step}
              type="button"
              disabled={step < 0 ? page.resolve(pos).index() === 0 : page.resolve(pos).index() === page.resolve(pos).parent.childCount - 1}
              onClick={() => {
                run(moveGalleryItem(pos, step));
                onMoved();
              }}
            >
              {step < 0 ? 'Move earlier' : 'Move later'}
            </button>
          ))}
        </div>
      )}

      {name === 'decision' &&
        (() => {
          const options = page.nodeAt(childAt(page, pos, 'options')!)!;
          const all: PMNode[] = [];
          options.forEach((option) => all.push(option));
          return (
            <fieldset className="field">
              <legend>The one you chose</legend>
              {all.map((option, i) => {
                const words = option.child(0).textContent;
                return (
                  <label key={i} className="check">
                    <input type="radio" name={id('choice')} checked={option.attrs.chosen === true} disabled={!words.trim()} onChange={() => run(chooseOption(pos, i))} />
                    {words.trim() || `Option ${i + 1} (nothing written yet)`}
                  </label>
                );
              })}
            </fieldset>
          );
        })()}

      {name === 'metric' && (
        <label className="check">
          <input
            type="checkbox"
            checked={node.attrs.featured === true}
            disabled={!node.attrs.featured && featured() >= KEY_METRICS_SOFT_MAX}
            onChange={(e) => set(pos, { featured: e.target.checked })}
          />
          Feature this at the top of the page
        </label>
      )}
      {name === 'metric' && !node.attrs.featured && featured() >= KEY_METRICS_SOFT_MAX && <p className="muted">Three are already featured.</p>}

      {name === 'prototype' &&
        (() => {
          const head = childAt(page, pos, 'protoHead')!;
          const { url, embed } = page.nodeAt(head)!.attrs as { url: string; embed: boolean | null };
          const titleAt = childAt(page, pos, 'protoTitle')!;
          return (
            <>
              <UrlField id={id('url')} note="Saved when you leave this field." label="Address" help="A live prototype or product that anyone can open." value={url} onCommit={(value) => set(head, { url: value })} />
              <label className="check">
                <input type="checkbox" checked={embed === true} onChange={(e) => set(head, { embed: e.target.checked ? true : null })} />
                Show it on the page itself, not as a link
              </label>
              {embed === true && (
                <div className="field">
                  <label htmlFor={id('title')}>Title, read aloud with the frame</label>
                  <input id={id('title')} type="text" value={page.nodeAt(titleAt)!.textContent} onChange={(e) => run(setFieldText(titleAt, e.target.value))} />
                </div>
              )}
            </>
          );
        })()}

      {(name === 'footerNext' || name === 'footerContact') && (
        <UrlField
          id={id('url')}
          note="Saved when you leave this field."
          label="Address"
          help="Starts with https://, http:// or mailto:."
          value={node.attrs.url as string}
          onCommit={(url) => set(pos, { url })}
        />
      )}

      {name === 'list' && (
        <div className="field">
          <label htmlFor={id('style')}>Style</label>
          <select id={id('style')} value={node.attrs.listStyle as string} onChange={(e) => set(pos, { listStyle: e.target.value })}>
            <option value="bullet">Bulleted</option>
            <option value="numbered">Numbered</option>
          </select>
        </div>
      )}

      {name === 'meta' &&
        (() => {
          const status = childAt(page, pos, 'metaStatus');
          const value = status === null ? '' : page.nodeAt(status)!.attrs.shipped ? 'yes' : 'no';
          return (
            <div className="field">
              <label htmlFor={id('status')}>Status</label>
              <select id={id('status')} value={value} onChange={(e) => run(setShipped(pos, e.target.value === '' ? undefined : e.target.value === 'yes'))}>
                <option value="">Not stated</option>
                <option value="yes">Shipped</option>
                <option value="no">Not shipped</option>
              </select>
            </div>
          );
        })()}

      {name !== 'compareSide' && remove(pos, name === 'galleryItem' ? 'Remove this image' : `Remove ${title.toLowerCase()}`)}
      {block !== pos && remove(block, `Remove the whole ${blockNode.type.name === 'compare' ? 'comparison' : 'gallery'}`)}
    </div>
  );
}
