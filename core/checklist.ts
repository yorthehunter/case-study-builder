/**
 * The checklist: which parts of the case study are covered.
 * Pure function of the document. Identical for human and AI content.
 */
import { allBlocks, findSection, frameFieldIsDraft, frameFieldNeedsInput } from './doc';
import { FRAME_PIECE_LIST } from './frame';
import { integrityIssues } from './integrity';
import type { CaseStudyDoc, Section } from './schema';
import { SECTION_LIST, type ItemState, type Tier } from './sections';

export interface ChecklistItem {
  id: string;
  scope: 'frame' | 'section';
  /** Section kind or frame piece id. */
  key: string;
  label: string;
  tier: Tier;
  order: number;
  /** Section items: whether the document has this section yet. */
  present: boolean;
  state: ItemState;
  /** One line per unmet criterion, written as the next action. */
  missing: string[];
  /** The question this part answers for the reader. */
  readerQuestion: string;
  /** Blocks or fields written but not yet confirmed by the author. */
  unconfirmed: number;
  /** Blocks or fields waiting for a fact only the author knows. */
  needsInput: number;
}

export type PublishWarning =
  | { code: 'required-incomplete'; itemId: string; message: string }
  | { code: 'needs-input'; count: number; message: string }
  | { code: 'unconfirmed'; count: number; message: string }
  | { code: 'missing-alt'; blockId: string; message: string }
  | { code: 'missing-caption'; blockId: string; message: string }
  | { code: 'integrity'; blockId?: string; message: string };

export interface Checklist {
  items: ChecklistItem[];
  groups: Record<Tier, ChecklistItem[]>;
  progress: Record<'required' | 'recommended', { covered: number; total: number }>;
  readyToPublish: boolean;
  strong: boolean;
  warnings: PublishWarning[];
}

function sectionCounts(section: Section | undefined) {
  const blocks = section?.blocks ?? [];
  return {
    unconfirmed: blocks.filter((b) => b.status === 'draft').length,
    needsInput: blocks.filter((b) => b.status === 'needsInput').length,
  };
}

function frameCounts(doc: CaseStudyDoc, keys: string[]) {
  return {
    unconfirmed: keys.filter((k) => frameFieldIsDraft(doc, k)).length,
    needsInput: keys.filter((k) => frameFieldNeedsInput(doc, k)).length,
  };
}

const FRAME_KEYS: Record<string, string[]> = {
  title: ['title'],
  subtitle: ['subtitle'],
  summary: ['summary'],
  cover: ['cover'],
  hero: ['hero'],
  keyMetrics: [],
  footer: ['footer'],
};

export function buildChecklist(doc: CaseStudyDoc): Checklist {
  const items: ChecklistItem[] = [];

  for (const def of FRAME_PIECE_LIST) {
    const ev = def.evaluate(doc);
    items.push({
      id: `frame:${def.id}`,
      scope: 'frame',
      key: def.id,
      label: def.label,
      tier: def.tier,
      order: def.order,
      present: true,
      state: ev.state,
      missing: ev.missing,
      readerQuestion: def.purpose,
      ...frameCounts(doc, FRAME_KEYS[def.id] ?? []),
    });
  }

  for (const def of SECTION_LIST) {
    const section = findSection(doc, def.kind);
    const ev = def.evaluate(section, doc);
    // An optional section the author never added is simply not started.
    items.push({
      id: `section:${def.kind}`,
      scope: 'section',
      key: def.kind,
      label: def.label,
      tier: def.tier,
      order: def.order,
      present: section !== undefined,
      state: section ? ev.state : 'notStarted',
      missing: ev.missing,
      readerQuestion: def.readerQuestion,
      ...sectionCounts(section),
    });
  }

  items.sort((a, b) => a.order - b.order);

  const groups: Record<Tier, ChecklistItem[]> = {
    required: items.filter((i) => i.tier === 'required'),
    recommended: items.filter((i) => i.tier === 'recommended'),
    optional: items.filter((i) => i.tier === 'optional'),
  };
  const count = (list: ChecklistItem[]) => ({
    covered: list.filter((i) => i.state === 'covered').length,
    total: list.length,
  });
  const progress = { required: count(groups.required), recommended: count(groups.recommended) };
  const readyToPublish = progress.required.covered === progress.required.total;
  const strong = readyToPublish && progress.recommended.covered === progress.recommended.total;

  return { items, groups, progress, readyToPublish, strong, warnings: publishWarnings(doc, groups) };
}

function publishWarnings(doc: CaseStudyDoc, groups: Record<Tier, ChecklistItem[]>): PublishWarning[] {
  const warnings: PublishWarning[] = [];

  for (const item of groups.required) {
    if (item.state !== 'covered') {
      warnings.push({
        code: 'required-incomplete',
        itemId: item.id,
        message: `${item.label} is not covered yet.`,
      });
    }
  }

  const all = [...groups.required, ...groups.recommended, ...groups.optional];
  const needsInput = all.reduce((n, i) => n + i.needsInput, 0);
  if (needsInput > 0) {
    warnings.push({
      code: 'needs-input',
      count: needsInput,
      message: `${needsInput} item${needsInput === 1 ? ' is' : 's are'} waiting for facts only you know.`,
    });
  }
  const unconfirmed = all.reduce((n, i) => n + i.unconfirmed, 0);
  if (unconfirmed > 0) {
    warnings.push({
      code: 'unconfirmed',
      count: unconfirmed,
      message: `${unconfirmed} item${unconfirmed === 1 ? ' has' : 's have'} not been confirmed by you.`,
    });
  }

  const images: { blockId: string; alt: string; decorative?: boolean; caption?: string; needsCaption: boolean }[] = [];
  for (const { block } of allBlocks(doc)) {
    if (block.type === 'figure') {
      images.push({ blockId: block.id, alt: block.alt, decorative: block.decorative, caption: block.caption, needsCaption: true });
    } else if (block.type === 'compare') {
      for (const img of [block.before, block.after]) {
        images.push({ blockId: block.id, alt: img.alt, decorative: img.decorative, needsCaption: false });
      }
    } else if (block.type === 'gallery') {
      for (const img of block.items) {
        images.push({ blockId: block.id, alt: img.alt, decorative: img.decorative, needsCaption: false });
      }
    }
  }
  const warnedAlt = new Set<string>();
  for (const img of images) {
    if (img.alt.trim() === '' && img.decorative !== true && !warnedAlt.has(img.blockId)) {
      warnedAlt.add(img.blockId);
      warnings.push({ code: 'missing-alt', blockId: img.blockId, message: 'An image is missing alt text.' });
    }
    if (img.needsCaption && (img.caption ?? '').trim() === '') {
      warnings.push({ code: 'missing-caption', blockId: img.blockId, message: 'A figure is missing a caption.' });
    }
  }
  if (doc.frame.cover && doc.frame.cover.alt.trim() === '' && doc.frame.cover.decorative !== true) {
    warnings.push({ code: 'missing-alt', blockId: 'cover', message: 'The cover image is missing alt text.' });
  }
  if (doc.frame.hero && doc.frame.hero.alt.trim() === '' && doc.frame.hero.decorative !== true) {
    warnings.push({ code: 'missing-alt', blockId: 'hero', message: 'The hero image is missing alt text.' });
  }

  for (const { message, blockId } of integrityIssues(doc)) {
    warnings.push(blockId === undefined ? { code: 'integrity', message } : { code: 'integrity', blockId, message });
  }
  return warnings;
}
