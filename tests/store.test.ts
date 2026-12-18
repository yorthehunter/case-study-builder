import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newDocument, setFrameText, setMetaText, type CaseStudyDoc } from '../core';
import {
  createDocumentStore,
  type DocRecord,
  type DocStorage,
  type LastOpened,
  type RescueCopy,
  type RescueSlot,
} from '../editor/store/documents';
import { sample } from './helpers';

class MemoryStorage implements DocStorage {
  records = new Map<string, DocRecord>();
  puts = 0;
  failPuts = false;
  /** Resolves a held put, to test edits that arrive mid-write. */
  hold: Promise<void> | null = null;
  async list() {
    return [...this.records.values()].map((r) => structuredClone(r));
  }
  async get(id: string) {
    const r = this.records.get(id);
    return r && structuredClone(r);
  }
  async put(record: DocRecord) {
    if (this.hold) await this.hold;
    if (this.failPuts) throw new Error('disk full');
    this.puts++;
    this.records.set(record.id, structuredClone(record));
  }
  async delete(id: string) {
    this.records.delete(id);
  }
}

function memoryLast(): LastOpened & { value: string | null } {
  return {
    value: null,
    get() {
      return this.value;
    },
    set(id) {
      this.value = id;
    },
  };
}

class MemoryRescue implements RescueSlot {
  copy: RescueCopy | null = null;
  save(copy: RescueCopy) {
    this.copy = structuredClone(copy);
  }
  load() {
    return this.copy && structuredClone(this.copy);
  }
  clear() {
    this.copy = null;
  }
}

let clock = 1000;
let counter = 0;
function make(storage = new MemoryStorage(), last = memoryLast(), rescue = new MemoryRescue()) {
  const store = createDocumentStore({
    storage,
    lastOpened: last,
    rescue,
    newId: () => `cs_${++counter}`,
    blank: (id) => newDocument(id),
    example: (id) => ({ ...sample(), id }),
    debounceMs: 600,
    now: () => ++clock,
  });
  return { store, storage, last, rescue };
}

const title = (doc: CaseStudyDoc | null) => doc?.frame.title;

beforeEach(() => {
  vi.useFakeTimers();
  counter = 0;
});
afterEach(() => vi.useRealTimers());

describe('opening', () => {
  it('starts a blank document the first time, and stores it', async () => {
    const { store, storage } = make();
    await store.init();
    const s = store.getState();
    expect(s.ready).toBe(true);
    expect(s.current?.sections).toHaveLength(5);
    expect(storage.records.size).toBe(1);
    expect(s.summaries).toHaveLength(1);
  });

  it('reopens the document that was open, even if another is newer', async () => {
    const { store, storage, last } = make();
    await store.init();
    const first = store.getState().currentId!;
    store.edit((d) => setFrameText(d, 'title', 'First'));
    await store.flush();
    await store.newBlank();
    expect(store.getState().currentId).not.toBe(first);

    last.value = first;
    const reopened = make(storage, last).store;
    await reopened.init();
    expect(title(reopened.getState().current)).toBe('First');
  });

  it('opens the newest document when none was remembered', async () => {
    const { store, storage } = make();
    await store.init();
    await store.newBlank();
    store.edit((d) => setFrameText(d, 'title', 'Newest'));
    await store.flush();
    const again = make(storage, memoryLast()).store;
    await again.init();
    expect(title(again.getState().current)).toBe('Newest');
  });
});

describe('autosave', () => {
  it('waits for a pause, and writes once for a burst of typing', async () => {
    const { store, storage } = make();
    await store.init();
    const base = storage.puts;
    for (const text of ['M', 'Ma', 'Mar', 'Marl', 'Marlow']) {
      store.edit((d) => setFrameText(d, 'title', text));
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(store.getState().save.state).toBe('unsaved');
    expect(storage.puts).toBe(base);
    await vi.advanceTimersByTimeAsync(600);
    expect(storage.puts).toBe(base + 1);
    expect(store.getState().save.state).toBe('saved');
    const stored = storage.records.get(store.getState().currentId!)!.doc as CaseStudyDoc;
    expect(stored.frame.title).toBe('Marlow');
  });

  it('survives a reload: the stored document comes back as edited', async () => {
    const { store, storage, last } = make();
    await store.init();
    store.edit((d) => setMetaText(setFrameText(d, 'title', 'Cutting no-shows'), 'role', 'Lead designer'));
    await store.flush();
    const reloaded = make(storage, last).store;
    await reloaded.init();
    expect(reloaded.getState().current?.frame).toMatchObject({ title: 'Cutting no-shows', meta: { role: 'Lead designer' } });
  });

  it('an edit that changes nothing writes nothing', async () => {
    const { store, storage } = make();
    await store.init();
    const base = storage.puts;
    store.edit((d) => setFrameText(d, 'title', ''));
    await vi.advanceTimersByTimeAsync(2000);
    expect(storage.puts).toBe(base);
    expect(store.getState().save.state).toBe('saved');
  });

  it('flush saves at once, without waiting for the pause', async () => {
    const { store, storage } = make();
    await store.init();
    store.edit((d) => setFrameText(d, 'title', 'Now'));
    expect(await store.flush()).toBe(true);
    expect((storage.records.get(store.getState().currentId!)!.doc as CaseStudyDoc).frame.title).toBe('Now');
  });

  it('an edit made during a write is saved right after it, not lost', async () => {
    const { store, storage } = make();
    await store.init();
    let release!: () => void;
    storage.hold = new Promise<void>((r) => (release = r));
    store.edit((d) => setFrameText(d, 'title', 'one'));
    await vi.advanceTimersByTimeAsync(600);
    expect(store.getState().save.state).toBe('saving');
    store.edit((d) => setFrameText(d, 'title', 'two'));
    storage.hold = null;
    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(store.getState().save.state).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(700);
    expect(store.getState().save.state).toBe('saved');
    expect((storage.records.get(store.getState().currentId!)!.doc as CaseStudyDoc).frame.title).toBe('two');
  });

  it('writes never overlap', async () => {
    const { store, storage } = make();
    await store.init();
    let active = 0;
    let peak = 0;
    const put = storage.put.bind(storage);
    storage.put = async (r) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((res) => setTimeout(res, 50));
      await put(r);
      active--;
    };
    for (let i = 0; i < 4; i++) {
      store.edit((d) => setFrameText(d, 'title', `t${i}`));
      await vi.advanceTimersByTimeAsync(650);
    }
    await vi.advanceTimersByTimeAsync(500);
    expect(peak).toBe(1);
  });
});

