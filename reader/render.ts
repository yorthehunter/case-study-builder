/**
 * The reader: turns a case study document into static, accessible HTML.
 * No JavaScript is needed to read the result; the only script is the optional
 * light/dark toggle (see theme.ts). All visual decisions live in reader.css;
 * the writer has no controls over them.
 */
import {
  DEBUG_BUTTON,
  DEBUG_PANEL,
  DEBUG_SCRIPT,
  PARTS,
  blockInfo,
  frameInfo,
  sectionInfo,
  tag,
  tagCaptions,
} from './debug';
import { THEME_BUTTON, THEME_INIT, THEME_TOGGLE } from './theme';
import {
  SECTIONS,
  inlineTokens,
  isSafeUrl,
  keyMetrics,
  sectionAnchors,
  showToc,
  smartText,
  tableOfContents,
  type Block,
  type BlockOf,
  type CaseStudyDoc,
  type ImageData,
  type Inline,
  type Section,
} from '../core';
import { esc } from './html';

// ----------------------------------------------------------------- inline

function inlineHtml(src: string): string {
  const render = (tokens: Inline[]): string =>
    tokens
      .map((t) => {
        switch (t.t) {
          case 'text':
            return esc(t.v);
          case 'code':
            return `<code>${esc(t.v)}</code>`;
          case 'strong':
            return `<strong>${render(t.c)}</strong>`;
          case 'em':
            return `<em>${render(t.c)}</em>`;
          case 'link': {
            const inner = render(t.c);
            if (!isSafeUrl(t.href)) return inner;
            const external = /^https?:/i.test(t.href);
            return `<a href="${esc(t.href)}"${external ? ' rel="noopener noreferrer"' : ''}>${inner}</a>`;
          }
        }
      })
      .join('');
  return render(inlineTokens(src));
}

/** Plain text for attributes (alt, aria-label): typography applied, marks stripped. */
function attrText(src: string): string {
  return esc(smartText(src));
}

// ----------------------------------------------------------------- images

function img(i: ImageData, opts: { eager?: boolean } = {}): string {
  const alt = i.decorative ? '' : attrText(i.alt);
  return `<img src="${esc(i.src)}" alt="${alt}" width="${i.width}" height="${i.height}" ${
    opts.eager ? 'fetchpriority="high"' : 'loading="lazy"'
  } decoding="async">`;
}

/**
 * Compare and gallery cells share one frame so rows line up. The frame takes
 * the first image's shape, limited to between 4:5 and 9:5. Images that differ
 * are shown whole inside it (never cropped or stretched).
 */
function cellRatio(first: { width: number; height: number }): string {
  const r = Math.min(1.8, Math.max(0.8, first.width / first.height));
  return r.toFixed(4);
}

/** A focal-point coordinate as a CSS percentage, clamped to 0 to 100. */
function pct(n: number): string {
  return `${Math.min(100, Math.max(0, n))}%`;
}

function caption(text: string | undefined): string {
  return text && text.trim() ? `<figcaption>${inlineHtml(text)}</figcaption>` : '';
}

// ----------------------------------------------------------------- blocks

function renderBlock(b: Block): string {
  switch (b.type) {
    case 'paragraph':
      return `<p>${inlineHtml(b.text)}</p>`;

    case 'list': {
      const tag = b.style === 'numbered' ? 'ol' : 'ul';
      return `<${tag}>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('')}</${tag}>`;
    }

    case 'figure':
      return `<figure class="cs-figure wide">${img(b)}${caption(b.caption)}</figure>`;

    case 'compare':
      return `<div class="cs-compare wide" style="--ar:${cellRatio(b.before)}" role="group" aria-label="${attrText(`${b.beforeLabel} and ${b.afterLabel}`)}">
  <figure><p class="cs-label">${esc(smartText(b.beforeLabel))}</p>${img(b.before)}${caption(b.before.caption)}</figure>
  <figure><p class="cs-label">${esc(smartText(b.afterLabel))}</p>${img(b.after)}${caption(b.after.caption)}</figure>
</div>`;

    case 'gallery':
      return `<div class="cs-gallery cs-gallery--${b.items.length % 3 === 0 ? 3 : 2} wide" style="--ar:${cellRatio(b.items[0]!)}" role="region" aria-label="Gallery of ${b.items.length} screens" tabindex="0">
  <ul>${b.items.map((i) => `<li><figure>${img(i)}${caption(i.caption)}</figure></li>`).join('')}</ul>
</div>`;

    case 'quote':
      return `<figure class="cs-quote"><blockquote><p>${inlineHtml(b.text)}</p></blockquote><figcaption>${esc(smartText(b.speaker))}</figcaption></figure>`;

    case 'decision':
      return renderDecision(b);

    case 'metric':
      return renderMetrics([b]);

    case 'prototype':
      return renderPrototype(b);

    case 'break':
      return `<hr class="cs-break">`;
  }
}

