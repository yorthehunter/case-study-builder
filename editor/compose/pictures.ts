/**
 * Files chosen or pasted on the page, stored and turned into what the picture
 * blocks start with. The counts and file rules are the side panel's own.
 */
import type { BlockType } from '../../core';
import { asImage, takeIn } from '../images/actions';
import { countProblem, GALLERY_MIN } from '../images/intake';
import { imageNotice } from '../images/notice';
import type { ImageKind } from './insert';

export type BlockStart = { type: BlockType; with: object };

const FALLBACK: Record<ImageKind, string> = { figure: 'figure', compare: 'compare', gallery: 'screen' };

/** Null when nothing can be added; what went wrong is shown to the writer. */
export async function takePictures(kind: ImageKind, files: readonly File[]): Promise<BlockStart[] | null> {
  const problem = kind === 'figure' ? null : countProblem(kind, files.length);
  if (problem) {
    imageNotice.set({ kind: 'error', lines: [problem] });
    return null;
  }
  const added = await takeIn(files, FALLBACK[kind]);
  if (kind === 'figure') return added.length ? added.map((i) => ({ type: 'figure', with: asImage(i) })) : null;
  if (kind === 'compare') {
    const [before, after] = added;
    return before && after ? [{ type: 'compare', with: { before: asImage(before), after: asImage(after) } }] : null;
  }
  if (added.length >= GALLERY_MIN) return [{ type: 'gallery', with: { items: added.map(asImage) } }];
  if (added.length) {
    const lines = imageNotice.get()?.lines ?? [];
    imageNotice.set({ kind: 'error', lines: [...lines, `Only ${added.length} could be added, and a gallery needs ${GALLERY_MIN} or more. Nothing was added to the page.`] });
  }
  return null;
}
