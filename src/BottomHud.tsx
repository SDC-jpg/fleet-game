// Bottom of the screen, centred: the skill bar, then your level and XP bar,
// then how many enemy ships you've destroyed and what they were worth. With
// Long-Range Radar, its minimap sits on top, above the skill bar.

import type { Game, HudInfo } from './game/Game';
import { SkillBar } from './SkillBar';
import { AllySlots } from './AllySlots';
import { CONFIG } from './game/config';
import { BUBBLE_H, CARD_H, CARD_W } from './game/rescueCard';

export function BottomHud({ hud, game }: { hud: HudInfo; game: Game | null }) {
  return (
    <div className="bottom-hud">
      {/* Long-Range Radar (the game draws the minimap into this canvas every frame), and beside it a
          distress beacon's rescue card (rescueCard.ts), the radar's place kept empty without it. */}
      <div className="radar-row">
        {/* Your allies (keys 1, 2…), left of the radar's place. */}
        <AllySlots hud={hud} game={game} />
        {hud.radar ? (
          <canvas className="radar" style={{ width: CONFIG.radar.width, height: CONFIG.radar.height }} ref={(el) => game?.setRadarCanvas(el)} />
        ) : (
          (hud.rescueCard || (hud.allySlots ?? []).some((s) => s.id)) && <div className="radar-space" style={{ width: CONFIG.radar.width, height: CONFIG.radar.height }} />
        )}
        {hud.rescueCard && <canvas className="rescue-card" style={{ width: CARD_W, height: CARD_H + BUBBLE_H }} ref={(el) => game?.setRescueCanvas(el)} />}
      </div>
      <SkillBar hud={hud} game={game} />
      <div className="xp-row">
        <span className="level">Level {hud.level}</span>
        <span className="xp-bar">
          <span style={{ width: `${Math.min(100, (hud.xp / hud.xpNext) * 100)}%` }} />
        </span>
        <span className="hint">
          {Math.floor(hud.xp)} / {hud.xpNext} XP
        </span>
      </div>
      <div className="kill-counters">
        Ships destroyed: {hud.stats.kills} · Value destroyed: {hud.stats.killValue}
      </div>
    </div>
  );
}
