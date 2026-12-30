/**
 * What the page shows about itself while it is written: what an empty line asks
 * for, which optional lines are open, and the looks that follow from what a
 * block holds. Every empty line is marked, and the line with the cursor too;
 * page.css decides which prompts show and when.
 */
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { METRIC_VALUE_MAX_CHARS, SECTIONS, type SectionKind } from '../../core';

const WAITING = 'Waiting on you: add this from what you know';

/** Lines the page can do without. They open while the cursor is in their block. */
const OPTIONAL = new Set(['caption', 'optionNote', 'tradeoff', 'metricBaseline', 'metricPeriod', 'protoNote']);

/** The pieces whose optional lines open together. */
const BLOCKS_WITH_LINES = new Set(['cover', 'hero', 'footer', 'figure', 'compare', 'gallery', 'decision', 'metrics', 'prototype']);

const PROMPTS: Record<string, string> = {
  title: 'Title: what you did and why it mattered',
  subtitle: 'Subtitle: what the product or project was',
  headline: 'State what you found',
  quoteSpeaker: 'Who said it, by role',
  caption: 'Caption: what to look at',
  sideLabel: 'Label',
  question: 'The decision, as a question',
  optionLabel: 'An option you weighed',
  optionNote: 'A note on it (optional)',
  reason: 'Why it won: the evidence or the constraint',
  tradeoff: 'What it cost (optional)',
  metricValue: '0%',
  metricLabel: 'What was measured',
  metricBaseline: 'Compared to what',
  metricPeriod: 'Over what time',
  protoTitle: 'What the reader will open',
  protoNote: 'Where to click (optional)',
  footerTitle: 'Title of the next case study',
  footerContact: 'Link text, such as Get in touch',
};

/** Whether a line is inside a block that waits on the writer. */
function waiting(node: PMNode, $at: ResolvedPos): boolean {
  if (node.attrs.waiting || node.attrs.status === 'needsInput') return true;
  for (let depth = $at.depth; depth > 0; depth--) if ($at.node(depth).attrs.status === 'needsInput') return true;
  return false;
}

/** The words for an empty line. `$at` is the position just before it. */
export function promptFor(node: PMNode, $at: ResolvedPos, hasCursor: boolean): string {
  const parent = $at.parent;
  const name = node.type.name;
  if (!OPTIONAL.has(name) && waiting(node, $at)) return WAITING;
  if (PROMPTS[name]) return PROMPTS[name];
  switch (name) {
    case 'listItem':
      return hasCursor ? 'List item' : '';
    case 'paragraph': {
      let written = 0;
      parent.forEach((child) => {
        if (child.type.name !== 'eyebrow' && child.type.name !== 'headline' && (child.type.name !== 'paragraph' || child.content.size)) written++;
      });
      if (!written) return SECTIONS[parent.attrs.kind as SectionKind]?.prompt ?? '';
      return hasCursor ? 'Write, or type / to add something' : '';
    }
    default:
      return '';
  }
}

/** The pictures of a comparison or gallery share the first one's shape, as the reader frames them. */
function cellRatio(block: PMNode): string {
  let ratio: number | null = null;
  block.descendants((node) => {
    if (ratio === null && node.type.name === 'picture') ratio = (node.attrs.width as number) / (node.attrs.height as number) || 4 / 3;
    return ratio === null;
  });
  return Math.min(1.8, Math.max(0.8, ratio ?? 4 / 3)).toFixed(4);
}

/** The block holding the cursor that has lines to open: its position, or null. */
function activeBlock($from: ResolvedPos): number | null {
  for (let depth = Math.min($from.depth, 2); depth > 0; depth--) {
    if (BLOCKS_WITH_LINES.has($from.node(depth).type.name)) return $from.before(depth);
  }
  return null;
}

export const prompts = () =>
  new Plugin({
    props: {
      decorations(state) {
        const out: Decoration[] = [];
        const { $from } = state.selection;
        const active = activeBlock($from);
        const mark = (node: PMNode, pos: number, attrs: Record<string, string>) => out.push(Decoration.node(pos, pos + node.nodeSize, attrs));
        state.doc.descendants((node, pos) => {
          const name = node.type.name;
          if (!node.isTextblock) {
            const classes = [];
            const attrs: Record<string, string> = {};
            if (pos === active) classes.push('is-active');
            if (name === 'compare' || name === 'gallery') attrs.style = `--ar:${cellRatio(node)}`;
            if (name === 'gallery') classes.push(node.childCount % 3 === 0 ? 'cs-gallery--3' : 'cs-gallery--2');
            if (classes.length || attrs.style) mark(node, pos, { ...attrs, class: classes.join(' ') });
            return true;
          }
          const current = $from.parent === node && $from.before() === pos;
          const classes = [];
          const attrs: Record<string, string> = {};
          if (!node.content.size) {
            const $at = state.doc.resolve(pos);
            const words = promptFor(node, $at, current);
            classes.push('is-empty');
            attrs['data-placeholder'] = words;
            // Some prompts are drawn on an element inside the node's own, which cannot read an attribute of it.
            attrs.style = `--prompt:${JSON.stringify(words)}`;
            if (OPTIONAL.has(name)) classes.push('is-optional');
            if (node.attrs.waiting) classes.push('is-waiting');
          }
          if (current) classes.push('is-current');
          if (name === 'metricValue' && node.textContent.length > METRIC_VALUE_MAX_CHARS) classes.push('is-long');
          if (classes.length) mark(node, pos, { ...attrs, class: classes.join(' ') });
          return false;
        });
        return DecorationSet.create(state.doc, out);
      },
    },
  });
