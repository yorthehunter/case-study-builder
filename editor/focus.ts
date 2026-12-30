/**
 * Moving the writer's attention: scrolling a part of the outline into view,
 * putting the cursor in a field, and telling screen readers what happened.
 */

let pending: { anchor: string; scroll: boolean; reveal: boolean } | null = null;

/**
 * Ask for the cursor to go to an element once the next render has put it on
 * screen (for example the block that was just added). `App` carries it out.
 * `reveal: false` leaves the page where it is, for something added on the page itself.
 */
export function jumpAfterRender(anchor: string, options: { scroll?: boolean; reveal?: boolean } = {}) {
  pending = { anchor, scroll: options.scroll ?? true, reveal: options.reveal ?? true };
}

export function takePendingJump() {
  const p = pending;
  pending = null;
  return p;
}

const FIELDS = 'input, textarea, select';
const BUTTONS = 'button:not([aria-disabled="true"])';

/** Scroll to an element (if asked) and put the cursor in it. */
export function jumpTo(anchor: string, scroll = true, triesLeft = 8) {
  const el = document.getElementById(anchor);
  if (!el) {
    // A rich text field attaches its editor a moment after React has rendered it: wait a few frames.
    if (triesLeft > 0) requestAnimationFrame(() => jumpTo(anchor, scroll, triesLeft - 1));
    return;
  }
  if (scroll) {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }
  // A field if there is one (that is where the writer types), else a button, else the element itself if it can take focus.
  const target =
    (el.matches(`${FIELDS}, button, [contenteditable="true"]`) ? el : null) ??
    el.querySelector<HTMLElement>(`${FIELDS}, [contenteditable="true"]`) ??
    el.querySelector<HTMLElement>(BUTTONS) ??
    (el.hasAttribute('tabindex') ? el : null);
  target?.focus({ preventScroll: true });
  // A rich text field can be re-attached just after it mounts (always in development, where components mount twice),
  // which drops focus to the page. If that happens, put it back.
  if (target?.isContentEditable) refocusIfLost(anchor, 3);
}

function refocusIfLost(anchor: string, frames: number) {
  if (frames <= 0) return;
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.getElementById(anchor)?.focus({ preventScroll: true });
    refocusIfLost(anchor, frames - 1);
  });
}

/** Say something to screen reader users without moving focus. */
export function announce(message: string) {
  const live = document.getElementById('live');
  if (!live) return;
  live.textContent = '';
  // A change of text is what gets read; clearing first makes a repeated message read again.
  setTimeout(() => (live.textContent = message), 30);
}

/**
 * Take the writer to what a publish warning is about: the empty field it names,
 * once its row has opened, or else the row's panel itself.
 */
export function focusInPanel(panel: string, field: 'alt' | 'caption' | null, triesLeft = 8) {
  const el = document.getElementById(panel);
  if (!el) {
    if (triesLeft > 0) requestAnimationFrame(() => focusInPanel(panel, field, triesLeft - 1));
    return;
  }
  const empty = field && Array.from(el.querySelectorAll<HTMLInputElement>(`[id$="-${field}"]`)).find((f) => !f.value);
  (empty || el).focus();
}

/** A button that is about to disappear hands focus to the open item around it, not to the top of the page. */
export function keepFocusInPanel(from: HTMLElement) {
  from.closest<HTMLElement>('.orow__panel')?.focus({ preventScroll: true });
}
