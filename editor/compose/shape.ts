/**
 * The case study as one editor document, and back again.
 *
 * The stored `case-study/1` JSON stays the truth. The editor document is built
 * from it, and written back onto it: only what can be typed on the page (the
 * header's text, section headlines, paragraphs, lists and quotes) is read from
 * the editor, and everything else comes from the case study it was built from.
 * A case study that was not edited comes back as the very same object.
 *
 * No DOM and no editor library, so it is tested in Node. The shapes are the
 * subset of ProseMirror JSON the page editor uses (see schema.ts).
 */
import {
  allBlocks,
  keyMetrics,
  sectionAnchors,
  setFrameText,
  setMetaText,
  showToc,
  type Block,
  type CaseStudyDoc,
  type MetaTextField,
  type Section,
} from '../../core';
import { toDoc, toMarkdown, type RichText } from '../rich/markdown';

/** Pieces of the page that are shown but cannot be typed in. */
export type PartName = 'cover' | 'hero' | 'keyMetrics' | 'toc' | 'footer';

/** The details under the title, in the reader's order, with what each one asks for. */
export const META_FIELDS: readonly { field: MetaTextField; label: string; prompt: string }[] = [
  { field: 'role', label: 'Role', prompt: 'Your title' },
  { field: 'product', label: 'Product', prompt: 'Product or system' },
  { field: 'team', label: 'Team', prompt: 'Who you worked with' },
  { field: 'timeline', label: 'Timeline', prompt: 'Duration and year' },
  { field: 'platform', label: 'Platform', prompt: 'iOS, web…' },
  { field: 'tools', label: 'Tools', prompt: 'Figma, FigJam…' },
];

/** Who wrote a paragraph, list or quote, and whether they have confirmed it. */
export type BlockAttrs = {
  /** The block's id in the case study. Null until something is typed in a new one. */
  blockId: string | null;
  origin: Block['origin'];
  status: Block['status'];
};

export interface ComposeNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ComposeNode[];
  text?: string;
  marks?: RichText['marks'];
}

export const NEW_BLOCK: BlockAttrs = { blockId: null, origin: 'human', status: 'confirmed' };

// ----------------------------------------------------------------- to editor

const oneLine = (source: string) => source.replace(/\s*\n\s*/g, ' ');

/** A node holding formatted text. The stored string is kept beside it as `source`. */
function rich(type: string, source: string, attrs: Record<string, unknown> = {}): ComposeNode {
  const content = source.trim() ? (toDoc(source).content as ComposeNode[] | undefined) : undefined;
  return { type, attrs: { ...attrs, source }, ...(content ? { content } : {}) };
}

/** A node holding text the reader shows as written, with no formatting. */
function plain(type: string, source: string, attrs: Record<string, unknown> = {}): ComposeNode {
  const content = source.trim() ? [{ type: 'text', text: oneLine(source) }] : undefined;
  return { type, attrs: { ...attrs, source }, ...(content ? { content } : {}) };
}

const part = (name: PartName): ComposeNode => ({ type: 'part', attrs: { name } });

/** Consecutive metric blocks share one node, so they sit in one row as they do on the page. */
function blockNodes(blocks: readonly Block[]): ComposeNode[] {
  const out: ComposeNode[] = [];
  let run: Block[] = [];
  const flush = () => {
    if (run.length) out.push({ type: 'block', attrs: { blocks: run } });
    run = [];
  };
  for (const b of blocks) {
    if (b.type === 'metric') {
      run.push(b);
      continue;
    }
    flush();
    const attrs: BlockAttrs = { blockId: b.id, origin: b.origin, status: b.status };
    if (b.type === 'paragraph') out.push(rich('paragraph', b.text, attrs));
    else if (b.type === 'list') out.push({ type: 'list', attrs: { ...attrs, listStyle: b.style }, content: b.items.map((i) => rich('listItem', i)) });
    else if (b.type === 'quote') out.push({ type: 'quote', attrs, content: [rich('quoteText', b.text), plain('quoteSpeaker', b.speaker)] });
    else out.push({ type: 'block', attrs: { blocks: [b] } });
  }
  flush();
  return out;
}

