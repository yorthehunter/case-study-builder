/**
 * Export, delete, import: the case study comes back, images and all, without
 * ever overwriting one that is there. Runs on the real document store with
 * memory storage.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { imagePaths, newDocument, type CaseStudyDoc } from '../core';
import { writeZip } from '../core/zip';
import { createDocumentStore, type DocRecord, type DocStorage } from '../editor/store/documents';
import { exportPackage, importPackage, packageFileName, type ImportDeps } from '../editor/store/transfer';
import type { ImageRecord, ImageStorage } from '../editor/images/library';
import { root, sample } from './helpers';

const text = (s: string) => new TextEncoder().encode(s);
const sampleBytes = async (path: string) => {
  try {
    return new Uint8Array(readFileSync(join(root, 'sample-data', path)));
  } catch {
    return undefined;
  }
};

function world() {
  const docs = new Map<string, DocRecord>();
  const storage: DocStorage = {
    list: async () => [...docs.values()],
    get: async (id) => docs.get(id),
    put: async (r) => void docs.set(r.id, structuredClone(r)),
    delete: async (id) => void docs.delete(id),
  };
  const kept = new Map<string, ImageRecord>();
  const images: ImageStorage = {
    list: async (docId) => [...kept.values()].filter((r) => r.docId === docId),
    put: async (r) => void kept.set(`${r.docId}/${r.path}`, r),
    delete: async (docId, path) => void kept.delete(`${docId}/${path}`),
    deleteDoc: async (docId) => {
      for (const [k, r] of kept) if (r.docId === docId) kept.delete(k);
    },
  };
  let n = 0;
  let last: string | null = null;
  const store = createDocumentStore({
    storage,
    lastOpened: { get: () => last, set: (id) => void (last = id) },
    newId: () => `cs_new${++n}`,
    blank: (id) => newDocument(id),
    example: (id) => ({ ...sample(), id }),
  });
  const deps: ImportDeps = {
    images,
    sample: sampleBytes,
    measure: async (blob) => {
      if (blob.size < 4) throw new Error('not an image');
      return { width: 100, height: 50 };
    },
    create: (doc, prepare) => store.importDoc(doc, prepare),
  };
  return { docs, kept, images, store, deps };
}

const asFile = (bytes: Uint8Array, name: string) => new File([bytes.slice()], name);

/** A case study with one picture of the writer's own, and one missing everywhere. */
function withOwnImage(): CaseStudyDoc {
  const doc = sample();
  doc.id = 'cs_mine';
  doc.frame.hero!.src = 'images/booking-flow.png';
  return doc;
}

describe('export and import', () => {
  it('brings a deleted case study back as it was, with its images', async () => {
    const w = world();
    await w.store.init();
    const doc = withOwnImage();
    const own = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    await w.images.put({ docId: doc.id, path: 'images/booking-flow.png', blob: new Blob([own]), width: 100, height: 50, bytes: own.length, addedAt: 1 });
    await w.store.importDoc(doc, async () => {});

    const packed = await exportPackage(w.deps, doc.id, doc);
    expect(packed.missing).toEqual([]);
    expect(packed.included).toBe(imagePaths(doc).size);

    await w.store.remove(doc.id);
    await w.images.deleteDoc(doc.id);
    const result = await importPackage(w.deps, asFile(packed.bytes, 'mine.zip'));
    expect(result).toMatchObject({ ok: true, images: imagePaths(doc).size, problems: [] });
    expect(w.store.getState().current).toEqual(doc);
    // The writer's own picture is stored again; the example's are already part of the editor.
    const stored = await w.images.list(doc.id);
    expect(stored.map((r) => r.path)).toEqual(['images/booking-flow.png']);
    expect(new Uint8Array(await stored[0]!.blob.arrayBuffer())).toEqual(own);
    expect(stored[0]).toMatchObject({ width: 100, height: 50, bytes: own.length });
    expect(stored[0]!.blob.type).toBe('image/png');
  });

  it('never overwrites a case study that is already there', async () => {
    const w = world();
    await w.store.init();
    const doc = { ...sample(), id: 'cs_same' };
    await w.store.importDoc(doc, async () => {});
    const packed = await exportPackage(w.deps, doc.id, doc);
    const before = structuredClone(w.docs.get('cs_same'));
    const result = await importPackage(w.deps, asFile(packed.bytes, 'same.zip'));
    expect(result.ok).toBe(true);
    expect(w.docs.get('cs_same')).toEqual(before);
    expect(w.store.getState().currentId).not.toBe('cs_same');
    expect(w.store.getState().current!.id).toBe(w.store.getState().currentId);
  });

  it('takes a case study JSON on its own, and says which images it lacks', async () => {
    const w = world();
    await w.store.init();
    const result = await importPackage(w.deps, asFile(text(JSON.stringify(withOwnImage())), 'ai.json'));
    expect(result.ok && result.problems).toEqual(['Not in the file, so shown as missing: images/booking-flow.png.']);
    expect(w.store.getState().current!.frame.hero!.src).toBe('images/booking-flow.png');
  });

  it('leaves out a picture it will not accept or cannot read, and still imports the text', async () => {
    const w = world();
    await w.store.init();
    const doc = withOwnImage();
    doc.frame.cover!.src = 'images/own-cover.svg';
    const zip = writeZip([
      { name: 'case-study.json', data: text(JSON.stringify(doc)) },
      { name: 'images/own-cover.svg', data: text('<svg onload="alert(1)"/>') },
      { name: 'images/booking-flow.png', data: new Uint8Array([1]) },
    ]);
    const result = await importPackage(w.deps, asFile(zip, 'x.zip'));
    expect(result.ok).toBe(true);
    const problems = result.ok ? result.problems.join(' ') : '';
    expect(problems).toContain('own-cover.svg: SVG is not supported');
    expect(problems).toContain('images/booking-flow.png could not be read as an image');
    expect(w.kept.size).toBe(0);
  });

  it('adds nothing when the images cannot be stored', async () => {
    const w = world();
    await w.store.init();
    const doc = withOwnImage();
    const zip = writeZip([
      { name: 'case-study.json', data: text(JSON.stringify(doc)) },
      { name: 'images/booking-flow.png', data: new Uint8Array([1, 2, 3, 4, 5]) },
    ]);
    const count = w.docs.size;
    const result = await importPackage({ ...w.deps, images: { ...w.images, put: async () => Promise.reject(new Error('full')) } }, asFile(zip, 'x.zip'));
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.reason).toContain('could not be stored: full');
    expect(w.docs.size).toBe(count);
  });

  it('refuses a file that is not a case study', async () => {
    const w = world();
    await w.store.init();
    const count = w.docs.size;
    expect(await importPackage(w.deps, asFile(text('hello'), 'notes.json'))).toMatchObject({ ok: false });
    expect(w.docs.size).toBe(count);
  });

  it('names the file after the title', () => {
    expect(packageFileName('Cutting no-shows: a booking app')).toBe('cutting-no-shows-a-booking-app.zip');
    expect(packageFileName('')).toBe('case-study.zip');
    expect(packageFileName('../../etc')).toBe('etc.zip');
  });
});
