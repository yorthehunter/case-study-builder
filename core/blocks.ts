import type { BlockType } from './schema';

export interface BlockDef {
  type: BlockType;
  label: string;
  description: string;
}

/** The fixed set of body blocks. Anything not here is not supported. */
export const BLOCKS: Record<BlockType, BlockDef> = {
  paragraph: { type: 'paragraph', label: 'Paragraph', description: 'Prose. Bold, italic, links, inline code.' },
  list: { type: 'list', label: 'List', description: 'A single-level bulleted or numbered list.' },
  figure: { type: 'figure', label: 'Figure', description: 'An image with a caption saying what to look at.' },
  compare: { type: 'compare', label: 'Before / after', description: 'Two labeled images side by side.' },
  gallery: { type: 'gallery', label: 'Gallery', description: '3 to 8 related screens in reading order.' },
  quote: { type: 'quote', label: 'Quote', description: 'A user or stakeholder quote, attributed by role.' },
  decision: {
    type: 'decision',
    label: 'Decision',
    description: 'A choice: the options you weighed, what you chose, why, and what it cost.',
  },
  metric: { type: 'metric', label: 'Metric', description: 'One number with its baseline and time frame.' },
  prototype: { type: 'prototype', label: 'Prototype', description: 'A link or embed of a live prototype or product.' },
  break: { type: 'break', label: 'Break', description: 'A pause inside a long section.' },
};
