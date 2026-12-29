import { useId } from 'react';
import {
  COVER_RECOMMENDED_HEIGHT,
  COVER_RECOMMENDED_WIDTH,
  FRAME_PIECES,
  KEY_METRICS_SOFT_MAX,
  SUMMARY_MAX_WORDS,
  SUMMARY_MIN_WORDS,
  allBlocks,
  isSafeUrl,
  setFooterLink,
  setFrameText,
  setKeyMetrics,
  setMetaShipped,
  setMetaText,
  updateCover,
  updateHero,
  wordCount,
  type CaseStudyDoc,
  type MetaTextField,
} from '../../core';
import { setCoverFromFile, setHeroFromFile } from '../images/actions';
import { useImageContext } from '../images/context';
import { DropTarget, PickButton } from '../images/Drop';
import type { FrameRowType } from '../rail/model';
import { store } from '../store/use-store';
import { Provenance } from './Provenance';
import { TextField } from './TextField';

const edit = store.edit;

const META_FIELDS: { field: MetaTextField; label: string; example: string; help?: string }[] = [
  { field: 'role', label: 'Your role', example: 'Lead product designer', help: 'Your title on this project.' },
  { field: 'product', label: 'Product', example: 'Marlow Health patient app', help: 'The product or system this work was for.' },
  { field: 'team', label: 'Team', example: '1 product manager, 1 researcher, 5 engineers', help: 'Who you worked with, by function and headcount.' },
  { field: 'timeline', label: 'Timeline', example: '6 months, 2025' },
  { field: 'platform', label: 'Platform', example: 'iOS, Android, web' },
  { field: 'tools', label: 'Tools', example: 'Figma, FigJam' },
];

/** The fields of one page piece. */
export function FrameFields({ type, doc, images }: { type: FrameRowType; doc: CaseStudyDoc; images: Map<string, string> }) {
  const { frame } = doc;
  switch (type) {
    case 'cover':
      return <CoverForm doc={doc} images={images} />;
    case 'title':
    case 'subtitle':
      return (
        <>
          <Provenance doc={doc} field={type} />
          <TextField
            id={`f-${type}`}
            label={FRAME_PIECES[type].label}
            help={FRAME_PIECES[type].prompt}
            example={FRAME_PIECES[type].example}
            value={frame[type] ?? ''}
            onChange={(v) => edit((d) => setFrameText(d, type, v))}
          />
        </>
      );
    case 'meta':
      return <MetaFields doc={doc} />;
    case 'hero':
      return <HeroForm doc={doc} images={images} />;
    case 'summary': {
      const words = wordCount(frame.summary ?? '');
      return (
        <>
          <Provenance doc={doc} field="summary" />
          <TextField
            id="f-summary"
            label="Summary"
            help={FRAME_PIECES.summary.prompt}
            example={FRAME_PIECES.summary.example}
            rows={5}
            value={frame.summary ?? ''}
            onChange={(v) => edit((d) => setFrameText(d, 'summary', v))}
            note={`${words} ${words === 1 ? 'word' : 'words'}. Aim for ${SUMMARY_MIN_WORDS} to ${SUMMARY_MAX_WORDS}.`}
          />
        </>
      );
    }
    case 'keyMetrics':
      return <KeyMetricsForm doc={doc} />;
    case 'footer':
      return (
        <>
          <Provenance doc={doc} field="footer" />
          <FooterForm doc={doc} />
        </>
      );
  }
}

// --------------------------------------------------------------------- meta

function MetaFields({ doc }: { doc: CaseStudyDoc }) {
  const { frame } = doc;
  return (
    <>
      {META_FIELDS.map(({ field, label, example, help }) => (
        <div key={field}>
          <Provenance doc={doc} field={`meta.${field}`} />
          <TextField
            id={`f-meta-${field}`}
            label={label}
            help={help}
            example={example}
            plain
            value={frame.meta[field] ?? ''}
            onChange={(v) => edit((d) => setMetaText(d, field, v))}
          />
        </div>
      ))}
      <div className="field">
        <label htmlFor="f-meta-shipped">Did it ship?</label>
        <select
          id="f-meta-shipped"
          value={frame.meta.shipped === undefined ? '' : frame.meta.shipped ? 'yes' : 'no'}
          onChange={(e) => edit((d) => setMetaShipped(d, e.target.value === '' ? undefined : e.target.value === 'yes'))}
        >
          <option value="">Not stated (nothing shown)</option>
          <option value="yes">Shipped to real users</option>
          <option value="no">Not shipped</option>
        </select>
      </div>
    </>
  );
}

// -------------------------------------------------------------- image pieces

