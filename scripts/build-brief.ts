/**
 * Writes the AI brief for a blank document next to the JSON Schema.
 * Generated from core/ so it never drifts from the rules.
 *   pnpm build:brief
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBrief } from '../core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'schema'), { recursive: true });
const file = join(root, 'schema/ai-brief.md');
writeFileSync(file, buildBrief());
console.log('Wrote', file);