function renderDecision(b: BlockOf<'decision'>): string {
  const hid = `d-${b.id}`;
  const options = b.options
    .map((o) => {
      const chosen = b.choice !== '' && o.label === b.choice; // blank options match a blank choice
      return `<li${chosen ? ' class="is-chosen"' : ''}>${
        chosen ? '<span class="cs-chosen">Chosen</span>' : ''
      }<strong>${inlineHtml(o.label)}</strong>${o.note ? ` <span class="cs-option-note">${inlineHtml(o.note)}</span>` : ''}</li>`;
    })
    .join('');
  return `<section class="cs-decision" aria-labelledby="${esc(hid)}">
  <p class="cs-label">Decision</p>
  <h3 id="${esc(hid)}">${inlineHtml(b.question)}</h3>
  <ul class="cs-options">${options}</ul>
  <p><strong>Why.</strong> ${inlineHtml(b.reason)}</p>${
    b.tradeoff ? `\n  <p><strong>Tradeoff.</strong> ${inlineHtml(b.tradeoff)}</p>` : ''
  }
</section>`;
}

function metricItem(m: BlockOf<'metric'>, debug = false): string {
  const context = [m.baseline, m.period].filter((x): x is string => !!x && x.trim() !== '');
  const id = debug ? ` data-cs-block="${esc(m.id)}"` : '';
  return `<li class="cs-metric"${id}><span class="cs-metric-value">${esc(smartText(m.value))}</span><span class="cs-metric-label">${esc(
    smartText(m.label),
  )}</span>${context.length ? `<span class="cs-metric-context">${esc(smartText(context.join(' · ')))}</span>` : ''}</li>`;
}

/** `debug` tags each number with its block id. Not for the key metrics strip, which repeats blocks found further down. */
function renderMetrics(metrics: BlockOf<'metric'>[], wide = true, debug = false): string {
  return `<ul class="cs-metrics${wide ? ' wide' : ''}">${metrics.map((m) => metricItem(m, debug)).join('')}</ul>`;
}

function renderPrototype(b: BlockOf<'prototype'>): string {
  if (!isSafeUrl(b.url)) return '';
  const note = b.note ? `<span class="cs-prototype-note">${inlineHtml(b.note)}</span>` : '';
  if (b.embed) {
    return `<div class="cs-prototype wide"><p class="cs-label">Prototype</p><iframe src="${esc(b.url)}" title="${attrText(b.title)}" loading="lazy" allowfullscreen></iframe>${note}</div>`;
  }
  return `<a class="cs-prototype-link" href="${esc(b.url)}" rel="noopener noreferrer"><span class="cs-label">Prototype</span><span class="cs-prototype-title">${inlineHtml(
    b.title,
  )} <span aria-hidden="true">↗</span></span>${note}</a>`;
}

/** Consecutive metric blocks form one row. */
export function renderBlocks(blocks: Block[], debug = false): string {
  const out: string[] = [];
  let metricRun: BlockOf<'metric'>[] = [];
  const flush = () => {
    if (metricRun.length) {
      const row = renderMetrics(metricRun, true, debug);
      out.push(debug ? tag(row, { ...blockInfo('metric'), what: `${blockInfo('metric').what} Consecutive Metric blocks are shown together as one row.` }) : row);
    }
    metricRun = [];
  };
  for (const b of blocks) {
    if (b.status === 'needsInput') continue;
    if (b.type === 'metric') {
      metricRun.push(b);
      continue;
    }
    flush();
    const html = renderBlock(b);
    out.push(debug ? tag(tagCaptions(html), { ...blockInfo(b.type), block: b.id }) : html);
  }
  flush();
  return out.join('\n');
}

// --------------------------------------------------------------- sections

