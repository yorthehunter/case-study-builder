/**
 * Debug overlay: outlines every part of the page and says what it is in our
 * own vocabulary (frame piece, section, block, part), taken from the same
 * registries the checklist and the brief use, so the names cannot drift.
 *
 * Debug builds only. A normal page contains none of this: no attributes, no
 * stylesheet, no script (see PageOptions.debug). The look lives in debug.css.
 */
import { BLOCKS, FRAME_PIECES, SECTIONS, TOC_MIN_SECTIONS, type BlockType, type SectionKind } from '../core';
import type { FramePieceId } from '../core';
import { esc } from './html';

export type DebugLayer = 'frame' | 'section' | 'block' | 'part';

export interface DebugInfo {
  layer: DebugLayer;
  /** Human name from the spec: "Title", "Context & problem", "Before / after". */
  name: string;
  /** Machine key: the piece id, section kind, or block type. */
  key: string;
  /** Required, Recommended, Optional, Automatic, Authored. */
  tier?: string;
  /** What this represents and what it is for. */
  what: string;
  /** For sections: the question the reader is asking. */
  ask?: string;
  /** For blocks: the block's id, so the editor can find the one being edited. */
  block?: string;
}

export const LAYER_LABEL: Record<DebugLayer, string> = {
  frame: 'Frame piece',
  section: 'Section',
  block: 'Block',
  part: 'Part',
};

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export const frameInfo = (id: FramePieceId): DebugInfo => {
  const def = FRAME_PIECES[id];
  return { layer: 'frame', name: def.label, key: id, tier: cap(def.tier), what: def.purpose };
};

export const sectionInfo = (kind: SectionKind): DebugInfo => {
  const def = SECTIONS[kind];
  return {
    layer: 'section',
    name: def.label,
    key: kind,
    tier: cap(def.tier),
    what: def.prompt,
    ask: def.readerQuestion,
  };
};

export const blockInfo = (type: BlockType): DebugInfo => {
  const def = BLOCKS[type];
  return { layer: 'block', name: def.label, key: type, what: def.description };
};

/** Things that are not registry entries: derived or automatic pieces and sub-parts. */
export const PARTS = {
  meta: {
    layer: 'frame',
    name: 'Metadata strip',
    key: 'meta',
    tier: 'Role required',
    what: 'Instant scope and ownership: role, product, team, timeline, platform, tools, status. Structured fields, not prose. The Role and Context sections check the role and product fields.',
  },
  toc: {
    layer: 'part',
    name: 'Table of contents',
    key: 'toc',
    tier: 'Automatic',
    what: `Built from the section labels so readers can jump around. Not authored. Shown from ${TOC_MIN_SECTIONS} sections up, as a side rail on wide screens.`,
  },
  tocInline: {
    layer: 'part',
    name: 'Table of contents (compact)',
    key: 'toc',
    tier: 'Automatic',
    what: 'The same contents list as a collapsible "On this page" block, used where the side rail does not fit.',
  },
  eyebrow: {
    layer: 'part',
    name: 'Section label',
    key: 'label',
    tier: 'Automatic',
    what: 'The fixed topic label for the section. It also drives the contents list and the checklist. Shown small above the headline.',
  },
  headline: {
    layer: 'part',
    name: 'Section headline',
    key: 'headline',
    tier: 'Authored',
    what: 'The writer\'s one-line finding for the section. It should state what was found, not the topic.',
  },
  labelAsHeading: {
    layer: 'part',
    name: 'Section label (as heading)',
    key: 'label',
    tier: 'Automatic',
    what: 'No headline was written, so the fixed topic label is used as the heading. Add a headline that states the finding.',
  },
  caption: {
    layer: 'part',
    name: 'Caption',
    key: 'caption',
    tier: 'Authored',
    what: 'Tells the reader what to look at in an image. Every image needs one.',
  },
  attribution: {
    layer: 'part',
    name: 'Quote attribution',
    key: 'speaker',
    tier: 'Authored',
    what: 'Who said it, by role.',
  },
} satisfies Record<string, DebugInfo>;

