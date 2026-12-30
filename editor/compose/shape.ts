/**
 * The case study as one editor document, and back again.
 *
 * The stored `case-study/1` JSON stays the truth. The editor document is built
 * from it, and written back onto it: what is typed on the page, and what is set
 * in a popover, is read from the editor, and everything else comes from the case
 * study it was built from. A case study that was not edited comes back as the
 * very same object.
 *
 * No DOM and no editor library, so it is tested in Node. The shapes are the
 * subset of ProseMirror JSON the page editor uses (see schema.ts).
 */
import {
  KEY_METRICS_SOFT_MAX,
  allBlocks,
  blockIsEmpty,
  sectionAnchors,
  setCover,
  setFooterLink,
  setFrameText,
  setHero,
  setMetaShipped,
  setMetaText,
  type Block,
  type BlockOf,
  type CaseStudyDoc,
  type CoverData,
  type FooterLinkKey,
  type HeroData,
  type ImageData,
  type MetaTextField,
  type Section,
} from '../../core';
import { toDoc, toMarkdown, type RichText } from '../rich/markdown';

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

// -------------------------------------------------------- pictures and blocks

export const pictureNode = (image: Partial<ImageData>): ComposeNode => ({
  type: 'picture',
  attrs: { src: image.src ?? '', width: image.width ?? 0, height: image.height ?? 0, alt: image.alt ?? '', decorative: image.decorative ?? null },
});

/** A picture and the caption under it. */
export const pictured = (image: ImageData): ComposeNode[] => [pictureNode(image), rich('caption', image.caption)];

export const labelNode = (text: string): ComposeNode => ({ type: 'blockLabel', attrs: { text } });

export const optionNode = (option: { label: string; note?: string }, chosen = false): ComposeNode => ({
  type: 'option',
  attrs: { chosen, blankNote: option.note === '' },
  content: [rich('optionLabel', option.label), rich('optionNote', option.note ?? '')],
});

/** What a metric or a picture block or any other structured block looks like in the editor. */
function structured(b: Exclude<Block, { type: 'paragraph' | 'list' | 'quote' }>, featured: ReadonlySet<string>): ComposeNode {
  const attrs = { blockId: b.id, origin: b.origin, status: b.status, original: b };
  switch (b.type) {
    case 'figure':
      return { type: 'figure', attrs, content: pictured(b) };
    case 'compare':
      return {
        type: 'compare',
        attrs,
        content: (['before', 'after'] as const).map((side) => ({
          type: 'compareSide',
          content: [plain('sideLabel', side === 'before' ? b.beforeLabel : b.afterLabel), ...pictured(b[side])],
        })),
      };
    case 'gallery':
      return { type: 'gallery', attrs, content: b.items.map((i) => ({ type: 'galleryItem', content: pictured(i) })) };
    case 'decision': {
      // As the reader marks it: a blank choice marks nothing.
      const chosen = b.choice === '' ? -1 : b.options.findIndex((o) => o.label === b.choice);
      return {
        type: 'decision',
        attrs,
        content: [
          labelNode('Decision'),
          rich('question', b.question),
          { type: 'options', content: b.options.map((o, i) => optionNode(o, i === chosen)) },
          rich('reason', b.reason),
          rich('tradeoff', b.tradeoff ?? ''),
        ],
      };
    }
    case 'metric':
      return {
        type: 'metric',
        attrs: { ...attrs, featured: featured.has(b.id) },
        content: [
          plain('metricValue', b.value),
          plain('metricLabel', b.label),
          { type: 'metricContext', content: [plain('metricBaseline', b.baseline ?? ''), plain('metricPeriod', b.period ?? '')] },
        ],
      };
    case 'prototype':
      return {
        type: 'prototype',
        attrs,
        content: [{ type: 'protoHead', attrs: { url: b.url, embed: b.embed ?? null } }, rich('protoTitle', b.title), rich('protoNote', b.note ?? '')],
      };
    case 'break':
      return { type: 'breakBlock', attrs };
  }
}

/** Consecutive metric blocks share one row, as they do on the page. */
export function blockNodes(blocks: readonly Block[], featured: ReadonlySet<string> = new Set()): ComposeNode[] {
  const out: ComposeNode[] = [];
  let run: ComposeNode[] = [];
  const flush = () => {
    if (run.length) out.push({ type: 'metrics', content: run });
    run = [];
  };
  for (const b of blocks) {
    if (b.type === 'metric') {
      run.push(structured(b, featured));
      continue;
    }
    flush();
    const attrs: BlockAttrs = { blockId: b.id, origin: b.origin, status: b.status };
    if (b.type === 'paragraph') out.push(rich('paragraph', b.text, attrs));
    else if (b.type === 'list') out.push({ type: 'list', attrs: { ...attrs, listStyle: b.style }, content: b.items.map((i) => rich('listItem', i)) });
    else if (b.type === 'quote') out.push({ type: 'quote', attrs, content: [rich('quoteText', b.text), plain('quoteSpeaker', b.speaker)] });
    else out.push(structured(b, featured));
  }
  flush();
  return out;
}

