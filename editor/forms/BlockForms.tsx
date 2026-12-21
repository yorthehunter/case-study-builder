import {
  BLOCKS,
  LONG_PARAGRAPH_WORDS,
  blockIsEmpty,
  confirmBlock,
  insertListItem,
  nextId,
  removeListItem,
  setListItem,
  splitParagraph,
  updateBlock,
  wordCount,
  type Block,
  type BlockOf,
  type BlockType,
} from '../../core';
import { jumpAfterRender } from '../focus';
import { store } from '../store/use-store';
import { addBlockTo, moveBlockBy, removeBlockFrom } from './actions';
import { RichTextField } from '../rich/RichTextField';
import { Controls } from './Controls';
import { TextField } from './TextField';

/** The block types that have a form so far. The others can be moved and removed, not edited. */
export const EDITABLE_BLOCKS: readonly BlockType[] = ['paragraph', 'list', 'quote', 'break'];

const edit = store.edit;

interface BlockCardProps {
  block: Block;
  sectionId: string;
  index: number;
  count: number;
}

/** One block in a section: its form, and move and remove. */
export function BlockCard({ block, sectionId, index, count }: BlockCardProps) {
  const label = BLOCKS[block.type].label;
  return (
    <div className="block" id={`block-${block.id}`} role="group" aria-label={`${label}, ${index + 1} of ${count}`}>
      <div className="block__head">
        <strong>{label}</strong>
        <span className="muted">
          {index + 1} of {count}
        </span>
        <Controls
          what={label.toLowerCase()}
          canUp={index > 0}
          canDown={index < count - 1}
          onUp={() => moveBlockBy(block.id, 'up', label)}
          onDown={() => moveBlockBy(block.id, 'down', label)}
          onRemove={() => removeBlockFrom(sectionId, block.id, label)}
          confirmRemove={!blockIsEmpty(block)}
          removeWarning="Remove it for good"
        />
      </div>
      <BlockProvenance block={block} />
      <BlockBody block={block} />
    </div>
  );
}

function BlockProvenance({ block }: { block: Block }) {
  if (block.status === 'confirmed') return null;
  if (block.status === 'needsInput') {
    return <p className="prov prov--needs">Waiting for a fact only you know. Fill it in and this note goes away.</p>;
  }
  return (
    <p className="prov prov--draft">
      Drafted by {block.origin === 'ai' ? 'an AI tool' : 'an import'}. Check it, then confirm.
      <button type="button" onClick={() => edit((d) => confirmBlock(d, block.id))}>
        Confirm
      </button>
    </p>
  );
}

function BlockBody({ block }: { block: Block }) {
  switch (block.type) {
    case 'paragraph':
      return <ParagraphForm block={block} />;
    case 'list':
      return <ListForm block={block} />;
    case 'quote':
      return <QuoteForm block={block} />;
    case 'break':
      return <p className="muted block__note">A pause between parts of a long section. It has nothing to fill in.</p>;
    default:
      return <ReadOnlySummary block={block} />;
  }
}

// ---------------------------------------------------------------- paragraph

/** Add `?plain` to the address to get the plain text box back, for comparing the two. */
const PLAIN_PARAGRAPHS = typeof location !== 'undefined' && new URLSearchParams(location.search).has('plain');

function ParagraphForm({ block }: { block: BlockOf<'paragraph'> }) {
  const words = wordCount(block.text);
  const long = words > LONG_PARAGRAPH_WORDS;
  const note = long
    ? `${words} words. Long paragraphs are hard to read on a phone: consider splitting it (under ${LONG_PARAGRAPH_WORDS} words reads best).`
    : `${words} ${words === 1 ? 'word' : 'words'}.`;
  const set = (v: string) => edit((d) => updateBlock<'paragraph'>(d, block.id, { text: v }));

  if (PLAIN_PARAGRAPHS) {
    return <TextField id={`b-${block.id}-text`} label="Text" rows={5} value={block.text} onChange={set} note={note} />;
  }
  return (
    <RichTextField
      id={`b-${block.id}-text`}
      label="Text"
      value={block.text}
      onChange={set}
      note={note}
      onSplit={(before, after) => {
        const doc = store.getState().current;
        if (!doc) return;
        const id = nextId(doc, 'b');
        jumpAfterRender(`b-${id}-text`, { scroll: false });
        edit((d) => splitParagraph(d, block.id, before, after, id));
      }}
    />
  );
}

