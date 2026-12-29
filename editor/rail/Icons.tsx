import type { Row } from './model';

/** One small line drawing per kind of row, so a card can be scanned without reading every name. */
const SHAPES = {
  image: 'M3 4h14v12H3z M3 14l4-4 3 3 3-4 4 5 M7 7.5h.01',
  text: 'M4 5h12 M4 9h12 M4 13h8',
  heading: 'M5 4v12 M15 4v12 M5 10h10',
  list: 'M7 5h10 M7 10h10 M7 15h10 M3.5 5h.01 M3.5 10h.01 M3.5 15h.01',
  quote: 'M8 6c-3 1-4 3-4 8h4v-4H4 M16 6c-3 1-4 3-4 8h4v-4h-4',
  number: 'M4 16V9 M10 16V4 M16 16v-5',
  choice: 'M10 16V9 M10 9L5 4 M10 9l5-5 M5 8V4h4 M11 4h4v4',
  link: 'M8 5H4v11h11v-4 M11 4h5v5 M16 4l-7 7',
  break: 'M4 10h.01 M10 10h.01 M16 10h.01',
} as const;

const BY_TYPE: Record<Row['type'], keyof typeof SHAPES> = {
  cover: 'image',
  hero: 'image',
  figure: 'image',
  compare: 'image',
  gallery: 'image',
  title: 'heading',
  heading: 'heading',
  subtitle: 'text',
  summary: 'text',
  paragraph: 'text',
  meta: 'list',
  list: 'list',
  quote: 'quote',
  keyMetrics: 'number',
  metric: 'number',
  decision: 'choice',
  prototype: 'link',
  footer: 'link',
  break: 'break',
};

export function RowIcon({ type }: { type: Row['type'] }) {
  return (
    <svg className="orow__icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path d={SHAPES[BY_TYPE[type]]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
