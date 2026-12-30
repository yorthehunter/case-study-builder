/**
 * Pictures and structured blocks as parts of the on-page editor. Each one is
 * drawn with the reader's own elements and class names, so it looks as
 * published, and every piece of text the page shows is a field to type in.
 * What the page does not show (alt text, addresses, crop) is kept in
 * attributes and changed from a popover (structure.ts, ItemPanel.tsx).
 */
import { Node } from '@tiptap/core';
import type { DOMOutputSpec, Node as PMNode } from '@tiptap/pm/model';
import { isSafeUrl } from '../../core';
import { NEW_BLOCK } from './shape';

const hidden = (value: unknown) => ({ default: value, rendered: false });

/** Who wrote a block, whether it is confirmed, and the block it was built from. */
const writer = () => ({
  blockId: hidden(NEW_BLOCK.blockId),
  origin: hidden(NEW_BLOCK.origin),
  status: hidden(NEW_BLOCK.status),
  original: hidden(null),
});

type Render = (node: PMNode) => DOMOutputSpec;

/** A line of text inside a block. `plain` is shown by the reader as written, with no formatting. */
function field(name: string, render: Render, { plain = false } = {}) {
  return Node.create({
    name,
    content: plain ? 'text*' : 'inline*',
    ...(plain ? { marks: '' } : {}),
    defining: true,
    isolating: true,
    addAttributes: () => ({ source: hidden('') }),
    renderHTML: ({ node }) => render(node),
  });
}

/** A piece made of other pieces. */
function box(name: string, content: string, render: Render, attributes: Record<string, { default: unknown; rendered: boolean }> = {}) {
  return Node.create({
    name,
    content,
    isolating: true,
    allowGapCursor: false,
    addAttributes: () => ({ ...attributes }),
    renderHTML: ({ node }) => render(node),
  });
}

/** A picture, or anything else shown and never typed in. */
function fixed(name: string, attributes: Record<string, { default: unknown; rendered: boolean }>, render: Render) {
  return Node.create({
    name,
    atom: true,
    selectable: false,
    marks: '',
    addAttributes: () => ({ ...attributes }),
    renderHTML: ({ node }) => render(node),
  });
}

// ----------------------------------------------------------------- pictures

const Picture = Node.create<{ resolve: (src: string) => string }>({
  name: 'picture',
  atom: true,
  selectable: false,
  addOptions: () => ({ resolve: (src: string) => src }),
  addAttributes: () => ({ src: hidden(''), width: hidden(0), height: hidden(0), alt: hidden(''), decorative: hidden(null) }),
  renderHTML({ node }) {
    const { src, alt, width, height, decorative } = node.attrs;
    return [
      'img',
      { src: this.options.resolve(src as string), 'data-src': src, alt: decorative ? '' : alt, width, height, draggable: 'false', 'data-picture': '' },
    ];
  },
});

const Caption = field('caption', () => ['figcaption', 0]);

const Figure = box('figure', 'picture caption', () => ['figure', { class: 'cs-figure wide' }, 0], writer());

const Compare = box('compare', 'compareSide compareSide', () => ['div', { class: 'cs-compare wide', role: 'group' }, 0], writer());
const CompareSide = box('compareSide', 'sideLabel picture caption', () => ['figure', 0]);
const SideLabel = field('sideLabel', () => ['p', { class: 'cs-label' }, 0], { plain: true });

// The number of columns and the shape of the cells follow the pictures: see prompts.ts.
const Gallery = box('gallery', 'galleryItem+', () => ['div', { class: 'cs-gallery wide', role: 'group' }, ['ul', 0]], writer());
const GalleryItem = box('galleryItem', 'picture caption', () => ['li', ['figure', 0]]);

/** Where the point kept in view goes, as the reader writes it. */
const focusStyle = (focus: unknown) => {
  const { x, y } = (focus ?? { x: 50, y: 50 }) as { x: number; y: number };
  return `--fx:${x}%;--fy:${y}%`;
};

const Cover = box('cover', 'picture caption', (node) => ['figure', { class: 'cs-cover', style: focusStyle(node.attrs.focus) }, 0], {
  focus: hidden(null),
  original: hidden(null),
});

const Hero = box(
  'hero',
  'picture caption',
  (node) => {
    const banner = node.attrs.fit === 'banner';
    return ['figure', { class: `cs-figure cs-hero${banner ? ' cs-hero--banner' : ''} wide`, ...(banner ? { style: focusStyle(node.attrs.focus) } : {}) }, 0];
  },
  { fit: hidden('fit'), focus: hidden(null), original: hidden(null) },
);

// ----------------------------------------------------------------- decision

/** A small fixed label, such as "Decision". */
const BlockLabel = fixed('blockLabel', { text: hidden('') }, (node) => ['p', { class: 'cs-label', contenteditable: 'false' }, node.attrs.text as string]);

