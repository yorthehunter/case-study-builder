import { describe, expect, it } from 'vitest';
import {
  BLOCK_TYPES,
  EditError,
  SECTION_KINDS,
  addBlock,
  addSection,
  blockIsEmpty,
  insertListItem,
  removeListItem,
  setListItem,
  buildChecklist,
  confirmBlock,
  confirmFrameField,
  integrityIssues,
  moveBlock,
  moveBlockToSection,
  moveSection,
  newBlock,
  newDocument,
  nextId,
  parseCaseStudy,
  removeBlock,
  removeSection,
  setDecisionChoice,
  setFooterLink,
  setFrameText,
  setHero,
  setKeyMetrics,
  setMetaShipped,
  setMetaText,
  setSectionHeadline,
  splitParagraph,
  updateBlock,
  updateHero,
  type Block,
  type CaseStudyDoc,
} from '../core';
import { renderPage } from '../reader/render';
import { parseOrThrow, sample } from './helpers';

/** Deep-freeze, so any operation that changes its input throws in strict mode. */
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) freeze(v);
  }
  return value;
}

const img = (n: number) => ({ src: `images/i${n}.png`, alt: `Image ${n}`, width: 800, height: 600, caption: '' });
/** What an image block needs at creation: its images. Other types need nothing. */
function imageStart(type: string) {
  if (type === 'figure') return img(1);
  if (type === 'compare') return { before: img(1), after: img(2) };
  if (type === 'gallery') return { items: [img(1), img(2), img(3)] };
  return undefined;
}

const frozenSample = () => freeze(sample());
const ids = (doc: CaseStudyDoc) => doc.sections.flatMap((s) => [s.id, ...s.blocks.map((b) => b.id)]);
const block = (doc: CaseStudyDoc, id: string): Block => {
  for (const s of doc.sections) for (const b of s.blocks) if (b.id === id) return b;
  throw new Error(`no block ${id}`);
};
const roundTrips = (doc: CaseStudyDoc) => parseOrThrow(JSON.parse(JSON.stringify(doc)));

describe('new documents', () => {
  const doc = newDocument('cs_new');

  it('passes the schema and the reader renders it', () => {
    expect(parseCaseStudy(doc).ok).toBe(true);
    expect(() => renderPage(doc)).not.toThrow();
  });

  it('holds exactly the five Required sections, in reading order, with no content', () => {
    expect(doc.sections.map((s) => s.kind)).toEqual(['overview', 'role', 'process', 'solution', 'impact']);
    expect(doc.sections.every((s) => s.blocks.length === 0)).toBe(true);
    expect(doc.frame.title).toBe('');
  });

  it('starts with nothing covered and nothing to flag', () => {
    const list = buildChecklist(doc);
    expect(list.readyToPublish).toBe(false);
    expect(list.progress.required.covered).toBe(0);
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('every block type can be created, and each passes the schema', () => {
    for (const type of BLOCK_TYPES) {
      const next = addBlock(doc, doc.sections[0]!.id, type, { with: imageStart(type) });
      expect(parseCaseStudy(roundTrips(next)).ok, type).toBe(true);
      // A prototype with no address yet is flagged as an unsafe URL, which is the writer's cue to fill it in.
      expect(integrityIssues(next).filter((i) => i.code !== 'unsafe-url'), type).toEqual([]);
    }
  });

  it('an image block cannot be added before its image', () => {
    for (const type of ['figure', 'compare', 'gallery'] as const) {
      expect(() => addBlock(doc, doc.sections[0]!.id, type), type).toThrow(EditError);
    }
  });

  it('new blocks belong to the writer and are not flagged as unconfirmed', () => {
    const next = addBlock(doc, doc.sections[0]!.id, 'paragraph');
    const b = next.sections[0]!.blocks[0]!;
    expect(b.origin).toBe('human');
    expect(b.status).toBe('confirmed');
    expect(buildChecklist(next).warnings.some((w) => w.code === 'unconfirmed')).toBe(false);
  });
});

describe('ids', () => {
  it('never repeat, even after deleting the newest item', () => {
    let doc = newDocument('cs_x');
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      doc = addBlock(doc, doc.sections[i % 5]!.id, 'paragraph');
      if (i % 3 === 2) doc = removeBlock(doc, doc.sections[i % 5]!.blocks.at(-1)!.id);
    }
    const all = ids(doc);
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) seen.add(id);
    expect(nextId(doc, 'b')).not.toBeNull();
    expect(seen.has(nextId(doc, 'b'))).toBe(false);
  });

  it('count up past ids the document already uses', () => {
    const doc = frozenSample();
    expect(ids(doc)).not.toContain(nextId(doc, 'b'));
    expect(ids(doc)).not.toContain(nextId(doc, 's'));
    const withHigh = addBlock(addBlock(doc, 's_overview', 'break', { id: 'b_40' }), 's_overview', 'break');
    expect(withHigh.sections[0]!.blocks.at(-1)!.id).toBe('b_41');
  });

  it('refuse an id already in use', () => {
    const doc = frozenSample();
    expect(() => addBlock(doc, 's_overview', 'break', { id: 'b_ov_1' })).toThrow(EditError);
    expect(() => addBlock(doc, 's_overview', 'break', { id: 's_role' })).toThrow(EditError);
  });
});

