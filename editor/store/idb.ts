/**
 * IndexedDB storage for documents, and localStorage for "which one was open".
 * A thin wrapper over the browser's own API; the saving rules live in
 * documents.ts, which this is passed to.
 *
 * Images live in their own object store in the same database (added in version 2).
 */
import type { ImageRecord, ImageStorage } from '../images/library';
import type { DocRecord, DocStorage, LastOpened, RescueCopy, RescueSlot } from './documents';

const DB_NAME = 'case-study-builder';
const DB_VERSION = 2;
const DOCS = 'documents';
const IMAGES = 'images';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

/** Resolves when the transaction has committed, not merely when the request was queued. */
function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write was cancelled (storage full?).'));
  });
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser has no IndexedDB, so work cannot be saved here.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DOCS)) req.result.createObjectStore(DOCS, { keyPath: 'id' });
      if (!req.result.objectStoreNames.contains(IMAGES)) req.result.createObjectStore(IMAGES, { keyPath: ['docId', 'path'] });
    };
    req.onsuccess = () => {
      // A newer version of this page (another tab) wants to upgrade the database: step aside so it can.
      req.result.onversionchange = () => {
        req.result.close();
        db = undefined;
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not open the browser database.'));
    req.onblocked = () => reject(new Error('The browser database is busy in another tab. Close the other tab and reload.'));
  });
}

// One connection for documents and images, opened on first use. A failed open is not cached, so a later call can try again.
let db: Promise<IDBDatabase> | undefined;
const connection = () => {
  db ??= open().catch((e) => {
    db = undefined;
    throw e;
  });
  return db;
};

export function idbStorage(): DocStorage {
  return {
    async list() {
      const tx = (await connection()).transaction(DOCS, 'readonly');
      return request<DocRecord[]>(tx.objectStore(DOCS).getAll());
    },
    async get(id) {
      const tx = (await connection()).transaction(DOCS, 'readonly');
      return request<DocRecord | undefined>(tx.objectStore(DOCS).get(id));
    },
    async put(record) {
      const tx = (await connection()).transaction(DOCS, 'readwrite');
      tx.objectStore(DOCS).put(record);
      await committed(tx);
    },
    async delete(id) {
      const tx = (await connection()).transaction(DOCS, 'readwrite');
      tx.objectStore(DOCS).delete(id);
      await committed(tx);
    },
  };
}

/** Every key of one document's images: the key is [docId, path], and any path sorts between these two. */
const imagesOf = (docId: string) => IDBKeyRange.bound([docId, ''], [docId, '\uffff']);

export function idbImageStorage(): ImageStorage {
  return {
    async list(docId) {
      const tx = (await connection()).transaction(IMAGES, 'readonly');
      return request<ImageRecord[]>(tx.objectStore(IMAGES).getAll(imagesOf(docId)));
    },
    async put(record) {
      const tx = (await connection()).transaction(IMAGES, 'readwrite');
      tx.objectStore(IMAGES).put(record);
      await committed(tx);
    },
    async delete(docId, path) {
      const tx = (await connection()).transaction(IMAGES, 'readwrite');
      tx.objectStore(IMAGES).delete([docId, path]);
      await committed(tx);
    },
    async deleteDoc(docId) {
      const tx = (await connection()).transaction(IMAGES, 'readwrite');
      tx.objectStore(IMAGES).delete(imagesOf(docId));
      await committed(tx);
    },
  };
}

const LAST_KEY = 'csb-last-document';

export const localLastOpened: LastOpened = {
  get() {
    try {
      return localStorage.getItem(LAST_KEY);
    } catch {
      return null;
    }
  },
  set(id) {
    try {
      if (id === null) localStorage.removeItem(LAST_KEY);
      else localStorage.setItem(LAST_KEY, id);
    } catch {
      // Private mode or storage disabled: the editor just opens the newest document next time.
    }
  },
};

const RESCUE_KEY = 'csb-rescue';

/** Synchronous last-chance copy of unsaved edits (see RescueSlot). */
export const localRescue: RescueSlot = {
  save(copy) {
    try {
      localStorage.setItem(RESCUE_KEY, JSON.stringify(copy));
    } catch {
      // Storage full or disabled: nothing more can be done in the last moments of a page.
    }
  },
  load() {
    try {
      const raw = localStorage.getItem(RESCUE_KEY);
      return raw ? (JSON.parse(raw) as RescueCopy) : null;
    } catch {
      return null;
    }
  },
  clear() {
    try {
      localStorage.removeItem(RESCUE_KEY);
    } catch {
      // ignore
    }
  },
};