function sectionNode(section: Section, anchor: string): ComposeNode {
  const blocks = blockNodes(section.blocks);
  return {
    type: 'section',
    attrs: { sectionId: section.id, anchor, kind: section.kind },
    content: [
      // The label above the headline. The page hides it while there is no headline, as the reader does.
      { type: 'eyebrow', attrs: { kind: section.kind } },
      rich('headline', section.headline ?? '', { kind: section.kind }),
      // An empty section still needs somewhere to type. It is not stored until something is typed.
      ...(blocks.length ? blocks : [rich('paragraph', '', NEW_BLOCK)]),
    ],
  };
}

export function toCompose(doc: CaseStudyDoc): ComposeNode {
  const { frame } = doc;
  const anchors = sectionAnchors(doc);
  const waiting = (key: string) => frame.provenance?.[key]?.status === 'needsInput';
  return {
    type: 'doc',
    content: [
      ...(frame.cover ? [part('cover')] : []),
      {
        type: 'header',
        content: [rich('title', frame.title, { waiting: waiting('title') }), rich('subtitle', frame.subtitle ?? '', { waiting: waiting('subtitle') })],
      },
      {
        type: 'meta',
        content: [
          ...META_FIELDS.map(({ field }) => plain('metaField', frame.meta[field] ?? '', { field, waiting: waiting(`meta.${field}`) })),
          ...(frame.meta.shipped === undefined ? [] : [{ type: 'metaStatus', attrs: { shipped: frame.meta.shipped } }]),
        ],
      },
      ...(frame.hero ? [part('hero')] : []),
      rich('summary', frame.summary ?? '', { waiting: waiting('summary') }),
      ...(keyMetrics(doc).length ? [part('keyMetrics')] : []),
      ...(showToc(doc) ? [part('toc')] : []),
      ...doc.sections.map((s) => sectionNode(s, anchors.get(s.id)!)),
      ...(frame.footer?.next || frame.footer?.contact ? [part('footer')] : []),
    ],
  };
}

// --------------------------------------------------------------- from editor

const source = (node: ComposeNode) => (node.attrs?.source as string | undefined) ?? '';

/** The stored form of what is typed in a node. The original string is kept when it still means the same. */
function written(node: ComposeNode): string {
  const was = source(node);
  if (!node.content?.length && !was.trim()) return was;
  const now = toMarkdown({ type: 'doc', content: node.content as RichText[] | undefined });
  return now === toMarkdown(toDoc(was)) ? was : now;
}

/** The same for text without formatting. */
function typed(node: ComposeNode): string {
  const was = source(node);
  const now = node.content?.map((c) => c.text ?? '').join('') ?? '';
  if (!now && !was.trim()) return was;
  return now === oneLine(was) ? was : now;
}

function walk(node: ComposeNode, visit: (n: ComposeNode) => void) {
  visit(node);
  node.content?.forEach((child) => walk(child, visit));
}

