/**
 * Rules for taking in an image file: which kinds are accepted, what to call it,
 * and what to tell the writer. No browser APIs here, so the rules are tested in
 * Node (tests/image-intake.test.ts). Reading the file's size in pixels, and
 * storing it, are done elsewhere (library.ts and browser.ts).
 */

import { GALLERY_MAX_ITEMS, GALLERY_MIN_ITEMS } from '../../core/constants';

/** MIME type to the file extension the stored path uses. SVG is left out on purpose (D-084). */
export const ACCEPTED_TYPES: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

/** The `accept` attribute for a file picker. */
export const ACCEPT_ATTRIBUTE = Object.keys(ACCEPTED_TYPES).join(',');

const EXTENSION_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

/** Above this size the file is kept, with a warning: it will slow the published page. */
export const LARGE_IMAGE_BYTES = 5 * 1024 * 1024;
/** Above this size the file is refused: it would fill the browser's storage for one picture. */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export const GALLERY_MIN = GALLERY_MIN_ITEMS;
export const GALLERY_MAX = GALLERY_MAX_ITEMS;

/** The part of a File the rules need, so tests do not need a browser. */
export interface FileFacts {
  name: string;
  type: string;
  size: number;
}

export type Classified =
  | { ok: true; type: string; ext: string; warning?: string }
  | { ok: false; reason: string };

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** Accept the file, or say plainly why not. The type decides; the extension is used only when the browser gave no type. */
export function classifyFile(file: FileFacts): Classified {
  const shown = file.name || 'That file';
  const type = file.type || EXTENSION_TYPES[extensionOf(file.name)] || '';
  if (type === 'image/svg+xml' || extensionOf(file.name) === 'svg') {
    return { ok: false, reason: `${shown}: SVG is not supported yet. Export it as a PNG at 2× or more, and add that.` };
  }
  const ext = ACCEPTED_TYPES[type];
  if (!ext) {
    return { ok: false, reason: `${shown} is not an image this editor can use. Use PNG, JPEG, WebP, GIF or AVIF.` };
  }
  if (file.size === 0) return { ok: false, reason: `${shown} is empty.` };
  if (file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      reason: `${shown} is ${formatBytes(file.size)}, over the ${formatBytes(MAX_IMAGE_BYTES)} limit. Export it smaller and add that.`,
    };
  }
  if (file.size > LARGE_IMAGE_BYTES) {
    return {
      ok: true,
      type,
      ext,
      warning: `${shown} is ${formatBytes(file.size)}. It was added, but large images slow the page: exporting at 2000px wide is usually enough.`,
    };
  }
  return { ok: true, type, ext };
}

/** What a pasted screenshot is called by the browser, which tells us nothing. */
const GENERIC_NAMES = new Set(['image', 'untitled', 'blob', 'pasted-image', 'clipboard']);

/** A short, safe name from a file name: lower case, letters, digits and hyphens. Empty if nothing useful is left. */
export function slugBase(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const slug = stem
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return GENERIC_NAMES.has(slug) ? '' : slug;
}

/**
 * The path a new image is stored and referenced by: `images/<name>.<ext>`, never
 * one already taken. A name from the file is kept (`booking-flow.png`, then
 * `booking-flow-2.png`); a screenshot with no useful name gets the fallback and a
 * counter (`figure-1.png`).
 */
export function choosePath(fileName: string, ext: string, taken: ReadonlySet<string>, fallback = 'figure'): string {
  const base = slugBase(fileName);
  const make = (name: string) => `images/${name}.${ext}`;
  if (base) {
    if (!taken.has(make(base))) return make(base);
    for (let n = 2; ; n++) if (!taken.has(make(`${base}-${n}`))) return make(`${base}-${n}`);
  }
  for (let n = 1; ; n++) if (!taken.has(make(`${fallback}-${n}`))) return make(`${fallback}-${n}`);
}

/** A plain-words count: "3 images", "1 image". */
export function imageCount(n: number): string {
  return `${n} ${n === 1 ? 'image' : 'images'}`;
}

/**
 * Check the number of files chosen for a block that needs an exact number or a
 * range. Returns what to tell the writer, or null when the count is fine.
 */
export function countProblem(kind: 'compare' | 'gallery' | 'galleryMore', n: number, room = GALLERY_MAX): string | null {
  if (kind === 'compare') {
    return n === 2 ? null : `A before-and-after needs exactly 2 images, the before first. You chose ${n}.`;
  }
  if (kind === 'gallery') {
    if (n < GALLERY_MIN) return `A gallery needs ${GALLERY_MIN} to ${GALLERY_MAX} images, chosen together. You chose ${n}. For fewer, add figures instead.`;
    if (n > GALLERY_MAX) return `A gallery holds at most ${GALLERY_MAX} images. You chose ${n}. Split them into two galleries.`;
    return null;
  }
  if (room <= 0) return `This gallery already has ${GALLERY_MAX} images, the most it holds.`;
  if (n > room) return `This gallery has room for ${imageCount(room)} more. You chose ${n}.`;
  return null;
}
