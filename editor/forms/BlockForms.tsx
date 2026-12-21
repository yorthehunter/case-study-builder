import {
  BLOCKS,
  DECISION_MAX_OPTIONS,
  DECISION_MIN_OPTIONS,
  DECISION_REASON_MIN_WORDS,
  GALLERY_MAX_ITEMS,
  GALLERY_MIN_ITEMS,
  KEY_METRICS_SOFT_MAX,
  LONG_PARAGRAPH_WORDS,
  addDecisionOption,
  blockIsEmpty,
  chosenIndex,
  confirmBlock,
  insertListItem,
  moveGalleryImage,
  nextId,
  removeDecisionOption,
  removeGalleryImage,
  removeListItem,
  setDecisionChoice,
  setDecisionOption,
  setKeyMetrics,
  setListItem,
  splitParagraph,
  updateBlock,
  wordCount,
  type Block,
  type BlockOf,
  type BlockPatch,
  type BlockType,
} from '../../core';
import { announce, jumpAfterRender } from '../focus';
import { addCompare, addFigures, addGallery, addToGallery } from '../images/actions';
import { DropTarget, PickButton } from '../images/Drop';
import { ImageFields } from '../images/ImageFields';
import { GALLERY_MAX, GALLERY_MIN } from '../images/intake';
import { useImageContext } from '../images/context';
import { store, useStore } from '../store/use-store';
import { addBlockTo, moveBlockBy, removeBlockFrom } from './actions';
import { RichTextField } from '../rich/RichTextField';
import { Controls } from './Controls';
import { TextField } from './TextField';
import { UrlField } from './UrlField';

/** The block types that have an add button of their own, in the order they are offered. Images have their own buttons (see AddBlock). */
export const ADDABLE_BLOCKS: readonly BlockType[] = ['paragraph', 'list', 'quote', 'decision', 'metric', 'prototype', 'break'];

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
    case 'figure':
      return (
        <ImageFields
          blockId={block.id}
          slot={{ kind: 'figure' }}
          image={block}
          idBase={`b-${block.id}`}
          captionHelp="Tell the reader what to look at. Every figure needs one."
        />
      );
    case 'compare':
      return <CompareForm block={block} />;
    case 'gallery':
      return <GalleryForm block={block} />;
    case 'decision':
      return <DecisionForm block={block} />;
    case 'metric':
      return <MetricForm block={block} />;
    case 'prototype':
      return <PrototypeForm block={block} />;
    case 'break':
      return <p className="muted block__note">A pause between parts of a long section. It has nothing to fill in.</p>;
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

// ------------------------------------------------------------------ compare

