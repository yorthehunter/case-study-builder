import { describe, expect, it } from 'vitest';
import { createImageLibrary, type ImageRecord, type ImageStorage, type IntakeFile } from '../editor/images/library';

class MemoryImages implements ImageStorage {
  records = new Map<string, ImageRecord>();
  failPut = false;
  failList = false;
  deleteDocCalls: string[] = [];
  private key = (d: string, p: string) => `${d}\u0000${p}`;
  async list(docId: string) {
    if (this.failList) throw new Error('db gone');
    return [...this.records.values()].filter((r) => r.docId === docId);
  }
  async put(r: ImageRecord) {
    if (this.failPut) throw new Error('quota exceeded');
    this.records.set(this.key(r.docId, r.path), r);
  }
  async delete(docId: string, path: string) {
    this.records.delete(this.key(docId, path));
  }
  async deleteDoc(docId: string) {
    this.deleteDocCalls.push(docId);
    for (const [k, r] of this.records) if (r.docId === docId) this.records.delete(k);
  }
}

function setup(opts: { measure?: (b: Blob) => Promise<{ width: number; height: number }>; reserved?: string[] } = {}) {
  const storage = new MemoryImages();
  const live = new Set<string>();
  let n = 0;
  const library = createImageLibrary({
    storage,
    measure: opts.measure ?? (async () => ({ width: 1200, height: 800 })),
    makeUrl: () => {
      const u = `blob:test/${++n}`;
      live.add(u);
      return u;
    },
    revokeUrl: (u) => void live.delete(u),
    reserved: () => opts.reserved ?? [],
  });
  return { storage, library, live };
}

const png = (name: string, bytes = 100): IntakeFile => new File([new Uint8Array(bytes)], name, { type: 'image/png' });

describe('adding images', () => {
  it('stores the file, reads its size and gives it a path and a URL', async () => {
    const { library, storage, live } = setup();
    await library.open('doc1');
    const r = await library.add(png('Booking Flow.png', 2048));
    expect(r).toEqual({ ok: true, image: { docId: 'doc1', path: 'images/booking-flow.png', width: 1200, height: 800, warning: undefined } });
    expect(storage.records.size).toBe(1);
    expect(storage.records.get('doc1\u0000images/booking-flow.png')).toMatchObject({ bytes: 2048, width: 1200, height: 800, docId: 'doc1' });
    expect(library.getState().urls.get('images/booking-flow.png')).toMatch(/^blob:/);
    expect(library.getState().totalBytes).toBe(2048);
    expect(live.size).toBe(1);
  });

  it('keeps the bytes under the detected type, whatever the browser called the file', async () => {
    const { library, storage } = setup();
    await library.open('d');
    await library.add(new File([new Uint8Array(10)], 'shot.png', { type: '' }));
    expect([...storage.records.values()][0]!.blob.type).toBe('image/png');
  });

  it('gives every image of one drop its own name and keeps their order', async () => {
    const { library } = setup();
    await library.open('d');
    const results = await library.addMany([png('image.png'), png('image.png'), png('flow.png'), png('flow.png')]);
    expect(results.map((r) => r.ok && r.image.path)).toEqual([
      'images/figure-1.png',
      'images/figure-2.png',
      'images/flow.png',
      'images/flow-2.png',
    ]);
  });

  it('never gives two images added at the same moment the same path', async () => {
    const { library } = setup({ measure: () => new Promise((r) => setTimeout(() => r({ width: 10, height: 10 }), 5)) });
    await library.open('d');
    const both = await Promise.all([library.add(png('image.png')), library.add(png('image.png'))]);
    const paths = both.map((r) => r.ok && r.image.path);
    expect(new Set(paths).size).toBe(2);
  });

  it('does not take a path the example already uses', async () => {
    const { library } = setup({ reserved: ['images/hero.png'] });
    await library.open('d');
    const r = await library.add(png('hero.png'));
    expect(r.ok && r.image.path).toBe('images/hero-2.png');
  });

  it('refuses what is not an image, and stores nothing for it', async () => {
    const { library, storage } = setup();
    await library.open('d');
    const r = await library.add(new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(r).toMatchObject({ ok: false });
    expect(storage.records.size).toBe(0);
  });

  it('refuses a file the browser cannot decode, and stores nothing for it', async () => {
    const { library, storage } = setup({ measure: async () => Promise.reject(new Error('bad')) });
    await library.open('d');
    const r = await library.add(png('broken.png'));
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('broken.png') });
    expect(storage.records.size).toBe(0);
    expect(library.getState().urls.size).toBe(0);
  });

  it('says when storage is full and leaves nothing half-added', async () => {
    const { library, storage } = setup();
    await library.open('d');
    storage.failPut = true;
    const r = await library.add(png('a.png'));
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('storage may be full') });
    expect(library.getState().urls.size).toBe(0);
    // The name is free again.
    storage.failPut = false;
    const again = await library.add(png('a.png'));
    expect(again.ok && again.image.path).toBe('images/a.png');
  });

  it('passes on the large-file warning', async () => {
    const { library } = setup();
    await library.open('d');
    const r = await library.add(new File([new Uint8Array(6 * 1024 * 1024)], 'big.png', { type: 'image/png' }));
    expect(r.ok && r.image.warning).toMatch(/large images slow the page/);
  });

  it('needs an open case study', async () => {
    const { library } = setup();
    expect(await library.add(png('a.png'))).toMatchObject({ ok: false });
  });

  it('keeps an image under its own case study when another is opened mid-add', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { library, storage } = setup({ measure: async () => (await gate, { width: 5, height: 5 }) });
    await library.open('one');
    const pending = library.add(png('a.png'));
    await library.open('two');
    release();
    const r = await pending;
    expect(r.ok && r.image.docId).toBe('one');
    expect(storage.records.has('one\u0000images/a.png')).toBe(true);
    expect(library.getState().docId).toBe('two');
    expect(library.getState().urls.size).toBe(0);
  });
});

