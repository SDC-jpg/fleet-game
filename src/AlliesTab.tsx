// Pause screen → Allies (docs/RESCUES.md): your ally slots (keys 1, 2…) and your ally pool (every
// rescue you've saved), with what each one does. Equip: a slot button on its card, right-click or
// double-tap it (first free slot; again to take it out), or drag it onto a slot. Saved in this
// browser; takes effect at once.

import { useEffect, useRef, useState } from 'react';
import { ASSET_ROOT } from './engine/assets';
import type { Game, HudInfo } from './game/Game';
import { SpriteIcon } from './CardScreen';

const DOUBLE_TAP_MS = 350;
const DRAG_FROM = 6;

export function AlliesTab({ hud, game }: { hud: HudInfo; game: Game | null }) {
  const pool = hud.allyPool ?? [];
  const slots = hud.allySlots ?? [];
  const [drag, setDrag] = useState<{ id: string; x0: number; y0: number; x: number; y: number; started: boolean } | null>(null);
  const lastTap = useRef({ id: '', at: 0 });

  /** Right-click / double-tap: into the first free slot, or out if it's in one. */
  const toggle = (id: string) => {
    const at = slots.findIndex((s) => s.id === id);
    if (at >= 0) return game?.setAllySlot(at, null);
    const free = slots.findIndex((s) => s.id === null);
    game?.setAllySlot(free >= 0 ? free : 0, id);
  };

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) =>
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, started: d.started || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= DRAG_FROM } : d));
    const onUp = (e: PointerEvent) => {
      const d = drag;
      setDrag(null);
      if (!d.started) return;
      const slotEl = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-ally-slot]');
      if (slotEl) game?.setAllySlot(Number(slotEl.getAttribute('data-ally-slot')), d.id);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  });

  return (
    <div className="allies-tab">
      <h2>Ally slots</h2>
      <div className="ally-tab-slots">
        {slots.map((s, i) => (
          <div key={i} className={'ally-tab-slot' + (s.id ? '' : ' empty') + (drag?.started ? ' droppable' : '')} data-ally-slot={i}>
            <span className="ally-key">{s.key}</span>
            {s.id ? (
              <>
                <img className="ally-portrait" src={ASSET_ROOT + s.portrait} alt="" width={32} height={32} />
                <span className="ally-text">
                  <span className="ally-title">
                  <span className="ally-sub" title={`${s.commander} · ${s.category}`}>
                    {s.commander} · {s.category}
                  </span>
                  <b>{s.name}</b>
                </span>
                  <span className="ally-state">{s.roleLabel}</span>
                </span>
                <button onClick={() => game?.setAllySlot(i, null)}>Take out</button>
              </>
            ) : (
              <span className="note">Empty: drag an ally here, or use its Slot button.</span>
            )}
          </div>
        ))}
      </div>
      <div className="note">Press the slot's key in a run to call that ally (or tap its slot at the bottom of the screen). Each one recharges after it's called.</div>

      <h2>Your allies ({pool.length})</h2>
      {!pool.length && <div className="note">None yet. Answer distress beacons (from wave 8): a ship you rescue becomes an ally.</div>}
      <div className="ally-pool">
        {pool.map((a) => (
          <div
            key={a.id}
            className={'ally-card' + (a.slot >= 0 ? ' equipped' : '') + (drag?.started && drag.id === a.id ? ' drag-origin' : '')}
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
              setDrag({ id: a.id, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false });
              if (e.pointerType !== 'mouse') {
                const now = performance.now();
                if (lastTap.current.id === a.id && now - lastTap.current.at < DOUBLE_TAP_MS) toggle(a.id);
                lastTap.current = { id: a.id, at: now };
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              toggle(a.id);
            }}
          >
            <img className="ally-portrait big" src={ASSET_ROOT + a.portrait} alt="" width={32} height={32} />
            <div className="ally-card-text">
              <span className="ally-title">
                  <span className="ally-sub" title={`${a.commander} · ${a.category}`}>
                    {a.commander} · {a.category}
                  </span>
                  <b>{a.name}</b>
                </span>
              <span className="ally-role">{a.roleLabel}</span>
              <span className="ally-desc">{a.description}</span>
              {a.skills.length > 0 && (
                <span className="ally-skills">
                  {a.skills.map((k) => (
                    <span key={k.id} className="ally-skill" title={k.text + (k.shared ? ' It also covers your fleet.' : '')}>
                      <SpriteIcon game={game} name={k.icon} size={20} />
                      {k.name}
                      {k.count > 1 ? ` ×${k.count}` : ''}
                      {k.shared ? ' (covers you too)' : ''}
                    </span>
                  ))}
                </span>
              )}
              <span className="ally-meta">
                {a.role === 'fight' ? `Fights ${a.duration} s · ` : ''}Recharge {a.cooldownSeconds} s · Rescued ×{a.rescued}
              </span>
              <span className="ally-buttons">
                {slots.map((_, i) => (
                  <button key={i} className={a.slot === i ? 'on' : ''} onClick={() => game?.setAllySlot(i, a.slot === i ? null : a.id)}>
                    {a.slot === i ? `In slot ${i + 1}` : `Slot ${i + 1}`}
                  </button>
                ))}
              </span>
            </div>
          </div>
        ))}
      </div>
      {drag?.started && (
        <div className="ally-drag-ghost" style={{ left: drag.x, top: drag.y }}>
          {pool.find((a) => a.id === drag.id)?.name}
        </div>
      )}
    </div>
  );
}
