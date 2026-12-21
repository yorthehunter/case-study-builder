/**
 * The image library: the pictures of the open case study, kept in browser
 * storage, with an in-browser (blob) URL for each so the forms and the preview
 * can show them.
 *
 * Like the document store, this has no browser APIs of its own. Storage, the
 * pixel-size reader and the URL maker are passed in, so the rules (one name per
 * image, nothing stored for a file that is not an image, a switch of document in
 * the middle of an add) are tested in Node with a memory storage.
 */
import { choosePath, classifyFile, type FileFacts } from './intake';

export interface ImageRecord {
  docId: string;
  /** The path the document uses: "images/booking-flow.png". */
  path: string;
  blob: Blob;
  width: number;
  height: number;
  bytes: number;
  addedAt: number;
}

/** Where images are kept. IndexedDB in the browser, a Map in tests. */
export interface ImageStorage {
  list(docId: string): Promise<ImageRecord[]>;
  put(record: ImageRecord): Promise<void>;
  delete(docId: string, path: string): Promise<void>;
  deleteDoc(docId: string): Promise<void>;
}

/** A file as the browser hands it over: the facts the rules use, plus the bytes. */
export type IntakeFile = FileFacts & Blob;

export interface LibraryOptions {
  storage: ImageStorage;
  /** The size in pixels, or a rejection when the bytes are not a readable image. */
  measure: (blob: Blob) => Promise<{ width: number; height: number }>;
  makeUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
  /** Paths that belong to something else (the example's pictures), so a new image never takes one. */
  reserved?: () => Iterable<string>;
  now?: () => number;
}

export interface LibraryState {
  /** The document whose images are loaded. Null before the first `open`. */
  docId: string | null;
  /** Path to blob URL. A new Map on every change, so React can compare by identity. */
  urls: Map<string, string>;
  totalBytes: number;
  /** Why the images could not be read or written, if that happened. */
  error: string | null;
}

export interface AddedImage {
  docId: string;
  path: string;
  width: number;
  height: number;
  /** Said to the writer, such as "this is large". The image was still added. */
  warning?: string;
}

export type AddResult = { ok: true; image: AddedImage } | { ok: false; reason: string };

export type ImageLibrary = ReturnType<typeof createImageLibrary>;

export function createImageLibrary(options: LibraryOptions) {
  const { storage } = options;
  const now = options.now ?? Date.now;

  let state: LibraryState = { docId: null, urls: new Map(), totalBytes: 0, error: null };
  const sizes = new Map<string, number>();
  const listeners = new Set<() => void>();
  const set = (patch: Partial<LibraryState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };

  /** Paths handed out but not yet stored, so two files added together never share a name. */
  const pending = new Set<string>();
  /** The images that were stored when the document was opened. Only these are ever swept as unused. */
  let loadedAtOpen = new Set<string>();
  /** Which `open` call is the latest, so a slow read for a document the writer has left is ignored. */
  let openToken = 0;

  function dropUrls() {
    state.urls.forEach((u) => options.revokeUrl(u));
    sizes.clear();
  }

  function total() {
    let n = 0;
    sizes.forEach((b) => (n += b));
    return n;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,

    /** Load the images of one document, replacing those of the one before. */
    async open(docId: string): Promise<void> {
      if (state.docId === docId && !state.error) return;
      const token = ++openToken;
      let records: ImageRecord[];
      try {
        records = await storage.list(docId);
      } catch (e) {
        if (token !== openToken) return;
        dropUrls();
        set({
          docId,
          urls: new Map(),
          totalBytes: 0,
          error: `Saved images could not be read: ${e instanceof Error ? e.message : String(e)}`,
        });
        return;
      }
      if (token !== openToken) return;
      dropUrls();
      const urls = new Map<string, string>();
      for (const r of records) {
        urls.set(r.path, options.makeUrl(r.blob));
        sizes.set(r.path, r.bytes);
      }
      loadedAtOpen = new Set(urls.keys());
      set({ docId, urls, totalBytes: total(), error: null });
    },

    /**
     * Take in one file for the open document: check it, read its size, store it.
     * Never throws; a file that cannot be used comes back with the reason.
     */
    async add(file: IntakeFile, fallbackName = 'figure'): Promise<AddResult> {
      const docId = state.docId;
      if (!docId) return { ok: false, reason: 'No case study is open to add the image to.' };
      const verdict = classifyFile(file);
      if (!verdict.ok) return verdict;

      const taken = new Set<string>([...state.urls.keys(), ...pending, ...(options.reserved?.() ?? [])]);
      const path = choosePath(file.name, verdict.ext, taken, fallbackName);
      pending.add(path);
      try {
        let size: { width: number; height: number };
        try {
          size = await options.measure(file);
        } catch {
          return { ok: false, reason: `${file.name || 'That file'} could not be read as an image. It may be damaged.` };
        }
        // Keep the bytes as a typed blob, whatever the browser called the file.
        const blob = file.slice(0, file.size, verdict.type);
        const record: ImageRecord = { docId, path, blob, width: size.width, height: size.height, bytes: file.size, addedAt: now() };
        try {
          await storage.put(record);
        } catch (e) {
          return {
            ok: false,
            reason: `The image could not be stored: ${e instanceof Error ? e.message : String(e)}. The browser's storage may be full.`,
          };
        }
        // The writer may have opened another case study while this was stored. The image is kept under its own
        // case study; only the live list is left alone.
        if (state.docId === docId) {
          const urls = new Map(state.urls);
          urls.set(path, options.makeUrl(blob));
          sizes.set(path, file.size);
          set({ urls, totalBytes: total() });
        }
        return { ok: true, image: { docId, path, width: size.width, height: size.height, warning: verdict.warning } };
      } finally {
        pending.delete(path);
      }
    },

    /** Add several files, one after another so their order is kept. */
    async addMany(files: readonly IntakeFile[], fallbackName = 'figure'): Promise<AddResult[]> {
      const out: AddResult[] = [];
      for (const f of files) out.push(await this.add(f, fallbackName));
      return out;
    },

    /**
     * Delete images of the open document that nothing refers to. Called once
     * when a document is opened, against the document as stored. Only images
     * that were already stored at that moment are considered, so one the writer
     * has just added (and whose block is not saved yet) is never at risk.
     * Returns how many went.
     */
    async sweep(docId: string, referenced: ReadonlySet<string>): Promise<number> {
      if (state.docId !== docId) return 0;
      const unused = [...loadedAtOpen].filter((p) => state.urls.has(p) && !referenced.has(p));
      if (unused.length === 0) return 0;
      const urls = new Map(state.urls);
      let removed = 0;
      for (const path of unused) {
        try {
          await storage.delete(docId, path);
        } catch {
          continue; // left for next time
        }
        const url = urls.get(path);
        if (url) options.revokeUrl(url);
        urls.delete(path);
        sizes.delete(path);
        loadedAtOpen.delete(path);
        removed++;
      }
      if (state.docId === docId) set({ urls, totalBytes: total() });
      return removed;
    },

    /** The case study was deleted: its images go too. */
    async forgetDocument(docId: string): Promise<void> {
      if (state.docId === docId) {
        dropUrls();
        set({ docId: null, urls: new Map(), totalBytes: 0, error: null });
      }
      try {
        await storage.deleteDoc(docId);
      } catch {
        // Nothing refers to them any more; they only take space until the browser clears it.
      }
    },
  };
}
