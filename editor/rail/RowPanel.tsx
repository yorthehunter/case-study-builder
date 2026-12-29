/**
 * What an open row holds: the same fields the forms use, without their cards
 * and without the move and remove buttons, which are in the row's menu.
 */
import {
  BLOCKS,
  allBlocks,
  confirmBlock,
  confirmFrameField,
  setCover,
  setHero,
  type CaseStudyDoc,
} from '../../core';
import { announce, jumpAfterRender } from '../focus';
import { moveBlockBy, removeBlockFrom } from '../forms/actions';
import { BlockBody, BlockProvenance } from '../forms/BlockForms';
import { FrameFields } from '../forms/FrameForms';
import { HeadlineField } from '../forms/HeadlineField';
import { store } from '../store/use-store';
import type { Card, Row } from './model';

interface Props {
  doc: CaseStudyDoc;
  images: Map<string, string>;
  card: Card;
  row: Row;
}

export function RowPanel({ doc, images, card, row }: Props) {
  if (row.type === 'heading') {
    const section = doc.sections.find((s) => s.id === card.sectionId);
    return section ? <HeadlineField section={section} /> : null;
  }
  if (row.blockId) {
    const found = allBlocks(doc).find((x) => x.block.id === row.blockId);
    if (!found) return null;
    return (
      <>
        <BlockProvenance block={found.block} />
        <BlockBody block={found.block} />
      </>
    );
  }
  const type = row.key.slice('frame:'.length) as Parameters<typeof FrameFields>[0]['type'];
  return <FrameFields type={type} doc={doc} images={images} />;
}

/** Put the cursor back on the row once an action has changed what is under it. */
const focusRow = (row: Row) => jumpAfterRender(`row-${row.key}`, { scroll: false });

export function moveRow(row: Row, direction: 'up' | 'down') {
  if (row.blockId) moveBlockBy(row.blockId, direction, row.name);
}

export function removeRow(card: Card, row: Row) {
  if (row.blockId) {
    const doc = store.getState().current;
    const block = doc ? allBlocks(doc).find((x) => x.block.id === row.blockId)?.block : undefined;
    if (block && card.sectionId) removeBlockFrom(card.sectionId, row.blockId, BLOCKS[block.type].label);
    return;
  }
  if (row.type !== 'cover' && row.type !== 'hero') return;
  focusRow(row);
  store.edit((d) => (row.type === 'cover' ? setCover(d, undefined) : setHero(d, undefined)));
  announce(`${row.name} removed.`);
}

export function confirmRow(row: Row) {
  const { blockId } = row;
  focusRow(row);
  store.edit((d) => {
    if (blockId) return confirmBlock(d, blockId);
    // The one Metadata row speaks for each fact inside it.
    if (row.type === 'meta') {
      return Object.entries(d.frame.provenance ?? {})
        .filter(([field, p]) => field.startsWith('meta.') && p.status === 'draft')
        .reduce((next, [field]) => confirmFrameField(next, field), d);
    }
    return confirmFrameField(d, row.type);
  });
  announce(`${row.name} confirmed.`);
}
