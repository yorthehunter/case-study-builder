import { useRef, useState, type ReactNode } from 'react';
import { ACCEPT_ATTRIBUTE } from './intake';

const hasFiles = (dt: DataTransfer | null) => !!dt && Array.from(dt.types).includes('Files');

/** The files in a list, in order. Not filtered: a file that is not a usable image is explained to the writer, not silently skipped. */
export const filesOf = (list: ArrayLike<File> | null | undefined): File[] => Array.from(list ?? []);

interface TargetProps {
  onFiles: (files: File[]) => void;
  className?: string;
  children: ReactNode;
}

/** An area that takes files dropped on it, and shows that it will. */
export function DropTarget({ onFiles, className = '', children }: TargetProps) {
  const [over, setOver] = useState(false);
  // dragenter and dragleave also fire for every child element; count them so the highlight does not flicker.
  const depth = useRef(0);
  return (
    <div
      className={`${className}${over ? ' is-over' : ''}`}
      onDragEnter={(e) => {
        if (!hasFiles(e.dataTransfer)) return;
        depth.current++;
        setOver(true);
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDragOver={(e) => {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = filesOf(e.dataTransfer.files);
        if (files.length > 0) onFiles(files);
      }}
    >
      {children}
    </div>
  );
}

interface PickProps {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  className?: string;
  /** What the button does, for screen readers, when its visible text is not enough. */
  label?: string;
  disabled?: boolean;
  children: ReactNode;
}

/** A button that opens the file picker. The chosen files go to `onFiles`. */
export function PickButton({ onFiles, multiple, className, label, disabled, children }: PickProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && input.current?.click()}
      >
        {children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        tabIndex={-1}
        accept={ACCEPT_ATTRIBUTE}
        multiple={multiple}
        onChange={(e) => {
          const files = filesOf(e.target.files);
          e.target.value = ''; // so choosing the same file again still counts
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}
