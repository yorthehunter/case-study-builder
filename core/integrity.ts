/**
 * Structural problems the schema can't express: duplicate ids, dangling
 * references, unsafe links. Run on every document, human or AI authored.
 */
import { allBlocks } from './doc';
import { isSafeUrl } from './inline';
import type { CaseStudyDoc } from './schema';

export interface IntegrityIssue {
  code:
    | 'duplicate-id'
    | 'duplicate-section'
    | 'key-metric-missing'
    | 'decision-choice-mismatch'
    | 'unsafe-url';
  message: string;
  /** Where to fix it, when one place does: a block id (quoted in the message) or "footer". */
  blockId?: string;
}

export function integrityIssues(doc: CaseStudyDoc): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];

  const seen = new Set<string>();
  const dup = (id: string) => {
    if (seen.has(id)) issues.push({ code: 'duplicate-id', message: `Duplicate id "${id}".` });
    seen.add(id);
  };
  doc.sections.forEach((s) => {
    dup(s.id);
    s.blocks.forEach((b) => dup(b.id));
  });

  const kinds = new Set<string>();
  for (const s of doc.sections) {
    if (kinds.has(s.kind)) {
      issues.push({ code: 'duplicate-section', message: `More than one "${s.kind}" section.` });
    }
    kinds.add(s.kind);
  }

  const metricIds = new Set(allBlocks(doc).filter((x) => x.block.type === 'metric').map((x) => x.block.id));
  for (const id of doc.frame.keyMetrics) {
    if (!metricIds.has(id)) {
      issues.push({ code: 'key-metric-missing', message: `Key metric "${id}" is not a metric block in the document.` });
    }
  }

  for (const { block } of allBlocks(doc)) {
    if (block.type === 'decision' && !block.options.some((o) => o.label === block.choice)) {
      issues.push({
        code: 'decision-choice-mismatch',
        blockId: block.id,
        message: `Decision "${block.id}": the choice does not match any option.`,
      });
    }
    if (block.type === 'prototype' && !isSafeUrl(block.url)) {
      issues.push({ code: 'unsafe-url', blockId: block.id, message: `Prototype "${block.id}" has an unsafe or empty URL.` });
    }
  }
  const f = doc.frame.footer;
  for (const [name, url] of [
    ['next', f?.next?.url],
    ['contact', f?.contact?.url],
  ] as const) {
    if (url !== undefined && !isSafeUrl(url)) {
      issues.push({ code: 'unsafe-url', blockId: 'footer', message: `Footer ${name} link has an unsafe or empty URL.` });
    }
  }
  return issues;
}
