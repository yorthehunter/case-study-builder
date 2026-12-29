import type { SectionKind } from '../../core';
import { addSectionOfKind } from '../forms/actions';
import type { Addable } from './model';

const TIER_LABEL = { required: 'Required', recommended: 'Recommended', optional: 'Optional' } as const;

interface Props {
  /** Tells this line apart from the others; the button is "add-button-<id>". */
  id: string;
  /** The card under the line, to tell the lines apart by name. */
  before: string;
  /** How many sections are above the line: where the new one goes. */
  at: number;
  addable: Addable[];
  open: boolean;
  onToggle: () => void;
}

/** A faint line with a plus between two cards (D-106). It offers the sections the page does not have. */
export function AddSection({ id, before, at, addable, open, onToggle }: Props) {
  return (
    <div className={`addline${open ? ' is-open' : ''}`}>
      {/* Named here: its words are hidden until hover or focus, which a screen reader's cursor does not trigger. */}
      <button
        type="button"
        id={`add-button-${id}`}
        className="addline__button"
        aria-label={`Add section before ${before}`}
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="addline__pill">
          <span aria-hidden="true">+</span>
          <span className="addline__words">Add section</span>
        </span>
      </button>
      {open && (
        <ul className="addline__list" aria-label="Sections you can add here">
          {addable.map((a) => (
            <li key={a.kind}>
              <button type="button" onClick={() => addSectionOfKind(a.kind as SectionKind, at)}>
                <strong>
                  {a.name} <span className="muted">· {TIER_LABEL[a.tier]}</span>
                </strong>
                <span>{a.guidance}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
