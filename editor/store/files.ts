/**
 * Export and import as this page does them: browser storage in, a download out.
 * The rules are in transfer.ts.
 */
import { parseCaseStudy } from '../../core';
import { imageStorage, measure } from '../images/browser';
import { imageCount } from '../images/intake';
import { sampleImageBytes } from '../preview/assets';
import { idbStorage } from './idb';
import { exportPackage, importPackage, packageFileName, importedMessage } from './transfer';
import { store } from './use-store';

function download(name: string, data: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([data.slice()], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Some browsers read the address after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface FileReport {
  ok: boolean;
  lines: string[];
}

/** Download one case study. The open one is taken as it is on screen, saved or not. */
export async function exportToFile(id: string): Promise<FileReport> {
  try {
    const state = store.getState();
    const raw = id === state.currentId && state.current ? state.current : (await idbStorage().get(id))?.doc;
    if (raw === undefined) return { ok: false, lines: ['That case study no longer exists.'] };
    const parsed = parseCaseStudy(raw);
    if (!parsed.ok) {
      // It cannot be read here, so hand over exactly what is stored, to be fixed elsewhere.
      download('unreadable-case-study.json', new TextEncoder().encode(JSON.stringify(raw, null, 2)), 'application/json');
      return { ok: true, lines: ['Downloaded the stored data as it is (unreadable-case-study.json).'] };
    }
    const name = packageFileName(parsed.doc.frame.title);
    const result = await exportPackage({ images: imageStorage, sample: sampleImageBytes }, id, parsed.doc);
    download(name, result.bytes, 'application/zip');
    const lines = [`Downloaded ${name}${result.included ? ` with ${imageCount(result.included)}` : ''}.`];
    if (result.missing.length) lines.push(`These images could not be found, so are not in it: ${result.missing.join(', ')}.`);
    return { ok: true, lines };
  } catch (e) {
    return { ok: false, lines: [`Could not export: ${e instanceof Error ? e.message : String(e)}`] };
  }
}

export async function importFromFile(file: File): Promise<FileReport> {
  try {
    const result = await importPackage(
      { images: imageStorage, sample: sampleImageBytes, measure, create: (doc, prepare) => store.importDoc(doc, prepare) },
      file,
    );
    if (!result.ok) return { ok: false, lines: [result.reason] };
    return { ok: true, lines: [importedMessage(result.title, result.images), ...result.problems] };
  } catch (e) {
    return { ok: false, lines: [`Could not import: ${e instanceof Error ? e.message : String(e)}`] };
  }
}