function renderSection(s: Section, anchor: string, debug = false): string {
  const def = SECTIONS[s.kind];
  const hid = `h-${anchor}`;
  const headline = s.headline?.trim();
  const eyebrow = `<p class="cs-eyebrow">${esc(def.label)}</p>`;
  const h2 = headline
    ? `<h2 id="${esc(hid)}">${inlineHtml(headline)}</h2>`
    : `<h2 id="${esc(hid)}">${esc(def.label)}</h2>`;
  const heading = headline
    ? `${debug ? tag(eyebrow, PARTS.eyebrow) : eyebrow}\n  ${debug ? tag(h2, PARTS.headline) : h2}`
    : debug
      ? tag(h2, PARTS.labelAsHeading)
      : h2;
  const section = `<section class="cs-section" id="${esc(anchor)}" aria-labelledby="${esc(hid)}">
  ${heading}
${renderBlocks(s.blocks, debug)}
</section>`;
  return debug ? tag(section, sectionInfo(s.kind)) : section;
}

// ------------------------------------------------------------------ frame

const META_ORDER: [keyof CaseStudyDoc['frame']['meta'], string][] = [
  ['role', 'Role'],
  ['product', 'Product'],
  ['team', 'Team'],
  ['timeline', 'Timeline'],
  ['platform', 'Platform'],
  ['tools', 'Tools'],
];

function renderMeta(doc: CaseStudyDoc): string {
  const items: [string, string][] = [];
  for (const [key, label] of META_ORDER) {
    const v = doc.frame.meta[key];
    if (typeof v === 'string' && v.trim() !== '') items.push([label, v]);
  }
  if (doc.frame.meta.shipped !== undefined) {
    items.push(['Status', doc.frame.meta.shipped ? 'Shipped' : 'Not shipped']);
  }
  if (!items.length) return '';
  return `<dl class="cs-meta wide">${items
    .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(smartText(v))}</dd></div>`)
    .join('')}</dl>`;
}

function renderToc(doc: CaseStudyDoc): string {
  if (!showToc(doc)) return '';
  const list = tableOfContents(doc)
    .map((e) => `<li><a href="#${esc(e.anchor)}">${esc(e.label)}</a></li>`)
    .join('');
  return `<div class="cs-rail"><nav class="cs-toc" aria-label="On this page"><p class="cs-label">On this page</p><ol>${list}</ol></nav></div>`;
}

function renderInlineToc(doc: CaseStudyDoc): string {
  if (!showToc(doc)) return '';
  const list = tableOfContents(doc)
    .map((e) => `<li><a href="#${esc(e.anchor)}">${esc(e.label)}</a></li>`)
    .join('');
  return `<details class="cs-toc-inline"><summary>On this page</summary><nav aria-label="On this page"><ol>${list}</ol></nav></details>`;
}

function renderFooter(doc: CaseStudyDoc): string {
  const f = doc.frame.footer;
  if (!f || (!f.next && !f.contact)) return '';
  const next =
    f.next && isSafeUrl(f.next.url)
      ? `<a class="cs-footer-next" href="${esc(f.next.url)}"><span class="cs-label">Next case study</span><span class="cs-footer-title">${esc(
          smartText(f.next.title),
        )} <span aria-hidden="true">→</span></span></a>`
      : '';
  const contact =
    f.contact && isSafeUrl(f.contact.url)
      ? `<a class="cs-footer-contact" href="${esc(f.contact.url)}">${esc(smartText(f.contact.label))}</a>`
      : '';
  return `<footer class="cs-footer">${next}${contact}</footer>`;
}

export interface ArticleOptions {
  /** Add the debug attributes (see debug.ts). Off for every published page. */
  debug?: boolean;
  /**
   * Map each image path in the document to the URL to load it from. The editor
   * uses this to show images it holds in the browser. Unset, paths are used as
   * written and the output is unchanged.
   */
  resolveSrc?: (src: string) => string;
}

const UNESCAPE: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/** Rewrite the `src` of every `<img>`. Only images; prototype iframes keep their own URLs. */
function mapImageSrc(html: string, resolve: (src: string) => string): string {
  return html.replace(/(<img\b[^>]*?\ssrc=")([^"]*)(")/g, (_m, pre: string, src: string, post: string) => {
    const raw = src.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => UNESCAPE[e]!);
    return `${pre}${esc(resolve(raw))}${post}`;
  });
}

export function renderArticle(doc: CaseStudyDoc, opts: ArticleOptions = {}): string {
  const { frame } = doc;
  const anchors = sectionAnchors(doc);
  const metrics = keyMetrics(doc);
  const debug = opts.debug === true;
  const mark = (html: string, info: Parameters<typeof tag>[1]) => (debug ? tag(html, info) : html);

  const parts: string[] = [];
  if (frame.cover) {
    const focus = ` style="--fx:${pct(frame.cover.focus.x)};--fy:${pct(frame.cover.focus.y)}"`;
    const cover = `<figure class="cs-cover"${focus}>${img(frame.cover, { eager: true })}${caption(frame.cover.caption)}</figure>`;
    parts.push(debug ? tag(tagCaptions(cover), frameInfo('cover')) : cover);
  }
  const h1 = `<h1>${inlineHtml(frame.title || 'Untitled case study')}</h1>`;
  const subtitle = frame.subtitle ? `<p class="cs-subtitle">${inlineHtml(frame.subtitle)}</p>` : '';
  parts.push(`<header class="cs-header">
  ${mark(h1, frameInfo('title'))}${subtitle ? `\n  ${mark(subtitle, frameInfo('subtitle'))}` : ''}
