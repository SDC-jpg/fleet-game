// The skill bar at the bottom of the screen: your skills' icons, grouped by
// mouse button. An icon is dark while its skill recharges and fills back up
// from the bottom; dots under a passive skill show its rank (none on weapons and defences for now). Only the selected weapon (left
// click) fires: it's highlighted, each weapon shows its key (1, 2, 3...), and
// a hint says the mouse wheel switches too. Clicking or tapping a weapon selects it. Hovering
// an icon shows its upgrades: from upgrade cards and from Mythic equipment (2026-11-22).

import { useState } from 'react';
import { CONFIG } from './game/config';
import type { Game, HudInfo } from './game/Game';
import { SpriteIcon } from './CardScreen';

export function SkillBar({ hud, game }: { hud: HudInfo; game: Game | null }) {
  const [hover, setHover] = useState<string | null>(null);
  if (!hud.skills.length) return null;
  const shown = hud.skills.find((sk) => sk.id === hover);
  return (
    <div className="skill-bar">
      {/* The hovered skill's upgrades, above the bar. */}
      {shown && (
        <div className="skill-tip">
          <div className="skill-tip-name">{shown.name}</div>
          {shown.bonuses.cards.length === 0 && shown.bonuses.items.length === 0 && <div className="skill-tip-none">No upgrades yet</div>}
          {shown.bonuses.cards.length > 0 && (
            <>
              <div className="skill-tip-head">Upgrade cards</div>
              {shown.bonuses.cards.map((l) => (
                <div key={l}>{l}</div>
              ))}
            </>
          )}
          {shown.bonuses.items.length > 0 && (
            <>
              <div className="skill-tip-head">Mythic equipment</div>
              {shown.bonuses.items.map((l) => (
                <div key={l}>{l}</div>
              ))}
            </>
          )}
        </div>
      )}
      {(['left', 'right', 'passive'] as const).map((side) => {
        const list = hud.skills.filter((sk) => sk.side === side);
        if (!list.length) return null;
        return (
          <div key={side} className="skill-group">
            <div className="skill-group-label">
              {side === 'left' ? 'Left click' : side === 'right' ? 'Right click' : 'Passive'}
              {side === 'left' && list.length > 1 && <span className="skill-keys-hint"> · {list.map((sk) => sk.slot + 1).join(' ')} / wheel</span>}
            </div>
            <div className="skill-row">
              {list.map((sk) => {
                const ready = sk.total > 0 ? 1 - sk.cooldown / sk.total : 1;
                return (
                  <div
                    key={sk.id}
                    className={'skill-slot' + (ready >= 1 ? ' ready' : '') + (sk.active ? ' active' : '') + (side === 'left' && !sk.active ? ' idle' : '')}
                    onPointerDown={side === 'left' ? () => game?.selectWeapon(sk.slot) : undefined}
                    onPointerEnter={() => setHover(sk.id)}
                    onPointerLeave={() => setHover((h) => (h === sk.id ? null : h))}
                  >
                    <SpriteIcon game={game} name={sk.icon} size={40} />
                    {/* Dark cover over the part that's still recharging. */}
                    <div className="cooldown" style={{ height: `${(1 - Math.min(1, ready)) * 100}%` }} />
                    {side === 'left' && list.length > 1 && <span className="skill-key">{sk.slot + 1}</span>}
                    {/* Rank dots: passive skills only for now (the user, 2026-11-22). */}
                    {side === 'passive' && (
                      <div className="pips">
                        {Array.from({ length: CONFIG.cards.maxRank }, (_, i) => (
                          <span key={i} className={i < sk.rank ? 'on' : ''} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
