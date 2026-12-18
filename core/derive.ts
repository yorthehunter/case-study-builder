/** Things derived from the document so nothing is typed twice. */
import { LONG_DOCUMENT_WORDS, READING_WPM, TOC_MIN_SECTIONS } from './constants';
import { resolveKeyMetrics } from './frame';
import type { CaseStudyDoc } from './schema';
import { SECTIONS } from './sections';
import { documentWords } from './text';

export interface TocEntry {
  /** URL fragment, unique in the document. */
  anchor: string;
  /** The fixed topic label ("Impact"). */
  label: string;
  headline?: string;
  sectionId: string;
}

/** Anchors are the section kind, made unique if a kind repeats. */
export function sectionAnchors(doc: CaseStudyDoc): Map<string, string> {
  const used = new Set<string>();
  const map = new Map<string, string>();
  for (const s of doc.sections) {
    let a: string = s.kind;
    let n = 2;
    while (used.has(a)) a = `${s.kind}-${n++}`;
    used.add(a);
    map.set(s.id, a);
  }
  return map;
}

export function tableOfContents(doc: CaseStudyDoc): TocEntry[] {
  const anchors = sectionAnchors(doc);
  return doc.sections.map((s) => ({
    anchor: anchors.get(s.id)!,
    label: SECTIONS[s.kind].label,
    headline: s.headline,
    sectionId: s.id,
  }));
}

export function showToc(doc: CaseStudyDoc): boolean {
  return doc.sections.length >= TOC_MIN_SECTIONS;
}

export function keyMetrics(doc: CaseStudyDoc) {
  return resolveKeyMetrics(doc);
}

export function readingStats(doc: CaseStudyDoc) {
  const words = documentWords(doc);
  return { words, minutes: Math.max(1, Math.round(words / READING_WPM)), long: words > LONG_DOCUMENT_WORDS };
}
