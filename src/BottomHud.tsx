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
      {/* Three fixed zones above the skill bar (each keeps its place whether the others show or not):
          your allies (keys 1, 2…) on the left, the Long-Range Radar in the middle (the game draws the
          minimap into its canvas every frame) and a distress beacon's rescue card (rescueCard.ts) on the right. */}
      {(hud.radar || hud.rescueCard || (hud.allySlots ?? []).some((s) => s.id)) && (
        <div className="radar-row" style={{ gridTemplateColumns: `${CARD_W}px ${CONFIG.radar.width}px ${CARD_W}px` }}>
          <div className="hud-zone left">
            <AllySlots hud={hud} game={game} />
          </div>
          <div className="hud-zone middle" style={{ height: CONFIG.radar.height }}>
            {hud.radar && <canvas className="radar" style={{ width: CONFIG.radar.width, height: CONFIG.radar.height }} ref={(el) => game?.setRadarCanvas(el)} />}
          </div>
          <div className="hud-zone right">
            {hud.rescueCard && <canvas className="rescue-card" style={{ width: CARD_W, height: CARD_H + BUBBLE_H }} ref={(el) => game?.setRescueCanvas(el)} />}
          </div>
        </div>
      )}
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