const Decision = box('decision', 'blockLabel question options reason tradeoff', () => ['section', { class: 'cs-decision' }, 0], writer());
const Question = field('question', () => ['h3', 0]);
const Options = box('options', 'option+', () => ['ul', { class: 'cs-options' }, 0]);
const Option = box('option', 'optionLabel optionNote', (node) => ['li', node.attrs.chosen ? { class: 'is-chosen' } : {}, 0], {
  chosen: hidden(false),
  /** Whether the stored option had an empty note, which is kept as it was. */
  blankNote: hidden(false),
});
const OptionLabel = field('optionLabel', () => ['strong', 0]);
const OptionNote = field('optionNote', () => ['span', { class: 'cs-option-note' }, 0]);
/** "Why." and "Tradeoff." are the reader's words; what follows them is typed. */
const lead = (name: string, words: string) => field(name, () => ['p', { class: `cs-lead cs-lead--${name}` }, ['strong', { contenteditable: 'false' }, words], ' ', ['span', 0]]);
const Reason = lead('reason', 'Why.');
const Tradeoff = lead('tradeoff', 'Tradeoff.');

// ------------------------------------------------------------------- metric

const Metrics = box('metrics', 'metric+', () => ['ul', { class: 'cs-metrics wide' }, 0]);
const Metric = box('metric', 'metricValue metricLabel metricContext', () => ['li', { class: 'cs-metric' }, 0], { ...writer(), featured: hidden(false) });
const MetricValue = field('metricValue', () => ['span', { class: 'cs-metric-value' }, 0], { plain: true });
const MetricLabel = field('metricLabel', () => ['span', { class: 'cs-metric-label' }, 0], { plain: true });
const MetricContext = box('metricContext', 'metricBaseline metricPeriod', () => ['span', { class: 'cs-metric-context' }, 0]);
const MetricBaseline = field('metricBaseline', () => ['span', 0], { plain: true });
const MetricPeriod = field('metricPeriod', () => ['span', 0], { plain: true });

// ---------------------------------------------------------------- prototype

// A <div>, not a link: a click here places the cursor.
const Prototype = box(
  'prototype',
  'protoHead protoTitle protoNote',
  () => ['div', { class: 'cs-prototype-link' }, 0],
  writer(),
);
/** The label, and the frame itself when the prototype is shown on the page. */
const ProtoHead = fixed('protoHead', { url: hidden(''), embed: hidden(null) }, (node) => {
  const { url, embed } = node.attrs as { url: string; embed: boolean | null };
  const label: DOMOutputSpec = ['p', { class: 'cs-label' }, 'Prototype'];
  return embed && url && isSafeUrl(url)
    ? ['div', { class: 'cs-prototype', contenteditable: 'false' }, label, ['iframe', { src: url, title: 'Prototype', loading: 'lazy' }]]
    : ['div', { class: embed ? 'compose-embed' : '', contenteditable: 'false' }, label];
});
const ProtoTitle = field('protoTitle', () => ['span', { class: 'cs-prototype-title' }, 0]);
const ProtoNote = field('protoNote', () => ['span', { class: 'cs-prototype-note' }, 0]);

const Break = fixed('breakBlock', writer(), () => ['hr', { class: 'cs-break' }]);

// ------------------------------------------------------------------- footer

const Footer = box('footer', 'footerNext? footerContact?', () => ['footer', { class: 'cs-footer' }, 0]);
const FooterNext = box('footerNext', 'blockLabel footerTitle', () => ['div', { class: 'cs-footer-next' }, 0], { url: hidden(''), original: hidden(null) });
const FooterTitle = field('footerTitle', () => ['span', { class: 'cs-footer-title' }, 0], { plain: true });
const FooterContact = Node.create({
  name: 'footerContact',
  content: 'text*',
  marks: '',
  defining: true,
  isolating: true,
  addAttributes: () => ({ source: hidden(''), url: hidden(''), original: hidden(null) }),
  renderHTML: () => ['p', { class: 'cs-footer-contact' }, 0],
});

/** Every picture and structured node. `resolve` turns a picture's path into an address the browser can load. */
export const blockNodeTypes = (resolve?: (src: string) => string) => [
  Picture.configure(resolve ? { resolve } : {}),
  Caption,
  Cover,
  Hero,
  Figure,
  Compare,
  CompareSide,
  SideLabel,
  Gallery,
  GalleryItem,
  Decision,
  BlockLabel,
  Question,
  Options,
  Option,
  OptionLabel,
  OptionNote,
  Reason,
  Tradeoff,
  Metrics,
  Metric,
  MetricValue,
  MetricLabel,
  MetricContext,
  MetricBaseline,
  MetricPeriod,
  Prototype,
  ProtoHead,
  ProtoTitle,
  ProtoNote,
  Break,
  Footer,
  FooterNext,
  FooterTitle,
  FooterContact,
];
