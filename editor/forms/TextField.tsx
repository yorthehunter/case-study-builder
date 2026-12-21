import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { insertLink, shortcutFor, toggleMark, type TextEdit } from './inline-shortcuts';

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** One line of guidance under the label. */
  help?: ReactNode;
  /** A sample answer, shown while the field is empty. */
  example?: string;
  /** A tall text area instead of a single line. */
  rows?: number;
  /** Text under the field, such as a word count. */
  note?: ReactNode;
  /** Plain text only: no bold, italic or link shortcuts. */
  plain?: boolean;
  /** Enter in a one-line field does this (for lists: start the next item). */
  onEnter?: () => void;
  /** Backspace in an empty field does this (for lists: remove the item). */
  onBackspaceWhenEmpty?: () => void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * A text field for the reader's inline syntax. Cmd/Ctrl+B and I wrap the
 * selection in bold and italic marks (and take them off again); Cmd/Ctrl+K
 * makes it a link. The preview shows the result, so no rich-text engine is
 * needed.
 */
export function TextField({ id, label, value, onChange, help, example, rows, note, plain, onEnter, onBackspaceWhenEmpty }: Props) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const pending = useRef<{ start: number; end: number } | null>(null);

  // After the new value is on screen, put the selection where the shortcut left it.
  useLayoutEffect(() => {
    const el = ref.current;
    const sel = pending.current;
    if (el && sel) {
      el.setSelectionRange(sel.start, sel.end);
      pending.current = null;
    }
  });

  const apply = (edit: TextEdit) => {
    pending.current = { start: edit.start, end: edit.end };
    // If the edit changes nothing there is no render to apply it in; do not carry it to a later one.
    setTimeout(() => (pending.current = null), 0);
    onChange(edit.value);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && onEnter && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onEnter();
      return;
    }
    if (e.key === 'Backspace' && onBackspaceWhenEmpty && e.currentTarget.value === '') {
      e.preventDefault();
      onBackspaceWhenEmpty();
      return;
    }
    if (plain) return;
    const action = shortcutFor(e, isMac);
    if (!action) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (action === 'bold') apply(toggleMark(el.value, start, end, '**'));
    else if (action === 'italic') apply(toggleMark(el.value, start, end, '*'));
    else apply(insertLink(el.value, start, end));
  };

  const common = {
    id,
    ref,
    value,
    placeholder: example ? `For example: ${example}` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    onKeyDown,
    'aria-describedby': [help ? `${id}-help` : '', note ? `${id}-note` : ''].filter(Boolean).join(' ') || undefined,
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {help && (
        <p className="field__help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {rows ? <textarea {...common} rows={rows} /> : <input type="text" {...common} />}
      {note && (
        <p className="field__note" id={`${id}-note`}>
          {note}
        </p>
      )}
    </div>
  );
}
