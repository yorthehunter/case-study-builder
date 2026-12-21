/**
 * Links inside the preview frame.
 *
 * The preview is an iframe with `srcdoc`, whose address is the editor's own
 * page. A link such as `href="#process"` therefore resolves to the editor's
 * address plus a hash, which is a different document from the frame's, so the
 * browser loads the editor inside the frame (a builder inside the builder). An
 * ordinary link to another site would replace the preview in the same way.
 *
 * So the frame handles its own links: in-page links scroll the frame, links to
 * other sites open in a new tab.
 */

import { classifyHref } from './link-kind';

/** Make links in the preview page behave. Call once for each page the frame loads. */
export function handlePreviewLinks(page: Document, win: Window) {
  page.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    const kind = classifyHref(href);
    if (kind === 'external') {
      e.preventDefault();
      win.open((a as HTMLAnchorElement).href, '_blank', 'noopener,noreferrer');
    } else if (kind === 'page') {
      e.preventDefault();
      const id = decodeURIComponent(href!.trim().slice(1));
      const target = id ? page.getElementById(id) : page.documentElement;
      if (!target) return;
      // The page's own CSS decides whether this scrolls smoothly (and not for reduced motion).
      target.scrollIntoView({ block: 'start' });
      // "Skip to content" must also move the keyboard to the content, as it does on the real page.
      if (target.id === 'main') {
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
    }
  });
}
