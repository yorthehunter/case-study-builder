/**
 * The list of things to add. Opened by "/" it only shows: the cursor stays on
 * the page, which handles the keys. Opened by the + button it takes the focus
 * and handles them itself.
 */
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import type { MenuItem } from './insert';

interface Props {
  items: MenuItem[];
  /** The highlighted item, when the page has the keys. Null when this list has them. */
  highlighted: number | null;
  style: CSSProperties;
  onChoose: (index: number) => void;
  onClose: () => void;
}

export function AddMenu({ items, highlighted, style, onChoose, onClose }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const own = highlighted === null;
  const buttons = () => Array.from(list.current?.querySelectorAll('button') ?? []);

  useEffect(() => {
    if (own) buttons()[0]?.focus({ preventScroll: true });
  }, [own]);

  // Keep the highlighted item in view, scrolling the list and nothing around it.
  useEffect(() => {
    const box = list.current;
    const item = highlighted === null ? null : buttons()[highlighted];
    if (!box || !item) return;
    if (highlighted === 0) box.scrollTop = 0;
    else if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight;
  }, [highlighted, items]);

  const keys = (e: KeyboardEvent) => {
    if (!own) return;
    const all = buttons();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => all[(i + all.length) % all.length]?.focus();
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (e.key === 'Escape' || e.key === 'Tab') onClose();
    else return;
    e.preventDefault();
  };

  let group = '';
  return (
    <div
      ref={list}
      className="addmenu"
      role={own ? 'menu' : 'listbox'}
      aria-label="Add to the page"
      style={style}
      onKeyDown={keys}
      onBlur={(e) => {
        if (own && !list.current?.contains(e.relatedTarget as Node | null)) onClose();
      }}
    >
      {items.map((item, i) => {
        const heading = item.group === group ? null : (group = item.group);
        return (
          <div key={item.id} role="presentation">
            {heading && (
              <p className="addmenu__group" role="presentation">
                {heading}
              </p>
            )}
            <button
              type="button"
              role={own ? 'menuitem' : 'option'}
              aria-selected={own ? undefined : i === highlighted}
              className={i === highlighted ? 'is-on' : undefined}
              // A click must not take the cursor out of the page first.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChoose(i)}
            >
              <strong>{item.name}</strong>
              <span>{item.description}</span>
            </button>
          </div>
        );
      })}
      {!items.length && <p className="addmenu__none">Nothing by that name. Press Escape to keep typing.</p>}
    </div>
  );
}
