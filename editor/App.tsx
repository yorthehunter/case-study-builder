import { useEffect, useState } from 'react';
import { setFrameText, setMetaText } from '../core';
import { DocumentsDialog } from './panels/DocumentsDialog';
import { loadSampleImages } from './preview/assets';
import { Preview, type PreviewWidth } from './preview/Preview';
import { store, useStore } from './store/use-store';

const SAVE_LABEL = {
  saved: 'Saved in this browser',
  saving: 'Saving…',
  unsaved: 'Unsaved changes',
  error: 'Not saved',
} as const;

/**
 * M1 shell: open and switch documents, autosave, and a preview that follows
 * every edit. The form here (title, subtitle, summary, product, role) is a
 * stand-in that proves the pipeline; M2 replaces it with the real frame forms.
 */
export function App() {
  const s = useStore();
  const [images, setImages] = useState<Map<string, string> | null>(null);
  const [width, setWidth] = useState<PreviewWidth>('desktop');
  const [docsOpen, setDocsOpen] = useState(false);

  useEffect(() => {
    void store.init();
    loadSampleImages().then(setImages);
  }, []);

  // Write pending edits when the tab is hidden or closed, and warn if something could not be saved.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') {
        store.rescueNow(); // synchronous, so it lands even if the page closes before the real write does
        void store.flush();
      }
    };
    const warn = (e: BeforeUnloadEvent) => {
      if (store.getState().save.state !== 'saved') e.preventDefault();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', warn);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  const doc = s.current;
  const frame = doc?.frame;

  return (
    <div className="app">
      <header className="bar">
        <strong>Case Study Builder</strong>
        <button type="button" onClick={() => setDocsOpen(true)}>
          Case studies ({s.summaries.length})
        </button>
        <span className={`save save--${s.save.state}`} role="status" aria-live="polite">
          {SAVE_LABEL[s.save.state]}
          {s.save.state === 'error' && s.save.message ? `: ${s.save.message}` : ''}
        </span>
        {s.save.state === 'error' && (
          <button type="button" onClick={() => void store.retry()}>
            Try again
          </button>
        )}
        <div className="seg" role="group" aria-label="Preview width">
          {(['desktop', 'phone'] as const).map((w) => (
            <button key={w} type="button" aria-pressed={width === w} onClick={() => setWidth(w)}>
              {w === 'desktop' ? 'Desktop' : 'Phone (375)'}
            </button>
          ))}
        </div>
      </header>

      {s.problem && (
        <div className="notice" role="alert">
          <span>{s.problem}</span>
          <button type="button" onClick={() => store.clearProblem()}>
            Dismiss
          </button>
        </div>
      )}

      <aside className="forms" aria-label="Edit">
        {doc && frame ? (
          <>
            <h2>Basics</h2>
            <p className="muted">A stand-in until the frame forms arrive. It exists to prove saving and the live preview.</p>
            <label>
              Title
              <input value={frame.title} onChange={(e) => store.edit((d) => setFrameText(d, 'title', e.target.value))} />
            </label>
            <label>
              Subtitle
              <input
                value={frame.subtitle ?? ''}
                onChange={(e) => store.edit((d) => setFrameText(d, 'subtitle', e.target.value))}
              />
            </label>
            <label>
              Summary
              <textarea
                rows={5}
                value={frame.summary ?? ''}
                onChange={(e) => store.edit((d) => setFrameText(d, 'summary', e.target.value))}
              />
            </label>
            <label>
              Product
              <input
                value={frame.meta.product ?? ''}
                onChange={(e) => store.edit((d) => setMetaText(d, 'product', e.target.value))}
              />
            </label>
            <label>
              Role
              <input
                value={frame.meta.role ?? ''}
                onChange={(e) => store.edit((d) => setMetaText(d, 'role', e.target.value))}
              />
            </label>
          </>
        ) : (
          <p className="muted">{s.ready ? 'No case study is open.' : 'Opening your work…'}</p>
        )}
      </aside>

      <main className="stage">
        {doc && images ? (
          <Preview key={doc.id} doc={doc} images={images} width={width} />
        ) : (
          <p className="muted">{s.ready ? 'Open or start a case study from “Case studies”.' : 'Loading…'}</p>
        )}
      </main>

      <DocumentsDialog open={docsOpen} onClose={() => setDocsOpen(false)} summaries={s.summaries} currentId={s.currentId} />
    </div>
  );
}
