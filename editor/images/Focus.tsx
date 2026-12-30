/** Choosing the point of a picture that stays in view when it is cropped. */

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** Click the picture, or use the sliders, to choose the point that stays in view when it is cropped. */
export function FocusPicker({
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

export function FocusSliders({ focus, onFocus }: { focus: { x: number; y: number }; onFocus: (focus: { x: number; y: number }) => void }) {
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
