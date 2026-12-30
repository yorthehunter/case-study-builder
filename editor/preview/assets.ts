/**
 * What the preview iframe needs from outside the document: the reader's CSS
 * with working font URLs, and the sample's images as in-browser (blob) URLs,
 * the same way the editor will hold images the writer adds.
 */
import readerCss from '../../reader/reader.css?raw';
import interUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import serifItalicUrl from '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-italic.woff2?url';
import serifUrl from '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2?url';

const abs = (u: string) => new URL(u, location.href).href;

const FONT_URLS: Record<string, string> = {
  'source-serif-4-latin-opsz-normal.woff2': abs(serifUrl),
  'source-serif-4-latin-opsz-italic.woff2': abs(serifItalicUrl),
  'inter-latin-wght-normal.woff2': abs(interUrl),
};

/** reader.css points at `fonts/<file>`, relative to the page. The preview has no such folder. */
export const readerCssForPreview = readerCss.replace(/url\("fonts\/([^"]+)"\)/g, (_m, file: string) => {
  const url = FONT_URLS[file];
  if (!url) throw new Error(`Preview has no URL for font "${file}".`);
  return `url("${url}")`;
});

const SAMPLE_IMAGE_URLS = import.meta.glob<string>('../../sample-data/images/*', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** The paths the example's pictures use ("images/hero.svg"), which a new image must not take. */
export const SAMPLE_IMAGE_PATHS: readonly string[] = Object.keys(SAMPLE_IMAGE_URLS).map((key) => `images/${key.split('/').pop()}`);

/** The bytes of one of the sample's images, by the path the document uses. */
export async function sampleImageBytes(path: string): Promise<Uint8Array | undefined> {
  const url = Object.entries(SAMPLE_IMAGE_URLS).find(([key]) => path === `images/${key.split('/').pop()}`)?.[1];
  return url ? new Uint8Array(await (await fetch(url)).arrayBuffer()) : undefined;
}

/** Load the sample's images and turn each into a blob URL, keyed by the path the document uses ("images/hero.svg"). */
export async function loadSampleImages(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(
    Object.entries(SAMPLE_IMAGE_URLS).map(async ([key, url]) => {
      const blob = await (await fetch(url)).blob();
      out.set(`images/${key.split('/').pop()}`, URL.createObjectURL(blob));
    }),
  );
  return out;
}
