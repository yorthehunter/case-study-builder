import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { SECTIONS, blockIsEmpty, type CaseStudyDoc, type Checklist, type PublishWarning } from '../../core';
import { addSectionOfKind, moveSectionBy, removeSectionOf } from '../forms/actions';
import { AddBlock } from '../forms/BlockForms';
import { AddSection } from './AddSection';
import { panelId } from './anchors';
import { resolveHelp } from './help';
import { RowIcon } from './Icons';
import { removeAsksFirst, rowActions, type Card, type CardId, type RailModel, type Row, type RowKey } from './model';
import { HelpCard, Warnings } from './RailFoot';
import { confirmRow, moveRow, removeRow, RowPanel } from './RowPanel';
import { RowMenu } from './RowMenu';
import type { Selection } from './selection';

interface Props {
  doc: CaseStudyDoc;
  model: RailModel;
  checklist: Checklist;
  images: Map<string, string>;
  selection: Selection;
  onSelect: (card: Card) => void;
  onToggle: (card: Card, row: Row) => void;
  onClose: () => void;
  /** An item moved: the preview should follow it. */
  onMoved: (row: RowKey) => void;
  onMovedSection: (card: CardId) => void;
  /** Open a row from somewhere other than itself, as from a warning. */
  onOpen: (card: Card, row: Row, warning: PublishWarning) => void;
}

/**
 * The outline of the page: a card for each part of it, a row for each item.
 * Picking a card shows that part in the preview. Opening a row edits it, one at
 * a time (D-097).
 */
export function Rail({ doc, model, checklist, images, selection, onSelect, onToggle, onClose, onMoved, onMovedSection, onOpen }: Props) {
  const { progress, readyToPublish, strong } = checklist;
  const left = progress.required.total - progress.required.covered;
  // The picker that is showing: a section's id for blocks, "line:<n>" for sections. Opening an item puts it away.
  const [adding, setAdding] = useState<string | null>(null);
  useEffect(() => setAdding(null), [selection.open]);
  const toggleAdding = (which: string) => setAdding((now) => (now === which ? null : which));
  let sectionsAbove = 0;

  return (
    <nav
      className="outline"
      aria-label="Outline"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || (!selection.open && !adding)) return;
        // A menu or the link form that used the key marks it. So does the rich text editor, for every Escape, without using it.
        const fromTextEditor = (e.target as HTMLElement).classList.contains('rich__editor');
        if (e.defaultPrevented && !fromTextEditor) return;
        e.preventDefault();
        // Leaving the field first, so one that saves when left (a web address) does.
        (document.activeElement as HTMLElement | null)?.blur();
        const back = adding ? `add-button-${adding}` : `row-${selection.open}`;
        if (adding) setAdding(null);
        else onClose();
        requestAnimationFrame(() => document.getElementById(back)?.focus());
      }}
    >
      <div className="outline__scroll">
        <div className="outline__summary" role="status">
          <strong>
            {strong ? 'Strong: everything is covered' : readyToPublish ? 'Ready to publish' : `${left} required ${left === 1 ? 'part' : 'parts'} left`}
          </strong>
          <span className="muted">
            Required {progress.required.covered} of {progress.required.total} · Recommended {progress.recommended.covered} of{' '}
            {progress.recommended.total}
          </span>
        </div>
        {model.cards.map((card, index) => {
          // Sections can go anywhere between the summary card and the footer card.
          const at = sectionsAbove;
          if (card.sectionId) sectionsAbove++;
          return (
            <Fragment key={card.id}>
              {card.id !== 'header' && card.id !== 'page' && model.addable.length > 0 && (
                // Named by the card below it: the lines either side of a placeholder add at the same place.
                <AddSection
                  id={`line:${card.id}`}
                  before={card.name}
                  at={at}
                  addable={model.addable}
                  open={adding === `line:${card.id}`}
                  onToggle={() => toggleAdding(`line:${card.id}`)}
                />
              )}
              <OutlineCard
                card={card}
                selected={card.id === selection.card}
                onSelect={() => onSelect(card)}
                menu={card.sectionId && <SectionMenu doc={doc} model={model} index={index} card={card} onMoved={onMovedSection} />}
              >
                {card.rows.length > 0 && (
                  <ul className="ocard__rows">
                    {card.rows.map((row) => (
                      <OutlineRow
                        key={row.key}
                        card={card}
                        row={row}
                        open={row.key === selection.open}
                        onToggle={() => onToggle(card, row)}
                        menu={
                          rowActions(doc, row).length > 0 && (
                            <RowMenu
                              what={row.name}
                              actions={rowActions(doc, row)}
                              canUp={row.canMoveUp}
                              canDown={row.canMoveDown}
                              asksFirst={removeAsksFirst(doc, row)}
                              onMove={(direction) => {
                                moveRow(row, direction);
                                onMoved(row.key);
                              }}
                              onRemove={() => removeRow(card, row)}
                              onConfirm={() => confirmRow(row)}
                            />
                          )
                        }
                      >
                        <RowPanel doc={doc} images={images} card={card} row={row} />
                      </OutlineRow>
                    ))}
                  </ul>
                )}
                {card.sectionId && (
                  <div id={`add-${card.sectionId}`} className="ocard__add">
                    <button
                      type="button"
                      id={`add-button-${card.sectionId}`}
                      aria-label={`Add a block to ${card.name}`}
                      aria-expanded={adding === card.sectionId}
                      onClick={() => toggleAdding(card.sectionId!)}
                    >
                      <span className="plus" aria-hidden="true">+</span>
                      Add a block
                    </button>
                    {adding === card.sectionId && <AddBlock sectionId={card.sectionId} sectionLabel={card.name} />}
                  </div>
                )}
                {!card.present && card.sectionKind && (
                  <div className="ocard__add">
                    <button type="button" aria-label={`Add section: ${SECTIONS[card.sectionKind].label}`} onClick={() => addSectionOfKind(card.sectionKind!, at)}>
                      <span className="plus" aria-hidden="true">+</span>
                      Add section
                    </button>
                  </div>
                )}
              </OutlineCard>
            </Fragment>
          );
        })}
      </div>
      <div className="outline__foot">
        <Warnings model={model} checklist={checklist} onOpen={onOpen} />
        <HelpCard help={resolveHelp(doc, checklist, model, selection)} />
      </div>
    </nav>
  );
}