function CompareForm({ block }: { block: BlockOf<'compare'> }) {
  return (
    <>
      {(['before', 'after'] as const).map((side) => (
        <fieldset key={side} className="imgset">
          <legend>{side === 'before' ? block.beforeLabel || 'Before' : block.afterLabel || 'After'}</legend>
          <TextField
            id={`b-${block.id}-${side}-label`}
            label="Label"
            help={side === 'before' ? 'Shown above the first image. "Before" is the default.' : 'Shown above the second image. "After" is the default.'}
            plain
            value={side === 'before' ? block.beforeLabel : block.afterLabel}
            onChange={(v) => edit((d) => updateBlock<'compare'>(d, block.id, side === 'before' ? { beforeLabel: v } : { afterLabel: v }))}
          />
          <ImageFields
            blockId={block.id}
            slot={{ kind: side }}
            image={block[side]}
            idBase={`b-${block.id}-${side}`}
            name={side === 'before' ? 'Before' : 'After'}
            captionHelp="Optional: what changed between the two."
          />
        </fieldset>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ gallery

function GalleryForm({ block }: { block: BlockOf<'gallery'> }) {
  const n = block.items.length;
  const full = n >= GALLERY_MAX;
  // The same picture can appear twice in a pasted-in document; the second one still needs its own key.
  const seen = new Map<string, number>();
  return (
    <>
      <ol className="items gallery-items">
        {block.items.map((item, i) => {
          const times = seen.get(item.src) ?? 0;
          seen.set(item.src, times + 1);
          const hasWords = item.alt.trim() !== '' || item.caption.trim() !== '';
          return (
            <li key={`${item.src}#${times}`} className="gallery-item" role="group" aria-label={`Image ${i + 1} of ${n}`}>
              <div className="block__head">
                <strong>Image {i + 1}</strong>
                <span className="muted">of {n}</span>
                <Controls
                  what={`image ${i + 1}`}
                  canUp={i > 0}
                  canDown={i < n - 1}
                  canRemove={n > GALLERY_MIN_ITEMS}
                  onUp={() => {
                    edit((d) => moveGalleryImage(d, block.id, i, 'up'));
                    announce(`Image moved up. Now ${i} of ${n}.`);
                  }}
                  onDown={() => {
                    edit((d) => moveGalleryImage(d, block.id, i, 'down'));
                    announce(`Image moved down. Now ${i + 2} of ${n}.`);
                  }}
                  onRemove={() => {
                    edit((d) => removeGalleryImage(d, block.id, i));
                    announce(`Image ${i + 1} removed.`);
                  }}
                  confirmRemove={hasWords}
                  removeWarning="Remove it with its words"
                />
              </div>
              <ImageFields
                blockId={block.id}
                slot={{ kind: 'gallery', index: i }}
                image={item}
                idBase={`b-${block.id}-${i}`}
                name={`Image ${i + 1}`}
                captionHelp="Optional: what to notice on this screen."
              />
            </li>
          );
        })}
      </ol>
      <DropTarget className="drop drop--small" onFiles={(files) => void addToGallery(block.id, files)}>
        <PickButton multiple disabled={full} onFiles={(files) => void addToGallery(block.id, files)}>
          Add images
        </PickButton>
        <span className="muted">
          {full
            ? `This gallery has ${GALLERY_MAX_ITEMS} images, the most it holds.`
            : `${n} of ${GALLERY_MAX_ITEMS}. Drop more here, or choose files.`}
        </span>
      </DropTarget>
      {n <= GALLERY_MIN_ITEMS && <p className="field__note">A gallery keeps at least {GALLERY_MIN_ITEMS} images. To show fewer, use figures.</p>}
    </>
  );
}

// ----------------------------------------------------------------- decision

function DecisionForm({ block }: { block: BlockOf<'decision'> }) {
  const n = block.options.length;
  const chosen = chosenIndex(block);
  const reasonWords = wordCount(block.reason);
  const labels = block.options.map((o) => o.label.trim().toLowerCase()).filter((l) => l !== '');
  const repeated = new Set(labels).size < labels.length;
  const optionId = (i: number) => `b-${block.id}-opt-${i}`;
  return (
    <>
      <TextField
        id={`b-${block.id}-question`}
        label="The decision, as a question"
        help="The choice that had to be made."
        example="Where should rescheduling live?"
        value={block.question}
        onChange={(v) => edit((d) => updateBlock<'decision'>(d, block.id, { question: v }))}
      />
      <fieldset className="imgset options">
        <legend>
          Options you weighed ({n} of {DECISION_MAX_OPTIONS})
        </legend>
        <p className="field__help">The real alternatives, including the one you chose. Mark which one won.</p>
        <ol className="items">
          {block.options.map((option, i) => (
            <li key={i} className="option" role="group" aria-label={`Option ${i + 1} of ${n}`}>
              <TextField
                id={optionId(i)}
                label={`Option ${i + 1}`}
                plain
                example={i === 0 ? 'A Reschedule button in every reminder' : undefined}
                value={option.label}
                onChange={(v) => edit((d) => setDecisionOption(d, block.id, i, { label: v }))}
              />
              <TextField
                id={`${optionId(i)}-note`}
                label={`Note on option ${i + 1} (optional)`}
                value={option.note ?? ''}
                onChange={(v) => edit((d) => setDecisionOption(d, block.id, i, { note: v }))}
              />
              <div className="option__row">
                <label className="check">
                  <input
                    type="radio"
                    name={`b-${block.id}-choice`}
                    checked={chosen === i}
                    disabled={option.label.trim() === ''}
                    onChange={() => {
                      edit((d) => setDecisionChoice(d, block.id, i));
                      announce(`Option ${i + 1} is now the one chosen.`);
                    }}
                  />
                  This is the one I chose
                </label>
                <button
                  type="button"
                  aria-label={`Remove option ${i + 1}`}
                  aria-disabled={n <= DECISION_MIN_OPTIONS}
                  onClick={() => {
                    if (n <= DECISION_MIN_OPTIONS) return;
                    jumpAfterRender(optionId(Math.max(0, i - 1)), { scroll: false });
                    edit((d) => removeDecisionOption(d, block.id, i));
                    announce(i === chosen ? `Option ${i + 1} removed. The choice moved to the option now in its place.` : `Option ${i + 1} removed.`);
                  }}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ol>
        {repeated && <p className="imgfield__hint">Two options have the same label. The first one counts as chosen; give each its own name.</p>}
        {n <= DECISION_MIN_OPTIONS && <p className="field__note">A decision keeps at least {DECISION_MIN_OPTIONS} options: one option is not a choice.</p>}
        <button
          type="button"
          aria-disabled={n >= DECISION_MAX_OPTIONS}
          onClick={() => {
            if (n >= DECISION_MAX_OPTIONS) return;
            jumpAfterRender(optionId(n), { scroll: false });
            edit((d) => addDecisionOption(d, block.id));
          }}
        >
          Add an option
        </button>
        {n >= DECISION_MAX_OPTIONS && <p className="field__note">Five is the most. Keep the alternatives that were real.</p>}
      </fieldset>
      <TextField
        id={`b-${block.id}-reason`}
        label="Why it won"
        help="Name the evidence or the constraint, not just the preference."
        example="Four of six testers never scrolled to the footer link, but all six tapped a button in the reminder."
        rows={3}
        value={block.reason}
        onChange={(v) => edit((d) => updateBlock<'decision'>(d, block.id, { reason: v }))}
        note={
          reasonWords < DECISION_REASON_MIN_WORDS
            ? 'Say why you chose it, naming the evidence or constraint.'
            : `${reasonWords} words.`
        }
      />
      <TextField
        id={`b-${block.id}-tradeoff`}
        label="What it cost (optional)"
        help="What you gave up by choosing it. Honest tradeoffs read as judgment."
        rows={2}
        value={block.tradeoff ?? ''}
        onChange={(v) => edit((d) => updateBlock<'decision'>(d, block.id, { tradeoff: v }))}
      />
    </>
  );
}

// ------------------------------------------------------------------- metric

function MetricForm({ block }: { block: BlockOf<'metric'> }) {
  const keyMetrics = useStore().current?.frame.keyMetrics ?? [];
  const notes = useImageContext().hints.get(block.id) ?? [];
  const featured = keyMetrics.includes(block.id);
  const full = !featured && keyMetrics.length >= KEY_METRICS_SOFT_MAX;
  const set = (patch: BlockPatch<'metric'>) => edit((d) => updateBlock<'metric'>(d, block.id, patch));
  return (
    <>
      <TextField
        id={`b-${block.id}-value`}
        label="The number"
        help="As it should read, kept short, copied from your own notes. Never an estimate."
        example="−23%"
        plain
        value={block.value}
        onChange={(v) => set({ value: v })}
      />
      {notes.map((n) => (
        <p key={n} className="imgfield__hint">
          {n}
        </p>
      ))}
      <TextField
        id={`b-${block.id}-label`}
        label="What was measured"
        example="Appointment no-shows"
        plain
        value={block.label}
        onChange={(v) => set({ label: v })}
      />
      <TextField
        id={`b-${block.id}-baseline`}
        label="Compared to (optional)"
        help="A number without a baseline means little."
        example="from 14.2% the quarter before"
        plain
        value={block.baseline ?? ''}
        onChange={(v) => set({ baseline: v })}
      />
      <TextField
        id={`b-${block.id}-period`}
        label="Over what time (optional)"
        example="first quarter after launch"
        plain
        value={block.period ?? ''}
        onChange={(v) => set({ period: v })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={featured}
          disabled={full}
          onChange={(e) =>
            edit((d) => setKeyMetrics(d, e.target.checked ? [...d.frame.keyMetrics, block.id] : d.frame.keyMetrics.filter((id) => id !== block.id)))
          }
        />
        Feature this at the top of the page
      </label>
      {full && <p className="field__note">Three are already featured. Untick one in the Key metrics card to choose this one.</p>}
      <p className="field__note">Metrics placed one after another show together as one row.</p>
    </>
  );
}

// ---------------------------------------------------------------- prototype

function PrototypeForm({ block }: { block: BlockOf<'prototype'> }) {
  const set = (patch: BlockPatch<'prototype'>) => edit((d) => updateBlock<'prototype'>(d, block.id, patch));
  return (
    <>
      <UrlField
        id={`b-${block.id}-url`}
        label="Address"
        help="A link to a live prototype or product that anyone can open."
        example="https://www.figma.com/proto/..."
        value={block.url}
        onCommit={(url) => set({ url })}
      />
      <TextField
        id={`b-${block.id}-title`}
        label="Title"
        help="What the reader will open."
        example="Try the new rescheduling flow"
        plain
        value={block.title}
        onChange={(v) => set({ title: v })}
      />
      <TextField
        id={`b-${block.id}-note`}
        label="Where to click (optional)"
        help="One line, so they do not have to hunt."
        example="Tap “Reschedule” on the first reminder."
        value={block.note ?? ''}
        onChange={(v) => set({ note: v })}
      />
      <label className="check">
        <input type="checkbox" checked={block.embed === true} onChange={(e) => set({ embed: e.target.checked ? true : undefined })} />
        Show it on the page itself, not as a link
      </label>
      {block.embed === true && (
        <p className="field__note">
          Many sites refuse to be shown inside another page. If the frame stays blank, switch this off and the reader gets a link.
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- add a block

/** The buttons that add a block to the end of a section. */
export function AddBlock({ sectionId, sectionLabel }: { sectionId: string; sectionLabel: string }) {
  return (
    <div className="add" id={`add-${sectionId}`} role="group" aria-label={`Add a block to ${sectionLabel}`}>
      <p className="add__title">Add a block</p>
      <div className="add__grid">
        {ADDABLE_BLOCKS.map((type) => (
          <button key={type} type="button" onClick={() => addBlockTo(sectionId, type)}>
            <strong>{BLOCKS[type].label}</strong>
            <span>{BLOCKS[type].description}</span>
          </button>
        ))}
      </div>
      <p className="add__title">Add an image</p>
      <DropTarget className="drop" onFiles={(files) => void addFigures(sectionId, files)}>
        <p className="drop__text">Drop an image here, paste one, or choose a file. Each file becomes a figure.</p>
        <PickButton multiple label={`Choose images to add to ${sectionLabel}`} onFiles={(files) => void addFigures(sectionId, files)}>
          Choose images
        </PickButton>
      </DropTarget>
      <div className="add__grid">
        <PickButton multiple onFiles={(files) => void addCompare(sectionId, files)}>
          <strong>{BLOCKS.compare.label}</strong>
          <span>Choose 2 images, the before first.</span>
        </PickButton>
        <PickButton multiple onFiles={(files) => void addGallery(sectionId, files)}>
          <strong>{BLOCKS.gallery.label}</strong>
          <span>
            Choose {GALLERY_MIN} to {GALLERY_MAX} related screens together.
          </span>
        </PickButton>
      </div>

    </div>
  );
}
