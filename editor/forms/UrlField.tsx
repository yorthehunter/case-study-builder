import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isSafeUrl } from '../../core';
import { cleanUrl } from '../rich/RichTextField';

interface Props {
  id: string;
  label: string;
  value: string;
  /** Called with the address once the writer is done with the field (leaves it, or presses Enter). */
  onCommit: (url: string) => void;
  help?: ReactNode;
  example?: string;
  /** The line under the field while the address is fine. */
  note?: string;
}

/**
 * A web address field that hands over its value when the writer is finished, not
 * on every key. A half-typed address would otherwise be sent to the preview
 * letter by letter, and a prototype shown inline would try to load each one.
 * A bare "example.com" gets https:// in front, as links in text do.
 */
export function UrlField({ id, label, value, onCommit, help, example, note = 'The preview updates when you leave this field.' }: Props) {
  const [draft, setDraft] = useState(value);
  const editing = useRef(false);

  // Follow the document when it changes from outside (another case study opened, a value restored).
  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);

  const commit = () => {
    editing.current = false;
    const next = cleanUrl(draft) ?? draft.trim();
    setDraft(next);
    if (next !== value) onCommit(next);
  };

  const unsafe = draft.trim() !== '' && !isSafeUrl(cleanUrl(draft) ?? draft);
  const describedBy = [help ? `${id}-help` : '', `${id}-note`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {help && (
        <p className="field__help" id={`${id}-help`}>
          {help}
        </p>
      )}
      <input
        id={id}
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={draft}
        placeholder={example ? `For example: ${example}` : undefined}
        aria-describedby={describedBy}
        aria-invalid={unsafe || undefined}
        onFocus={() => (editing.current = true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      <p className="field__note" id={`${id}-note`}>
        {unsafe ? 'Use an address starting with https:// or http://.' : note}
      </p>
    </div>
  );
}
