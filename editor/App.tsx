import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseCaseStudy } from '../core';
import sampleJson from '../sample-data/sample-case-study.json';
import { loadSampleImages } from './preview/assets';
import { Preview, type PreviewWidth } from './preview/Preview';

interface Report {
  fontsLoaded: string[];
  fontsMissing: string[];
  images: { total: number; loaded: number; blob: number };
  columnWidth: number;
  scrollHeight: number;
  horizontalOverflow: boolean;
}

/** M0: show the sample in the preview iframe and report whether the things that could break did not. */
export function App() {
  const parsed = useMemo(() => parseCaseStudy(sampleJson), []);
  const [images, setImages] = useState<Map<string, string> | null>(null);
  const [width, setWidth] = useState<PreviewWidth>('desktop');
  const [report, setReport] = useState<Report | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    loadSampleImages().then(setImages);
  }, []);

  const inspect = useCallback(async () => {
    const win = frame.current?.contentWindow;
    const doc = frame.current?.contentDocument;
    if (!win || !doc) return;
    await doc.fonts.ready;
    const families = ['Reader Serif', 'Reader Sans'];
    const imgs = [...doc.images];
    // The reader lazy-loads images below the fold; ask for all of them so the check covers every one.
    imgs.forEach((i) => (i.loading = 'eager'));
    await Promise.allSettled(imgs.map((i) => i.decode()));
    setReport({
      fontsLoaded: families.filter((f) => [...doc.fonts].some((ff) => ff.family.replace(/"/g, '') === f && ff.status === 'loaded')),
      fontsMissing: families.filter((f) => ![...doc.fonts].some((ff) => ff.family.replace(/"/g, '') === f && ff.status === 'loaded')),
      images: {
        total: imgs.length,
        loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
        blob: imgs.filter((i) => i.src.startsWith('blob:')).length,
      },
      columnWidth: Math.round(doc.querySelector('article.cs')?.getBoundingClientRect().width ?? 0),
      scrollHeight: doc.documentElement.scrollHeight,
      horizontalOverflow: doc.documentElement.scrollWidth > win.innerWidth,
    });
  }, []);

  // Changing the width resizes the iframe but does not reload it, so measure again once it has settled.
  useEffect(() => {
    const t = setTimeout(inspect, 250);
    return () => clearTimeout(t);
  }, [width, inspect]);

  if (!parsed.ok) {
    return <pre className="error">{parsed.issues.join('\n')}</pre>;
  }

  return (
    <div className="app">
      <header className="bar">
        <strong>Case Study Builder</strong>
        <span className="muted">M0: preview check</span>
        <div className="seg" role="group" aria-label="Preview width">
          {(['desktop', 'phone'] as const).map((w) => (
            <button key={w} type="button" aria-pressed={width === w} onClick={() => setWidth(w)}>
              {w === 'desktop' ? 'Desktop' : 'Phone (375)'}
            </button>
          ))}
        </div>
      </header>
      <main className="stage">
        {images ? (
          <Preview ref={frame} doc={parsed.doc} images={images} width={width} onLoad={inspect} />
        ) : (
          <p className="muted">Loading images…</p>
        )}
      </main>
      <aside className="report" aria-label="Preview checks" data-testid="report">
        <h2>Preview checks</h2>
        {report ? <pre>{JSON.stringify(report, null, 2)}</pre> : <p className="muted">Waiting for the preview…</p>}
      </aside>
    </div>
  );
}
