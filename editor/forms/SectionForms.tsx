import {
  SECTIONS,
  SECTION_LIST,
  blockIsEmpty,
  setSectionHeadline,
  type CaseStudyDoc,
  type Checklist,
  type Section,
} from '../../core';
import { store } from '../store/use-store';
import { addSectionOfKind, moveSectionBy, removeSectionOf } from './actions';
import { AddBlock, BlockCard } from './BlockForms';
import { Card } from './Card';
import { Controls } from './Controls';
import { TextField } from './TextField';

interface Props {
  doc: CaseStudyDoc;
  checklist: Checklist;
}

const TIER_LABEL = { required: 'Required', recommended: 'Recommended', optional: 'Optional' } as const;

/** The sections in reading order, each with its headline, blocks and an add-block picker; then the sections not added yet. */
export function SectionForms({ doc, checklist }: Props) {
  const absent = SECTION_LIST.filter((def) => !doc.sections.some((s) => s.kind === def.kind));
  return (
    <div className="section-forms">
      <h2 id="forms-sections-title" className="forms__title" tabIndex={-1}>
        Sections
      </h2>
      <p className="forms__tip">
        They appear on the page in this order. Move them if the story reads better another way; the checklist does not mind.
      </p>
      {doc.sections.length === 0 && <p className="muted">No sections yet. Add one below.</p>}
      {doc.sections.map((section, i) => (
        <SectionCard key={section.id} section={section} index={i} count={doc.sections.length} checklist={checklist} />
      ))}
      {absent.length > 0 && (
        <section className="card" aria-labelledby="add-section-title">
          <h3 id="add-section-title">Add a section</h3>
          <p className="card__purpose">Each kind can be added once.</p>
          <div className="add__grid add__grid--one">
            {absent.map((def) => (
              <button key={def.kind} type="button" onClick={() => addSectionOfKind(def.kind)}>
                <strong>
                  {def.label} <span className="muted">· {TIER_LABEL[def.tier]}</span>
                </strong>
                <span>{def.readerQuestion}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SectionCard({
  section,
  index,
  count,
  checklist,
}: {
  section: Section;
  index: number;
  count: number;
  checklist: Checklist;
}) {
  const def = SECTIONS[section.kind];
  const item = checklist.items.find((i) => i.id === `section:${section.kind}`);
  const hasContent = section.blocks.some((b) => !blockIsEmpty(b));
  const n = section.blocks.length;
  return (
    <Card
      anchor={`section-${section.kind}`}
      title={def.label}
      purpose={def.readerQuestion}
      item={item}
      todo="top"
      actions={
        <Controls
          what={`${def.label} section`}
          canUp={index > 0}
          canDown={index < count - 1}
          onUp={() => moveSectionBy(section.id, 'up', def.label)}
          onDown={() => moveSectionBy(section.id, 'down', def.label)}
          onRemove={() => removeSectionOf(section.id, def.label)}
          confirmRemove={hasContent}
          removeWarning={`Remove it with ${n} ${n === 1 ? 'block' : 'blocks'}`}
        />
      }
    >
      <p className="card__prompt">
        {def.prompt} <span className="muted">Example: {def.example}</span>
      </p>
      <TextField
        id={`s-${section.id}-headline`}
        label="Headline (optional)"
        help={`State the finding, not the topic. Left empty, the page shows "${def.label}".`}
        value={section.headline ?? ''}
        onChange={(v) => store.edit((d) => setSectionHeadline(d, section.id, v))}
      />
      {section.blocks.length === 0 && <p className="muted">Nothing here yet. Add the first block below.</p>}
      {section.blocks.map((block, i) => (
        <BlockCard key={block.id} block={block} sectionId={section.id} index={i} count={n} />
      ))}
      <AddBlock sectionId={section.id} sectionLabel={def.label} />
    </Card>
  );
}