/** An id no section or block uses, counting up from the highest so a removed block's id is not handed out again. */
export function freshBlockId(used: Set<string>): string {
  let n = 0;
  for (const id of used) {
    const m = /^b_(\d+)$/.exec(id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  let id = `b_${n + 1}`;
  while (used.has(id)) id = `b_${++n + 1}`;
  return id;
}

/** The fields a written node holds, and whether any of them differs from what it was built from. */
function fieldsOf(node: ComposeNode): { fields: Record<string, unknown>; edited: boolean; filled: boolean } {
  const children = node.content ?? [];
  if (node.type === 'list') {
    const items = children.map(written);
    return {
      fields: { type: 'list', style: node.attrs?.listStyle ?? 'bullet', items },
      edited: items.some((item, i) => item !== source(children[i]!)),
      filled: items.some((item) => item.trim() !== ''),
    };
  }
  if (node.type === 'quote') {
    const [words, who] = [children[0]!, children[1]!];
    const text = written(words);
    const speaker = typed(who);
    return {
      fields: { type: 'quote', text, speaker },
      edited: text !== source(words) || speaker !== source(who),
      filled: (text + speaker).trim() !== '',
    };
  }
  const text = written(node);
  return { fields: { type: 'paragraph', text }, edited: text !== source(node), filled: text.trim() !== '' };
}

const sameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : a === b;

/**
 * Write what the editor holds onto the case study it was built from. Returns
 * `base` itself when nothing changed, and keeps every unchanged section and
 * block as the same object.
 */
export function fromCompose(compose: ComposeNode, base: CaseStudyDoc): CaseStudyDoc {
  const originals = new Map(allBlocks(base).map((x) => [x.block.id, x.block]));
  const used = new Set<string>([...base.sections.map((s) => s.id), ...originals.keys()]);
  const nodes = new Map<string, ComposeNode>();
  let next = base;
  walk(compose, (n) => {
    if (n.attrs?.blockId) used.add(n.attrs.blockId as string);
    if (n.type === 'section') nodes.set(n.attrs!.sectionId as string, n);
    if (n.type === 'title' || n.type === 'subtitle' || n.type === 'summary') next = setFrameText(next, n.type, written(n));
    if (n.type === 'metaField') next = setMetaText(next, n.attrs!.field as MetaTextField, typed(n));
  });

  const taken = new Set<string>();
  /** The block a paragraph, list or quote node stands for, or null when it is only a place for the cursor. */
  const block = (node: ComposeNode): Block | null => {
    const attrs = { ...NEW_BLOCK, ...node.attrs } as BlockAttrs;
    // A new one with nothing in it yet is not stored.
    if (!attrs.blockId && !node.content?.some((c) => c.text || c.content?.length)) return null;
    let id = attrs.blockId;
    if (!id || taken.has(id)) {
      id = freshBlockId(used);
      used.add(id);
    }
    taken.add(id);

    const { fields, edited, filled } = fieldsOf(node);
    const found = originals.get(id);
    const was = found?.type === fields.type ? (found as Block & Record<string, unknown>) : undefined;
    let { origin, status } = attrs;
    // Typing into a block that waited on the writer makes it theirs.
    if (status === 'needsInput' && edited && filled) {
      origin = 'human';
      status = 'confirmed';
    }
    if (was && was.origin === origin && was.status === status && Object.entries(fields).every(([k, v]) => sameValue(was[k], v))) return was;
    return { ...was, id, ...fields, origin, status } as Block;
  };

  // The page's sections stand, in its order: one can be added there, and undo can take it away again.
  const before = new Map(next.sections.map((s) => [s.id, s]));
  const sections = [...nodes].map(([id, node]) => {
    const section: Section = before.get(id) ?? { id, kind: node.attrs!.kind as Section['kind'], blocks: [] };
    const blocks: Block[] = [];
    let headline = section.headline ?? '';
    for (const child of node.content ?? []) {
      if (child.type === 'headline') headline = written(child);
      else if (child.type === 'block') {
        for (const b of child.attrs!.blocks as Block[]) blocks.push(originals.get(b.id) ?? b);
      } else if (child.type !== 'eyebrow') {
        const b = block(child);
        if (b) blocks.push(b);
      }
    }
    let result = section;
    const same = blocks.length === section.blocks.length && blocks.every((b, i) => b === section.blocks[i]);
    if (!same) result = { ...result, blocks };
    if (headline !== (section.headline ?? '')) {
      const { headline: _old, ...rest } = result;
      result = headline === '' ? rest : { ...rest, headline };
    }
    return result;
  });

  if (sections.length === next.sections.length && sections.every((s, i) => s === next.sections[i])) return next;
  next = { ...next, sections };
  // A metric that was taken off the page is no longer a key metric.
  const left = new Set(sections.flatMap((s) => s.blocks.map((b) => b.id)));
  const keyMetrics = next.frame.keyMetrics.filter((id) => left.has(id) || !originals.has(id));
  return keyMetrics.length === next.frame.keyMetrics.length ? next : { ...next, frame: { ...next.frame, keyMetrics } };
}