describe('opening a case study', () => {
  it('loads only its own images, and lets go of the last one', async () => {
    const { library, live } = setup();
    await library.open('one');
    await library.add(png('a.png'));
    await library.open('two');
    expect(library.getState().urls.size).toBe(0);
    expect(live.size).toBe(0);
    await library.add(png('b.png'));
    await library.open('one');
    expect([...library.getState().urls.keys()]).toEqual(['images/a.png']);
    expect(live.size).toBe(1);
  });

  it('reports storage that cannot be read, with the case study still marked open', async () => {
    const { library, storage } = setup();
    storage.failList = true;
    await library.open('d');
    expect(library.getState()).toMatchObject({ docId: 'd', error: expect.stringContaining('db gone') });
  });

  it('ignores a slow read for a case study the writer has already left', async () => {
    const { library, storage } = setup();
    await library.open('seed');
    await library.add(png('old.png'));
    const slow = storage.list.bind(storage);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    storage.list = async (id: string) => (id === 'slow' ? (await gate, slow(id)) : slow(id));
    const first = library.open('slow');
    await library.open('seed2');
    release();
    await first;
    expect(library.getState().docId).toBe('seed2');
  });
});

describe('clearing out unused images', () => {
  it('removes stored images nothing refers to, and only those', async () => {
    const { library, storage, live } = setup();
    await library.open('d');
    await library.addMany([png('keep.png'), png('drop.png')]);
    await library.open('other'); // switch away and back so both count as "stored at open"
    await library.open('d');
    expect(live.size).toBe(2);
    const removed = await library.sweep('d', new Set(['images/keep.png']));
    expect(removed).toBe(1);
    expect([...storage.records.values()].map((r) => r.path)).toEqual(['images/keep.png']);
    expect([...library.getState().urls.keys()]).toEqual(['images/keep.png']);
    expect(live.size).toBe(1);
    expect(library.getState().totalBytes).toBe(100);
  });

  it('never touches an image added after the case study was opened', async () => {
    const { library, storage } = setup();
    await library.open('d');
    await library.add(png('fresh.png'));
    expect(await library.sweep('d', new Set())).toBe(0);
    expect(storage.records.size).toBe(1);
  });

  it('does nothing for a case study that is no longer open', async () => {
    const { library } = setup();
    await library.open('d');
    expect(await library.sweep('elsewhere', new Set())).toBe(0);
  });

  it('removes a deleted case study\'s images', async () => {
    const { library, storage, live } = setup();
    await library.open('d');
    await library.add(png('a.png'));
    await library.forgetDocument('d');
    expect(storage.records.size).toBe(0);
    expect(live.size).toBe(0);
    expect(library.getState().docId).toBeNull();
  });
});
