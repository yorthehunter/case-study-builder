/**
 * What an empty line asks for. Every empty line is marked, and the line with the
 * cursor too; page.css decides which prompts show and when.
 */
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { SECTIONS, type SectionKind } from '../../core';

const WAITING = 'Waiting on you: add this from what you know';

/** The words for an empty line. `$at` is the position just before it. */
export function promptFor(node: PMNode, $at: ResolvedPos, hasCursor: boolean): string {
  const parent = $at.parent;
  if (node.attrs.waiting || node.attrs.status === 'needsInput' || parent.attrs.status === 'needsInput') return WAITING;
  switch (node.type.name) {
    case 'title':
      return 'Title: what you did and why it mattered';
    case 'subtitle':
      return 'Subtitle: what the product or project was';
    case 'headline':
      return 'State what you found';
    case 'listItem':
      return hasCursor ? 'List item' : '';
    case 'quoteSpeaker':
      return 'Who said it, by role';
    case 'paragraph': {
      let written = 0;
      parent.forEach((child) => {
        if (child.type.name === 'list' || child.type.name === 'quote' || child.type.name === 'block' || (child.type.name === 'paragraph' && child.content.size)) written++;
      });
      if (!written) return SECTIONS[parent.attrs.kind as SectionKind]?.prompt ?? '';
      return hasCursor ? 'Write, or type / to add something' : '';
    }
    default:
      return '';
  }
}

export const prompts = () =>
  new Plugin({
    props: {
      decorations(state) {
        const out: Decoration[] = [];
        const { $from } = state.selection;
        state.doc.descendants((node, pos) => {
          if (!node.isTextblock) return true;
          const current = $from.parent === node && $from.before() === pos;
          const classes = [];
          const attrs: Record<string, string> = {};
          if (!node.content.size) {
            classes.push('is-empty');
            attrs['data-placeholder'] = promptFor(node, state.doc.resolve(pos), current);
            if (node.attrs.waiting) classes.push('is-waiting');
          }
          if (current) classes.push('is-current');
          if (classes.length) out.push(Decoration.node(pos, pos + node.nodeSize, { ...attrs, class: classes.join(' ') }));
          return false;
        });
        return DecorationSet.create(state.doc, out);
      },
    },
  });
