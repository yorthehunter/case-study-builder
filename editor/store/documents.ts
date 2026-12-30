/**
 * The document store: which case study is open, its edits, and saving them.
 *
 * No React and no browser APIs here (storage is passed in), so the saving rules
 * are tested in Node with an in-memory storage. React connects to it through
 * `useDocumentStore` (see use-store.ts).
 *
 * The rules:
 * - Every edit is a pure function from the document to the next document
 *   (core/edit.ts). The store never reaches into a document itself.
 * - Edits save after a short pause, so typing is one write, not one per key.
 * - Writes never overlap. An edit made during a save is saved right after it.
 * - A failed save is shown, kept (nothing is discarded), and retried by the
 *   next edit or by `retry()`.
 * - A stored document that no longer passes the schema is never overwritten:
 *   it is reported, and the writer decides (delete it, or fix it elsewhere).
 */
import { parseCaseStudy, type CaseStudyDoc } from '../../core';

export interface DocRecord {
  id: string;
  /** The document as stored. Checked with the schema on every open. */
  doc: unknown;
  updatedAt: number;
}

/** Where documents are kept. IndexedDB in the browser, a Map in tests. */
export interface DocStorage {
  list(): Promise<DocRecord[]>;
  get(id: string): Promise<DocRecord | undefined>;
  put(record: DocRecord): Promise<void>;
  delete(id: string): Promise<void>;
}

/** Remembers which document was open, so a reload returns to it. */
export interface LastOpened {
  get(): string | null;
  set(id: string | null): void;
}

/**
 * A synchronous last-chance copy of unsaved edits. Closing a tab gives the page
 * no time to finish an IndexedDB write, but a localStorage write made in the
 * same breath always lands. It is written only when the page is hidden with
 * edits not yet in storage, cleared by the next successful save, and restored
 * at the next start if it is newer than what is stored.
 */
export interface RescueCopy {
  id: string;
  doc: unknown;
  at: number;
}
export interface RescueSlot {
  save(copy: RescueCopy): void;
  load(): RescueCopy | null;
  clear(): void;
}

export interface DocSummary {
  id: string;
  title: string;
  updatedAt: number;
  /** False when the stored data no longer passes the schema. */
  readable: boolean;
}

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';

export interface StoreState {
  /** False until the stored documents have been read. */
  ready: boolean;
  summaries: DocSummary[];
  currentId: string | null;
  /** The open document. Null while loading, or when the stored one cannot be read (see `problem`). */
  current: CaseStudyDoc | null;
  /** Why the document that was asked for could not be opened. */
  problem: string | null;
  save: { state: SaveState; message?: string; savedAt?: number };
}

export interface StoreOptions {
  storage: DocStorage;
  lastOpened: LastOpened;
  /** A fresh document id. */
  newId: () => string;
  /** The blank document for a new case study. */
  blank: (id: string) => CaseStudyDoc;
  /** The example case study, with the given id. */
  example: (id: string) => CaseStudyDoc;
  /** Where the last-chance copy goes. Without one, edits made in the final moments before closing can be lost. */
  rescue?: RescueSlot;
  /** A document was deleted: clear up what belongs to it, such as its images. */
  onRemoved?: (id: string) => void;
  /** Pause after the last edit before saving. Default 600 ms. */
  debounceMs?: number;
  now?: () => number;
}

export const UNTITLED = 'Untitled case study';

function summarize(record: DocRecord): DocSummary {
  const parsed = parseCaseStudy(record.doc);
  if (!parsed.ok) return { id: record.id, title: 'Unreadable document', updatedAt: record.updatedAt, readable: false };
  return {
    id: record.id,
    title: parsed.doc.frame.title.trim() || UNTITLED,
    updatedAt: record.updatedAt,
    readable: true,
  };
}

const byRecent = (a: { updatedAt: number }, b: { updatedAt: number }) => b.updatedAt - a.updatedAt;

export type DocumentStore = ReturnType<typeof createDocumentStore>;

