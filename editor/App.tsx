import { useEffect, useMemo, useState } from 'react';
import { buildChecklist } from '../core';
import { addSectionOfKind } from './forms/actions';
import { FrameForms } from './forms/FrameForms';
import { SectionForms } from './forms/SectionForms';
import { jumpTo, takePendingJump } from './focus';
import type { SectionKind } from '../core';
import { ChecklistRail } from './panels/ChecklistRail';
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

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

/**
 * The editor: a checklist on the left, the forms in the middle, and the real
 * page on the right, which follows every edit. Open and switch documents from
 * the bar; everything saves in this browser as you type.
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

  // After an edit that adds something (a block, a section), carry the cursor to it once it is on screen.
  useEffect(() => {
    const p = takePendingJump();
    if (p) jumpTo(p.anchor, p.scroll);
  }, [doc]);

  const checklist = useMemo(() => (doc ? buildChecklist(doc) : null), [doc]);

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

      {doc && checklist ? (
        <>
          <aside className="rail-col" aria-label="Checklist">
            <ChecklistRail checklist={checklist} onJump={(a) => jumpTo(a)} onAddSection={(k) => addSectionOfKind(k as SectionKind)} />
          </aside>
          <section className="forms" aria-label="Edit the frame">
            <p className="forms__tip">
              In text fields, <kbd>{MOD}B</kbd> makes the selection bold, <kbd>{MOD}I</kbd> italic and <kbd>{MOD}K</kbd> a
              link. The preview shows the result.
            </p>
            <h2 className="forms__title">The page frame</h2>
            {images && <FrameForms doc={doc} checklist={checklist} images={images} />}
            <SectionForms doc={doc} checklist={checklist} />
          </section>
        </>
      ) : (
        <section className="forms forms--empty" aria-label="Edit">
          <p className="muted">{s.ready ? 'No case study is open.' : 'Opening your work…'}</p>
        </section>
      )}

      <main className="stage">
        {doc && images ? (
          <Preview key={doc.id} doc={doc} images={images} width={width} />
        ) : (
          <p className="muted">{s.ready ? 'Open or start a case study from “Case studies”.' : 'Loading…'}</p>
        )}
      </main>

      <div id="live" className="sr-only" role="status" aria-live="polite" />

      <DocumentsDialog open={docsOpen} onClose={() => setDocsOpen(false)} summaries={s.summaries} currentId={s.currentId} />
    </div>
  );
}