// --------------------------------------------------------------------- list

function ListForm({ block }: { block: BlockOf<'list'> }) {
  const itemId = (i: number) => `b-${block.id}-item-${i}`;
  return (
    <>
      <ol className="items">
        {block.items.map((text, i) => (
          <li key={i} className="items__row">
            <TextField
              id={itemId(i)}
              label={`Item ${i + 1}`}
              value={text}
              onChange={(v) => edit((d) => setListItem(d, block.id, i, v))}
              onEnter={() => {
                jumpAfterRender(itemId(i + 1), { scroll: false });
                edit((d) => insertListItem(d, block.id, i + 1));
              }}
              onBackspaceWhenEmpty={
                block.items.length > 1
                  ? () => {
                      jumpAfterRender(itemId(Math.max(0, i - 1)), { scroll: false });
                      edit((d) => removeListItem(d, block.id, i));
                    }
                  : undefined
              }
            />
            <button
              type="button"
              aria-label={`Remove item ${i + 1}`}
              aria-disabled={block.items.length <= 1}
              onClick={() => {
                if (block.items.length <= 1) return;
                jumpAfterRender(itemId(Math.max(0, i - 1)), { scroll: false });
                edit((d) => removeListItem(d, block.id, i));
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => {
          jumpAfterRender(itemId(block.items.length), { scroll: false });
          edit((d) => insertListItem(d, block.id, block.items.length));
        }}
      >
        Add an item
      </button>
      <p className="field__note">Press Enter in an item to start the next one. Backspace in an empty item removes it.</p>
      <div className="field">
        <label htmlFor={`b-${block.id}-style`}>Style</label>
        <select
          id={`b-${block.id}-style`}
          value={block.style}
          onChange={(e) => edit((d) => updateBlock<'list'>(d, block.id, { style: e.target.value === 'numbered' ? 'numbered' : 'bullet' }))}
        >
          <option value="bullet">Bulleted</option>
          <option value="numbered">Numbered</option>
        </select>
      </div>
    </>
  );
}

// -------------------------------------------------------------------- quote

function QuoteForm({ block }: { block: BlockOf<'quote'> }) {
  return (
    <>
      <TextField
        id={`b-${block.id}-text`}
        label="Quote"
        help="The words as spoken or written. Never invent a quote."
        rows={3}
        value={block.text}
        onChange={(v) => edit((d) => updateBlock<'quote'>(d, block.id, { text: v }))}
      />
      <TextField
        id={`b-${block.id}-speaker`}
        label="Who said it"
        help="By role rather than by name."
        example="Clinic operations lead"
        plain
        value={block.speaker}
        onChange={(v) => edit((d) => updateBlock<'quote'>(d, block.id, { speaker: v }))}
      />
    </>
  );
}

// ------------------------------------------------------- blocks without a form yet

function summaryOf(block: Block): string {
  switch (block.type) {
    case 'decision':
      return block.question || 'A decision with no question yet';
    case 'metric':
      return [block.value, block.label].filter(Boolean).join(' ') || 'A metric with no value yet';
    case 'prototype':
      return block.title || block.url || 'A prototype with no title yet';
    case 'figure':
      return block.caption || block.alt || 'An image';
    case 'compare':
      return `${block.beforeLabel} and ${block.afterLabel}`;
    case 'gallery':
      return `${block.items.length} images`;
    default:
      return '';
  }
}

function ReadOnlySummary({ block }: { block: Block }) {
  return (
    <div className="block__readonly">
      <p>{summaryOf(block)}</p>
      <p className="muted">
        {BLOCKS[block.type].label} blocks can be edited in a later update. For now you can move or remove it, and the page
        shows it as written.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- add a block

/** The buttons that add a block to the end of a section. */
export function AddBlock({ sectionId, sectionLabel }: { sectionId: string; sectionLabel: string }) {
  return (
    <div className="add" id={`add-${sectionId}`} role="group" aria-label={`Add a block to ${sectionLabel}`}>
      <p className="add__title">Add a block</p>
      <div className="add__grid">
        {EDITABLE_BLOCKS.map((type) => (
          <button key={type} type="button" onClick={() => addBlockTo(sectionId, type)}>
            <strong>{BLOCKS[type].label}</strong>
            <span>{BLOCKS[type].description}</span>
          </button>
        ))}
      </div>
      <p className="field__note">Images, decisions, metrics and prototypes can be added in later updates.</p>
    </div>
  );
}
