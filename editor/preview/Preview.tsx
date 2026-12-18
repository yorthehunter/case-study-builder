import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { CaseStudyDoc } from '../../core';
import { renderPage } from '../../reader/render';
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
 */
export const Preview = forwardRef<HTMLIFrameElement, Props>(function Preview({ doc, images, width, onLoad }, ref) {
  const inner = useRef<HTMLIFrameElement>(null);
  useImperativeHandle(ref, () => inner.current!, []);

  // Phones draw scrollbars over the page; desktop browsers take about 15px for each one, on the
  // page and on scrolling parts such as the gallery. Hide them in the phone preview so it lays out
  // at the same size a phone would.
  const applyScrollbar = () => {
    const doc = inner.current?.contentDocument;
    if (!doc) return;
    doc.getElementById('preview-phone')?.remove();
    if (width !== 'phone') return;
    const style = doc.createElement('style');
    style.id = 'preview-phone';
    style.textContent = '*{scrollbar-width:none}';
    doc.head.append(style);
  };
  useEffect(applyScrollbar, [width]);

  const html = useMemo(
    () => renderPage(doc, { inlineCss: readerCssForPreview, resolveSrc: (src) => images.get(src) ?? src }),
    [doc, images],
  );
  return (
    <iframe
      ref={inner}
      className={`preview preview--${width}`}
      title="Preview of the case study"
      srcDoc={html}
      onLoad={() => {
        applyScrollbar();
        onLoad?.();
      }}
    />
  );
});
