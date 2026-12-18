/**
 * Builds the static reader page from a case study JSON file.
 *   pnpm build:reader [path/to/case-study.json]
 * Output: dist/index.html, dist/reader.css, dist/fonts/, dist/images/
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCaseStudy } from '../core';
import { renderPage } from '../reader/render';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const input = resolve(process.argv[2] ?? join(root, 'sample-data/sample-case-study.json'));
const dist = join(root, 'dist');

const parsed = parseCaseStudy(JSON.parse(readFileSync(input, 'utf8')));
if (!parsed.ok) {
  console.error('Invalid case study:\n  ' + parsed.issues.join('\n  '));
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'fonts'), { recursive: true });

const fonts = [
  ['@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2', 'source-serif-4-latin-opsz-normal.woff2'],
  ['@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-italic.woff2', 'source-serif-4-latin-opsz-italic.woff2'],
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter-latin-wght-normal.woff2'],
] as const;
for (const [from, to] of fonts) cpSync(join(root, 'node_modules', from), join(dist, 'fonts', to));

cpSync(join(root, 'reader/reader.css'), join(dist, 'reader.css'));

// Images are referenced relative to the document, so copy the folder next to it.
const imagesDir = join(dirname(input), 'images');
if (existsSync(imagesDir)) cpSync(imagesDir, join(dist, 'images'), { recursive: true });

const html = renderPage(parsed.doc, {
  cssHref: 'reader.css',
  preload: ['fonts/source-serif-4-latin-opsz-normal.woff2', 'fonts/inter-latin-wght-normal.woff2'],
});
writeFileSync(join(dist, 'index.html'), html);
console.log(`Built ${join(dist, 'index.html')} (${(html.length / 1024).toFixed(1)} KB)`);
