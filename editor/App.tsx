import { useEffect, useMemo, useReducer, useState } from 'react';
import { buildChecklist, hintsFor, imagePaths } from '../core';
import { ComposeView } from './compose/ComposeView';
import { announce, focusInPanel, jumpTo, takePendingJump } from './focus';
import { DocumentsDialog } from './panels/DocumentsDialog';
import { imageLibrary, useImageLibrary } from './images/browser';
import { ImageContext, type ImageContextValue } from './images/context';
import { formatBytes } from './images/intake';
import { useImageNotice, imageNotice } from './images/notice';
import { guardStrayDrops, handlePaste } from './images/paste';
import { loadSampleImages } from './preview/assets';
import { exportToFile } from './store/files';
import { Preview, type PreviewWidth, type Reveal } from './preview/Preview';
import { panelId, rowForAnchor } from './rail/anchors';
import { buildRail, type Card, type Row, type RowKey } from './rail/model';
import { Rail } from './rail/Rail';
import { NOTHING, select } from './rail/selection';
import { store, useStore } from './store/use-store';

const SAVE_LABEL = {
  saved: 'Saved in this browser',
  saving: 'Saving…',
  unsaved: 'Unsaved changes',
  error: 'Not saved',
} as const;

/** Writing on the page is on trial: add `?compose` to the address. */
const COMPOSE = new URLSearchParams(window.location.search).has('compose');

/**
 * The editor: an outline of the page on the left, where its parts are edited,
 * and the real page on the right, which follows every edit. Open and switch
 * documents from the bar; everything saves in this browser as you type.
 */
