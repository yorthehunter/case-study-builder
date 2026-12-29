/**
 * What the editor's add, move and remove buttons do: an edit, plus where the cursor goes next
 * and what a screen reader is told. Kept apart from the components so each
 * button is one line.
 */
import {
  BLOCKS,
  SECTIONS,
  addBlock,
  addSection,
  moveBlock,
  moveSection,
  nextId,
  removeBlock,
  removeSection,
  type BlockType,
  type CaseStudyDoc,
  type Direction,
  type SectionKind,
} from '../../core';
import { announce, jumpAfterRender } from '../focus';
import { store } from '../store/use-store';

const current = (): CaseStudyDoc | null => store.getState().current;

export function addBlockTo(sectionId: string, type: BlockType) {
  const doc = current();
  if (!doc) return;
  const id = nextId(doc, 'b');
  jumpAfterRender(`block-${id}`);
  store.edit((d) => addBlock(d, sectionId, type, { id }));
  announce(`${BLOCKS[type].label} added.`);
}

export function removeBlockFrom(sectionId: string, blockId: string, label: string) {
  jumpAfterRender(`add-${sectionId}`, { scroll: false });
  store.edit((d) => removeBlock(d, blockId));
  announce(`${label} removed.`);
}

export function moveBlockBy(blockId: string, dir: Direction, label: string) {
  store.edit((d) => moveBlock(d, blockId, dir));
  const doc = current();
  const section = doc?.sections.find((s) => s.blocks.some((b) => b.id === blockId));
  if (!section) return;
  const at = section.blocks.findIndex((b) => b.id === blockId);
  announce(`${label} moved ${dir}. Now ${at + 1} of ${section.blocks.length}.`);
}

export function addSectionOfKind(kind: SectionKind, at?: number) {
  const doc = current();
  if (!doc || doc.sections.some((s) => s.kind === kind)) return;
  jumpAfterRender(`section-${kind}`);
  store.edit((d) => addSection(d, kind, nextId(d, 's'), at));
  announce(`${SECTIONS[kind].label} section added.`);
}

export function removeSectionOf(sectionId: string, label: string, focusAfter: string) {
  jumpAfterRender(focusAfter, { scroll: false });
  store.edit((d) => removeSection(d, sectionId));
  announce(`${label} section removed.`);
}

export function moveSectionBy(sectionId: string, dir: Direction, label: string) {
  store.edit((d) => moveSection(d, sectionId, dir));
  const doc = current();
  if (!doc) return;
  const at = doc.sections.findIndex((s) => s.id === sectionId);
  announce(`${label} section moved ${dir}. Now ${at + 1} of ${doc.sections.length}.`);
}
