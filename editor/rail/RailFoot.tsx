/**
 * The part of the rail that stays put while the cards scroll: what still stands
 * between the page and publishing, and help about the open item (D-100).
 */
import type { Checklist, PublishWarning } from '../../core';
import type { Help } from './help';
import { warningTarget, type Card, type RailModel, type Row } from './model';

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const TIER_LABEL = { required: 'Required', recommended: 'Recommended', optional: 'Optional' } as const;

export function Warnings({ model, checklist, onOpen }: { model: RailModel; checklist: Checklist; onOpen: (card: Card, row: Row, warning: PublishWarning) => void }) {
  // "Required part not covered" is already what the summary and the cards say.
  const warnings = checklist.warnings.filter((w) => w.code !== 'required-incomplete');
  if (warnings.length === 0) return null;
  return (
    <details className="warns">
      <summary>Before you publish ({warnings.length})</summary>
      <ul>
        {warnings.map((w, i) => {
          const at = warningTarget(model, w);
          return (
            <li key={`${w.code}-${i}`}>
              {at ? (
                <button type="button" onClick={() => onOpen(at.card, at.row, w)}>
                  {/* The id means nothing here: the line under it names the row. */}
                  {w.code === 'integrity' ? w.message.replace(` "${w.blockId}"`, '') : w.message}
                  <span className="muted">
                    Open {at.card.name}, {at.row.name}
                  </span>
                </button>
              ) : (
                w.message
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function HelpCard({ help }: { help: Help }) {
  return (
    <section className="help" aria-labelledby="help-title">
      <h2 id="help-title">
        {help.title}
        {help.tier && ` • ${TIER_LABEL[help.tier].toLowerCase()}`}
      </h2>
      <p>{help.purpose}</p>
      {help.todo.length > 0 && (
        <ul className="todo" aria-label="Still to do">
          {help.todo.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {help.advice.map((a) => (
        <p key={a}>{a}</p>
      ))}
      {help.formats && (
        <>
          <p>Formats that work:</p>
          <ul>
            {help.formats.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </>
      )}
      {help.example && <p className="muted">Example: {help.example}</p>}
      {help.shortcuts && (
        <p className="muted">
          <kbd>{MOD}B</kbd> bold, <kbd>{MOD}I</kbd> italic, <kbd>{MOD}K</kbd> link.
        </p>
      )}
    </section>
  );
}