export function App() {
  const s = useStore();
  const [sampleImages, setSampleImages] = useState<Map<string, string> | null>(null);
  const library = useImageLibrary();
  const imageNote = useImageNotice();
  const [width, setWidth] = useState<PreviewWidth>('desktop');
  const [docsOpen, setDocsOpen] = useState(false);
  const [selection, dispatch] = useReducer(select, NOTHING);
  // What the preview should scroll to. Counted, so picking the same thing again scrolls back to it.
  const [reveal, setReveal] = useState<Reveal>({ n: 0, row: null });
  const show = (row: RowKey | null) => setReveal((r) => ({ n: r.n + 1, row }));

  useEffect(() => {
    void store.init();
    loadSampleImages().then(setSampleImages);
  }, []);

  // Paste puts an image where the cursor is; a file dropped outside a drop area must not replace the editor with the file.
  useEffect(() => {
    document.addEventListener('paste', handlePaste, true);
    const unguard = guardStrayDrops();
    return () => {
      document.removeEventListener('paste', handlePaste, true);
      unguard();
    };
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
  const docId = doc?.id;

  // The images follow the open case study. Once they are loaded, pictures nothing refers to any more
  // (replaced or removed ones) are cleared out, judged against the document as it was when opened.
  useEffect(() => {
    if (!docId) return;
    const stored = store.getState().current;
    if (!stored) return;
    const referenced = imagePaths(stored);
    void imageLibrary.open(docId).then(() => imageLibrary.sweep(docId, referenced));
  }, [docId]);

  // Pictures of the example come from the bundle; the writer's own come from browser storage and win on a clash.
  const imagesReady = sampleImages !== null && (!docId || library.docId === docId);
  const images = useMemo(
    () => (imagesReady ? new Map([...sampleImages!, ...library.urls]) : null),
    [imagesReady, sampleImages, library.urls],
  );
  const hints = useMemo(() => {
    const out = new Map<string, string[]>();
    if (!doc) return out;
    for (const h of hintsFor(doc)) {
      if (h.rule !== 'image-low-res' && h.rule !== 'image-extreme-shape' && h.rule !== 'metric-value-long') continue;
      const key = h.id.slice(h.rule.length + 1);
      out.set(key, [...(out.get(key) ?? []), h.message]);
    }
    return out;
  }, [doc]);
  const imageContext = useMemo<ImageContextValue>(() => ({ urls: images ?? new Map(), hints }), [images, hints]);

  const checklist = useMemo(() => (doc ? buildChecklist(doc) : null), [doc]);
  const rail = useMemo(() => (doc && checklist ? buildRail(doc, checklist) : null), [doc, checklist]);

  // After an edit that adds something (a block, a section), carry the cursor to it once it is on screen.
  // Its row is closed, so open that first.
  useEffect(() => {
    const p = takePendingJump();
    if (!p) return;
    const target = rail ? rowForAnchor(rail, p.anchor) : undefined;
    if (target && target.row !== selection.open) {
      dispatch({ type: 'openRow', ...target });
      if (p.reveal) show(target.row);
    }
    jumpTo(p.anchor, p.scroll);
    // Only an edit asks for a jump.
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  // Another case study starts with nothing selected; an edit drops whatever it removed.
  useEffect(() => {
    dispatch({ type: 'reset' });
    setReveal({ n: 0, row: null });
  }, [docId]);
  useEffect(() => {
    if (rail) dispatch({ type: 'sync', model: rail });
  }, [rail]);

  const pickCard = (card: Card) => {
    dispatch({ type: 'selectCard', card: card.id });
    show(null);
    announce(card.present ? `${card.name} selected.` : `${card.name} selected. It is not in this case study yet.`);
  };
  const toggleRow = (card: Card, row: Row) => {
    dispatch({ type: 'toggleRow', card: card.id, row: row.key });
    if (row.key !== selection.open) show(row.key);
  };

  return (
    <div className="app">
      <header className="bar">
        <h1 className="bar__title">Case Study Builder</h1>
        {COMPOSE && <span className="save">Trial: write the text on the page</span>}
        <button type="button" onClick={() => setDocsOpen(true)}>
          Case studies ({s.summaries.length})
        </button>
        {s.currentId && (
          <button
            type="button"
            onClick={async () => {
              const result = await exportToFile(s.currentId!);
              imageNotice.set({ kind: result.ok ? (result.lines.length > 1 ? 'warning' : 'info') : 'error', lines: result.lines });
            }}
          >
            Export
          </button>
        )}
        <span className={`save save--${s.save.state}`} role="status" aria-live="polite">
          {SAVE_LABEL[s.save.state]}
          {s.save.state === 'error' && s.save.message ? `: ${s.save.message}` : ''}
        </span>
        {s.save.state === 'error' && (
          <button type="button" onClick={() => void store.retry()}>
            Try again
          </button>
        )}
        {library.totalBytes > 0 && <span className="save" title="Images added in this editor, stored in this browser">Images: {formatBytes(library.totalBytes)}</span>}
        <div className="seg" role="group" aria-label="Preview width">
          {(['desktop', 'phone'] as const).map((w) => (
            <button key={w} type="button" aria-pressed={width === w} onClick={() => setWidth(w)}>
              {w === 'desktop' ? 'Desktop' : 'Phone (375)'}
            </button>
          ))}
        </div>
      </header>

      <div className="notices">
        {s.problem && (
          <div className="notice" role="alert">
            <span>{s.problem}</span>
            <button type="button" onClick={() => store.clearProblem()}>
              Dismiss
            </button>
          </div>
        )}
        {library.error && (
          <div className="notice" role="alert">
            <span>{library.error}</span>
          </div>
        )}
        {imageNote && (
          <div className={`notice notice--${imageNote.kind}`} role={imageNote.kind === 'error' ? 'alert' : 'status'}>
            <span>
              {imageNote.lines.map((l) => (
                <span key={l} className="notice__line">
                  {l}
                </span>
              ))}
            </span>
            <button type="button" onClick={() => imageNotice.clear()}>
              Dismiss
            </button>
          </div>
        )}
      </div>

      {doc && checklist && rail ? (
        <ImageContext.Provider value={imageContext}>
          <Rail
            doc={doc}
            model={rail}
            checklist={checklist}
            images={images ?? new Map()}
            selection={selection}
            onSelect={pickCard}
            onToggle={toggleRow}
            onClose={() => dispatch({ type: 'close' })}
            onMoved={show}
            onMovedSection={(card) => {
              dispatch({ type: 'selectCard', card });
              show(null);
            }}
            onOpen={(card, row, warning) => {
              dispatch({ type: 'openRow', card: card.id, row: row.key });
              show(row.key);
              focusInPanel(panelId(card, row), warning.code === 'missing-alt' ? 'alt' : warning.code === 'missing-caption' ? 'caption' : null);
            }}
          />
        </ImageContext.Provider>
      ) : (
        <section className="outline outline--empty" aria-label="Outline">
          <p className="muted">{s.ready ? 'No case study is open.' : 'Opening your work…'}</p>
        </section>
      )}

      <main className="stage">
        {doc && images && COMPOSE && width === 'desktop' ? (
          <ComposeView key={doc.id} doc={doc} images={images} hints={hints} onChange={store.edit} highlight={selection.card} reveal={reveal} />
        ) : doc && images ? (
          <Preview
            key={doc.id}
            doc={doc}
            images={images}
            width={width}
            highlight={selection.card}
            open={selection.open}
            reveal={reveal}
          />
        ) : (
          <p className="muted">{s.ready ? 'Open or start a case study from “Case studies”.' : 'Loading…'}</p>
        )}
      </main>

      <div id="live" className="sr-only" role="status" aria-live="polite" />

      <DocumentsDialog open={docsOpen} onClose={() => setDocsOpen(false)} summaries={s.summaries} currentId={s.currentId} />
    </div>
  );
}