/** Click the picture, or use the sliders, to choose the point that stays in view when it is cropped. */
function FocusPicker({
  src,
  focus,
  active,
  onFocus,
}: {
  src: string;
  focus: { x: number; y: number };
  /** False when the whole image shows, so there is nothing to choose. */
  active: boolean;
  onFocus: (focus: { x: number; y: number }) => void;
}) {
  return (
    <>
      <button
        type="button"
        className={`hero-pick${active ? ' is-active' : ''}`}
        disabled={!active}
        aria-label="Pick the point to keep in view: click the image"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = Math.round(((e.clientX - r.left) / r.width) * 100);
          const y = Math.round(((e.clientY - r.top) / r.height) * 100);
          onFocus({ x: clamp(x), y: clamp(y) });
        }}
      >
        <img src={src} alt="" />
        {active && <span className="hero-dot" style={{ left: `${focus.x}%`, top: `${focus.y}%` }} />}
      </button>
      <p className="muted hero-edit__note">{active ? 'Click the image to choose the point kept in view.' : 'Showing the whole image.'}</p>
    </>
  );
}

function FocusSliders({ focus, onFocus }: { focus: { x: number; y: number }; onFocus: (focus: { x: number; y: number }) => void }) {
  return (
    <fieldset className="field focus">
      <legend>Point kept in view</legend>
      {(['x', 'y'] as const).map((axis) => (
        <label key={axis} className="focus__row">
          <span>{axis === 'x' ? 'From the left' : 'From the top'}</span>
          <input type="range" min={0} max={100} value={focus[axis]} onChange={(e) => onFocus({ ...focus, [axis]: Number(e.target.value) })} />
          <output>{focus[axis]}%</output>
        </label>
      ))}
    </fieldset>
  );
}

// -------------------------------------------------------------------- cover

function CoverForm({ doc, images }: { doc: CaseStudyDoc; images: Map<string, string> }) {
  const cover = doc.frame.cover;
  const notes = useImageContext().hints.get('cover') ?? [];
  const choose = (files: File[]) => void setCoverFromFile(files);
  if (!cover) {
    return (
      <DropTarget className="drop" onFiles={choose}>
        <p className="drop__text">
          A wide image above the title, {COVER_RECOMMENDED_WIDTH} × {COVER_RECOMMENDED_HEIGHT} px or larger. Drop one here, paste one, or
          choose a file. It is cropped to a band, so keep anything important away from the edges.
        </p>
        <PickButton label="Choose an image for the cover" onFiles={choose}>
          Choose an image
        </PickButton>
      </DropTarget>
    );
  }
  const setFocus = (focus: { x: number; y: number }) => edit((d) => updateCover(d, { focus }));
  return (
    <>
      <Provenance doc={doc} field="cover" />
      <DropTarget className="hero-edit" onFiles={choose}>
        <FocusPicker src={images.get(cover.src) ?? cover.src} focus={cover.focus} active onFocus={setFocus} />
      </DropTarget>
      <p className="imgfield__meta">
        <span className="muted">
          {cover.width} × {cover.height} px
        </span>
        <PickButton label="Replace image for the cover" onFiles={choose}>
          Replace image
        </PickButton>
      </p>
      {notes.map((n) => (
        <p key={n} className="imgfield__hint">
          {n}
        </p>
      ))}
      <FocusSliders focus={cover.focus} onFocus={setFocus} />
      <TextField
        id="cover-alt"
        label="Alt text"
        help="What the image shows and why it matters, for people who cannot see it."
        rows={3}
        plain
        value={cover.alt}
        onChange={(v) => edit((d) => updateCover(d, { alt: v }))}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={cover.decorative === true}
          onChange={(e) => edit((d) => updateCover(d, { decorative: e.target.checked ? true : undefined }))}
        />
        This image is only decoration (no alt text needed)
      </label>
      <TextField
        id="cover-caption"
        label="Caption (optional)"
        value={cover.caption}
        onChange={(v) => edit((d) => updateCover(d, { caption: v }))}
      />
    </>
  );
}

// --------------------------------------------------------------------- hero

