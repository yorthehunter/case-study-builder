/**
 * How the preview shows which card is selected: the card's parts of the page
 * get a dashed outline and a name tag (D-097). It works from the debug
 * attributes the reader can add (reader/debug.ts), so names match the debug
 * build. A stylesheet in the frame's head, not attributes set on elements, so
 * the in-place page update cannot wipe it.
 */
import { FRAME_CARDS, type CardId, type RowKey } from './model';

/** The card's parts of the page, as selectors. None of them may exist: an empty footer, a section not added. */
export function cardRoots(card: CardId): string[] {
  if (card === 'header' || card === 'page' || card === 'footer') {
    return FRAME_CARDS[card].map((key) => `[data-cs-layer="frame"][data-cs-key="${key}"]`);
  }
  return [`.cs-section[data-cs-key="${card.slice('section:'.length)}"]`];
}

/** The open item on the page. It may not be there: a block waiting on a fact, an empty subtitle. */
export function openSelector(card: CardId, open: RowKey): string {
  const at = open.indexOf(':');
  const kind = open.slice(0, at);
  const name = open.slice(at + 1);
  if (kind === 'block') return `[data-cs-block=${JSON.stringify(name)}]`;
  if (kind === 'frame') return `[data-cs-layer="frame"][data-cs-key="${name}"]`;
  return `${cardRoots(card)[0]} > h2`;
}

export function highlightCss(card: CardId | null, open: RowKey | null = null): string {
  if (!card) return '';
  const roots = `:is(${cardRoots(card).join(',')})`;
  // Blocks and pieces only. Tags on the small parts (section label, headline, captions) cover each other's text.
  const parts = `${roots} [data-cs-name]:not([data-cs-layer="part"])`;
  return `
${roots},${parts}{outline:1.5px dashed #3b82f6;outline-offset:-1.5px;position:relative}
${roots}:not(.cs-section)::before,${parts}::before,.cs-section${roots}::after{content:attr(data-cs-tag);position:absolute;left:0;bottom:100%;z-index:4;max-width:100%;padding:2px 6px;overflow:hidden;font:600 11px/1.3 var(--font-ui);letter-spacing:.02em;text-overflow:ellipsis;white-space:nowrap;text-transform:none;text-align:left;color:#fff;background:#1d4ed8;border-radius:3px 3px 0 0;pointer-events:none}
.cs-cover${roots}::before,.cs-gallery${roots}::before,${roots} .cs-gallery[data-cs-name]::before{top:0;bottom:auto;border-radius:0 0 3px 0}${open ? openCss(card, open) : ''}`;
}

/** The open item's outline is solid and heavier, inside the edge where a piece runs the full width. */
function openCss(card: CardId, open: RowKey): string {
  const item = openSelector(card, open);
  return `
${item}{outline:3px solid #1d4ed8!important;outline-offset:3px!important;position:relative}
:is(.cs-cover,.cs-gallery,.cs-hero)${item}{outline-offset:-3px!important}`;
}
