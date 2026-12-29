/**
 * Pasting an image: where it goes depends on where the cursor is. In an image's
 * own fields it replaces that image; in the cover or hero it sets that; in a
 * section it becomes a figure at the end. Anywhere else there is no right
 * answer, so the writer is told how to choose one.
 */
import type { ImageSlot } from '../../core';
import { store } from '../store/use-store';
import { addFigures, replaceImage, setCoverFromFile, setHeroFromFile } from './actions';
import { filesOf } from './Drop';
import { imageNotice } from './notice';

function slotFrom(name: string | undefined): ImageSlot | null {
  if (name === 'figure' || name === 'before' || name === 'after') return { kind: name };
  const m = /^gallery-(\d+)$/.exec(name ?? '');
  return m ? { kind: 'gallery', index: Number(m[1]) } : null;
}

/** Document-level paste listener. Text pastes pass through untouched. */
export function handlePaste(e: ClipboardEvent) {
  const files = filesOf(e.clipboardData?.files).filter((f) => f.type.startsWith('image/'));
  if (files.length === 0) return;
  // Text copied from a document often carries a picture of itself too: when there is text, it is a text paste.
  if ((e.clipboardData?.getData('text/plain') ?? '').trim() !== '') return;
  if (!store.getState().current) return;
  e.preventDefault();

  const from = document.activeElement instanceof Element ? document.activeElement : null;

  const image = from?.closest<HTMLElement>('[data-image-block]');
  const slot = slotFrom(image?.dataset.imageSlot);
  if (image?.dataset.imageBlock && slot) {
    void replaceImage(image.dataset.imageBlock, slot, files);
    return;
  }
  if (from?.closest('[data-paste="hero"]')) {
    void setHeroFromFile(files);
    return;
  }
  if (from?.closest('[data-paste="cover"]')) {
    void setCoverFromFile(files);
    return;
  }
  const card = from?.closest<HTMLElement>('[data-paste-section]');
  const section = store.getState().current?.sections.find((s) => s.id === card?.dataset.pasteSection);
  if (section) {
    void addFigures(section.id, files);
    return;
  }
  imageNotice.set({
    kind: 'error',
    lines: ['Click inside the section, or the cover or hero image, the picture belongs to, then paste again.'],
  });
}

/** Stop the browser opening a file that is dropped on the page but not on a drop area, which would throw away the editor. */
export function guardStrayDrops(): () => void {
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const stop = (e: DragEvent) => {
    if (hasFiles(e)) e.preventDefault();
  };
  window.addEventListener('dragover', stop);
  window.addEventListener('drop', stop);
  return () => {
    window.removeEventListener('dragover', stop);
    window.removeEventListener('drop', stop);
  };
}
