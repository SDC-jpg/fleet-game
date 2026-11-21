// Small form fields shared by ShipArt's panels.

/** A small labelled number box. */
export function NumberField({
  label,
  value,
  onChange,
  step = 1,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <label className="sa-num">
      {label}
      <input
        type="number"
        value={value}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(v)) onChange(v);
        }}
      />
    </label>
  );
}

/** Flipbook settings: frames (when they can be changed), animation speed and looping. */
export function FlipbookFields({
  frames,
  fps,
  loop,
  animated,
  turnOnSpawn,
  turnEachLoop,
  onChange,
}: {
  /** Frame count, or undefined when it's fixed by the art (shown elsewhere). */
  frames?: number;
  fps: number;
  loop: boolean;
  /** It has more than one frame (offers "after each loop"). */
  animated: boolean;
  turnOnSpawn: boolean;
  turnEachLoop: boolean;
  onChange: (patch: FlipbookPatch) => void;
}) {
  return (
    <>
      <div className="sa-row">
        {frames !== undefined && (
          <NumberField label="Frames" value={frames} min={1} onChange={(v) => onChange({ frames: Math.max(1, Math.round(v)) })} />
        )}
        <NumberField label="Speed (FPS)" value={fps} min={1} onChange={(v) => onChange({ fps: Math.max(1, v) })} />
      </div>
      <label className="sa-row">
        <input type="checkbox" checked={loop} onChange={(e) => onChange({ loop: e.target.checked })} /> Loop
      </label>
      <label className="sa-row" title="Each copy (every explosion, particle, part on a ship...) is turned 0, 90, 180 or 270° at random when it appears, for variety">
        <input type="checkbox" checked={turnOnSpawn} onChange={(e) => onChange({ turnOnSpawn: e.target.checked || undefined })} /> Rotate randomly on spawn
      </label>
      {animated && (
        <label
          className="sa-row"
          title={loop ? 'A new random quarter turn (never the same as the last) every time it has played all its frames' : 'Only for looping animations: tick Loop first'}
        >
          <input type="checkbox" checked={turnEachLoop} disabled={!loop} onChange={(e) => onChange({ turnEachLoop: e.target.checked || undefined })} /> Rotate randomly after each loop
        </label>
      )}
    </>
  );
}

/** What FlipbookFields changes (undefined = take the setting away). */
export type FlipbookPatch = { frames?: number; fps?: number; loop?: boolean; turnOnSpawn?: boolean; turnEachLoop?: boolean };

/** A labelled slider with its value. Double-click puts it back to `reset` (if given). */
export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  reset,
  title,
  format = (v) => String(v),
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  reset?: number;
  title?: string;
  format?: (v: number) => string;
}) {
  return (
    <label className="sa-slider" title={title ?? (reset !== undefined ? `Double-click to reset (${format(reset)})` : undefined)}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => reset !== undefined && onChange(reset)}
      />
      <span className="sa-slider-value">{format(value)}</span>
    </label>
  );
}
