import { useEffect, useRef, useState } from 'react';
import { announce } from '../focus';
import { imageNotice } from '../images/notice';
import type { DocSummary } from '../store/documents';
import { exportToFile, importFromFile, type FileReport } from '../store/files';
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

/** The list of case studies stored in this browser: open, start, import, export, delete. */
export function DocumentsDialog({ open, onClose, summaries, currentId }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  // What the last export or import did, said inside the dialog: the page behind cannot be read while it is open.
  const [report, setReport] = useState<FileReport | null>(null);

  async function importFile(file: File) {
    setReport(null);
    const result = await importFromFile(file);
    if (!result.ok) {
      setReport(result);
      return;
    }
    // It opened, so show it; say what happened above the page.
    imageNotice.set({ kind: result.lines.length > 1 ? 'warning' : 'info', lines: result.lines });
    announce(result.lines.join(' '));
    onClose();
  }

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
    if (!open) {
      setConfirming(null);
      setReport(null);
    }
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
        <button type="button" onClick={() => picker.current?.click()}>
          Import a file…
        </button>
        <input
          ref={picker}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // so choosing the same file again is noticed
            if (file) void importFile(file);
          }}
        />
      </div>
      {report && (
        <div className={`dialog__report${report.ok ? '' : ' is-error'}`} role={report.ok ? 'status' : 'alert'}>
          {report.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
      )}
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
            {confirming !== s.id && (
              <button type="button" onClick={async () => setReport(await exportToFile(s.id))} aria-label={`Export ${s.title}`}>
                Export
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
        These are stored only in this browser. Clearing site data removes them, so export what matters. An export is a zip of the text,
        your source notes and the images, and Import brings it back.
      </p>
    </dialog>
  );
}