/** Move and remove for a whole section (D-107). */
function SectionMenu({
  doc,
  model,
  index,
  card,
  onMoved,
}: {
  doc: CaseStudyDoc;
  model: RailModel;
  index: number;
  card: Card;
  onMoved: (card: CardId) => void;
}) {
  const blocks = doc.sections.find((s) => s.id === card.sectionId)?.blocks ?? [];
  const n = blocks.length;
  // A Required or Recommended section leaves a placeholder behind; an optional one leaves nothing, so go to the card above.
  const after = card.tier === 'optional' ? model.cards[index - 1]!.id : card.id;
  return (
    <RowMenu
      what={`${card.name} section`}
      actions={['up', 'down', 'remove']}
      canUp={card.canMoveUp}
      canDown={card.canMoveDown}
      asksFirst={blocks.some((b) => !blockIsEmpty(b))}
      removeWarning={`Remove it with ${n} ${n === 1 ? 'block' : 'blocks'}`}
      onMove={(direction) => {
        moveSectionBy(card.sectionId!, direction, card.name);
        onMoved(card.id);
      }}
      onRemove={() => removeSectionOf(card.sectionId!, card.name, cardButtonId(after))}
    />
  );
}

const cardButtonId = (id: CardId) => `outline-${id.replace(':', '-')}`;

function OutlineCard({
  card,
  selected,
  onSelect,
  menu,
  children,
}: {
  card: Card;
  selected: boolean;
  onSelect: () => void;
  menu: ReactNode;
  children: ReactNode;
}) {
  const id = cardButtonId(card.id);
  return (
    // The head of the card is the pointer target; the button in its heading is the keyboard one, and its click lands here too.
    <section
      className={`ocard${selected ? ' is-selected' : ''}${card.present ? '' : ' ocard--absent'}`}
      aria-labelledby={id}
      data-paste-section={card.sectionId}
      onClick={onSelect}
    >
      <div className="ocard__head">
        <h2 className="ocard__title">
          <button type="button" id={id} aria-current={selected ? 'true' : undefined}>
            {card.name}
          </button>
        </h2>
        {menu && <div onClick={(e) => e.stopPropagation()}>{menu}</div>}
      </div>
      {selected && card.guidance && <p className="ocard__guidance">{card.guidance}</p>}
      {!card.present && <p className="ocard__empty">Not in this case study yet, {card.tier}</p>}
      {card.emptyNote && <p className="ocard__empty">{card.emptyNote}</p>}
      {/* Clicks in the rows and their editors are about that item, not a fresh pick of the card. */}
      <div className="ocard__body" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </section>
  );
}

function OutlineRow({
  card,
  row,
  open,
  onToggle,
  menu,
  children,
}: {
  card: Card;
  row: Row;
  open: boolean;
  onToggle: () => void;
  menu: ReactNode;
  children: ReactNode;
}) {
  const flags = [row.needsInput && 'needs input', row.draft && 'to confirm', row.empty && 'empty'].filter(Boolean);
  const head = useRef<HTMLButtonElement>(null);
  const panel = panelId(card, row);
  // The item that was open above may have closed and carried this one out of view.
  // The whole item, so its box is not left below the edge; a taller one starts at the top.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => head.current?.closest('li')?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  return (
    <li className={`orow${open ? ' is-open' : ''}${row.empty || (row.status && row.status !== 'covered') ? ' is-empty' : ''}`} data-paste={row.type === 'cover' || row.type === 'hero' ? row.type : undefined}>
      <div className="orow__head">
        <button
          ref={head}
          type="button"
          id={`row-${row.key}`}
          className="orow__toggle"
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          onClick={onToggle}
        >
          <RowIcon type={row.type} />
          <span className="orow__name">{row.name}</span>
          {flags.length > 0 && <span className="orow__flags">{flags.join(', ')}</span>}
          {row.status === 'covered' ? (
            <span className="orow__status orow__status--covered">
              <span aria-hidden="true">✓</span>
              <span className="sr-only">covered</span>
            </span>
          ) : (
            row.status && <span className="orow__status">{row.status}</span>
          )}
        </button>
      </div>
      {open && (
        <div id={panel} className="orow__panel" role="group" aria-label={`Editing ${row.name}`} tabIndex={-1}>
          <div className="orow__panelhead">
            <p className="orow__paneltitle">
              {row.name}
              {row.tier && ` • ${row.tier}`}
            </p>
            {menu}
          </div>
          {children}
        </div>
      )}
    </li>
  );
}
