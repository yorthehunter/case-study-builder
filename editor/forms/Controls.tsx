import { useState } from 'react';

interface Props {
  /** What these buttons act on, for screen readers: "paragraph", "Impact section". */
  what: string;
  canUp: boolean;
  canDown: boolean;
  /** False when the item must stay (a gallery keeps three images). The button stays focusable, like Up and Down at the edge. */
  canRemove?: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
  /** Ask first: removing this would lose something the writer wrote. */
  confirmRemove: boolean;
  /** Said in the confirmation, e.g. "Remove it with its 3 blocks". */
  removeWarning?: string;
}

/**
 * Move up, move down and remove, for a block or a section. A button that cannot
 * act at the edge stays focusable (aria-disabled, not disabled) so keyboard focus
 * is not dropped when someone moves an item to the top or bottom.
 */
export function Controls({ what, canUp, canDown, canRemove = true, onUp, onDown, onRemove, confirmRemove, removeWarning }: Props) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="controls">
      <button type="button" aria-label={`Move ${what} up`} aria-disabled={!canUp} onClick={() => canUp && onUp()}>
        Up
      </button>
      <button type="button" aria-label={`Move ${what} down`} aria-disabled={!canDown} onClick={() => canDown && onDown()}>
        Down
      </button>
      {asking ? (
        <>
          <button type="button" className="danger" onClick={onRemove}>
            {removeWarning ?? 'Remove it'}
          </button>
          <button type="button" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </>
      ) : (
        <button
          type="button"
          aria-label={`Remove ${what}`}
          aria-disabled={!canRemove}
          onClick={() => canRemove && (confirmRemove ? setAsking(true) : onRemove())}
        >
          Remove
        </button>
      )}
    </div>
  );
}
