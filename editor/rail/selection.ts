/**
 * What is selected in the rail: one card (outlined in the preview) and at most
 * one open item inside it (D-097). Pure, so it is tested without a browser.
 */
import { findRow, type CardId, type RailModel, type RowKey } from './model';

export interface Selection {
  card: CardId | null;
  /** The item whose editor is open. Only ever one, across the whole rail. */
  open: RowKey | null;
}

export const NOTHING: Selection = { card: null, open: null };

export type SelectionAction =
  /** A card was clicked. */
  | { type: 'selectCard'; card: CardId }
  /** A row was clicked: open it, or close it if it is the open one. */
  | { type: 'toggleRow'; card: CardId; row: RowKey }
  /** Open a row whatever was open before, as after adding a block. */
  | { type: 'openRow'; card: CardId; row: RowKey }
  /** Escape: close the item and stay on its card. */
  | { type: 'close' }
  /** The document changed: drop whatever no longer exists. */
  | { type: 'sync'; model: RailModel }
  /** Another case study was opened. */
  | { type: 'reset' };

/** Returns the same object when nothing changes, so React can skip the render. */
export function select(state: Selection, action: SelectionAction): Selection {
  const next = (card: CardId | null, open: RowKey | null): Selection =>
    card === state.card && open === state.open ? state : { card, open };

  switch (action.type) {
    case 'selectCard':
      // Clicking the card you are already in keeps its item open.
      return next(action.card, action.card === state.card ? state.open : null);
    case 'toggleRow':
      return next(action.card, action.row === state.open ? null : action.row);
    case 'openRow':
      return next(action.card, action.row);
    case 'close':
      return next(state.card, null);
    case 'reset':
      return next(null, null);
    case 'sync': {
      if (state.open) {
        const found = findRow(action.model, state.open);
        // Moving keeps the key, so the item stays open wherever it went.
        if (found) return next(found.card.id, state.open);
      }
      const card = action.model.cards.some((c) => c.id === state.card) ? state.card : null;
      return next(card, null);
    }
  }
}
