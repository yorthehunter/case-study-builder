/**
 * The buttons and image drops say where the cursor should go by element id
 * (`jumpAfterRender`). In the outline that element is inside a row that may be
 * closed, so this says which row to open first. Pure, so it is tested without a
 * browser.
 */
import type { Card, CardId, RailModel, Row, RowKey } from './model';

/** The id of a row's open editor. */
export function panelId(card: Card, row: Row): string {
  if (row.blockId) return `block-${row.blockId}`;
  if (row.type === 'heading') return `section-${card.sectionKind}`;
  return `frame-${row.type}`;
}

export function rowForAnchor(model: RailModel, anchor: string): { card: CardId; row: RowKey } | undefined {
  let best: { card: CardId; row: RowKey } | undefined;
  let longest = -1;
  for (const card of model.cards) {
    for (const row of card.rows) {
      const hit = { card: card.id, row: row.key };
      if (anchor === panelId(card, row)) return hit;
      if (anchor === `${row.type}-alt`) return hit; // cover-alt, hero-alt
      // A field inside a block: "b-<block id>-…". One id can begin another, so the longest wins.
      if (row.blockId && anchor.startsWith(`b-${row.blockId}-`) && row.blockId.length > longest) {
        best = hit;
        longest = row.blockId.length;
      }
    }
  }
  return best;
}
