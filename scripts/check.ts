/**
 * Checks a case study JSON file the way the product would, and prints what
 * is wrong, what is missing, and what to improve. Built so a person or an
 * AI agent can run it in a loop while filling in a document.
 *
 *   pnpm check path/to/case-study.json [--strict]
 *
 * Exit code 1 when the file is not valid or has integrity errors. With
 * --strict, also when it is not ready to publish (a Required part is missing
 * or a block still needs the author's input). Suggestions never fail it.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildChecklist, hintsFor, integrityIssues, parseCaseStudy, type Tier } from '../core';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: pnpm check path/to/case-study.json [--strict]');
  process.exit(2);
}

let raw: unknown;
try {
  raw = JSON.parse(readFileSync(resolve(file), 'utf8'));
} catch (e) {
  console.error(`ERROR  Could not read ${file} as JSON: ${(e as Error).message}`);
  process.exit(1);
}

const parsed = parseCaseStudy(raw);
if (!parsed.ok) {
  console.log('ERRORS (the document does not match the schema)');
  for (const issue of parsed.issues) console.log(`  - ${issue}`);
  process.exit(1);
}

const doc = parsed.doc;
const errors = integrityIssues(doc);
const checklist = buildChecklist(doc);
const hints = hintsFor(doc);

const mark = (state: string) => (state === 'covered' ? '[x]' : state === 'inProgress' ? '[~]' : '[ ]');
const tiers: Tier[] = ['required', 'recommended', 'optional'];

if (errors.length) {
  console.log('ERRORS (fix these first)');
  for (const e of errors) console.log(`  - ${e.message}`);
  console.log('');
}

for (const tier of tiers) {
  const items = checklist.groups[tier];
  const heading = tier[0]!.toUpperCase() + tier.slice(1);
  const counts =
    tier === 'optional'
      ? ''
      : ` (${checklist.progress[tier].covered} of ${checklist.progress[tier].total} covered)`;
  console.log(`${heading}${counts}`);
  for (const item of items) {
    const flags = [
      item.needsInput ? `${item.needsInput} need the author's input` : '',
      item.unconfirmed ? `${item.unconfirmed} unconfirmed` : '',
    ].filter(Boolean);
    console.log(`  ${mark(item.state)} ${item.label}${flags.length ? `  (${flags.join(', ')})` : ''}`);
    if (item.state !== 'covered' && (tier !== 'optional' || item.present)) {
      for (const m of item.missing) console.log(`        to do: ${m}`);
    }
  }
  console.log('');
}

if (checklist.warnings.length) {
  console.log('BEFORE PUBLISHING');
  for (const w of checklist.warnings) console.log(`  - ${w.message}`);
  console.log('');
}

if (hints.length) {
  console.log('SUGGESTIONS (advice, not rules)');
  for (const h of hints) console.log(`  - ${h.message}`);
  console.log('');
}

const needsInput = checklist.warnings.find((w) => w.code === 'needs-input');
const waiting = needsInput && 'count' in needsInput ? needsInput.count : 0;
console.log(
  `Ready to publish: ${checklist.readyToPublish ? 'yes' : 'no'}   Strong: ${checklist.strong ? 'yes' : 'no'}` +
    (waiting ? `   Still waiting on the author: ${waiting} item${waiting === 1 ? '' : 's'}` : ''),
);
process.exit(errors.length || (strict && !checklist.readyToPublish) ? 1 : 0);
