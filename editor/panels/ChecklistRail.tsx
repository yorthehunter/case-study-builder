import type { Checklist, ChecklistItem } from '../../core';

const GROUPS = [
  { tier: 'required', title: 'Required' },
  { tier: 'recommended', title: 'Recommended' },
  { tier: 'optional', title: 'Optional' },
] as const;

const STATE = {
  covered: { label: 'Covered', mark: '●' },
  inProgress: { label: 'In progress', mark: '◐' },
  notStarted: { label: 'Not started', mark: '○' },
} as const;

interface Props {
  checklist: Checklist;
  /** Move to the form for a frame piece or a section. */
  onJump: (anchor: string) => void;
  /** Add a section the document does not have yet. */
  onAddSection: (kind: string) => void;
}

/** What is covered and what is not, for the whole case study. Frame pieces jump to their form. */
export function ChecklistRail({ checklist, onJump, onAddSection }: Props) {
  const { progress, readyToPublish, strong, warnings } = checklist;
  // "Required part not covered" is already what the Required group shows.
  const others = warnings.filter((w) => w.code !== 'required-incomplete');
  const left = progress.required.total - progress.required.covered;

  return (
    <nav className="rail" aria-label="Checklist">
      <div className="rail__summary" role="status">
        <strong>
          {strong ? 'Strong: everything is covered' : readyToPublish ? 'Ready to publish' : `${left} required ${left === 1 ? 'part' : 'parts'} left`}
        </strong>
        <span className="muted">
          Required {progress.required.covered} of {progress.required.total} · Recommended {progress.recommended.covered} of{' '}
          {progress.recommended.total}
        </span>
      </div>

      {GROUPS.map(({ tier, title }) => (
        <section key={tier} aria-labelledby={`rail-${tier}`}>
          <h2 id={`rail-${tier}`}>{title}</h2>
          <ul>
            {checklist.groups[tier].map((it) => (
              <RailItem key={it.id} item={it} onJump={onJump} onAddSection={onAddSection} />
            ))}
          </ul>
        </section>
      ))}

      {others.length > 0 && (
        <section aria-labelledby="rail-warnings">
          <h2 id="rail-warnings">Before you publish</h2>
          <ul className="rail__warnings">
            {others.map((w, i) => (
              <li key={`${w.code}-${i}`}>{w.message}</li>
            ))}
          </ul>
        </section>
      )}
    </nav>
  );
}

function RailItem({
  item,
  onJump,
  onAddSection,
}: {
  item: ChecklistItem;
  onJump: (anchor: string) => void;
  onAddSection: (kind: string) => void;
}) {
  const state = STATE[item.state];
  const label = (
    <>
      <span className={`mark mark--${item.state}`} aria-hidden="true">
        {state.mark}
      </span>
      <span className="rail__label">{item.label}</span>
      <span className="rail__state">
        {item.scope === 'section' && !item.present ? 'Add section' : state.label}
      </span>
    </>
  );
  return (
    <li className="rail__item">
      <button
        type="button"
        className="rail__link"
        onClick={() =>
          item.scope === 'frame'
            ? onJump(`frame-${item.key}`)
            : item.present
              ? onJump(`section-${item.key}`)
              : onAddSection(item.key)
        }
      >
        {label}
      </button>
      {item.state !== 'covered' && item.missing.length > 0 && (
        <ul className="rail__missing">
          {item.missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {(item.needsInput > 0 || item.unconfirmed > 0) && (
        <p className="rail__flags">
          {item.needsInput > 0 && `${item.needsInput} waiting on you`}
          {item.needsInput > 0 && item.unconfirmed > 0 && ' · '}
          {item.unconfirmed > 0 && `${item.unconfirmed} to confirm`}
        </p>
      )}
    </li>
  );
}
