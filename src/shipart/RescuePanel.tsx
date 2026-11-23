// ShipArt → Rescues: one rescue's settings (docs/RESCUES.md). Its commander (name, portrait),
// its ship or fleet's name and category, what the commander says (its own lines per kind, plus
// the shared default lines unless switched off) and its ships (each a design edited like any
// ship: click Edit; a tier and a place in the formation). The shared default lines and the
// categories are edited here too (they apply to every rescue).

import { useState } from 'react';
import { ASSET_ROOT } from '../engine/assets';
import { LINE_KINDS, LINE_KIND_LABELS, type Rescue, type RescuesFile } from '../game/rescues';

/** Lines as one text box: one line per row. */
function LinesField({ value, onChange, rows = 3 }: { value: string[]; onChange: (lines: string[]) => void; rows?: number }) {
  const [text, setText] = useState(value.join('\n'));
  return (
    <textarea
      className="sa-lines"
      rows={rows}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split('\n').map((l) => l.trim()).filter(Boolean))}
      onKeyDown={(e) => e.stopPropagation()}
    />
  );
}

export function RescuePanel({
  file,
  rescue,
  portraits,
  shipDesigns,
  subject,
  readOnly,
  onChange,
  onChangeFile,
  onEditShip,
  onAddShip,
  onDuplicateShip,
  onRemoveShip,
  onDuplicate,
  onDelete,
}: {
  file: RescuesFile;
  rescue: Rescue;
  /** Images that can be portraits (files in rescues/). */
  portraits: string[];
  /** Ship designs a new ship can be copied from. */
  shipDesigns: string[];
  /** The ship design being edited (highlighted in the list). */
  subject: string;
  readOnly: boolean;
  /** Change this rescue. */
  onChange: (fn: (r: Rescue) => void) => void;
  /** Change the shared parts (default lines, categories). */
  onChangeFile: (fn: (f: RescuesFile) => void) => void;
  onEditShip: (design: string) => void;
  /** Add a ship: from the default freighter (source null) or a copy of a design. */
  onAddShip: (source: string | null) => void;
  onDuplicateShip: (index: number) => void;
  onRemoveShip: (index: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [source, setSource] = useState('');
  const [showDefaults, setShowDefaults] = useState(false);
  return (
    <aside className="sa-vfx sa-rescue">
      <h2>Rescue</h2>
      <div className="sa-sub">id: {rescue.id}</div>
      <fieldset disabled={readOnly}>
        <label className="sa-row sa-field">
          <span>Commander</span>
          <input value={rescue.commander} onChange={(e) => onChange((r) => (r.commander = e.target.value))} onKeyDown={(e) => e.stopPropagation()} />
        </label>
        <div className="sa-row sa-portrait-row">
          <img className="sa-portrait" src={ASSET_ROOT + rescue.portrait} alt="" width={51} height={51} />
          <img className="sa-portrait big" src={ASSET_ROOT + rescue.portrait} alt="" width={102} height={102} />
        </div>
        <label className="sa-row sa-field">
          <span>Portrait</span>
          <select value={rescue.portrait} onChange={(e) => onChange((r) => (r.portrait = e.target.value))}>
            {[...new Set([rescue.portrait, ...portraits])].map((p) => (
              <option key={p} value={p}>
                {p.replace(/^rescues\//, '')}
              </option>
            ))}
          </select>
        </label>
        <div className="sa-note">51×51 PNG in public/assets/rescues/ (the card draws its 1 px frame around it).</div>
        <label className="sa-row sa-field">
          <span>Ship / fleet</span>
          <input value={rescue.name} onChange={(e) => onChange((r) => (r.name = e.target.value))} onKeyDown={(e) => e.stopPropagation()} />
        </label>
        <label className="sa-row sa-field">
          <span>Category</span>
          <select
            value={rescue.category}
            onChange={(e) => {
              const v = e.target.value;
              if (v !== '+') return onChange((r) => (r.category = v));
              const name = window.prompt('New category:')?.trim();
              if (!name) return;
              onChangeFile((f) => {
                if (!f.categories.includes(name)) f.categories.push(name);
              });
              onChange((r) => (r.category = name));
            }}
          >
            {[...new Set([...file.categories, rescue.category])].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value="+">Add category…</option>
          </select>
        </label>

        <div className="sa-sub">What the commander says (one line per row)</div>
        <label className="sa-row">
          <input type="checkbox" checked={rescue.useDefaultLines} onChange={(e) => onChange((r) => (r.useDefaultLines = e.target.checked))} /> Use the default lines too
        </label>
        {LINE_KINDS.map((k) => (
          <div key={`${rescue.id}-${k}`} className="sa-lines-block">
            <div className="sa-lines-label">{LINE_KIND_LABELS[k]}</div>
            <LinesField value={rescue.lines[k]} onChange={(lines) => onChange((r) => (r.lines[k] = lines))} />
          </div>
        ))}

        <div className="sa-sub">Ships</div>
        {rescue.ships.map((s, i) => (
          <div key={s.design} className={'sa-rescue-ship' + (s.design === subject ? ' on' : '')}>
            <div className="sa-row">
              <b>#{i + 1}</b>
              <span className="sa-note">{s.design.replace(/^ship\./, '')}</span>
            </div>
            <div className="sa-row">
              <label>
                Tier{' '}
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={s.tier}
                  onChange={(e) => onChange((r) => (r.ships[i].tier = Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 1)))))}
                  onKeyDown={(e) => e.stopPropagation()}
                />
              </label>
              <label>
                x <input type="number" value={s.x} onChange={(e) => onChange((r) => (r.ships[i].x = Number(e.target.value) || 0))} onKeyDown={(e) => e.stopPropagation()} />
              </label>
              <label>
                y <input type="number" value={s.y} onChange={(e) => onChange((r) => (r.ships[i].y = Number(e.target.value) || 0))} onKeyDown={(e) => e.stopPropagation()} />
              </label>
            </div>
            <div className="sa-row sa-wrap">
              <button onClick={() => onEditShip(s.design)}>Edit</button>
              <button onClick={() => onDuplicateShip(i)}>Duplicate</button>
              <button disabled={rescue.ships.length <= 1} onClick={() => window.confirm(`Remove ship #${i + 1}?`) && onRemoveShip(i)}>
                Remove
              </button>
            </div>
          </div>
        ))}
        <div className="sa-row">
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Default freighter</option>
            {shipDesigns.map((d) => (
              <option key={d} value={d}>
                Copy of {d.replace(/^ship\./, '')}
              </option>
            ))}
          </select>
          <button onClick={() => onAddShip(source || null)}>+ Ship</button>
        </div>
        <div className="sa-note">x is forward, y to the right, in game pixels from the fleet's middle. The tier sets its strength (health, guns).</div>

        <div className="sa-sub">This rescue</div>
        <div className="sa-row sa-wrap">
          <button onClick={onDuplicate}>Duplicate rescue</button>
          <button onClick={() => window.confirm(`Delete the rescue "${rescue.name}" and its ships' designs?`) && onDelete()}>Delete rescue</button>
        </div>

        <button className="sa-rollout" onClick={() => setShowDefaults(!showDefaults)}>
          {showDefaults ? '▾' : '▸'} Default lines (all rescues)
        </button>
        {showDefaults &&
          LINE_KINDS.map((k) => (
            <div key={`default-${k}`} className="sa-lines-block">
              <div className="sa-lines-label">{LINE_KIND_LABELS[k]}</div>
              <LinesField value={file.defaultLines[k]} onChange={(lines) => onChangeFile((f) => (f.defaultLines[k] = lines))} rows={4} />
            </div>
          ))}
      </fieldset>
    </aside>
  );
}