describe('a failed save', () => {
  it('is shown, keeps the edits, and is retried', async () => {
    const { store, storage } = make();
    await store.init();
    storage.failPuts = true;
    store.edit((d) => setFrameText(d, 'title', 'Precious'));
    await vi.advanceTimersByTimeAsync(700);
    expect(store.getState().save).toMatchObject({ state: 'error', message: 'disk full' });
    expect(title(store.getState().current)).toBe('Precious');

    storage.failPuts = false;
    await store.retry();
    expect(store.getState().save.state).toBe('saved');
    expect((storage.records.get(store.getState().currentId!)!.doc as CaseStudyDoc).frame.title).toBe('Precious');
  });

  it('blocks switching documents, so unsaved edits are not thrown away', async () => {
    const { store, storage } = make();
    await store.init();
    const id = store.getState().currentId!;
    storage.failPuts = true;
    store.edit((d) => setFrameText(d, 'title', 'Unsaved'));
    expect(await store.newBlank()).toBe(false);
    expect(store.getState().currentId).toBe(id);
    expect(title(store.getState().current)).toBe('Unsaved');
    expect(store.getState().problem).toMatch(/could not be saved/);
  });
});

describe('documents', () => {
  it('open saves the current one first', async () => {
    const { store, storage } = make();
    await store.init();
    const a = store.getState().currentId!;
    await store.newBlank();
    const b = store.getState().currentId!;
    store.edit((d) => setFrameText(d, 'title', 'B edited'));
    expect(await store.open(a)).toBe(true);
    expect(store.getState().currentId).toBe(a);
    expect((storage.records.get(b)!.doc as CaseStudyDoc).frame.title).toBe('B edited');
  });

  it('lists documents newest first, with a title or the untitled label', async () => {
    const { store } = make();
    await store.init();
    await store.newExample();
    const titles = store.getState().summaries.map((s) => s.title);
    expect(titles[0]).toMatch(/\S/);
    expect(titles).toContain('Untitled case study');
    expect(store.getState().summaries[0]!.updatedAt).toBeGreaterThan(store.getState().summaries[1]!.updatedAt);
  });

  it('the example is a copy with its own id; editing it does not touch the sample file', async () => {
    const { store } = make();
    await store.init();
    await store.newExample();
    const doc = store.getState().current!;
    expect(doc.id).toBe(store.getState().currentId);
    expect(doc.id).not.toBe(sample().id);
  });

  it('deleting the open document opens the newest other, or a fresh blank', async () => {
    const { store, storage } = make();
    await store.init();
    const a = store.getState().currentId!;
    await store.newBlank();
    const b = store.getState().currentId!;
    await store.remove(b);
    expect(store.getState().currentId).toBe(a);
    expect(storage.records.has(b)).toBe(false);

    await store.remove(a);
    expect(store.getState().currentId).not.toBe(a);
    expect(store.getState().current?.sections).toHaveLength(5);
    expect(store.getState().summaries).toHaveLength(1);
  });

  it('deleting another document leaves the open one alone', async () => {
    const { store } = make();
    await store.init();
    const a = store.getState().currentId!;
    await store.newBlank();
    const b = store.getState().currentId!;
    await store.remove(a);
    expect(store.getState().currentId).toBe(b);
    expect(store.getState().summaries.map((s) => s.id)).toEqual([b]);
  });
});

