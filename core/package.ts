/**
 * A case study as a file you can keep: a zip holding `case-study.json` and the
 * images it refers to, at the paths it refers to them by. Unzipped, it is
 * exactly what `pnpm check` and `pnpm build:reader` expect.
 *
 * Reading is careful, because the file may come from anywhere: only the JSON
 * and the images the document names are ever unpacked, and names that could
 * point outside the package are ignored.
 */
import { imagePaths } from './doc';
import { parseCaseStudy, type CaseStudyDoc } from './schema';
import { readZip, writeZip, ZipError, type ZipEntry, type ZipInput } from './zip';

export const PACKAGE_JSON = 'case-study.json';
const MAX_JSON_BYTES = 5 * 1024 * 1024;

/**
 * The name an image has inside the package, or null when it is not a file that
 * travels with the document (a web address, or a path that leads elsewhere).
 */
export function packageName(src: string): string | null {
  const path = src.replace(/^(\.\/)+/, '');
  if (path === '' || path.startsWith('/') || path.includes('\\') || /^[a-z][a-z0-9+.-]*:/i.test(path)) return null;
  if (path.split('/').some((part) => part === '' || part === '.' || part === '..')) return null;
  return path;
}

export interface PackResult {
  bytes: Uint8Array;
  /** Images in the zip. */
  included: number;
  /** Images the document names that could not be found, so are not in the zip. */
  missing: string[];
}

/** `images` is keyed by the path the document uses. */
export function packCaseStudy(doc: CaseStudyDoc, images: ReadonlyMap<string, Uint8Array>, at?: Date): PackResult {
  const files: ZipInput[] = [{ name: PACKAGE_JSON, data: new TextEncoder().encode(JSON.stringify(doc, null, 2) + '\n') }];
  const names = new Set<string>([PACKAGE_JSON]);
  const missing: string[] = [];
  for (const src of [...imagePaths(doc)].sort()) {
    const name = packageName(src);
    if (name === null || names.has(name)) continue; // a web address stays an address
    const data = images.get(src);
    if (!data) {
      missing.push(src);
      continue;
    }
    names.add(name);
    files.push({ name, data });
  }
  return { bytes: writeZip(files, at), included: files.length - 1, missing };
}

export interface UnpackedCaseStudy {
  doc: CaseStudyDoc;
  /** Keyed by the path the document uses. */
  images: Map<string, Uint8Array>;
  missing: string[];
  /** Why a file that was there was left out. */
  skipped: string[];
}

export type UnpackResult = ({ ok: true } & UnpackedCaseStudy) | { ok: false; reason: string };

/** Read the JSON of a case study, from a package or on its own. */
export function parsePackageJson(data: Uint8Array): { ok: true; doc: CaseStudyDoc } | { ok: false; reason: string } {
  if (data.length > MAX_JSON_BYTES) return { ok: false, reason: 'The case study file is too large to be one.' };
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(data));
  } catch {
    return { ok: false, reason: 'The case study file is not valid JSON.' };
  }
  const parsed = parseCaseStudy(raw);
  if (!parsed.ok) return { ok: false, reason: `The file is not a case study this editor can read: ${parsed.issues[0]}` };
  return { ok: true, doc: parsed.doc };
}

/** Folders and files the operating system adds when it zips. */
const isClutter = (name: string) => name.startsWith('__MACOSX/') || name.endsWith('/') || /(^|\/)\./.test(name);

/** The JSON file: `case-study.json`, at the top or in the one folder that was zipped, else the only JSON there. */
function findJson(entries: ZipEntry[]): ZipEntry | undefined {
  const json = entries.filter((e) => e.name.endsWith('.json'));
  const depth = (e: ZipEntry) => e.name.split('/').length;
  const named = json.filter((e) => e.name === PACKAGE_JSON || e.name.endsWith(`/${PACKAGE_JSON}`)).sort((a, b) => depth(a) - depth(b));
  return named[0] ?? (json.length === 1 ? json[0] : undefined);
}

export async function unpackCaseStudy(zip: Uint8Array, maxImageBytes: number): Promise<UnpackResult> {
  try {
    const entries = readZip(zip).filter((e) => !isClutter(e.name));
    const json = findJson(entries);
    if (!json) return { ok: false, reason: `There is no ${PACKAGE_JSON} in that zip.` };
    if (json.size > MAX_JSON_BYTES) return { ok: false, reason: 'The case study file is too large to be one.' };
    const parsed = parsePackageJson(await json.read());
    if (!parsed.ok) return parsed;

    const folder = json.name.slice(0, json.name.lastIndexOf('/') + 1);
    const byName = new Map(entries.map((e) => [e.name, e]));
    const images = new Map<string, Uint8Array>();
    const missing: string[] = [];
    const skipped: string[] = [];
    for (const src of imagePaths(parsed.doc)) {
      const name = packageName(src);
      if (name === null) continue;
      const entry = byName.get(folder + name);
      if (!entry) missing.push(src);
      else if (entry.size > maxImageBytes) skipped.push(`${src} is over the size limit for an image.`);
      else images.set(src, await entry.read());
    }
    return { ok: true, doc: parsed.doc, images, missing, skipped };
  } catch (e) {
    if (e instanceof ZipError) return { ok: false, reason: e.message };
    throw e;
  }
}