function attrs(info: DebugInfo): string {
  // The layer is shown by color (and named in the inspector), so the tag is just name and tier.
  const tag = `${info.name}${info.tier ? ` · ${info.tier}` : ''}`;
  return (
    ` data-cs-layer="${info.layer}" data-cs-name="${esc(info.name)}" data-cs-key="${esc(info.key)}"` +
    (info.tier ? ` data-cs-tier="${esc(info.tier)}"` : '') +
    ` data-cs-what="${esc(info.what)}"` +
    (info.ask ? ` data-cs-ask="${esc(info.ask)}"` : '') +
    (info.block ? ` data-cs-block="${esc(info.block)}"` : '') +
    ` data-cs-tag="${esc(tag)}"`
  );
}

/** Add the debug attributes to the first opening tag of an HTML fragment. Empty input stays empty. */
export function tag(html: string, info: DebugInfo): string {
  return html.replace(/^(\s*<[A-Za-z][\w-]*)/, `$1${attrs(info)}`);
}

/** Tag image captions and quote attributions inside a fragment. */
export function tagCaptions(html: string): string {
  return html.replace(/(<\/blockquote>)?<figcaption>/g, (_m, quote: string | undefined) =>
    quote ? `${quote}<figcaption${attrs(PARTS.attribution)}>` : `<figcaption${attrs(PARTS.caption)}>`,
  );
}

// ------------------------------------------------------------------ page

export const DEBUG_KEY = 'cs-debug';

export const DEBUG_BUTTON = `<button class="cs-debug-toggle" type="button" aria-pressed="false" hidden>Debug</button>`;
export const DEBUG_PANEL = `<aside class="cs-debug-panel" aria-hidden="true" hidden></aside>`;

/** Toggle and hover inspector. Builds the panel with textContent only, never innerHTML. */
export const DEBUG_SCRIPT = `(function(){
var root=document.documentElement,KEY='${DEBUG_KEY}';
var LAYERS={frame:'Frame piece',section:'Section',block:'Block',part:'Part'};
var btn=document.querySelector('.cs-debug-toggle'),panel=document.querySelector('.cs-debug-panel');
if(!btn||!panel)return;
var hot=null;
function clear(){if(hot){hot.classList.remove('cs-dbg-hot');hot=null}panel.hidden=true}
function set(on){
if(on)root.setAttribute('data-debug','');else root.removeAttribute('data-debug');
btn.setAttribute('aria-pressed',String(on));
try{localStorage.setItem(KEY,on?'1':'0')}catch(e){}
if(!on)clear();
}
function line(label,text){var p=document.createElement('p');var b=document.createElement('strong');b.textContent=label+' ';p.appendChild(b);p.appendChild(document.createTextNode(text));return p}
function show(el){
if(el===hot)return;
if(hot)hot.classList.remove('cs-dbg-hot');
hot=el;el.classList.add('cs-dbg-hot');
var d=el.dataset,path=[],n=el;
while(n&&n.dataset){if(n.dataset.csName)path.unshift((LAYERS[n.dataset.csLayer]||'')+': '+n.dataset.csName);n=n.parentElement}
panel.textContent='';
var t=document.createElement('p');t.className='cs-dbg-title';t.textContent=d.csName;panel.appendChild(t);
var m=document.createElement('p');m.className='cs-dbg-meta';m.textContent=(LAYERS[d.csLayer]||'')+(d.csTier?' · '+d.csTier:'')+' · '+d.csKey;panel.appendChild(m);
if(d.csWhat)panel.appendChild(line('Represents',d.csWhat));
if(d.csAsk)panel.appendChild(line('The reader is asking',d.csAsk));
if(path.length>1)panel.appendChild(line('Path',path.join(' › ')));
panel.hidden=false;
}
document.addEventListener('pointerover',function(e){
if(!root.hasAttribute('data-debug'))return;
var t=e.target&&e.target.closest?e.target.closest('[data-cs-name]'):null;
if(t)show(t);else clear();
});
root.addEventListener('mouseleave',clear);
btn.hidden=false;
btn.addEventListener('click',function(){set(!root.hasAttribute('data-debug'))});
try{if(localStorage.getItem(KEY)==='1')set(true)}catch(e){}
})();`;