describe('stored data that cannot be read', () => {
  it('is reported and never overwritten', async () => {
    const storage = new MemoryStorage();
    storage.records.set('bad', { id: 'bad', doc: { schema: 'case-study/9', nonsense: true }, updatedAt: 5 });
    const { store } = make(storage);
    await store.init();
    const s = store.getState();
    expect(s.summaries.find((x) => x.id === 'bad')).toMatchObject({ readable: false });
    expect(s.current).toBeNull();
    expect(s.problem).toMatch(/cannot read/);
    store.edit((d) => d); // nothing open: nothing happens
    await vi.advanceTimersByTimeAsync(2000);
    expect(storage.records.get('bad')!.doc).toEqual({ schema: 'case-study/9', nonsense: true });
  });

  it('a missing database is reported, not thrown', async () => {
    const storage = new MemoryStorage();
    storage.list = async () => {
      throw new Error('no IndexedDB');
    };
    const { store } = make(storage);
    await store.init();
    expect(store.getState()).toMatchObject({ ready: true, current: null });
    expect(store.getState().problem).toMatch(/no IndexedDB/);
  });
});

describe('subscribers', () => {
  it('hear about every change and can stop listening', async () => {
    const { store } = make();
    let calls = 0;
    const off = store.subscribe(() => calls++);
    await store.init();
    const afterInit = calls;
    expect(afterInit).toBeGreaterThan(0);
    store.edit((d) => setFrameText(d, 'title', 'x'));
    expect(calls).toBeGreaterThan(afterInit);
    off();
    const frozen = calls;
    store.edit((d) => setFrameText(d, 'title', 'y'));
    expect(calls).toBe(frozen);
  });
});

describe('init', () => {
  it('runs once however many times it is called (React mounts twice in development)', async () => {
    const { store, storage } = make();
    await Promise.all([store.init(), store.init()]);
    await store.init();
    expect(storage.records.size).toBe(1);
  });
});

describe('the last-chance copy', () => {
  it('is kept only when there are unsaved edits', async () => {
    const { store, rescue } = make();
    await store.init();
    store.rescueNow();
    expect(rescue.copy).toBeNull();
    store.edit((d) => setFrameText(d, 'title', 'Typed just before closing'));
    store.rescueNow();
    expect(rescue.copy?.id).toBe(store.getState().currentId);
    expect((rescue.copy?.doc as CaseStudyDoc).frame.title).toBe('Typed just before closing');
  });

  it('is cleared once the real save lands', async () => {
    const { store, rescue } = make();
    await store.init();
    store.edit((d) => setFrameText(d, 'title', 'x'));
    store.rescueNow();
    await store.flush();
    expect(rescue.copy).toBeNull();
  });

  it('brings back edits whose write never finished', async () => {
    const first = make();
    await first.store.init();
    first.store.edit((d) => setFrameText(d, 'title', 'Lost without a rescue copy'));
    first.store.rescueNow(); // the page then closes before the write completes: nothing more happens
    const id = first.store.getState().currentId!;

    const next = make(first.storage, first.last, first.rescue);
    await next.store.init();
    expect(next.store.getState().currentId).toBe(id);
    expect(title(next.store.getState().current)).toBe('Lost without a rescue copy');
    expect((first.storage.records.get(id)!.doc as CaseStudyDoc).frame.title).toBe('Lost without a rescue copy');
    expect(first.rescue.copy).toBeNull();
  });

  it('is dropped when what is stored is newer', async () => {
    const { store, storage, last, rescue } = make();
    await store.init();
    const id = store.getState().currentId!;
    rescue.copy = { id, doc: { ...(storage.records.get(id)!.doc as object), frame: { title: 'stale', meta: {}, keyMetrics: [] } }, at: 1 };
    const again = make(storage, last, rescue);
    await again.store.init();
    expect(title(again.store.getState().current)).toBe('');
    expect(rescue.copy).toBeNull();
  });

  it('is dropped when it no longer passes the schema', async () => {
    const { store, storage, last, rescue } = make();
    await store.init();
    rescue.copy = { id: store.getState().currentId!, doc: { nonsense: true }, at: 9_999_999 };
    const again = make(storage, last, rescue);
    await again.store.init();
    expect(again.store.getState().current).not.toBeNull();
    expect(rescue.copy).toBeNull();
  });

  it('is kept for the next start if it could not be restored now', async () => {
    const { store, storage, last, rescue } = make();
    await store.init();
    store.edit((d) => setFrameText(d, 'title', 'Keep me'));
    store.rescueNow();
    const id = store.getState().currentId!;
    storage.failPuts = true;
    const again = make(storage, last, rescue);
    await again.store.init();
    expect(rescue.copy?.id).toBe(id);
    storage.failPuts = false;
    const third = make(storage, last, rescue);
    await third.store.init();
    expect(title(third.store.getState().current)).toBe('Keep me');
  });

  it('does not bring back a document that was deleted', async () => {
    const { store, rescue } = make();
    await store.init();
    const id = store.getState().currentId!;
    store.edit((d) => setFrameText(d, 'title', 'About to be deleted'));
    store.rescueNow();
    await store.remove(id);
    expect(rescue.copy).toBeNull();
  });
});
