import { Extension } from '@tiptap/core';
import Bold from '@tiptap/extension-bold';
import Code from '@tiptap/extension-code';
import Document from '@tiptap/extension-document';
import Italic from '@tiptap/extension-italic';
import Link from '@tiptap/extension-link';
import Text from '@tiptap/extension-text';
import { UndoRedo } from '@tiptap/extensions';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { isSafeUrl } from '../../core/inline';
import { toDoc, toMarkdown, type RichDoc } from './markdown';

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: ReactNode;
  /** A sample answer, shown while the field is empty. */
  example?: string;
  note?: ReactNode;
  /** Enter splits the text at the cursor: the first half stays, the second goes to the next block. */
  onSplit?: (before: string, after: string) => void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

/**
 * What the field can hold, and nothing else: one run of text with four marks.
 * No paragraphs, headings, lists, images or tables exist in this schema, so
 * pasted content is flattened to text plus these marks.
 */
const InlineDocument = Document.extend({ content: 'inline*' });
// The reader allows code inside bold, italic and links, so code does not exclude the other marks.
const InlineCode = Code.extend({ excludes: '' });

const BLOCK_TAGS = 'p,div,li,ul,ol,h1,h2,h3,h4,h5,h6,blockquote,pre,section,article,header,footer,table,thead,tbody,tr,td,th';

/**
 * Pasted HTML with its block structure removed: each block ends with a space and
 * line breaks become spaces, so "<p>One</p><p>Two</p>" pastes as "One Two". The
 * schema then drops whatever marks and elements the field does not allow.
 * (Done on the DOM because the parser ignores spaces between blocks.)
 */
export function flattenBlocks(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.body.querySelectorAll('script,style,template').forEach((n) => n.remove());
  doc.body.querySelectorAll('br').forEach((n) => n.replaceWith(' '));
  // Innermost first, so nested blocks unwrap cleanly.
  [...doc.body.querySelectorAll(BLOCK_TAGS)].reverse().forEach((el) => el.replaceWith(...el.childNodes, ' '));
  return doc.body.innerHTML;
}

/** Add a scheme to what looks like a web address, so "example.com" works. Returns null when it is not allowed. */
export function cleanUrl(raw: string): string | null {
  let url = raw.trim();
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(url) && !/^(https?:|mailto:)/i.test(url)) url = `https://${url}`;
  return isSafeUrl(url) ? url : null;
}

/**
 * A text field for the reader's inline syntax, edited in place: select text for
 * a small bar with bold, italic, code and link, or use the keyboard (Cmd/Ctrl+B,
 * I, E and K). It stores exactly what the plain field stored (`**bold**`,
 * `*italic*`, `` `code` ``, `[text](address)`), so nothing else in the app
 * knows it is there.
 */