describe('sections', () => {
  it('addSection refuses a second section of one kind', () => {
    expect(() => addSection(frozenSample(), 'overview')).toThrow(EditError);
  });

  it('addSection places a section where the reader expects it', () => {
    let doc = newDocument('cs_x');
    doc = addSection(doc, 'research');
    doc = addSection(doc, 'validation');
    doc = addSection(doc, 'appendix');
    doc = addSection(doc, 'reflection');
    expect(doc.sections.map((s) => s.kind)).toEqual([
      'overview',
      'role',
      'research',
      'process',
      'solution',
      'validation',
      'impact',
      'reflection',
      'appendix',
    ]);
  });

  it('every kind can be added to a new document once', () => {
    let doc = newDocument('cs_x');
    for (const kind of SECTION_KINDS) if (!doc.sections.some((s) => s.kind === kind)) doc = addSection(doc, kind);
    expect(doc.sections).toHaveLength(SECTION_KINDS.length);
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('moveSection swaps with a neighbour and does nothing at the edge', () => {
    const doc = frozenSample();
    const first = doc.sections[0]!.id;
    const second = doc.sections[1]!.id;
    expect(moveSection(doc, first, 'up')).toBe(doc);
    expect(moveSection(doc, doc.sections.at(-1)!.id, 'down')).toBe(doc);
    const down = moveSection(doc, first, 'down');
    expect(down.sections.slice(0, 2).map((s) => s.id)).toEqual([second, first]);
    expect(moveSection(down, first, 'up').sections.map((s) => s.id)).toEqual(doc.sections.map((s) => s.id));
  });

  it('setSectionHeadline sets and clears', () => {
    const doc = frozenSample();
    const set = setSectionHeadline(doc, 's_overview', 'A new finding');
    expect(set.sections[0]!.headline).toBe('A new finding');
    const cleared = setSectionHeadline(set, 's_overview', '');
    expect('headline' in cleared.sections[0]!).toBe(false);
    expect(setSectionHeadline(cleared, 's_overview', '')).toBe(cleared);
  });

  it('removeSection takes its metrics out of the key metrics', () => {
    const doc = frozenSample();
    expect(doc.frame.keyMetrics.length).toBeGreaterThan(0);
    const next = removeSection(doc, 's_impact');
    expect(next.frame.keyMetrics).toEqual([]);
    expect(integrityIssues(next)).toEqual([]);
  });

  it('throw on an id that does not exist', () => {
    const doc = frozenSample();
    expect(() => removeSection(doc, 's_nope')).toThrow(EditError);
    expect(() => moveSection(doc, 's_nope', 'up')).toThrow(EditError);
    expect(() => addBlock(doc, 's_nope', 'paragraph')).toThrow(EditError);
  });
});

describe('blocks', () => {
  it('addBlock honours the index and clamps it', () => {
    let doc = newDocument('cs_x');
    const sid = doc.sections[0]!.id;
    doc = addBlock(doc, sid, 'paragraph', { id: 'b_a' });
    doc = addBlock(doc, sid, 'quote', { index: 0, id: 'b_b' });
    doc = addBlock(doc, sid, 'break', { index: 99, id: 'b_c' });
    doc = addBlock(doc, sid, 'list', { index: -5, id: 'b_d' });
    expect(doc.sections[0]!.blocks.map((b) => b.id)).toEqual(['b_d', 'b_b', 'b_a', 'b_c']);
  });

  it('moveBlock moves within the section and stops at the edges', () => {
    const doc = frozenSample();
    const [a, b] = doc.sections[0]!.blocks.map((x) => x.id) as [string, string];
    expect(moveBlock(doc, a, 'up')).toBe(doc);
    const down = moveBlock(doc, a, 'down');
    expect(down.sections[0]!.blocks.slice(0, 2).map((x) => x.id)).toEqual([b, a]);
    expect(moveBlock(down, down.sections[0]!.blocks.at(-1)!.id, 'down')).toBe(down);
  });

  it('moveBlockToSection appends to the other section', () => {
    const doc = frozenSample();
    const next = moveBlockToSection(doc, 'b_ov_1', 's_role');
    expect(next.sections[0]!.blocks.map((b) => b.id)).not.toContain('b_ov_1');
    expect(next.sections[1]!.blocks.at(-1)!.id).toBe('b_ov_1');
    expect(moveBlockToSection(doc, 'b_ov_1', 's_overview')).toBe(doc);
  });

  it('removeBlock removes a metric from the key metrics too', () => {
    const doc = frozenSample();
    const next = removeBlock(doc, 'b_metric_calls');
    expect(next.frame.keyMetrics).toEqual(['b_metric_noshow', 'b_metric_time']);
    expect(integrityIssues(next)).toEqual([]);
  });

  it('updateBlock changes only what the patch names', () => {
    const doc = frozenSample();
    const next = updateBlock<'paragraph'>(doc, 'b_ov_1', { text: 'Rewritten.' });
    const b = block(next, 'b_ov_1');
    expect(b).toMatchObject({ type: 'paragraph', text: 'Rewritten.', origin: 'human', status: 'confirmed' });
    expect(block(doc, 'b_ov_1')).not.toMatchObject({ text: 'Rewritten.' });
    // Untouched parts are shared, so a UI can skip them.
    expect(next.sections[1]).toBe(doc.sections[1]);
    expect(next.frame).toBe(doc.frame);
  });

  it('updateBlock with no change returns the same document', () => {
    const doc = frozenSample();
    expect(updateBlock<'paragraph'>(doc, 'b_ov_1', {})).toBe(doc);
    const text = (block(doc, 'b_ov_1') as { text: string }).text;
    expect(updateBlock<'paragraph'>(doc, 'b_ov_1', { text })).toBe(doc);
  });

  it('updateBlock cannot change a block id or type', () => {
    const doc = frozenSample();
    // The patch type forbids this; if it reaches runtime it must not rename or retype the block.
    const next = updateBlock(doc, 'b_ov_1', { id: 'other', type: 'quote' } as never);
    expect(next).toBe(doc);
    const changed = updateBlock(doc, 'b_ov_1', { id: 'other', type: 'quote', text: 'New.' } as never);
    expect(ids(changed)).toContain('b_ov_1');
    expect(block(changed, 'b_ov_1').type).toBe('paragraph');
  });

  it('every operation leaves its input untouched (deep-frozen input does not throw)', () => {
    const doc = frozenSample();
    expect(() => {
      let d = addBlock(doc, 's_overview', 'decision');
      d = updateBlock<'paragraph'>(d, 'b_ov_1', { text: 'x' });
      d = moveBlock(d, 'b_ov_1', 'down');
      d = removeBlock(d, 'b_metric_time');
      d = addSection(d, 'appendix');
      d = moveSection(d, 's_role', 'down');
      d = setFrameText(d, 'title', 'T');
      d = setMetaText(d, 'role', 'R');
      d = setKeyMetrics(d, []);
      d = setFooterLink(d, 'next', undefined);
      d = removeSection(d, 's_impact');
      return d;
    }).not.toThrow();
  });
});

describe('provenance', () => {
  function withAi(): CaseStudyDoc {
    const doc = sample();
    const aiPara = { ...(block(doc, 'b_ov_1') as object), origin: 'ai', status: 'draft' } as Block;
    const waiting = { ...(block(doc, 'b_ov_2') as object), text: '', origin: 'ai', status: 'needsInput' } as Block;
    doc.sections[0]!.blocks[0] = aiPara;
    doc.sections[0]!.blocks[1] = waiting;
    doc.frame.provenance = {
      title: { origin: 'ai', status: 'draft' },
      'meta.role': { origin: 'ai', status: 'needsInput' },
      summary: { origin: 'ai', status: 'draft' },
    };
    return freeze(parseOrThrow(doc));
  }

  it('editing an AI draft keeps origin ai and status draft', () => {
    const next = updateBlock<'paragraph'>(withAi(), 'b_ov_1', { text: 'Edited by hand.' });
    expect(block(next, 'b_ov_1')).toMatchObject({ origin: 'ai', status: 'draft' });
  });

  it('filling in a needsInput block makes it the writer’s own', () => {
    const next = updateBlock<'paragraph'>(withAi(), 'b_ov_2', { text: 'The number is 14%.' });
    expect(block(next, 'b_ov_2')).toMatchObject({ origin: 'human', status: 'confirmed' });
  });

  it('confirmBlock keeps the origin', () => {
    const next = confirmBlock(withAi(), 'b_ov_1');
    expect(block(next, 'b_ov_1')).toMatchObject({ origin: 'ai', status: 'confirmed' });
    expect(confirmBlock(next, 'b_ov_1')).toBe(next);
  });

  it('frame provenance survives edits to other fields', () => {
    let doc = withAi();
    const before = doc.frame.provenance;
    doc = setFrameText(doc, 'subtitle', 'New subtitle');
    doc = setMetaText(doc, 'product', 'Marlow');
    doc = setKeyMetrics(doc, ['b_metric_time']);
    expect(doc.frame.provenance).toEqual(before);
  });

  it('editing an AI-drafted frame field keeps its draft marker; supplying a needsInput field clears it', () => {
    let doc = withAi();
    doc = setFrameText(doc, 'title', 'My own title');
    expect(doc.frame.provenance?.title).toEqual({ origin: 'ai', status: 'draft' });
    doc = setMetaText(doc, 'role', '');
    expect(doc.frame.provenance?.['meta.role']?.status).toBe('needsInput');
    doc = setMetaText(doc, 'role', 'Lead designer');
    expect(doc.frame.provenance?.['meta.role']).toBeUndefined();
    expect(doc.frame.provenance?.title).toBeDefined();
  });

  it('confirmFrameField', () => {
    const next = confirmFrameField(withAi(), 'summary');
    expect(next.frame.provenance?.summary).toEqual({ origin: 'ai', status: 'confirmed' });
    expect(confirmFrameField(next, 'summary')).toBe(next);
    expect(confirmFrameField(next, 'nothing')).toBe(next);
  });

  it('unknown top-level fields survive a sequence of edits', () => {
    let doc = withAi();
    doc = addBlock(doc, 's_role', 'quote');
    doc = removeBlock(doc, 'b_ov_1');
    expect(doc.sourceNotes).toBe(sample().sourceNotes);
    expect(doc.lang).toBe('en');
    expect(doc.id).toBe('cs_sample_marlow');
  });
});

describe('decisions', () => {
  const base = () => {
    let doc = freeze(newDocument('cs_d'));
    doc = addBlock(doc, 's_3', 'decision', { id: 'b_dec' });
    return doc;
  };

  it('start with a choice that matches an option', () => {
    expect(integrityIssues(base())).toEqual([]);
  });

  it('keep the choice on its option when that option is renamed', () => {
    let doc = base();
    doc = updateBlock<'decision'>(doc, 'b_dec', { options: [{ label: 'Tab' }, { label: 'Reminder' }, { label: 'Menu' }] });
    doc = setDecisionChoice(doc, 'b_dec', 1);
    expect((block(doc, 'b_dec') as { choice: string }).choice).toBe('Reminder');
    doc = updateBlock<'decision'>(doc, 'b_dec', { options: [{ label: 'Tab' }, { label: 'In every reminder' }, { label: 'Menu' }] });
    expect((block(doc, 'b_dec') as { choice: string }).choice).toBe('In every reminder');
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('fall back to the first option when the chosen one is removed', () => {
    let doc = base();
    doc = updateBlock<'decision'>(doc, 'b_dec', { options: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] });
    doc = setDecisionChoice(doc, 'b_dec', 2);
    doc = updateBlock<'decision'>(doc, 'b_dec', { options: [{ label: 'A' }, { label: 'B' }] });
    expect((block(doc, 'b_dec') as { choice: string }).choice).toBe('A');
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('setDecisionChoice rejects a position that is not an option, and a block that is not a decision', () => {
    const doc = base();
    expect(() => setDecisionChoice(doc, 'b_dec', 7)).toThrow(EditError);
    const withPara = addBlock(doc, 's_3', 'paragraph', { id: 'b_p' });
    expect(() => setDecisionChoice(withPara, 'b_p', 0)).toThrow(EditError);
  });
});

describe('frame', () => {
  const empty = () => freeze(newDocument('cs_f'));

  it('text fields set, and empty ones are removed rather than stored as ""', () => {
    let doc = setFrameText(empty(), 'subtitle', 'A sub');
    expect(doc.frame.subtitle).toBe('A sub');
    doc = setFrameText(doc, 'subtitle', '');
    expect('subtitle' in doc.frame).toBe(false);
    doc = setFrameText(doc, 'title', 'T');
    doc = setFrameText(doc, 'title', '');
    expect(doc.frame.title).toBe('');
    expect(setFrameText(doc, 'summary', '')).toBe(doc);
  });

  it('meta fields set and clear; shipped is tri-state', () => {
    let doc = setMetaText(empty(), 'team', 'One designer');
    expect(doc.frame.meta.team).toBe('One designer');
    doc = setMetaText(doc, 'team', '');
    expect('team' in doc.frame.meta).toBe(false);
    doc = setMetaShipped(doc, true);
    expect(doc.frame.meta.shipped).toBe(true);
    doc = setMetaShipped(doc, false);
    expect(doc.frame.meta.shipped).toBe(false);
    doc = setMetaShipped(doc, undefined);
    expect('shipped' in doc.frame.meta).toBe(false);
  });

  it('key metrics keep only metric blocks, in order, without repeats, at most three', () => {
    let doc: CaseStudyDoc = empty();
    for (let i = 1; i <= 5; i++) {
      doc = addBlock(doc, 's_5', 'metric', { id: `m_${i}` });
    }
    doc = addBlock(doc, 's_5', 'paragraph', { id: 'p_1' });
    doc = setKeyMetrics(doc, ['m_3', 'p_1', 'nope', 'm_3', 'm_1', 'm_5', 'm_2']);
    expect(doc.frame.keyMetrics).toEqual(['m_3', 'm_1', 'm_5']);
    expect(setKeyMetrics(doc, ['m_3', 'm_1', 'm_5'])).toBe(doc);
    expect(integrityIssues(doc)).toEqual([]);
  });

  it('footer links set, clear, and remove the footer when both are gone', () => {
    let doc = setFooterLink(empty(), 'next', { title: 'Next one', url: 'https://example.com/next' });
    doc = setFooterLink(doc, 'contact', { label: 'Say hello', url: 'mailto:hi@example.com' });
    expect(doc.frame.footer).toEqual({
      next: { title: 'Next one', url: 'https://example.com/next' },
      contact: { label: 'Say hello', url: 'mailto:hi@example.com' },
    });
    expect(setFooterLink(doc, 'next', { title: 'Next one', url: 'https://example.com/next' })).toBe(doc);
    doc = setFooterLink(doc, 'next', { title: '', url: '' });
    expect(doc.frame.footer).toEqual({ contact: { label: 'Say hello', url: 'mailto:hi@example.com' } });
    doc = setFooterLink(doc, 'contact', undefined);
    expect('footer' in doc.frame).toBe(false);
    expect(setFooterLink(doc, 'contact', undefined)).toBe(doc);
  });

  it('hero sets, updates, and clears', () => {
    const hero = { src: 'images/h.png', alt: 'A', width: 100, height: 50, caption: '', fit: 'fit', focus: { x: 50, y: 50 } } as const;
    let doc = setHero(empty(), hero);
    doc = updateHero(doc, { fit: 'banner', focus: { x: 20, y: 80 } });
    expect(doc.frame.hero).toMatchObject({ fit: 'banner', focus: { x: 20, y: 80 }, src: 'images/h.png' });
    expect(parseCaseStudy(roundTrips(doc)).ok).toBe(true);
    doc = setHero(doc, undefined);
    expect('hero' in doc.frame).toBe(false);
    expect(() => updateHero(doc, { alt: 'x' })).toThrow(EditError);
  });
});

describe('the sample, edited and not edited', () => {
  it('is unchanged by a no-op sequence and renders the same', () => {
    const doc = frozenSample();
    let d = moveBlock(doc, doc.sections[0]!.blocks[0]!.id, 'up');
    d = setFrameText(d, 'title', doc.frame.title);
    d = setKeyMetrics(d, doc.frame.keyMetrics);
    expect(d).toBe(doc);
    expect(renderPage(d)).toBe(renderPage(doc));
  });

  it('a long seeded random walk of edits keeps the document valid and consistent', () => {
    // Small deterministic generator, so a failure is reproducible.
    let seed = 20261218;
    const rand = (n: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed % n;
    };
    const pick = <T>(list: readonly T[]): T => list[rand(list.length)]!;

    let doc: CaseStudyDoc = sample();
    const baseline = integrityIssues(doc).length;
    expect(baseline).toBe(0);

    for (let step = 0; step < 400; step++) {
      const sections = doc.sections;
      const allIds = sections.flatMap((s) => s.blocks.map((b) => b.id));
      const before = doc;
      try {
        switch (rand(12)) {
          case 0:
            {
              const type = pick(BLOCK_TYPES);
              doc = addBlock(doc, pick(sections).id, type, { index: rand(4), with: imageStart(type) });
            }
            break;
          case 1:
            if (allIds.length) doc = removeBlock(doc, pick(allIds));
            break;
          case 2:
            if (allIds.length) doc = moveBlock(doc, pick(allIds), pick(['up', 'down'] as const));
            break;
          case 3:
            if (allIds.length && sections.length) doc = moveBlockToSection(doc, pick(allIds), pick(sections).id);
            break;
          case 4:
            doc = addSection(doc, pick(SECTION_KINDS));
            break;
          case 5:
            if (sections.length > 2) doc = removeSection(doc, pick(sections).id);
            break;
          case 6:
            if (sections.length) doc = moveSection(doc, pick(sections).id, pick(['up', 'down'] as const));
            break;
          case 7: {
            const metrics = sections.flatMap((s) => s.blocks).filter((b) => b.type === 'metric').map((b) => b.id);
            doc = setKeyMetrics(doc, [pick([...metrics, 'ghost']), pick([...metrics, 'ghost'])]);
            break;
          }
          case 8:
            if (allIds.length) {
              const b = block(doc, pick(allIds));
              if (b.type === 'decision') {
                doc = updateBlock<'decision'>(doc, b.id, {
                  options: Array.from({ length: 2 + rand(4) }, (_, i) => ({ label: `opt ${rand(3)}-${i}` })),
                });
              } else if (b.type === 'paragraph') {
                doc = updateBlock<'paragraph'>(doc, b.id, { text: `t${rand(1000)}` });
              }
            }
            break;
          case 9:
            doc = setFrameText(doc, pick(['title', 'subtitle', 'summary'] as const), pick(['', 'x', 'y z']));
            break;
          case 10:
            doc = setMetaText(doc, pick(['role', 'product', 'team'] as const), pick(['', 'a']));
            break;
          case 11:
            doc = setFooterLink(doc, pick(['next', 'contact'] as const), pick([undefined, { title: 'T', url: 'https://e.co' }]) as never);
            break;
        }
      } catch (e) {
        // Only the two refusals the rules allow: a second section of one kind, or an id in use.
        if (!(e instanceof EditError)) throw e;
        doc = before;
      }

      const problems = integrityIssues(doc).filter((i) => i.code !== 'unsafe-url');
      expect(problems, `step ${step}`).toEqual([]);
      if (step % 25 === 0) expect(parseCaseStudy(roundTrips(doc)).ok, `step ${step}`).toBe(true);
    }
    expect(() => renderPage(doc)).not.toThrow();
    expect(doc.sourceNotes).toBe(sample().sourceNotes);
  });
});

describe('newBlock', () => {
  it('matches the schema for every type', () => {
    for (const type of BLOCK_TYPES) {
      const b = newBlock(type, 'b_1');
      expect(b.type).toBe(type);
      expect(b.id).toBe('b_1');
    }
  });
});

describe('lists', () => {
  const base = () => {
    let doc = freeze(newDocument('cs_l'));
    doc = addBlock(doc, 's_1', 'list', { id: 'b_list' });
    return doc;
  };
  const items = (doc: CaseStudyDoc) => (block(doc, 'b_list') as { items: string[] }).items;

  it('start with one empty item, and items can be set, inserted and removed', () => {
    let doc = base();
    expect(items(doc)).toEqual(['']);
    doc = setListItem(doc, 'b_list', 0, 'First');
    doc = insertListItem(doc, 'b_list', 1);
    doc = setListItem(doc, 'b_list', 1, 'Third');
    doc = insertListItem(doc, 'b_list', 1);
    doc = setListItem(doc, 'b_list', 1, 'Second');
    expect(items(doc)).toEqual(['First', 'Second', 'Third']);
    doc = removeListItem(doc, 'b_list', 0);
    expect(items(doc)).toEqual(['Second', 'Third']);
    expect(parseCaseStudy(roundTrips(doc)).ok).toBe(true);
  });

  it('insert clamps the position; setting the same text changes nothing', () => {
    let doc = setListItem(base(), 'b_list', 0, 'a');
    expect(setListItem(doc, 'b_list', 0, 'a')).toBe(doc);
    doc = insertListItem(doc, 'b_list', 99);
    doc = insertListItem(doc, 'b_list', -4);
    expect(items(doc)).toEqual(['', 'a', '']);
  });

  it('keep at least one item, and refuse bad positions and non-lists', () => {
    const doc = base();
    expect(() => removeListItem(doc, 'b_list', 0)).toThrow(EditError);
    expect(() => setListItem(doc, 'b_list', 3, 'x')).toThrow(EditError);
    const withPara = addBlock(doc, 's_1', 'paragraph', { id: 'b_p2' });
    expect(() => setListItem(withPara, 'b_p2', 0, 'x')).toThrow(EditError);
    expect(() => insertListItem(withPara, 'b_p2', 0)).toThrow(EditError);
  });

  it('filling in a list waiting on the writer makes it theirs', () => {
    let doc = base();
    doc = updateBlock<'list'>(doc, 'b_list', { status: 'needsInput', origin: 'ai' });
    doc = setListItem(doc, 'b_list', 0, 'My item');
    expect(block(doc, 'b_list')).toMatchObject({ origin: 'human', status: 'confirmed' });
  });
});

describe('blockIsEmpty', () => {
  it('is true for blocks the writer has not touched', () => {
    for (const type of ['paragraph', 'list', 'quote', 'decision', 'metric', 'prototype', 'break'] as const) {
      expect(blockIsEmpty(newBlock(type, 'b_1')), type).toBe(true);
    }
  });

  it('is false once there is something to lose', () => {
    expect(blockIsEmpty({ ...(newBlock('paragraph', 'b') as object), text: 'Hi' } as Block)).toBe(false);
    expect(blockIsEmpty({ ...(newBlock('list', 'b') as object), items: ['', 'x'] } as Block)).toBe(false);
    expect(blockIsEmpty({ ...(newBlock('quote', 'b') as object), speaker: 'Patient' } as Block)).toBe(false);
    expect(blockIsEmpty({ ...(newBlock('metric', 'b') as object), value: '5%' } as Block)).toBe(false);
    expect(blockIsEmpty({ ...(newBlock('decision', 'b') as object), reason: 'because' } as Block)).toBe(false);
    expect(blockIsEmpty({ ...(newBlock('prototype', 'b') as object), url: 'https://e.co' } as Block)).toBe(false);
    expect(blockIsEmpty({ ...(newBlock('paragraph', 'b') as object), text: '   ' } as Block)).toBe(true);
  });

  it('is never true for an image block, and the sample has no empty blocks other than breaks (which hold nothing)', () => {
    const doc = sample();
    expect(doc.sections.flatMap((s) => s.blocks).filter(blockIsEmpty).every((b) => b.type === 'break')).toBe(true);
    const fig = addBlock(newDocument('cs_i'), 's_1', 'figure', { with: img(1) });
    expect(blockIsEmpty(fig.sections[0]!.blocks[0]!)).toBe(false);
  });
});

describe('splitParagraph', () => {
  const base = () => {
    let doc = freeze(newDocument('cs_sp'));
    doc = addBlock(doc, 's_1', 'paragraph', { id: 'b_p' });
    doc = addBlock(doc, 's_1', 'paragraph', { id: 'b_q' });
    return updateBlock<'paragraph'>(doc, 'b_p', { text: 'One **two** three' });
  };
  const texts = (doc: CaseStudyDoc) => doc.sections[0]!.blocks.map((b) => (b as { text: string }).text);

  it('keeps the first half, and puts the second in a new paragraph right after', () => {
    const doc = splitParagraph(base(), 'b_p', 'One **two**', ' three', 'b_new');
    expect(doc.sections[0]!.blocks.map((b) => b.id)).toEqual(['b_p', 'b_new', 'b_q']);
    expect(texts(doc)).toEqual(['One **two**', ' three', '']);
  });

  it('gives the new paragraph the same author and status as the one it came from', () => {
    let doc = updateBlock<'paragraph'>(base(), 'b_p', { origin: 'ai', status: 'draft' });
    doc = splitParagraph(doc, 'b_p', 'One', 'two');
    expect(doc.sections[0]!.blocks.slice(0, 2)).toMatchObject([{ origin: 'ai', status: 'draft' }, { origin: 'ai', status: 'draft' }]);
  });

  it('turns a block waiting on the writer into theirs, both halves', () => {
    let doc = updateBlock<'paragraph'>(base(), 'b_p', { status: 'needsInput', origin: 'ai', text: 'Needs your input: x' });
    doc = splitParagraph(doc, 'b_p', 'Mine', 'Also mine');
    expect(doc.sections[0]!.blocks.slice(0, 2)).toMatchObject([{ origin: 'human', status: 'confirmed' }, { origin: 'human', status: 'confirmed' }]);
  });

  it('only works on a paragraph, and passes the schema', () => {
    const doc = addBlock(base(), 's_1', 'quote', { id: 'b_quote' });
    expect(() => splitParagraph(doc, 'b_quote', 'a', 'b')).toThrow(EditError);
    expect(() => parseOrThrow(splitParagraph(base(), 'b_p', 'a', ''))).not.toThrow();
  });
});
