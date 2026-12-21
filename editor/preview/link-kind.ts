/** What a link in the preview should do. DOM-free so it can be tested in Node. */

export type LinkKind = 'page' | 'external' | 'other';

/** What a link's `href` attribute (as written, not as resolved) asks for. */
export function classifyHref(href: string | null): LinkKind {
  if (href === null) return 'other';
  const h = href.trim();
  if (h.startsWith('#')) return 'page';
  if (/^https?:\/\//i.test(h)) return 'external';
  return 'other'; // mailto:, tel:, and anything else the browser can handle itself
}
