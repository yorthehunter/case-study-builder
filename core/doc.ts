import type { Block, CaseStudyDoc, Section, SectionKind } from './schema';

export function findSection(doc: CaseStudyDoc, kind: SectionKind): Section | undefined {
  return doc.sections.find((s) => s.kind === kind);
}

/** Blocks that count toward coverage: anything not waiting on the author. */
export function liveBlocks(section: Section | undefined): Block[] {
  return section ? section.blocks.filter((b) => b.status !== 'needsInput') : [];
}

export function allBlocks(doc: CaseStudyDoc): { section: Section; block: Block }[] {
  return doc.sections.flatMap((section) => section.blocks.map((block) => ({ section, block })));
}

export type FrameField = 'title' | 'subtitle' | 'summary' | 'hero' | 'footer' | 'meta.role' | 'meta.product';

/** needsInput on a frame field means the author still has to supply it. */
export function frameFieldNeedsInput(doc: CaseStudyDoc, key: string): boolean {
  return doc.frame.provenance?.[key]?.status === 'needsInput';
}

export function frameFieldIsDraft(doc: CaseStudyDoc, key: string): boolean {
  return doc.frame.provenance?.[key]?.status === 'draft';
}

export function has(value: string | undefined): boolean {
  return value !== undefined && value.trim() !== '';
}
