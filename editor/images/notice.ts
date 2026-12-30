/**
 * What the editor has to tell the writer about files: an image it refused and
 * why, a warning about one it took, or what an export or import did. One message at a time, shown under the top bar,
 * because paste and drop can happen anywhere on the page.
 */
import { useSyncExternalStore } from 'react';

export interface ImageNotice {
  kind: 'error' | 'warning' | 'info';
  lines: string[];
}

let current: ImageNotice | null = null;
const listeners = new Set<() => void>();

export const imageNotice = {
  get: () => current,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  set(next: ImageNotice | null) {
    current = next;
    listeners.forEach((l) => l());
  },
  clear() {
    if (current) this.set(null);
  },
};

export function useImageNotice(): ImageNotice | null {
  return useSyncExternalStore(imageNotice.subscribe, imageNotice.get);
}
