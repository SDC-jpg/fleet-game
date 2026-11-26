// Your ally slots, bottom HUD left of the radar's place (docs/RESCUES.md, Allies): a simple box titled
// "Allies" holding each slot as just its commander's portrait (32×32 drawn 2×, like the rescue card's)
// with its key (1, 2…) in the corner. While it's here the slot glows; while it recharges, a dark cover
// shrinks and the seconds left show. Press its key, or tap/click the slot, to call it. Hovering shows
// its name and what it does. Shown once any ally is equipped.

import { ASSET_ROOT } from './engine/assets';
import type { Game, HudInfo } from './game/Game';

export function AllySlots({ hud, game }: { hud: HudInfo; game: Game | null }) {
  const slots = hud.allySlots ?? [];
  if (!slots.some((s) => s.id)) return null;
  return (
    <div className="ally-box">
      <div className="ally-box-title">Allies</div>
      <div className="ally-slots">
        {slots.map((s, i) =>
          s.id === null ? (
            <div key={i} className="ally-slot empty" title="Empty: equip allies in the pause screen (Allies)">
              <span className="ally-key">{s.key}</span>
            </div>
          ) : (
            <div
              key={i}
              className={'ally-slot' + (s.ready ? ' ready' : '') + (s.here > 0 ? ' here' : '')}
              onPointerDown={() => game?.callAlly(i)}
              title={`${s.name} (${s.commander}): ${s.description}\n${s.here > 0 ? `Here for ${Math.ceil(s.here)} s` : s.cooldown > 0 ? `Recharging: ${Math.ceil(s.cooldown)} s` : 'Ready'}`}
            >
              <img className="ally-portrait" src={ASSET_ROOT + s.portrait} alt="" width={64} height={64} />
              {/* Recharging: a dark cover, shrinking as it recharges, with the seconds left. */}
              {s.cooldown > 0 && s.here <= 0 && (
                <>
                  <span className="ally-cooldown" style={{ height: `${Math.min(1, s.cooldown / s.cooldownTotal) * 100}%` }} />
                  <span className="ally-seconds">{Math.ceil(s.cooldown)}</span>
                </>
              )}
              {/* Here: the seconds it stays, and a bar running down. */}
              {s.here > 0 && (
                <span className="ally-here">
                  <span className="ally-here-bar" style={{ width: `${Math.min(1, s.here / s.hereTotal) * 100}%` }} />
                  <span className="ally-here-text">{Math.ceil(s.here)} s</span>
                </span>
              )}
              <span className="ally-key">{s.key}</span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