export const coverNode = (cover: CoverData): ComposeNode => ({ type: 'cover', attrs: { focus: cover.focus, original: cover }, content: pictured(cover) });

export const heroNode = (hero: HeroData): ComposeNode => ({ type: 'hero', attrs: { fit: hero.fit, focus: hero.focus, original: hero }, content: pictured(hero) });

export function footerNode(key: FooterLinkKey, link: { title?: string; label?: string; url: string } | undefined): ComposeNode {
  const attrs = { url: link?.url ?? '', original: link ?? null };
  return key === 'next'
    ? { type: 'footerNext', attrs, content: [labelNode('Next case study'), plain('footerTitle', link?.title ?? '')] }
    : plain('footerContact', link?.label ?? '', attrs);
}

function sectionNode(section: Section, anchor: string, featured: ReadonlySet<string>): ComposeNode {
  const blocks = blockNodes(section.blocks, featured);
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
  const featured = new Set(frame.keyMetrics);
  const waiting = (key: string) => frame.provenance?.[key]?.status === 'needsInput';
  const { next, contact } = frame.footer ?? {};
  return {
    type: 'doc',
    content: [
      ...(frame.cover ? [coverNode(frame.cover)] : []),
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
      ...(frame.hero ? [heroNode(frame.hero)] : []),
      rich('summary', frame.summary ?? '', { waiting: waiting('summary') }),
      ...doc.sections.map((s) => sectionNode(s, anchors.get(s.id)!, featured)),
      ...(next || contact ? [{ type: 'footer', content: [...(next ? [footerNode('next', next)] : []), ...(contact ? [footerNode('contact', contact)] : [])] }] : []),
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

/** The same value, whatever order its keys are in. A missing key and an undefined one are alike. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameValue(x[k], y[k]));
}

const child = (node: ComposeNode, type: string) => node.content?.find((c) => c.type === type);
const children = (node: ComposeNode, type: string) => node.content?.filter((c) => c.type === type) ?? [];

/** An optional field: left out when empty, unless it was stored as "". */
const optional = (value: string, storedEmpty: boolean) => (value === '' && !storedEmpty ? undefined : value);

const without = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

function imageOf(node: ComposeNode): ImageData {
  const { src, width, height, alt, decorative } = child(node, 'picture')!.attrs as Record<string, never>;
  return without({ src, width, height, alt, caption: written(child(node, 'caption')!), decorative: decorative ?? undefined });
}

/** What a structured block's node says the block holds. */
function structuredFields(node: ComposeNode, original: Block): Record<string, unknown> {
  switch (node.type) {
    case 'figure':
      return { decorative: undefined, ...imageOf(node) };
    case 'compare': {
      const [before, after] = children(node, 'compareSide') as [ComposeNode, ComposeNode];
      return {
        before: imageOf(before),
        after: imageOf(after),
        beforeLabel: typed(child(before, 'sideLabel')!),
        afterLabel: typed(child(after, 'sideLabel')!),
      };
    }
    case 'gallery':
      return { items: children(node, 'galleryItem').map(imageOf) };
    case 'decision': {
      const was = original as BlockOf<'decision'>;
      const nodes = children(child(node, 'options')!, 'option');
      const options = nodes.map((o) =>
        without({ label: written(child(o, 'optionLabel')!), note: optional(written(child(o, 'optionNote')!), o.attrs?.blankNote === true) }),
      );
      const chosen = nodes.findIndex((o) => o.attrs?.chosen);
      return {
        question: written(child(node, 'question')!),
        options,
        choice: chosen >= 0 ? options[chosen]!.label : was.choice,
        reason: written(child(node, 'reason')!),
        tradeoff: optional(written(child(node, 'tradeoff')!), was.tradeoff === ''),
      };
    }
    case 'metric': {
      const was = original as BlockOf<'metric'>;
      const context = child(node, 'metricContext')!;
      return {
        value: typed(child(node, 'metricValue')!),
        label: typed(child(node, 'metricLabel')!),
        baseline: optional(typed(child(context, 'metricBaseline')!), was.baseline === ''),
        period: optional(typed(child(context, 'metricPeriod')!), was.period === ''),
      };
    }
    case 'prototype': {
      const was = original as BlockOf<'prototype'>;
      const head = child(node, 'protoHead')!.attrs as { url: string; embed: boolean | null };
      return {
        url: head.url,
        embed: head.embed ?? undefined,
        title: written(child(node, 'protoTitle')!),
        note: optional(written(child(node, 'protoNote')!), was.note === ''),
      };
    }
    default:
      return {};
  }
}

const STRUCTURED = new Set(['figure', 'compare', 'gallery', 'decision', 'metric', 'prototype', 'breakBlock']);

/**
 * Write what the editor holds onto the case study it was built from. Returns
 * `base` itself when nothing changed, and keeps every unchanged section and
 * block as the same object.
 */
export function fromCompose(compose: ComposeNode, base: CaseStudyDoc): CaseStudyDoc {
  const originals = new Map(allBlocks(base).map((x) => [x.block.id, x.block]));
  const used = new Set<string>([...base.sections.map((s) => s.id), ...originals.keys()]);
  const nodes = new Map<string, ComposeNode>();
  /** Metric blocks marked to be featured at the top, in page order. */
  const featured: string[] = [];
  let status: ComposeNode | undefined;
  let next = base;
  walk(compose, (n) => {
    if (n.attrs?.blockId) used.add(n.attrs.blockId as string);
    if (n.type === 'section') nodes.set(n.attrs!.sectionId as string, n);
    if (n.type === 'metric' && n.attrs?.featured) featured.push(n.attrs.blockId as string);
    if (n.type === 'metaStatus') status = n;
    if (n.type === 'title' || n.type === 'subtitle' || n.type === 'summary') next = setFrameText(next, n.type, written(n));
    if (n.type === 'metaField') next = setMetaText(next, n.attrs!.field as MetaTextField, typed(n));
  });
  next = setMetaShipped(next, status ? (status.attrs!.shipped as boolean) : undefined);

  const cover = child(compose, 'cover');
  const coverValue = cover && ({ ...(cover.attrs!.original as CoverData | null), decorative: undefined, ...imageOf(cover), focus: cover.attrs!.focus } as CoverData);
  if (!sameValue(coverValue, next.frame.cover)) next = setCover(next, coverValue && without(coverValue));
  const hero = child(compose, 'hero');
  const heroValue =
    hero && ({ ...(hero.attrs!.original as HeroData | null), decorative: undefined, ...imageOf(hero), fit: hero.attrs!.fit, focus: hero.attrs!.focus } as HeroData);
  if (!sameValue(heroValue, next.frame.hero)) next = setHero(next, heroValue && without(heroValue));

  const footer = child(compose, 'footer');
  const nextLink = footer && child(footer, 'footerNext');
  const contact = footer && child(footer, 'footerContact');
  const links = {
    next: nextLink && { title: typed(child(nextLink, 'footerTitle')!), url: nextLink.attrs!.url as string },
    contact: contact && { label: typed(contact), url: contact.attrs!.url as string },
  };
  for (const key of ['next', 'contact'] as const) {
    if (!sameValue(links[key], next.frame.footer?.[key])) next = setFooterLink(next, key, links[key]);
  }

  const taken = new Set<string>();
  const claim = (wanted: string | null) => {
    let id = wanted;
    if (!id || taken.has(id)) {
      id = freshBlockId(used);
      used.add(id);
    }
    taken.add(id);
    return id;
  };
  /** The block a paragraph, list or quote node stands for, or null when it is only a place for the cursor. */
  const block = (node: ComposeNode): Block | null => {
    const attrs = { ...NEW_BLOCK, ...node.attrs } as BlockAttrs;
    // A new one with nothing in it yet is not stored.
    if (!attrs.blockId && !node.content?.some((c) => c.text || c.content?.length)) return null;
    const id = claim(attrs.blockId);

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

  /** The same for a picture or structured block. It is stored even while empty. */
  const piece = (node: ComposeNode): Block => {
    const attrs = node.attrs as unknown as BlockAttrs & { original: Block };
    const id = claim(attrs.blockId);
    const fields = structuredFields(node, attrs.original);
    const found = originals.get(id);
    const was = found?.type === attrs.original.type ? found : undefined;
    let { origin, status } = attrs;
    const now = without({ ...(was ?? attrs.original), ...fields, id }) as Block;
    if (status === 'needsInput' && !sameValue(without({ ...attrs.original, ...fields }), attrs.original) && !blockIsEmpty(now)) {
      origin = 'human';
      status = 'confirmed';
    }
    const result = { ...now, origin, status } as Block;
    return was && sameValue(was, result) ? was : result;
  };

  // The page's sections stand, in its order: one can be added there, and undo can take it away again.
  const before = new Map(next.sections.map((s) => [s.id, s]));
  const sections = [...nodes].map(([id, node]) => {
    const section: Section = before.get(id) ?? { id, kind: node.attrs!.kind as Section['kind'], blocks: [] };
    const blocks: Block[] = [];
    let headline = section.headline ?? '';
    for (const part of node.content ?? []) {
      if (part.type === 'headline') headline = written(part);
      else if (part.type === 'metrics') blocks.push(...children(part, 'metric').map(piece));
      else if (STRUCTURED.has(part.type)) blocks.push(piece(part));
      else if (part.type !== 'eyebrow') {
        const b = block(part);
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

  if (!(sections.length === next.sections.length && sections.every((s, i) => s === next.sections[i]))) next = { ...next, sections };

  // What is featured follows the page. An id that never named a block here is left alone.
  const marked = new Set(featured);
  const kept = next.frame.keyMetrics.filter((id) => marked.has(id) || originals.get(id)?.type !== 'metric');
  const wanted = [...kept, ...featured.filter((id) => !kept.includes(id))].slice(0, Math.max(kept.length, KEY_METRICS_SOFT_MAX));
  return sameValue(wanted, next.frame.keyMetrics) ? next : { ...next, frame: { ...next.frame, keyMetrics: wanted } };
}
