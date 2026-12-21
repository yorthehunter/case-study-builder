import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CaseStudyDoc } from '../../core';
import { renderArticle, renderPage } from '../../reader/render';
import { handlePreviewLinks } from './links';
import { morph } from './morph';
import { readerCssForPreview } from './assets';

export type PreviewWidth = 'desktop' | 'phone';

interface Props {
  doc: CaseStudyDoc;
  /** Image path in the document to the URL the browser can load it from. */
  images: Map<string, string>;
  width: PreviewWidth;
  onLoad?: () => void;
}

/**
 * The live preview: the real reader page in an iframe. An iframe, not a div,
 * so the reader's CSS cannot touch the editor and its media queries see the
 * preview's own width (375px for "phone"), not the editor window's.
 *
 * The page is loaded once per document. Edits after that update the article in
 * place (see morph.ts), so the reader's scroll position, open "On this page"
 * menu and loaded images stay as they are.
 */
export const Preview = forwardRef<HTMLIFrameElement, Props>(function Preview({ doc, images, width, onLoad }, ref) {
  const inner = useRef<HTMLIFrameElement>(null);
  useImperativeHandle(ref, () => inner.current!, []);

  const latest = useRef({ doc, images });
  latest.current = { doc, images };

  const options = useCallback(
    () => ({ resolveSrc: (src: string) => latest.current.images.get(src) ?? src }),
    [],
  );

  // The page is built once for this document; its `srcDoc` must not change on edits, or React would reload the frame.
  const [html] = useState(() => renderPage(doc, { inlineCss: readerCssForPreview, ...options() }));

  /** Make the page on screen show the latest document. Safe to call at any time. */
  const patch = useCallback(() => {
    const page = inner.current?.contentDocument;
    const current = page?.querySelector('main#main > .cs-body');
    if (!page || !current) return; // not loaded yet: its load handler calls this
    const next = new DOMParser().parseFromString(
      `<main>${renderArticle(latest.current.doc, options())}</main>`,
      'text/html',
    ).body.firstElementChild!.firstElementChild!;
    morph(current, next);
    if (page.documentElement.lang !== latest.current.doc.lang) page.documentElement.lang = latest.current.doc.lang;
  }, [options]);

  // One update per frame, however many keystrokes arrive.
  useEffect(() => {
    const raf = requestAnimationFrame(patch);
    return () => cancelAnimationFrame(raf);
  }, [doc, images, patch]);

  // Phones draw scrollbars over the page; desktop browsers take about 15px for each one, on the
  // page and on scrolling parts such as the gallery. Hide them in the phone preview so it lays out
  // at the same size a phone would.
  const applyScrollbar = useCallback(() => {
    const page = inner.current?.contentDocument;
    if (!page) return;
    page.getElementById('preview-phone')?.remove();
    if (width !== 'phone') return;
    const style = page.createElement('style');
    style.id = 'preview-phone';
    style.textContent = '*{scrollbar-width:none}';
    page.head.append(style);
  }, [width]);
  useEffect(applyScrollbar, [applyScrollbar]);

  // For checking the update path: does the page on screen equal a fresh render of the document?
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__previewMatchesFreshRender = () => {
      const page = inner.current?.contentDocument;
      const current = page?.querySelector('main#main > .cs-body');
      if (!page || !current) return false;
      const fresh = new DOMParser().parseFromString(
        `<main>${renderArticle(latest.current.doc, options())}</main>`,
        'text/html',
      ).body.firstElementChild!.firstElementChild!;
      // The inline "On this page" menu is opened by the reader; ignore that one attribute.
      const strip = (el: Element) => {
        const copy = el.cloneNode(true) as Element;
        copy.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
        return copy;
      };
      return strip(current).isEqualNode(strip(fresh));
    };
  }, [options]);

  return (
    <iframe
      ref={inner}
      className={`preview preview--${width}`}
      title="Preview of the case study"
      srcDoc={html}
      onLoad={() => {
        const page = inner.current?.contentDocument;
        const win = inner.current?.contentWindow;
        if (page && win) handlePreviewLinks(page, win);
        applyScrollbar();
        patch(); // an edit may have landed between building the page and loading it
        onLoad?.();
      }}
    />
  );
});
