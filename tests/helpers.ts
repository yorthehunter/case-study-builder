import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCaseStudy, type CaseStudyDoc, type CaseStudyInput } from '../core';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function parseOrThrow(data: unknown): CaseStudyDoc {
  const r = parseCaseStudy(data);
  if (!r.ok) throw new Error('Invalid fixture:\n' + r.issues.join('\n'));
  return r.doc;
}

/** The full synthetic sample, fresh each call so tests can mutate it. */
export function sample(): CaseStudyDoc {
  return parseOrThrow(JSON.parse(readFileSync(join(root, 'sample-data/sample-case-study.json'), 'utf8')));
}

export function emptyDoc(): CaseStudyDoc {
  return parseOrThrow({
    schema: 'case-study/1',
    id: 'cs_empty',
    frame: {},
    sections: [],
  } satisfies CaseStudyInput);
}

export function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
}
