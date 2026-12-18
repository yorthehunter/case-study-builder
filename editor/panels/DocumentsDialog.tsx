import { useEffect, useRef, useState } from 'react';
import type { DocSummary } from '../store/documents';
import { store } from '../store/use-store';

interface Props {
  open: boolean;
  onClose: () => void;
  summaries: DocSummary[];
  currentId: string | null;
}

function edited(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return 'Edited just now';
  if (minutes < 60) return `Edited ${minutes} min ago`;
  return `Edited ${new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
}

/** The list of case studies stored in this browser: open, start, delete. */
export function DocumentsDialog({ open, onClose, summaries, currentId }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
    if (!open) setConfirming(null);
  }, [open]);

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="docs-title" onClose={onClose}>
      <div className="dialog__head">
        <h2 id="docs-title">Case studies in this browser</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="dialog__actions">
        <button
          type="button"
          onClick={async () => {
            if (await store.newBlank()) onClose();
          }}
        >
          New case study
        </button>
        <button
          type="button"
          onClick={async () => {
            if (await store.newExample()) onClose();
          }}
        >
          New from the example
        </button>
      </div>
      <ul className="doclist">
        {summaries.map((s) => (
          <li key={s.id} className={s.id === currentId ? 'doclist__item is-open' : 'doclist__item'}>
            <div className="doclist__text">
              <strong>{s.title}</strong>
              <span className="muted">
                {s.id === currentId ? 'Open now · ' : ''}
                {edited(s.updatedAt)}
              </span>
            </div>
            {s.readable && s.id !== currentId && (
              <button
                type="button"
                onClick={async () => {
                  if (await store.open(s.id)) onClose();
                }}
              >
                Open
              </button>
            )}
            {confirming === s.id ? (
              <>
                <button
                  type="button"
                  className="danger"
                  onClick={async () => {
                    setConfirming(null);
                    await store.remove(s.id);
                  }}
                >
                  Delete for good
                </button>
                <button type="button" onClick={() => setConfirming(null)}>
                  Keep it
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(s.id)} aria-label={`Delete ${s.title}`}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="muted dialog__note">
        These are stored only in this browser. Clearing site data removes them, so export what matters (coming in a later step).
      </p>
    </dialog>
  );
}
