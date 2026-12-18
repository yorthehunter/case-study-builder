import type { Block, CaseStudyDoc, Section } from './schema';

/** Strip inline Markdown marks, leaving the words. */
export function plain(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\\([\\`*[\]()])/g, '$1');
}

export function wordCount(text: string): number {
  const t = plain(text).trim();
  return t === '' ? 0 : t.split(/\s+/).length;
}

/** The prose a block contributes to the story (not captions, not numbers). */
export function narrativeText(block: Block): string {
  switch (block.type) {
    case 'paragraph':
      return block.text;
    case 'list':
      return block.items.join(' ');
    case 'quote':
      return block.text;
    case 'decision':
      return [
        block.question,
        ...block.options.flatMap((o) => [o.label, o.note ?? '']),
        block.reason,
        block.tradeoff ?? '',
      ].join(' ');
    default:
      return '';
  }
}

export function blocksWords(blocks: Block[]): number {
  return blocks.reduce((n, b) => n + wordCount(narrativeText(b)), 0);
}

export function paragraphWords(blocks: Block[]): number {
  return blocks.reduce((n, b) => n + (b.type === 'paragraph' ? wordCount(b.text) : 0), 0);
}

export function sectionWords(section: Section): number {
  return blocksWords(section.blocks);
}

/** Narrative words across the whole document, including the summary. */
export function documentWords(doc: CaseStudyDoc): number {
  const frame = wordCount(doc.frame.summary ?? '');
  return frame + doc.sections.reduce((n, s) => n + sectionWords(s), 0);
}
