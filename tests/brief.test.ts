import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BLOCKS,
  FRAME_PIECES,
  HERO_BANNER_RATIO,
  KEY_METRICS_HARD_MAX,
  KEY_METRICS_SOFT_MAX,
  LONG_DOCUMENT_WORDS,
  LONG_PARAGRAPH_WORDS,
  METRIC_VALUE_MAX_CHARS,
  MIN_CELL_IMAGE_WIDTH,
  MIN_IMAGE_WIDTH,
  SECTIONS,
  SUBTITLE_MIN_WORDS,
  SUMMARY_MAX_WORDS,
  SUMMARY_MIN_WORDS,
  TALL_IMAGE_RATIO,
  TITLE_WEAK_MAX_WORDS,
  TOC_MIN_SECTIONS,
  WALL_OF_TEXT_PARAGRAPHS,
  WIDE_IMAGE_RATIO,
  buildBrief,
  buildChecklist,
  integrityIssues,
  parseCaseStudy,
} from '../core';
import { emptyDoc, root, sample } from './helpers';

const brief = buildBrief();

describe('AI brief: stays in sync with the product', () => {
  it('describes every section, frame piece, and block the product has', () => {
    for (const s of Object.values(SECTIONS)) {
      expect(brief).toContain(`\`${s.kind}\``);
      expect(brief).toContain(s.label);
      expect(brief).toContain(s.prompt);
      expect(brief).toContain(s.readerQuestion);
    }
    for (const p of Object.values(FRAME_PIECES)) {
      expect(brief).toContain(p.label);
      expect(brief).toContain(p.prompt);
    }
    for (const b of Object.values(BLOCKS)) expect(brief).toContain(`\`${b.type}\``);
  });

  it('lists sections in reading order', () => {
    const order = Object.values(SECTIONS).sort((a, b) => a.order - b.order);
    const positions = order.map((s) => brief.indexOf(`### \`${s.kind}\``));
    expect(positions.every((p) => p > -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('states the same thresholds the product enforces', () => {
    for (const n of [
      LONG_PARAGRAPH_WORDS,
      WALL_OF_TEXT_PARAGRAPHS,
      LONG_DOCUMENT_WORDS,
      TOC_MIN_SECTIONS,
      TITLE_WEAK_MAX_WORDS,
      SUBTITLE_MIN_WORDS,
      SUMMARY_MIN_WORDS,
      SUMMARY_MAX_WORDS,
      KEY_METRICS_SOFT_MAX,
      KEY_METRICS_HARD_MAX,
      MIN_IMAGE_WIDTH,
      MIN_CELL_IMAGE_WIDTH,
      METRIC_VALUE_MAX_CHARS,
      TALL_IMAGE_RATIO,
      WIDE_IMAGE_RATIO,
      HERO_BANNER_RATIO,
    ]) {
      expect(brief, `threshold ${n}`).toContain(String(n));
    }
  });

  it('tells the agent about the layout decisions that shape its writing', () => {
    expect(brief).toMatch(/66 characters/);
    expect(brief).toMatch(/Do not style anything/);
    expect(brief).toMatch(/never stretched, and only the cover \(and a banner hero\) is cropped/i);
    expect(brief).toMatch(/real pixel size/);
    expect(brief).toMatch(/straight quotes/);
    expect(brief).toMatch(/table of contents is built for you/);
    expect(brief).toMatch(/finding, not the topic/);
  });

  it('tells the agent not to invent facts and how to mark its work', () => {
    expect(brief).toContain('"status": "needsInput"');
    expect(brief).toContain('"origin": "ai"');
    expect(brief).toContain('"status": "draft"');
    expect(brief).toMatch(/Never invent facts/);
    expect(brief).toMatch(/do not change blocks with `"origin": "human"`/);
  });

  it('tells the agent how to check its work', () => {
    expect(brief).toContain('pnpm check path/to/case-study.json');
    expect(buildBrief({ checkCommand: 'node check.js x.json' })).toContain('node check.js x.json');
  });

  it('matches the committed schema/ai-brief.md (run pnpm build:brief if this fails)', () => {
    expect(readFileSync(join(root, 'schema/ai-brief.md'), 'utf8')).toBe(brief);
  });
});

describe('AI brief: the gaps a real agent trial exposed', () => {
  it('says what a needsInput note looks like and where it goes', () => {
    expect(brief).toContain('starts with "Needs your input:"');
    expect(brief).toMatch(/never shown on the published page/);
    expect(brief).toMatch(/keeps an empty `headline`/);
  });

  it('covers images that arrive combined, unseen, or reused', () => {
    expect(brief).toMatch(/one combined image/);
    expect(brief).toMatch(/cannot see it/);
    expect(brief).toMatch(/use the hero image again/);
  });

  it('covers numbers, role titles, frame provenance, and wording', () => {
    expect(brief).toMatch(/Do not calculate new ones/);
    expect(brief).toMatch(/leave `meta.role` out/);
    expect(brief).toMatch(/frame\.provenance/);
    expect(brief).toMatch(/pick the one the notes use most/);
  });
});

describe('AI brief: options', () => {
  it('includes the current document and what is still unmet, when given one', () => {
    const doc = emptyDoc();
    const out = buildBrief({ doc });
    expect(out).toContain('## 9. The current document');
    expect(out).toContain('"schema": "case-study/1"');
    expect(out).toContain('**Title** (Required, notStarted)');
    expect(out).not.toContain('Everything required and recommended is covered');
    expect(buildBrief({ doc: sample() })).toContain('Everything required and recommended is covered');
  });

  it('embeds the JSON Schema only when asked', () => {
    expect(brief).not.toContain('"$schema"');
    expect(buildBrief({ includeSchema: true })).toContain('"$schema"');
  });
});

describe('what the brief tells an agent to produce is accepted', () => {
  const agentDoc = () => ({
    schema: 'case-study/1',
    id: 'cs_agent',
    frame: { title: 'A title', provenance: { title: { origin: 'ai', status: 'draft' } } },
    sections: [
      {
        id: 's_impact',
        kind: 'impact',
        blocks: [
          { id: 'b1', type: 'metric', value: '', label: '', origin: 'ai', status: 'needsInput' },
          { id: 'b2', type: 'quote', text: '', speaker: '', origin: 'ai', status: 'needsInput' },
          { id: 'b3', type: 'paragraph', text: 'Image missing: the after screen.', origin: 'ai', status: 'needsInput' },
        ],
      },
    ],
  });

  it('accepts needsInput blocks with the value left empty', () => {
    const r = parseCaseStudy(agentDoc());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(integrityIssues(r.doc)).toEqual([]);
      const c = buildChecklist(r.doc);
      expect(c.readyToPublish).toBe(false);
      expect(c.warnings.some((w) => w.code === 'needs-input')).toBe(true);
    }
  });

  it('rejects an invented image (an empty src), which is why the brief says to use a note instead', () => {
    const d = agentDoc();
    d.sections[0]!.blocks.push({ id: 'b4', type: 'figure', src: '', alt: '', width: 1, height: 1 } as never);
    expect(parseCaseStudy(d).ok).toBe(false);
  });
});

describe('pnpm check', () => {
  const run = (json: unknown, ...flags: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'cs-check-'));
    const file = join(dir, 'doc.json');
    writeFileSync(file, typeof json === 'string' ? json : JSON.stringify(json));
    return spawnSync('npx', ['tsx', join(root, 'scripts/check.ts'), file, ...flags], { cwd: root, encoding: 'utf8' });
  };

  it('passes the sample, even in strict mode', () => {
    const out = execFileSync('npx', ['tsx', 'scripts/check.ts', 'sample-data/sample-case-study.json', '--strict'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(out).toContain('Ready to publish: yes');
    expect(out).toContain('Required (6 of 6 covered)');
  });

  it('says when the author still has facts to supply, even if the document is ready', () => {
    const doc = JSON.parse(readFileSync(join(root, 'sample-data/sample-case-study.json'), 'utf8'));
    doc.sections.find((s: { kind: string }) => s.kind === 'validation').blocks.push({ id: 'n1', type: 'paragraph', text: 'Needs your input: add the method.', origin: 'ai', status: 'needsInput' });
    const r = run(doc);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Still waiting on the author: 1 item');
  });

  it('exits 1 with readable paths when the schema is not met', () => {
    const r = run({ schema: 'case-study/1', id: '', frame: {}, sections: [] });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('does not match the schema');
    expect(r.stdout).toMatch(/- id:/);
  });

  it('exits 1 on unreadable JSON', () => {
    const r = run('{ nope');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Could not read');
  });

  it('lists what is missing as next actions, and only fails on that with --strict', () => {
    const lenient = run({ schema: 'case-study/1', id: 'x', frame: {}, sections: [] });
    expect(lenient.status).toBe(0);
    expect(lenient.stdout).toContain('Required (0 of 6 covered)');
    expect(lenient.stdout).toContain('to do:');
    expect(lenient.stdout).toContain('Ready to publish: no');
    expect(run({ schema: 'case-study/1', id: 'x', frame: {}, sections: [] }, '--strict').status).toBe(1);
  });

  it('exits 1 on integrity errors and prints suggestions', () => {
    const doc = JSON.parse(readFileSync(join(root, 'sample-data/sample-case-study.json'), 'utf8'));
    doc.frame.keyMetrics = ['nope'];
    const r = run(doc);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('ERRORS (fix these first)');
    expect(r.stdout).toContain('nope');
  });
});
