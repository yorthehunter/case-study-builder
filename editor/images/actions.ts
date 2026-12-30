/**
 * What the image buttons do: take in files, then change the document. The
 * library stores the bytes; the document only ever holds a path and a size.
 *
 * An image block cannot exist before its image (D-059), so every add picks the
 * images first and adds the block afterwards.
 */
import {
  GALLERY_MAX_ITEMS,
  addBlock,
  addGalleryImages,
  nextId,
  patchImage,
  setCover,
  setHero,
  updateCover,
  updateHero,
  type CaseStudyDoc,
  type ImageData,
  type ImageSlot,
} from '../../core';
import { announce, jumpAfterRender } from '../focus';
import { store } from '../store/use-store';
import { imageLibrary } from './browser';
import { countProblem, imageCount } from './intake';
import { imageNotice } from './notice';
import type { AddedImage, IntakeFile } from './library';

const current = (): CaseStudyDoc | null => store.getState().current;

export const asImage = (i: AddedImage): ImageData => ({ src: i.path, width: i.width, height: i.height, alt: '', caption: '' });

/**
 * Store the files, in order. Returns the ones that were added to the case study
 * still open; what went wrong with the rest is shown to the writer.
 */
export async function takeIn(files: readonly File[], fallbackName: string): Promise<AddedImage[]> {
  const docId = store.getState().currentId;
  if (!docId || files.length === 0) return [];
  // The library follows the open case study; make sure it is the one the files belong to.
  await imageLibrary.open(docId);
  const results = await imageLibrary.addMany(files as readonly IntakeFile[], fallbackName);
  const lines: string[] = [];
  const added: AddedImage[] = [];
  for (const r of results) {
    if (r.ok) {
      added.push(r.image);
      if (r.image.warning) lines.push(r.image.warning);
    } else lines.push(r.reason);
  }
  const failed = results.length - added.length;
  const kind = failed > 0 ? 'error' : 'warning';
  if (lines.length > 0) imageNotice.set({ kind, lines });
  else imageNotice.clear();
  // The writer may have opened another case study while the files were being read.
  return store.getState().currentId === docId ? added : [];
}

function guarded(change: () => void): boolean {
  try {
    change();
    return true;
  } catch (e) {
    imageNotice.set({ kind: 'error', lines: [e instanceof Error ? e.message : String(e)] });
    return false;
  }
}

/** One figure per file, at the end of the section. */
export async function addFigures(sectionId: string, files: readonly File[]) {
  const added = await takeIn(files, 'figure');
  let first: string | null = null;
  for (const image of added) {
    const doc = current();
    if (!doc) return;
    const id = nextId(doc, 'b');
    first ??= id;
    if (!guarded(() => store.edit((d) => addBlock(d, sectionId, 'figure', { id, with: asImage(image) })))) return;
  }
  if (first) {
    jumpAfterRender(`b-${first}-alt`);
    announce(added.length === 1 ? 'Figure added. Describe it next.' : `${imageCount(added.length)} added as figures.`);
  }
}

/** A before-and-after from exactly two files, the before first. */
export async function addCompare(sectionId: string, files: readonly File[]) {
  const problem = countProblem('compare', files.length);
  if (problem) return imageNotice.set({ kind: 'error', lines: [problem] });
  const added = await takeIn(files, 'compare');
  const [before, after] = added;
  if (!before || !after) return;
  const doc = current();
  if (!doc) return;
  const id = nextId(doc, 'b');
  const ok = guarded(() =>
    store.edit((d) => addBlock(d, sectionId, 'compare', { id, with: { before: asImage(before), after: asImage(after) } })),
  );
  if (ok) {
    jumpAfterRender(`b-${id}-before-alt`);
    announce('Before and after added. Describe the first image next.');
  }
}

/** A gallery from 3 to 8 files, chosen together. */
export async function addGallery(sectionId: string, files: readonly File[]) {
  const problem = countProblem('gallery', files.length);
  if (problem) return imageNotice.set({ kind: 'error', lines: [problem] });
  const added = await takeIn(files, 'screen');
  if (added.length < 3) {
    if (added.length > 0) {
      imageNotice.set({
        kind: 'error',
        lines: [...(imageNotice.get()?.lines ?? []), `Only ${added.length} could be added, and a gallery needs 3 or more. Nothing was added to the page.`],
      });
    }
    return;
  }
  const doc = current();
  if (!doc) return;
  const id = nextId(doc, 'b');
  const ok = guarded(() => store.edit((d) => addBlock(d, sectionId, 'gallery', { id, with: { items: added.map(asImage) } })));
  if (ok) {
    jumpAfterRender(`b-${id}-0-alt`);
    announce(`Gallery of ${added.length} images added. Describe the first one next.`);
  }
}

/** More images at the end of an existing gallery. */
export async function addToGallery(blockId: string, files: readonly File[]) {
  const doc = current();
  const block = doc?.sections.flatMap((s) => s.blocks).find((b) => b.id === blockId);
  if (!block || block.type !== 'gallery') return;
  const problem = countProblem('galleryMore', files.length, GALLERY_MAX_ITEMS - block.items.length);
  if (problem) return imageNotice.set({ kind: 'error', lines: [problem] });
  const added = await takeIn(files, 'screen');
  if (added.length === 0) return;
  const at = block.items.length;
  if (guarded(() => store.edit((d) => addGalleryImages(d, blockId, added.map(asImage))))) {
    jumpAfterRender(`b-${blockId}-${at}-alt`);
    announce(`${imageCount(added.length)} added to the gallery.`);
  }
}

/** Swap the picture, keeping the alt text and caption the writer wrote. */
export async function replaceImage(blockId: string, slot: ImageSlot, files: readonly File[]) {
  const [image] = await takeIn(files.slice(0, 1), 'figure');
  if (!image) return;
  if (guarded(() => store.edit((d) => patchImage(d, blockId, slot, { src: image.path, width: image.width, height: image.height })))) {
    announce('Image replaced. Check that the alt text and caption still fit.');
  }
}

/** Set the hero image, or swap it, keeping its alt text, caption and crop. */
export async function setHeroFromFile(files: readonly File[]) {
  const [image] = await takeIn(files.slice(0, 1), 'hero');
  if (!image) return;
  const had = current()?.frame.hero !== undefined;
  const ok = guarded(() =>
    store.edit((d) =>
      d.frame.hero
        ? updateHero(d, { src: image.path, width: image.width, height: image.height })
        : setHero(d, { ...asImage(image), fit: 'fit', focus: { x: 50, y: 50 } }),
    ),
  );
  if (!ok) return;
  if (!had) jumpAfterRender('hero-alt');
  announce(had ? 'Hero image replaced.' : 'Hero image added. Describe it next.');
}

/** Set the cover image, or swap it, keeping its alt text, caption and focus point. */
export async function setCoverFromFile(files: readonly File[]) {
  const [image] = await takeIn(files.slice(0, 1), 'cover');
  if (!image) return;
  const had = current()?.frame.cover !== undefined;
  const ok = guarded(() =>
    store.edit((d) =>
      d.frame.cover
        ? updateCover(d, { src: image.path, width: image.width, height: image.height })
        : setCover(d, { ...asImage(image), focus: { x: 50, y: 50 } }),
    ),
  );
  if (!ok) return;
  if (!had) jumpAfterRender('cover-alt');
  announce(had ? 'Cover image replaced.' : 'Cover image added. Describe it next.');
}
