import { useEffect, useRef, useState } from 'react';
import type { RowAction } from './model';

interface Props {
  /** What the actions act on, for screen readers: "Paragraph 2". */
  what: string;
  actions: RowAction[];
  canUp: boolean;
  canDown: boolean;
  /** Ask first: removing would lose something the writer typed. */
  asksFirst: boolean;
  /** The words on the confirming button. */
  removeWarning?: string;
  onMove: (direction: 'up' | 'down') => void;
  onRemove: () => void;
  onConfirm?: () => void;
}

/**
 * The "…" menu on the open item (D-099). A button that shows a short list of
 * buttons: Tab moves through it and Escape closes it.
 */
export function RowMenu({ what, actions, canUp, canDown, asksFirst, removeWarning = 'Remove it for good', onMove, onRemove, onConfirm }: Props) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      setAsking(false);
      return;
    }
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [open]);

  /** Close, and keep the cursor on the menu button, which may have moved with its row. */
  const done = () => {
    setOpen(false);
    requestAnimationFrame(() => {
      toggle.current?.scrollIntoView({ block: 'nearest' });
      toggle.current?.focus({ preventScroll: true });
    });
  };
  const move = (direction: 'up' | 'down', can: boolean) => {
    if (!can) return;
    onMove(direction);
    done();
  };

  return (
    <div
      ref={wrap}
      className="rowmenu"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.preventDefault(); // so the item itself stays open
        done();
      }}
      // Tabbing out closes it. A click elsewhere is caught above; some browsers report no focus target for a click.
      onBlur={(e) => {
        if (e.relatedTarget && !wrap.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="rowmenu__toggle"
        aria-label={`Actions for ${what}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">…</span>
      </button>
      {open && (
        // Near the bottom of the rail the list would open out of sight.
        <div className="rowmenu__list" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
          {asking ? (
            <>
              {/* Keys, so these are new buttons: a reused one would not take focus. */}
              <button
                key="sure"
                type="button"
                className="danger"
                onClick={() => {
                  setOpen(false);
                  onRemove();
                }}
              >
                {removeWarning}
              </button>
              <button key="keep" type="button" autoFocus onClick={done}>
                Keep it
              </button>
            </>
          ) : (
            <>
              {actions.includes('confirm') && (
                <button
                  type="button"
                  onClick={() => {
                    onConfirm?.();
                    done();
                  }}
                >
                  Confirm draft
                </button>
              )}
              {actions.includes('up') && (
                <button type="button" aria-disabled={!canUp} onClick={() => move('up', canUp)}>
                  Move up
                </button>
              )}
              {actions.includes('down') && (
                <button type="button" aria-disabled={!canDown} onClick={() => move('down', canDown)}>
                  Move down
                </button>
              )}
              {actions.includes('remove') && (
                <button
                  type="button"
                  onClick={() => {
                    if (asksFirst) {
                      setAsking(true);
                      return;
                    }
                    setOpen(false);
                    onRemove();
                  }}
                >
                  Remove
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