export function createDocumentStore(options: StoreOptions) {
  const { storage, lastOpened } = options;
  const debounceMs = options.debounceMs ?? 600;
  const now = options.now ?? Date.now;

  let state: StoreState = {
    ready: false,
    summaries: [],
    currentId: null,
    current: null,
    problem: null,
    save: { state: 'saved' },
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<StoreState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The document has changes that are not in storage yet. */
  let dirty = false;
  /** The write in flight, so writes run one at a time. */
  let writing: Promise<void> = Promise.resolve();

  function upsertSummary(record: DocRecord) {
    const rest = state.summaries.filter((s) => s.id !== record.id);
    set({ summaries: [...rest, summarize(record)].sort(byRecent) });
  }

  /** Write the open document now. Resolves when it is stored, or when the attempt has failed. */
  function save(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    writing = writing.then(async () => {
      const doc = state.current;
      const id = state.currentId;
      if (!dirty || !doc || !id) return;
      dirty = false;
      set({ save: { state: 'saving' } });
      const record: DocRecord = { id, doc, updatedAt: now() };
      try {
        await storage.put(record);
      } catch (e) {
        dirty = true; // keep it: the next edit or retry() writes it again
        set({ save: { state: 'error', message: e instanceof Error ? e.message : String(e) } });
        return;
      }
      upsertSummary(record);
      // An edit that arrived during the write has already queued its own save.
      if (!dirty) options.rescue?.clear();
      if (!dirty) set({ save: { state: 'saved', savedAt: record.updatedAt } });
      else set({ save: { state: 'unsaved' } });
    });
    return writing;
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => void save(), debounceMs);
  }

  async function openRecord(record: DocRecord | undefined, id: string) {
    if (!record) {
      set({ currentId: null, current: null, problem: 'That document no longer exists.' });
      return;
    }
    const parsed = parseCaseStudy(record.doc);
    lastOpened.set(id);
    if (!parsed.ok) {
      set({
        currentId: id,
        current: null,
        problem: `This document is stored in a form the editor cannot read: ${parsed.issues[0] ?? 'unknown problem'}. It has not been changed.`,
        save: { state: 'saved' },
      });
      return;
    }
    set({ currentId: id, current: parsed.doc, problem: null, save: { state: 'saved', savedAt: record.updatedAt } });
  }

  /**
   * Save anything pending and wait for it. Resolves to true when nothing is
   * left unsaved. After a failed write it resolves to false, with the error
   * showing in `save`: callers that would close the document must stop there,
   * or the unsaved edits would be lost.
   */
  async function flush(): Promise<boolean> {
    if (dirty) await save();
    else await writing;
    return !dirty;
  }

  const LEAVE_BLOCKED = 'Your latest changes could not be saved, so the document was left open. Fix the problem shown, or export your work, before switching.';

  async function createFrom(make: (id: string) => CaseStudyDoc): Promise<boolean> {
    if (!(await flush())) {
      set({ problem: LEAVE_BLOCKED });
      return false;
    }
    const id = options.newId();
    const record: DocRecord = { id, doc: make(id), updatedAt: now() };
    try {
      await storage.put(record);
    } catch (e) {
      set({ problem: `Could not create the document: ${e instanceof Error ? e.message : String(e)}` });
      return false;
    }
    upsertSummary(record);
    await openRecord(record, id);
    return true;
  }

  let started: Promise<void> | undefined;

  /**
   * If the last session ended with edits that never reached storage, put them
   * back (when newer than what is stored) and open that document.
   */
  async function restoreRescued(records: DocRecord[]): Promise<DocRecord[]> {
    const copy = options.rescue?.load();
    if (!copy) return records;
    const stored = records.find((r) => r.id === copy.id);
    if (!parseCaseStudy(copy.doc).ok || (stored && stored.updatedAt >= copy.at)) {
      options.rescue!.clear();
      return records;
    }
    const record: DocRecord = { id: copy.id, doc: copy.doc, updatedAt: copy.at };
    try {
      await storage.put(record);
    } catch {
      return records; // keep the copy for the next start
    }
    options.rescue!.clear();
    lastOpened.set(copy.id);
    return [...records.filter((r) => r.id !== copy.id), record].sort(byRecent);
  }

  async function start(): Promise<void> {
    let records: DocRecord[];
    try {
      records = (await storage.list()).sort(byRecent);
    } catch (e) {
      set({ ready: true, problem: `Saved documents could not be read: ${e instanceof Error ? e.message : String(e)}` });
      return;
    }
    records = await restoreRescued(records);
    set({ summaries: records.map(summarize), ready: true });
    const wanted = lastOpened.get();
    const first = records.find((r) => r.id === wanted) ?? records[0];
    if (first) await openRecord(first, first.id);
    else await createFrom(options.blank);
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,

    /**
     * Read what is stored and open the last document, the newest one, or a new
     * blank one. Safe to call more than once (React's dev mode mounts twice):
     * the work happens once, and every caller waits for it.
     */
    init(): Promise<void> {
      started ??= start();
      return started;
    },

    clearProblem() {
      if (state.problem !== null) set({ problem: null });
    },

    /**
     * Change the open document. `change` is a core/edit.ts operation (or any
     * function from document to document). Returning the same document is a
     * no-op, so nothing is saved for an edit that changed nothing.
     */
    edit(change: (doc: CaseStudyDoc) => CaseStudyDoc) {
      const doc = state.current;
      if (!doc) return;
      const next = change(doc);
      if (next === doc) return;
      dirty = true;
      set({ current: next, save: { state: 'unsaved' } });
      schedule();
    },

    flush,

    /**
     * Call when the page is about to be hidden or closed. Synchronously keeps a
     * copy of edits that are not in storage yet; then `flush()` can try the
     * real write, which the browser may cut short.
     */
    rescueNow() {
      if (dirty && state.current && state.currentId) {
        options.rescue?.save({ id: state.currentId, doc: state.current, at: now() });
      }
    },

    /** Try the last failed write again. */
    retry: save,

    /** The next three resolve to false when they did not happen; the reason is in `problem` or `save`. */
    newBlank: () => createFrom(options.blank),
    newExample: () => createFrom(options.example),

    async open(id: string): Promise<boolean> {
      if (id === state.currentId && state.current) return true;
      if (!(await flush())) {
        set({ problem: LEAVE_BLOCKED });
        return false;
      }
      try {
        await openRecord(await storage.get(id), id);
      } catch (e) {
        set({ problem: `Could not open the document: ${e instanceof Error ? e.message : String(e)}` });
        return false;
      }
      return true;
    },

    /**
     * Add a case study that came from a file, and open it. It keeps its id unless
     * a stored one already has it, so nothing is ever overwritten. `prepare` runs
     * first with the id it will have (to store its images); if it fails, nothing
     * is added. Resolves to false when it was not added; see `problem`.
     */
    async importDoc(doc: CaseStudyDoc, prepare: (id: string) => Promise<void>): Promise<boolean> {
      if (!(await flush())) {
        set({ problem: LEAVE_BLOCKED });
        return false;
      }
      try {
        const id = (await storage.get(doc.id)) ? options.newId() : doc.id;
        await prepare(id);
        const record: DocRecord = { id, doc: { ...doc, id }, updatedAt: now() };
        await storage.put(record);
        upsertSummary(record);
        await openRecord(record, id);
      } catch (e) {
        set({ problem: `Could not import the case study: ${e instanceof Error ? e.message : String(e)}` });
        return false;
      }
      return true;
    },

    /** Delete a document. If it is the open one, open the newest other, or start a blank one. */
    async remove(id: string) {
      if (id === state.currentId) {
        clearTimeout(timer);
        await writing;
      }
      try {
        await storage.delete(id);
      } catch (e) {
        set({ problem: `Could not delete the document: ${e instanceof Error ? e.message : String(e)}` });
        return;
      }
      // Gone from storage: pending edits to it have nowhere to go, and neither does a rescue copy of them.
      if (id === state.currentId) {
        dirty = false;
        options.rescue?.clear();
      }
      options.onRemoved?.(id);
      const summaries = state.summaries.filter((s) => s.id !== id);
      set({ summaries });
      if (id !== state.currentId) return;
      lastOpened.set(null);
      const next = summaries[0];
      if (next) await openRecord(await storage.get(next.id), next.id);
      else await createFrom(options.blank);
    },
  };
}
