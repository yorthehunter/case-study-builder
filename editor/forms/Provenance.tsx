import { confirmFrameField, type CaseStudyDoc } from '../../core';
import { announce, keepFocusInPanel } from '../focus';
import { store } from '../store/use-store';

/** Says when a frame field was written by an AI or is waiting on the writer, and lets them confirm it. */
export function Provenance({ doc, field }: { doc: CaseStudyDoc; field: string }) {
  const entry = doc.frame.provenance?.[field];
  if (!entry || entry.status === 'confirmed') return null;
  if (entry.status === 'needsInput') {
    return <p className="prov prov--needs">Waiting for a fact only you know. Fill it in and this note goes away.</p>;
  }
  return (
    <p className="prov prov--draft">
      Drafted by {entry.origin === 'ai' ? 'an AI tool' : 'an import'}. Check it, then confirm.
      <button
        type="button"
        onClick={(e) => {
          keepFocusInPanel(e.currentTarget);
          store.edit((d) => confirmFrameField(d, field));
          announce('Confirmed.');
        }}
      >
        Confirm
      </button>
    </p>
  );
}