function HeroForm({ doc, images }: { doc: CaseStudyDoc; images: Map<string, string> }) {
  const hero = doc.frame.hero;
  const id = useId();
  const notes = useImageContext().hints.get('hero') ?? [];
  if (!hero) {
    return (
      <DropTarget className="drop" onFiles={(files) => void setHeroFromFile(files)}>
        <p className="drop__text">
          The opening image of the page. Drop one here, paste one, or choose a file. You can crop it to a banner afterwards.
        </p>
        <PickButton label="Choose an image for the hero" onFiles={(files) => void setHeroFromFile(files)}>
          Choose an image
        </PickButton>
      </DropTarget>
    );
  }
  const banner = hero.fit === 'banner';
  const src = images.get(hero.src) ?? hero.src;
  return (
    <>
      <Provenance doc={doc} field="hero" />
      <DropTarget className="hero-edit" onFiles={(files) => void setHeroFromFile(files)}>
        <FocusPicker src={src} focus={hero.focus} active={banner} onFocus={(focus) => edit((d) => updateHero(d, { focus }))} />
      </DropTarget>
      <p className="imgfield__meta">
        <span className="muted">
          {hero.width} × {hero.height} px
        </span>
        <PickButton label="Replace image for the hero" onFiles={(files) => void setHeroFromFile(files)}>
          Replace image
        </PickButton>
      </p>
      {notes.map((n) => (
        <p key={n} className="imgfield__hint">
          {n}
        </p>
      ))}

      <div className="field">
        <label htmlFor={`${id}-fit`}>How it is shown</label>
        <p className="field__help">The whole image is the default. A banner crops it to a wide strip so the first screen stays short.</p>
        <select
          id={`${id}-fit`}
          value={hero.fit}
          onChange={(e) => edit((d) => updateHero(d, { fit: e.target.value === 'banner' ? 'banner' : 'fit' }))}
        >
          <option value="fit">Whole image</option>
          <option value="banner">Banner crop</option>
        </select>
      </div>

      {banner && <FocusSliders focus={hero.focus} onFocus={(focus) => edit((d) => updateHero(d, { focus }))} />}

      <TextField
        id="hero-alt"
        label="Alt text"
        help="What the image shows and why it matters, for people who cannot see it."
        rows={3}
        plain
        value={hero.alt}
        onChange={(v) => edit((d) => updateHero(d, { alt: v }))}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={hero.decorative === true}
          onChange={(e) => edit((d) => updateHero(d, { decorative: e.target.checked ? true : undefined }))}
        />
        This image is only decoration (no alt text needed)
      </label>
      <TextField
        id={`${id}-caption`}
        label="Caption"
        help="Tell the reader what to look at."
        value={hero.caption}
        onChange={(v) => edit((d) => updateHero(d, { caption: v }))}
      />
    </>
  );
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

// ------------------------------------------------------------- key metrics

function KeyMetricsForm({ doc }: { doc: CaseStudyDoc }) {
  const metrics = allBlocks(doc)
    .map((x) => x.block)
    .filter((b) => b.type === 'metric');
  const chosen = doc.frame.keyMetrics;
  if (metrics.length === 0) {
    return <p className="muted">No metrics yet. Add Metric blocks in the Impact section, then pick up to three to feature here.</p>;
  }
  const full = chosen.length >= KEY_METRICS_SOFT_MAX;
  return (
    <fieldset className="field">
      <legend>Feature up to {KEY_METRICS_SOFT_MAX} metrics at the top</legend>
      {metrics.map((m) => {
        const on = chosen.includes(m.id);
        const label = [m.value, m.label].filter((s) => s.trim() !== '').join(' ') || 'Metric with no value yet';
        return (
          <label key={m.id} className="check">
            <input
              type="checkbox"
              checked={on}
              disabled={!on && full}
              onChange={(e) =>
                edit((d) => setKeyMetrics(d, e.target.checked ? [...d.frame.keyMetrics, m.id] : d.frame.keyMetrics.filter((id) => id !== m.id)))
              }
            />
            {label}
          </label>
        );
      })}
      {full && <p className="field__note">Three are featured. Untick one to choose another.</p>}
      {chosen.length > 1 && <p className="field__note">They appear in the order you ticked them.</p>}
    </fieldset>
  );
}

// ------------------------------------------------------------------ footer

function FooterForm({ doc }: { doc: CaseStudyDoc }) {
  const next = doc.frame.footer?.next;
  const contact = doc.frame.footer?.contact;
  const bad = (url: string | undefined) => (url && url.trim() !== '' && !isSafeUrl(url) ? 'Use an address starting with https://, http:// or mailto:.' : undefined);
  return (
    <>
      <TextField
        id="f-next-title"
        label="Next case study: title"
        plain
        example="Redesigning the clinic check-in kiosk"
        value={next?.title ?? ''}
        onChange={(v) => edit((d) => setFooterLink(d, 'next', { title: v, url: d.frame.footer?.next?.url ?? '' }))}
      />
      <TextField
        id="f-next-url"
        label="Next case study: address"
        plain
        example="https://example.com/work/check-in"
        value={next?.url ?? ''}
        note={bad(next?.url)}
        onChange={(v) => edit((d) => setFooterLink(d, 'next', { title: d.frame.footer?.next?.title ?? '', url: v }))}
      />
      <TextField
        id="f-contact-label"
        label="Get in touch: link text"
        plain
        example="Get in touch"
        value={contact?.label ?? ''}
        onChange={(v) => edit((d) => setFooterLink(d, 'contact', { label: v, url: d.frame.footer?.contact?.url ?? '' }))}
      />
      <TextField
        id="f-contact-url"
        label="Get in touch: address"
        plain
        example="mailto:you@example.com"
        value={contact?.url ?? ''}
        note={bad(contact?.url)}
        onChange={(v) => edit((d) => setFooterLink(d, 'contact', { label: d.frame.footer?.contact?.label ?? '', url: v }))}
      />
    </>
  );
}
