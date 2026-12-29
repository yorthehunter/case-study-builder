import { useRef, useState } from 'react';
import { keepFocusInPanel } from '../focus';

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
  const remove = useRef<HTMLButtonElement>(null);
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
          {/* Keys, so these are new buttons: a reused one would not take focus. */}
          <button
            key="sure"
            type="button"
            className="danger"
            onClick={(e) => {
              keepFocusInPanel(e.currentTarget);
              setAsking(false);
              onRemove();
            }}
          >
            {removeWarning ?? 'Remove it'}
          </button>
          <button
            key="keep"
            type="button"
            autoFocus
            onClick={() => {
              setAsking(false);
              requestAnimationFrame(() => remove.current?.focus());
            }}
          >
            Keep it
          </button>
        </>
      ) : (
        <button
          ref={remove}
          key="remove"
          type="button"
          aria-label={`Remove ${what}`}
          aria-disabled={!canRemove}
          onClick={(e) => {
            if (!canRemove) return;
            if (confirmRemove) return setAsking(true);
            keepFocusInPanel(e.currentTarget);
            onRemove();
          }}
        >
          Remove
        </button>
      )}
    </div>
  );
}
