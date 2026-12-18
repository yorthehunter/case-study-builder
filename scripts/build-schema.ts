/**
 * Writes the JSON Schema that AI tools read. Generated from core/schema.ts.
 *   pnpm build:schema
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { caseStudyJsonSchema } from '../core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'schema'), { recursive: true });
const file = join(root, 'schema/case-study.schema.json');
writeFileSync(file, JSON.stringify(caseStudyJsonSchema(), null, 2) + '\n');
console.log('Wrote', file);
