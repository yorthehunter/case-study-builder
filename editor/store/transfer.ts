/**
 * Export and import: turning a stored case study and its images into one file,
 * and back. Storage is passed in and there are no browser APIs here, so the
 * whole trip is tested in Node (tests/transfer.test.ts).
 */
import { imagePaths, type CaseStudyDoc } from '../../core';
import { packCaseStudy, parsePackageJson, unpackCaseStudy, type PackResult } from '../../core/package';
import { classifyFile, formatBytes, imageCount, MAX_IMAGE_BYTES, slugBase } from '../images/intake';
import type { ImageRecord, ImageStorage } from '../images/library';

/** Above this a file is refused unread: it could not be a case study made here. */
export const MAX_PACKAGE_BYTES = 300 * 1024 * 1024;

export interface TransferDeps {
  images: ImageStorage;
  /** The bytes of one of the example's own pictures, which are part of the editor and not in storage. */
  sample: (path: string) => Promise<Uint8Array | undefined>;
}

export function packageFileName(title: string): string {
  // The extension added here is what slugBase drops, so a dot in the title survives.
  return `${(title.trim() && slugBase(`${title}.zip`)) || 'case-study'}.zip`;
}

export async function exportPackage(deps: TransferDeps, storedId: string, doc: CaseStudyDoc): Promise<PackResult> {
  const stored = new Map((await deps.images.list(storedId)).map((r) => [r.path, r.blob]));
  const files = new Map<string, Uint8Array>();
  for (const path of imagePaths(doc)) {
    const blob = stored.get(path);
    // The writer's own picture wins over the example's one of the same name, as it does on screen.
    const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : await deps.sample(path);
    if (bytes) files.set(path, bytes);
  }
  return packCaseStudy(doc, files);
}

export interface ImportDeps extends TransferDeps {
  /** The size in pixels, or a rejection when the bytes are not a readable image. */
  measure: (blob: Blob) => Promise<{ width: number; height: number }>;
  /** Make the case study in the document store. `prepare` runs first, with the id it will have. */
  create: (doc: CaseStudyDoc, prepare: (id: string) => Promise<void>) => Promise<boolean>;
  now?: () => number;
}

export type ImportResult =
  | { ok: true; title: string; images: number; problems: string[] }
  | { ok: false; reason: string };

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Import a `.zip` package, or a case study `.json` on its own. Always makes a new entry; nothing is overwritten. */
export async function importPackage(deps: ImportDeps, file: Blob & { name: string }): Promise<ImportResult> {
  if (file.size > MAX_PACKAGE_BYTES) {
    return { ok: false, reason: `That file is ${formatBytes(file.size)}, too large to be a case study.` };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"

  let doc: CaseStudyDoc;
  let packed = new Map<string, Uint8Array>();
  let missing: string[];
  const problems: string[] = [];
  if (isZip) {
    const unpacked = await unpackCaseStudy(bytes, MAX_IMAGE_BYTES);
    if (!unpacked.ok) return unpacked;
    ({ doc, images: packed, missing } = unpacked);
    problems.push(...unpacked.skipped);
  } else {
    const parsed = parsePackageJson(bytes);
    if (!parsed.ok) return parsed;
    doc = parsed.doc;
    missing = [...imagePaths(doc)].filter((p) => !/^(https?:)?\/\//i.test(p));
  }

  // A lone JSON file may name the example's pictures, which the editor already has.
  const unfound: string[] = [];
  for (const path of missing) if (!(await deps.sample(path))) unfound.push(path);
  if (unfound.length) problems.push(`Not in the file, so shown as missing: ${unfound.join(', ')}.`);

  // Check every picture before anything is stored.
  const records: Omit<ImageRecord, 'docId'>[] = [];
  let bundled = 0;
  for (const [path, data] of packed) {
    const own = await deps.sample(path);
    if (own && same(own, data)) {
      bundled++; // the editor already has it
      continue;
    }
    const verdict = classifyFile({ name: path.split('/').pop()!, type: '', size: data.length });
    if (!verdict.ok) {
      problems.push(verdict.reason);
      continue;
    }
    const blob = new Blob([data.slice()], { type: verdict.type });
    try {
      const { width, height } = await deps.measure(blob);
      records.push({ path, blob, width, height, bytes: data.length, addedAt: (deps.now ?? Date.now)() });
    } catch {
      problems.push(`${path} could not be read as an image, so it was left out.`);
    }
  }

  let failure = '';
  const created = await deps.create(doc, async (id) => {
    try {
      await deps.images.deleteDoc(id); // nothing left over from an earlier life of this id
      for (const r of records) await deps.images.put({ ...r, docId: id });
    } catch (e) {
      failure = `The images could not be stored: ${e instanceof Error ? e.message : String(e)}. The browser's storage may be full.`;
      await deps.images.deleteDoc(id).catch(() => {});
      throw e;
    }
  });
  if (!created) return { ok: false, reason: failure || 'The case study could not be added. Nothing was changed.' };
  return { ok: true, title: doc.frame.title.trim(), images: records.length + bundled, problems };
}

/** One line to say what was brought in. */
export function importedMessage(title: string, images: number): string {
  return `Imported ${title ? `“${title}”` : 'the case study'}${images ? ` with ${imageCount(images)}` : ''}.`;
}
