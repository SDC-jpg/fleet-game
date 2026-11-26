// ShipArt → Effects, purple panel → Particles: the selected effect's own particle emitters
// (game/effectParticles.ts), saved in its manifest entry with Save. Each emitter: its particle image,
// Burst (out from a point in a cone) or Inward (gathering into the middle), amount, life, speed,
// direction, cone, drag, spawn radius, its point on the effect, "Bind to parent" (its particles
// follow the effect's movement, turning and scale) and "Over the ships".

import { useState } from 'react';
import { NumberField } from './fields';
import { EMITTER_SHAPES, EMITTER_SHAPE_LABELS, defaultEmitter, type EffectEmitter, type EmitterShape } from '../game/effectParticles';

export function EffectParticlesSection({
  emitters,
  usingDefaults,
  particleSprites,
  scope,
  onChange,
}: {
  /** The effect's emitters (its own, or its defaults until changed). */
  emitters: EffectEmitter[];
  /** It has no list of its own yet (these are the built-in defaults). */
  usingDefaults: boolean;
  /** Images a particle can use ("vfx.particle.*"). */
  particleSprites: string[];
  /** " (all tiers)" / " (this tier)" / "". */
  scope: string;
  /** Change the list (quick edits are one undo step). */
  onChange: (fn: (list: EffectEmitter[]) => EffectEmitter[]) => void;
}) {
  const [picked, setPicked] = useState(0);
  const at = Math.min(picked, emitters.length - 1);
  const em = emitters[at];
  const set = <K extends keyof EffectEmitter>(key: K, value: EffectEmitter[K]) => onChange((list) => list.map((x, i) => (i === at ? { ...x, [key]: value } : x)));
  const label = (e: EffectEmitter) => `${e.shape === 'inward' ? 'Inward' : 'Burst'} · ${e.sprite.replace('vfx.particle.', '')}${e.bind ? ' · bound' : ''}`;

  return (
    <>
      <div className="sa-sub">Particles{scope}</div>
      {usingDefaults && emitters.length > 0 && <div className="sa-note">Built-in settings: any change here gives this effect its own.</div>}
      {emitters.map((e, i) => (
        <div key={i} className={'sa-row sa-emitter' + (i === at ? ' on' : '')}>
          <input type="checkbox" checked={!e.hidden} title="Show (switch off without losing its settings)" onChange={(ev) => onChange((list) => list.map((x, j) => (j === i ? { ...x, hidden: ev.target.checked ? undefined : true } : x)))} />
          <button className={i === at ? 'on' : ''} onClick={() => setPicked(i)}>
            #{i + 1} {label(e)}
          </button>
        </div>
      ))}
      <div className="sa-row sa-wrap">
        <button
          onClick={() => {
            onChange((list) => [...list, defaultEmitter(particleSprites.includes('vfx.particle.charge') ? 'vfx.particle.charge' : particleSprites[0])]);
            setPicked(emitters.length);
          }}
        >
          + Emitter
        </button>
        {em && (
          <>
            <button
              onClick={() => {
                onChange((list) => [...list.slice(0, at + 1), { ...list[at] }, ...list.slice(at + 1)]);
                setPicked(at + 1);
              }}
            >
              Duplicate
            </button>
            <button onClick={() => onChange((list) => list.filter((_, i) => i !== at))}>Delete</button>
          </>
        )}
      </div>
      {!emitters.length && <div className="sa-note">No particles. "+ Emitter" adds a set.</div>}

      {em && (
        <>
          <label className="sa-row">
            <span>Image</span>
            <select value={em.sprite} onChange={(e) => set('sprite', e.target.value)}>
              {[...new Set([em.sprite, ...particleSprites])].map((n) => (
                <option key={n} value={n}>
                  {n.replace('vfx.particle.', '')}
                </option>
              ))}
            </select>
          </label>
          <label className="sa-row">
            <span>Shape</span>
            <select value={em.shape} onChange={(e) => set('shape', e.target.value as EmitterShape)}>
              {EMITTER_SHAPES.map((sh) => (
                <option key={sh} value={sh}>
                  {EMITTER_SHAPE_LABELS[sh]}
                </option>
              ))}
            </select>
          </label>
          <label className="sa-row" title="Its particles follow the effect: its movement, turning and size, for as long as they live (a charge ball's sparks stay on the ball as it moves). Off: they're left where they were born.">
            <input type="checkbox" checked={em.bind} onChange={(e) => set('bind', e.target.checked)} /> Bind to parent
          </label>
          <label className="sa-row" title="Drawn over the ships (off: under them)">
            <input type="checkbox" checked={em.front} onChange={(e) => set('front', e.target.checked)} /> Over the ships
          </label>
          <div className="sa-row sa-wrap">
            <NumberField label="Per second" value={em.perSecond} min={0} step={5} onChange={(v) => set('perSecond', Math.max(0, v))} />
            <NumberField label={em.shape === 'inward' ? 'Time to middle (s)' : 'Life (s)'} value={em.life} min={0.02} step={0.05} onChange={(v) => set('life', Math.max(0.02, v))} />
          </div>
          <div className="sa-row sa-wrap" title={em.shape === 'inward' ? 'They gather from anywhere in this circle' : 'Born anywhere within this distance of the point (0 = right on it)'}>
            <NumberField label={em.shape === 'inward' ? 'Gather radius' : 'Spawn radius'} value={em.radius} min={0} step={2} onChange={(v) => set('radius', Math.max(0, v))} />
            <NumberField label="Drag" value={em.drag} min={0} step={0.1} onChange={(v) => set('drag', Math.max(0, v))} />
          </div>
          {em.shape === 'burst' && (
            <div className="sa-row sa-wrap" title="Speed in game pixels per second; direction in degrees (0 = right as drawn, 90 = down), turning with the effect; cone = how wide they spread (360 = every way)">
              <NumberField label="Speed" value={em.speed} step={5} onChange={(v) => set('speed', v)} />
              <NumberField label="Direction°" value={em.direction} step={15} onChange={(v) => set('direction', v)} />
              <NumberField label="Cone°" value={em.angle} min={0} max={360} step={15} onChange={(v) => set('angle', Math.max(0, Math.min(360, v)))} />
            </div>
          )}
          <div className="sa-row sa-wrap" title="Where it sits on the effect: game pixels from the effect's anchor (x right, y down as drawn)">
            <NumberField label="Point x" value={em.x} step={1} onChange={(v) => set('x', v)} />
            <NumberField label="Point y" value={em.y} step={1} onChange={(v) => set('y', v)} />
          </div>
          <div className="sa-note">Fly and Spin in the toolbar move the effect: bound particles stay with it, loose ones are left behind.</div>
        </>
      )}
    </>
  );
}