export function RichTextField({ id, label, value, onChange, help, example, note, onSplit }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [focusWithin, setFocusWithin] = useState(false);
  const [linking, setLinking] = useState(false);
  const [bar, setBar] = useState({ left: 0, top: 0 });

  // The last text this field read or wrote, so an echo of its own edit is not loaded back in.
  const synced = useRef(value);
  // The editor is built once, so it reads the latest callbacks through here.
  const latest = useRef({ onChange, onSplit, openLink: () => {} });
  latest.current.onChange = onChange;
  latest.current.onSplit = onSplit;

  const editor = useEditor({
    extensions: [
      InlineDocument,
      Text,
      Bold,
      Italic,
      InlineCode,
      Link.configure({
        openOnClick: false,
        autolink: false,
        defaultProtocol: 'https',
        isAllowedUri: (url) => isSafeUrl(url),
        HTMLAttributes: { rel: null, target: null },
      }),
      UndoRedo,
      Extension.create({
        name: 'fieldKeys',
        addKeyboardShortcuts() {
          return {
            Enter: ({ editor }) => {
              if (editor.view.composing) return false;
              const split = latest.current.onSplit;
              if (split) {
                const { doc, selection } = editor.state;
                split(toMarkdown(doc.cut(0, selection.from).toJSON() as RichDoc), toMarkdown(doc.cut(selection.to).toJSON() as RichDoc));
              }
              return true; // a paragraph has no line breaks: Enter either splits it or does nothing
            },
            'Shift-Enter': () => true,
            'Mod-k': () => {
              latest.current.openLink();
              return true;
            },
          };
        },
      }),
    ],
    content: toDoc(value),
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': `${id}-label`,
        ...(example ? { 'aria-placeholder': `For example: ${example}` } : {}),
        class: 'rich__editor',
        spellcheck: 'true',
      },
      // Pasted text becomes one run: line breaks and block boundaries turn into spaces.
      transformPastedText: (text) => text.replace(/\s*\n+\s*/g, ' '),
      transformPastedHTML: flattenBlocks,
    },
    onUpdate: ({ editor }) => {
      const text = toMarkdown(editor.getJSON() as RichDoc);
      synced.current = text;
      latest.current.onChange(text);
    },
  });

  // Text that changed from outside (an import, a reset) is loaded; the field's own edits come back equal and are skipped.
  useEffect(() => {
    if (!editor || value === synced.current) return;
    synced.current = value;
    editor.commands.setContent(toDoc(value), { emitUpdate: false });
  }, [editor, value]);

  const linkActive = !!editor?.isActive('link');
  const hasSelection = !!editor && !editor.state.selection.empty;
  const show = !!editor && focusWithin && (hasSelection || linkActive || linking);

  // Keep the bar above the selection.
  useEffect(() => {
    if (!editor || !show || !wrapRef.current) return;
    const { from, to } = editor.state.selection;
    const a = editor.view.coordsAtPos(from);
    const b = editor.view.coordsAtPos(to);
    const box = wrapRef.current.getBoundingClientRect();
    const half = linking ? 170 : 100;
    const left = Math.min(Math.max((a.left + b.right) / 2 - box.left, half), Math.max(half, box.width - half));
    const next = { left: Math.round(left), top: Math.round(Math.min(a.top, b.top) - box.top) };
    // Only when it moved: setting state on every render would loop.
    setBar((prev) => (prev.left === next.left && prev.top === next.top ? prev : next));
  });

  if (editor) {
    latest.current.openLink = () => {
      if (editor.state.selection.empty && !editor.isActive('link')) {
        // Nothing selected: make a link out of placeholder text, selected so typing replaces it.
        const at = editor.state.selection.from;
        editor.chain().focus().insertContent('link text').setTextSelection({ from: at, to: at + 9 }).run();
      }
      setLinking(true);
    };
  }

  return (
    <div className="field rich" ref={wrapRef}>
      <span className="rich__label" id={`${id}-label`} onClick={() => editor?.commands.focus()}>
        {label}
      </span>
      {help && (
        <p className="field__help" id={`${id}-help`}>
          {help}
        </p>
      )}
      <div
        className="rich__box"
        onFocus={() => setFocusWithin(true)}
        onBlur={(e) => {
          if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) {
            setFocusWithin(false);
            setLinking(false);
          }
        }}
      >
        <EditorContent editor={editor} />
        {editor?.isEmpty && example && (
          <div className="rich__placeholder" aria-hidden="true">
            For example: {example}
          </div>
        )}
      </div>
      {editor && show && (
        <FormatBar
          editor={editor}
          left={bar.left}
          top={bar.top}
          linking={linking}
          onLink={() => (linking ? setLinking(false) : latest.current.openLink())}
          onDone={() => {
            setLinking(false);
            editor.commands.focus();
          }}
        />
      )}
      {note && (
        <p className="field__note" id={`${id}-note`}>
          {note}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the bar

interface BarProps {
  editor: Editor;
  left: number;
  top: number;
  linking: boolean;
  onLink: () => void;
  onDone: () => void;
}

export function FormatBar({ editor, left, top, linking, onLink, onDone }: BarProps) {
  const toggles = [
    { name: 'bold', label: 'Bold', face: <strong>B</strong>, keys: `${MOD}B`, run: () => editor.chain().focus().toggleBold().run() },
    { name: 'italic', label: 'Italic', face: <em>I</em>, keys: `${MOD}I`, run: () => editor.chain().focus().toggleItalic().run() },
    { name: 'code', label: 'Code', face: <code>{'</>'}</code>, keys: `${MOD}E`, run: () => editor.chain().focus().toggleCode().run() },
  ];
  return (
    <div
      className="rich__bar"
      role="toolbar"
      aria-label="Format text"
      style={{ left, top }}
      // Pressing a button must not take the selection away from the text.
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onDone();
        }
      }}
    >
      {toggles.map((t) => (
        <button key={t.name} type="button" aria-label={t.label} title={`${t.label} (${t.keys})`} aria-pressed={editor.isActive(t.name)} aria-keyshortcuts={t.keys.replace('⌘', 'Meta+')} onClick={t.run}>
          {t.face}
        </button>
      ))}
      <button type="button" aria-label="Link" title={`Link (${MOD}K)`} aria-pressed={editor.isActive('link')} aria-expanded={linking} onClick={onLink}>
        <span aria-hidden="true">↗</span>
      </button>
      {linking && <LinkForm editor={editor} onDone={onDone} />}
    </div>
  );
}

function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const current = (editor.getAttributes('link').href as string | undefined) ?? '';
  const [url, setUrl] = useState(current);
  const [problem, setProblem] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);

  const apply = (e: FormEvent) => {
    e.preventDefault();
    const clean = cleanUrl(url);
    if (!clean) {
      setProblem('Use a web address (https://…), an email link (mailto:…), or a # link to a section.');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: clean }).run();
    onDone();
  };

  return (
    <form className="rich__link" onSubmit={apply}>
      <input
        ref={input}
        type="text"
        inputMode="url"
        aria-label="Link address"
        aria-invalid={!!problem}
        aria-describedby={problem ? 'rich-link-problem' : undefined}
        placeholder="https://"
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setProblem('');
        }}
      />
      <button type="submit">Apply</button>
      {current && (
        <button
          type="button"
          onClick={() => {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            onDone();
          }}
        >
          Remove
        </button>
      )}
      {problem && (
        <p className="rich__problem" id="rich-link-problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
