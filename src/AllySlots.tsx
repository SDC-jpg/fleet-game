// Your ally slots, bottom middle left of the radar's place (docs/RESCUES.md, Allies). Each shows the
// ally's commander portrait, its ship or fleet's name and category, and its key (1, 2…) clearly;
// while it's here, how long it stays; while it recharges, a dark cover shrinking and the seconds
// left. Press its key, or tap/click the slot, to call it. Empty slots say where to equip allies.

import { ASSET_ROOT } from './engine/assets';
import type { Game, HudInfo } from './game/Game';

export function AllySlots({ hud, game }: { hud: HudInfo; game: Game | null }) {
  const slots = hud.allySlots ?? [];
  if (!slots.some((s) => s.id)) return null;
  return (
    <div className="ally-slots">
      {slots.map((s, i) =>
        s.id === null ? (
          <div key={i} className="ally-slot empty">
            <span className="ally-key">{s.key}</span>
            <span className="ally-empty-text">Empty · equip allies in the pause screen (Allies)</span>
          </div>
        ) : (
          <div
            key={i}
            className={'ally-slot' + (s.ready ? ' ready' : '') + (s.here > 0 ? ' here' : '')}
            onPointerDown={() => game?.callAlly(i)}
            title={`${s.name}: ${s.description}`}
          >
            <img className="ally-portrait" src={ASSET_ROOT + s.portrait} alt="" width={40} height={40} />
            <span className="ally-text">
              <b>{s.name}</b>
              <span>
                {s.commander} · {s.category}
              </span>
              <span className="ally-state">
                {s.here > 0 ? `${s.roleLabel}: here ${Math.ceil(s.here)} s` : s.cooldown > 0 ? `Recharging ${Math.ceil(s.cooldown)} s` : `${s.roleLabel} · ready`}
              </span>
            </span>
            <span className="ally-key">{s.key}</span>
            {/* Recharging: a dark cover, shrinking as it recharges. */}
            {s.cooldown > 0 && s.here <= 0 && <span className="ally-cooldown" style={{ height: `${Math.min(1, s.cooldown / s.cooldownTotal) * 100}%` }} />}
          </div>
        ),
      )}
    </div>
  );
}