</header>`);
  parts.push(mark(renderMeta(doc), PARTS.meta));
  if (frame.hero) {
    const banner = frame.hero.fit === 'banner';
    const focus = banner ? ` style="--fx:${pct(frame.hero.focus.x)};--fy:${pct(frame.hero.focus.y)}"` : '';
    const hero = `<figure class="cs-figure cs-hero${banner ? ' cs-hero--banner' : ''} wide"${focus}>${img(frame.hero, { eager: !frame.cover })}${caption(frame.hero.caption)}</figure>`;
    parts.push(debug ? tag(tagCaptions(hero), frameInfo('hero')) : hero);
  }
  if (frame.summary?.trim()) {
    parts.push(
      mark(`<section class="cs-summary" aria-label="Summary"><p>${inlineHtml(frame.summary)}</p></section>`, frameInfo('summary')),
    );
  }
  if (metrics.length) {
    parts.push(
      mark(
        `<section class="cs-keymetrics wide" aria-label="Key results">${renderMetrics(metrics, false)}</section>`,
        frameInfo('keyMetrics'),
      ),
    );
  }
  parts.push(mark(renderInlineToc(doc), PARTS.tocInline));
  for (const s of doc.sections) parts.push(renderSection(s, anchors.get(s.id)!, debug));
  parts.push(mark(renderFooter(doc), frameInfo('footer')));

  const out = `<div class="cs-body">${mark(renderToc(doc), PARTS.toc)}<article class="cs">
${parts.filter(Boolean).join('\n')}
</article></div>`;
  return opts.resolveSrc ? mapImageSrc(out, opts.resolveSrc) : out;
}

// ------------------------------------------------------------------- page

export interface PageOptions {
  /** Link to the stylesheet. Ignored when `inlineCss` is set. */
  cssHref?: string;
  inlineCss?: string;
  /** Font files to preload, as hrefs. */
  preload?: string[];
  /**
   * Debug build: add the outline overlay, toggle, and inspector (see
   * debug.ts). Off by default; a normal page contains none of it.
   */
  debug?: boolean;
  /** Link to the debug stylesheet. Only used when `debug` is set. */
  debugCssHref?: string;
  /** See ArticleOptions.resolveSrc. */
  resolveSrc?: (src: string) => string;
}

export function renderPage(doc: CaseStudyDoc, opts: PageOptions = {}): string {
  const title = smartText(doc.frame.title || 'Case study');
  const description = smartText((doc.frame.summary || doc.frame.subtitle || '').replace(/[*`]/g, ''));
  const preload = (opts.preload ?? [])
    .map((h) => `<link rel="preload" href="${esc(h)}" as="font" type="font/woff2" crossorigin>`)
    .join('\n');
  const css = opts.inlineCss
    ? `<style>${opts.inlineCss}</style>`
    : `<link rel="stylesheet" href="${esc(opts.cssHref ?? 'reader.css')}">`;
  return `<!doctype html>
<html lang="${esc(doc.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">\n<meta property="og:description" content="${esc(description)}">` : ''}
<meta property="og:title" content="${esc(title)}">
<meta property="og:type" content="article">
${preload}
<script>${THEME_INIT}</script>
${css}${opts.debug ? `\n<link rel="stylesheet" href="${esc(opts.debugCssHref ?? 'debug.css')}">` : ''}
</head>
<body>
<a class="cs-skip" href="#main">Skip to content</a>
${THEME_BUTTON}${opts.debug ? `\n${DEBUG_BUTTON}\n${DEBUG_PANEL}` : ''}
<main id="main">
${renderArticle(doc, { debug: opts.debug, resolveSrc: opts.resolveSrc })}
</main>
<script>${THEME_TOGGLE}</script>${opts.debug ? `\n<script>${DEBUG_SCRIPT}</script>` : ''}
</body>
</html>
`;
}
