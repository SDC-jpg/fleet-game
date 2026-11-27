// ShipArt → Allies: one ally ship or fleet's settings (docs/RESCUES.md; saved in rescues.json, since
// for now allies are won by rescuing them from a distress beacon, though other ways may come). Its
// commander (name, portrait), its name and category, its ships (each a design edited like any ship:
// click its box to show its settings in the right panel; tier, place, hue, power), what it does when
// you call it, and the commander's rescue text lines (folded; plus the shared default lines).

import { useState } from 'react';
import { ASSET_ROOT } from '../engine/assets';
import { ALLY_ROLES, ALLY_ROLE_LABELS, LINE_KINDS, LINE_KIND_LABELS, allyDescription, allyPower, beaconWaves, type AllyRole, type Rescue, type RescuesFile } from '../game/rescues';
import { CONFIG } from '../game/config';
import { TypeBox } from './fields';

/** Lines as one text box: one line per row. */
function LinesField({ value, onChange, rows = 5 }: { value: string[]; onChange: (lines: string[]) => void; rows?: number }) {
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
  shipImages,
  imageOf,
  onShipImage,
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
  fleetIdle,
  onFleetIdle,
  onPickShip,
  linesOpen,
  onLinesOpen,
}: {
  file: RescuesFile;
  rescue: Rescue;
  /** Images that can be portraits (files in rescues/). */
  portraits: string[];
  /** Ship designs a new ship can be copied from. */
  shipDesigns: string[];
  /** Every ship image (PNGs in ships/) a ship can use. */
  shipImages: string[];
  /** The image file each design uses now. */
  imageOf: (design: string) => string | undefined;
  /** Give a ship design another image. */
  onShipImage: (design: string, file: string) => void;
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
  /** The fleet preview's idle motion (on/off). */
  fleetIdle: boolean;
  onFleetIdle: (on: boolean) => void;
  /** A ship's box was clicked: show its settings (right panel), staying in the fleet view. */
  onPickShip: (design: string) => void;
  /** The rescue text lines section is unfolded (remembered with the view). */
  linesOpen: boolean;
  onLinesOpen: (open: boolean) => void;
}) {
  const [source, setSource] = useState('');
  const [showDefaults, setShowDefaults] = useState(false);
  return (
    <aside className="sa-vfx sa-rescue">
      <h2>Ally</h2>
      <fieldset disabled={readOnly}>
        <label className="sa-row" title="Unchecked: it never appears in the game (no distress beacon leads to it); it stays here to work on">
          <input type="checkbox" checked={rescue.available !== false} onChange={(e) => onChange((r) => (e.target.checked ? delete r.available : (r.available = false)))} /> <b>Available in game</b>
        </label>
      </fieldset>
      <div className="sa-sub">id: {rescue.id}</div>
      <fieldset disabled={readOnly}>
        <label className="sa-row sa-field">
          <span>Commander</span>
          <input value={rescue.commander} onChange={(e) => onChange((r) => (r.commander = e.target.value))} onKeyDown={(e) => e.stopPropagation()} />
        </label>
        <div className="sa-row sa-portrait-row">
          <img className="sa-portrait" src={ASSET_ROOT + rescue.portrait} alt="" width={64} height={64} />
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
        <div className="sa-note">32×32 PNG in public/assets/rescues/ (the card draws its 1 px frame around it).</div>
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

        <div className="sa-sub">Ships</div>
        <div className="sa-note">#1 is the fleet's flagship: in the game the others hold their places relative to it. Click a ship's box to show its settings (guns, skills…) in the right panel; the preview marks it with an arrow.</div>
        <label className="sa-row" title="Places its ships in rings around #1 like your own fleet (biggest nearest), and re-places them whenever a ship is added, removed or changes tier. Untick to place them by hand (x, y).">
          <input
            type="checkbox"
            checked={!rescue.manualFormation}
            onChange={(e) =>
              onChange((r) => {
                if (e.target.checked) delete r.manualFormation;
                else r.manualFormation = true;
              })
            }
          />{' '}
          Use default fleet formation
        </label>
        <label className="sa-row" title="In the fleet preview (pick the fleet in the list), its ships drift and sway gently in their places">
          <input type="checkbox" checked={fleetIdle} onChange={(e) => onFleetIdle(e.target.checked)} /> Idle motion in the preview
        </label>
        {rescue.ships.map((s, i) => (
          <div
            key={s.design}
            className={'sa-rescue-ship' + (s.design === subject ? ' on' : '')}
            // Picking it (but not when a button in it was pressed: they do their own thing).
            onClick={(e) => !(e.target as HTMLElement).closest('button') && s.design !== subject && onPickShip(s.design)}
          >
            <div className="sa-row">
              <b>#{i + 1}{i === 0 ? ' Flagship' : ''}</b>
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
                x <input type="number" disabled={!rescue.manualFormation} title={rescue.manualFormation ? undefined : 'Placed by the default fleet formation (untick it to place by hand)'} value={s.x} onChange={(e) => onChange((r) => (r.ships[i].x = Number(e.target.value) || 0))} onKeyDown={(e) => e.stopPropagation()} />
              </label>
              <label>
                y <input type="number" disabled={!rescue.manualFormation} title={rescue.manualFormation ? undefined : 'Placed by the default fleet formation (untick it to place by hand)'} value={s.y} onChange={(e) => onChange((r) => (r.ships[i].y = Number(e.target.value) || 0))} onKeyDown={(e) => e.stopPropagation()} />
              </label>
            </div>
            <label className="sa-row sa-field" title="The ship's picture (any PNG in public/assets/ships/). Its guns, mounts and hit shape stay where they are; refit the hit shape if the outline changed.">
              <span>Image</span>
              <select value={imageOf(s.design) ?? ''} onChange={(e) => e.target.value && onShipImage(s.design, e.target.value)}>
                {[...new Set([imageOf(s.design) ?? '', ...shipImages])].filter(Boolean).map((f) => (
                  <option key={f} value={f}>
                    {f.replace(/^ships\//, '')}
                  </option>
                ))}
              </select>
            </label>
            <div className="sa-row" title="Turns the hull's colours around the colour wheel: 0 = its own colours, 50 = opposite colours, 100 = back to its own">
              <label>
                Hue shift{' '}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={s.hue ?? 0}
                  onChange={(e) =>
                    onChange((r) => {
                      const v = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                      if (v) r.ships[i].hue = v;
                      else delete r.ships[i].hue;
                    })
                  }
                  onKeyDown={(e) => e.stopPropagation()}
                />
              </label>
              <input type="range" min={0} max={100} value={s.hue ?? 0} onChange={(e) => onChange((r) => (Number(e.target.value) ? (r.ships[i].hue = Number(e.target.value)) : delete r.ships[i].hue))} />
            </div>
            <div className="sa-row" title="Multiplies this ship's health and the damage of all its guns and skills (1 = an ordinary ship of its tier; 1.5 = half as strong again in both). For tougher, better-than-average versions of a ship.">
              <label>
                Power ×{' '}
                <TypeBox
                  min={0.1}
                  max={20}
                  width={48}
                  value={s.power ?? 1}
                  onCommit={(v) =>
                    onChange((r) => {
                      const p = Math.round(v * 100) / 100;
                      if (p === 1) delete r.ships[i].power;
                      else r.ships[i].power = p;
                    })
                  }
                />
              </label>
              <span className="sa-note">health, guns, skills</span>
            </div>
            <div className="sa-row sa-wrap">
              <button onClick={() => onEditShip(s.design)} title="Show this ship on its own (leaves the fleet view)">
                Open alone
              </button>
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
        <div className="sa-note">x is forward, y to the right, in game pixels; the formation keeps its shape around the flagship (#1). The tier sets its strength (health, guns).</div>

        <div className="sa-sub">When you call it</div>
        <label className="sa-row sa-field">
          <span>Role</span>
          <select value={rescue.ally.role} onChange={(e) => onChange((r) => (r.ally.role = e.target.value as AllyRole))}>
            {ALLY_ROLES.map((role) => (
              <option key={role} value={role}>
                {ALLY_ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </label>
        {rescue.ally.role === 'fight' && (
          <label className="sa-row sa-field">
            <span>Fights for (s)</span>
            <TypeBox min={5} value={rescue.ally.duration} onCommit={(v) => onChange((r) => (r.ally.duration = Math.round(v)))} />
          </label>
        )}
        {rescue.ally.role === 'repair' && (
          <label className="sa-row sa-field">
            <span>Repairs (%)</span>
            <TypeBox min={5} max={100} value={Math.round(rescue.ally.repair * 100)} onCommit={(v) => onChange((r) => (r.ally.repair = Math.round(v) / 100))} />
          </label>
        )}
        <label className="sa-row sa-field">
          <span>Cooldown (s)</span>
          <TypeBox min={10} value={rescue.ally.cooldown} onCommit={(v) => onChange((r) => (r.ally.cooldown = Math.round(v)))} />
        </label>
        <div className="sa-sub">In distress beacons</div>
        {rescue.ally.role === 'fight' ? (
          <div className="sa-note" style={{ marginBottom: 8 }} title="Power = its ships' fleet value (T1 = 1, T2 = 12, T3 = 144…), Power × counted as ×^1.2, +15% per skill. A beacon can lead to it when its power is between half and twice the wave's enemy fleet value (CONFIG.rescue.power). If no ally fits a wave, the nearest one comes.">
            <b>Power {Math.round(allyPower(rescue))}</b> · {waveRangeText(rescue)}
          </div>
        ) : (
          <>
            <div className="sa-row" title="The waves its beacons can come in (empty = no limit). If no ally fits a wave, the nearest one comes.">
              <label>
                From wave <WaveBox value={rescue.ally.fromWave} onCommit={(v) => onChange((r) => (v ? (r.ally.fromWave = v) : delete r.ally.fromWave))} />
              </label>
              <label>
                to <WaveBox value={rescue.ally.toWave} onCommit={(v) => onChange((r) => (v ? (r.ally.toWave = v) : delete r.ally.toWave))} />
              </label>
            </div>
            <div className="sa-note" style={{ marginBottom: 8 }}>{waveRangeText(rescue)}</div>
          </>
        )}
        <div className="sa-lines-label">Its words in the pause screen's Allies tab (empty = made from its role)</div>
        <textarea
          className="sa-lines"
          rows={4}
          defaultValue={rescue.ally.text}
          onBlur={(e) => onChange((r) => (r.ally.text = e.target.value.trim()))}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <div className="sa-note">{allyDescription(rescue.ally)}</div>

        {/* What its commander says during a rescue (distress beacon), folded away. */}
        <button className="sa-rollout" onClick={() => onLinesOpen(!linesOpen)}>
          {linesOpen ? '▾' : '▸'} Rescue text lines
        </button>
        {linesOpen && (
          <>
            <div className="sa-note">What the commander says while you rescue it from a distress beacon (one line per row; a random one each time).</div>
            <label className="sa-row">
              <input type="checkbox" checked={rescue.useDefaultLines} onChange={(e) => onChange((r) => (r.useDefaultLines = e.target.checked))} /> Use the default lines too
            </label>
            {LINE_KINDS.map((k) => (
              <div key={`${rescue.id}-${k}`} className="sa-lines-block">
                <div className="sa-lines-label">{LINE_KIND_LABELS[k]}</div>
                <LinesField value={rescue.lines[k]} onChange={(lines) => onChange((r) => (r.lines[k] = lines))} />
              </div>
            ))}
            <button className="sa-rollout" onClick={() => setShowDefaults(!showDefaults)}>
              {showDefaults ? '▾' : '▸'} Default lines (shared by every ally)
            </button>
            {showDefaults &&
              LINE_KINDS.map((k) => (
                <div key={`default-${k}`} className="sa-lines-block">
                  <div className="sa-lines-label">{LINE_KIND_LABELS[k]}</div>
                  <LinesField value={file.defaultLines[k]} onChange={(lines) => onChangeFile((f) => (f.defaultLines[k] = lines))} rows={6} />
                </div>
              ))}
          </>
        )}

        <div className="sa-sub">This ally</div>
        <div className="sa-row sa-wrap">
          <button onClick={onDuplicate}>Duplicate ally</button>
          <button onClick={() => window.confirm(`Delete the ally "${rescue.name}" and its ships' designs?`) && onDelete()}>Delete ally</button>
        </div>
      </fieldset>
    </aside>
  );
}

/** "Appears around waves 23–43" (from the beacon rules; beacons start at CONFIG.rescue.fromWave). */
function waveRangeText(rescue: Rescue) {
  const r = beaconWaves(rescue);
  const first = CONFIG.rescue.fromWave;
  if (!r || r.to < first) return `Fits no wave from ${first} on: comes only when no other ally fits.`;
  const from = Math.max(first, r.from);
  return r.to === Infinity ? `Appears from wave ${from} on` : `Appears around waves ${from}–${r.to}`;
}

/** A wave number box where empty means "no limit". */
function WaveBox({ value, onCommit }: { value?: number; onCommit: (v: number | undefined) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Math.round(Number(draft.trim()));
    setDraft(null);
    onCommit(draft.trim() && Number.isFinite(v) && v >= 1 ? v : undefined);
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      className="sa-typebox"
      style={{ width: 48 }}
      placeholder="any"
      value={draft ?? (value ? String(value) : '')}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}
