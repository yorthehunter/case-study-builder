import type { ReactNode } from 'react';
import { confirmFrameField, type CaseStudyDoc, type ChecklistItem } from '../../core';
import { store } from '../store/use-store';

const TIER_LABEL = { required: 'Required', recommended: 'Recommended', optional: 'Optional' } as const;
const STATE_LABEL = { covered: 'Covered', inProgress: 'In progress', notStarted: 'Not started' } as const;

interface CardProps {
  /** Anchor for jump links: `frame-<key>`. */
  anchor: string;
  title: string;
  /** What this part is for, in the reader's terms. */
  purpose?: string;
  /** The checklist entry for this part, if it has one. Metadata has none. */
  item?: ChecklistItem;
  /** Controls for the whole card, such as move and remove. */
  actions?: ReactNode;
  /** Where the "still to do" lines go. Default: under the fields. */
  todo?: 'top' | 'bottom';
  children: ReactNode;
}

/** One part of the page, with its place in the checklist and what is still missing. */
export function Card({ anchor, title, purpose, item, actions, todo = 'bottom', children }: CardProps) {
  const todoList = item && item.state !== 'covered' && item.missing.length > 0 && (
    <ul className="todo" aria-label={`Still to do for ${title}`}>
      {item.missing.map((m) => (
        <li key={m}>{m}</li>
      ))}
    </ul>
  );
  return (
    <section className="card" id={anchor} aria-labelledby={`${anchor}-title`}>
      <header className="card__head">
        <h3 id={`${anchor}-title`}>{title}</h3>
        {item && (
          <p className="card__status">
            <span className={`tier tier--${item.tier}`}>{TIER_LABEL[item.tier]}</span>
            <span className={`state state--${item.state}`}>{STATE_LABEL[item.state]}</span>
          </p>
        )}
      </header>
      {actions}
      {purpose && <p className="card__purpose">{purpose}</p>}
      {todo === 'top' && todoList}
      {children}
      {todo === 'bottom' && todoList}
    </section>
  );
}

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
      <button type="button" onClick={() => store.edit((d) => confirmFrameField(d, field))}>
        Confirm
      </button>
    </p>
  );
}
