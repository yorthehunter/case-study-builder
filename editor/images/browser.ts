/**
 * The image library as this page uses it: stored in IndexedDB, sizes read by the
 * browser itself, shown through blob URLs. The rules are in library.ts.
 */
import { useSyncExternalStore } from 'react';
import { SAMPLE_IMAGE_PATHS } from '../preview/assets';
import { idbImageStorage } from '../store/idb';
import { createImageLibrary, type LibraryState } from './library';

/** Read the size the way the preview will draw it (including any rotation the file asks for). */
export function measure(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve({ width: img.naturalWidth, height: img.naturalHeight });
      else reject(new Error('The image has no size.'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The browser could not decode the image.'));
    };
    img.src = url;
  });
}

export const imageStorage = idbImageStorage();

export const imageLibrary = createImageLibrary({
  storage: imageStorage,
  measure,
  makeUrl: (blob) => URL.createObjectURL(blob),
  revokeUrl: (url) => URL.revokeObjectURL(url),
  reserved: () => SAMPLE_IMAGE_PATHS,
});

export function useImageLibrary(): LibraryState {
  return useSyncExternalStore(imageLibrary.subscribe, imageLibrary.getState);
}
