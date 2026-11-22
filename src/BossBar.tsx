// A boss's health bar (top middle), in layers stacked on top of each other: one layer is your
// fleet's total health, and "×N" beside the bar says how many layers are left (N times your
// fleet's health). The top layer empties, showing the next one (a slightly different shade)
// underneath; the last layer empties over the plain dark track. Placeholder look (CSS), so art can
// replace it.

import type { HudInfo } from './game/Game';

/** Layer colours, from the last layer up (cycling for bosses with more layers than colours). */
const LAYER_COLORS = ['#a05cff', '#7a5cff', '#c45cf0', '#5c74ff', '#d86cc0', '#8f4cff'];
const layerColor = (n: number) => LAYER_COLORS[((n % LAYER_COLORS.length) + LAYER_COLORS.length) % LAYER_COLORS.length];

export function BossBar({ boss }: { boss: NonNullable<HudInfo['boss']> }) {
  const layerHp = Math.max(1e-9, boss.layerHp);
  // Layers left (the one emptying counts), and how full the top one is.
  const layers = Math.max(1, Math.ceil(boss.hp / layerHp - 1e-9));
  const top = Math.max(0, Math.min(1, (boss.hp - (layers - 1) * layerHp) / layerHp));
  return (
    <div className="boss-bar">
      <span className="boss-name">Leviathan</span>
      <span className="boss-row">
        <span className="boss-health" style={layers > 1 ? { background: layerColor(layers - 2) } : undefined}>
          <span style={{ width: `${top * 100}%`, background: layerColor(layers - 1) }} />
        </span>
        <span className="boss-layers" title="Layers left: each is your whole fleet's health">
          {layers > 1 ? `×${layers}` : ''}
        </span>
      </span>
    </div>
  );
}
