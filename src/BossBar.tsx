// A boss's health bar (top middle), in layers stacked on top of each other: its health split into
// as many equal layers as your fleet's total health fitted in it when it appeared (Game.ts), so the
// first starts full; "×N" beside the bar says how many layers are left (about N times your fleet). The top layer empties, showing the next one (a slightly different shade)
// underneath; the last layer empties over the plain dark track. Placeholder look (CSS), so art can
// replace it.

import type { HudInfo } from './game/Game';

/**
 * Layer colours, from the first (top) layer down, so a fight always starts on the bright violet
 * (the user, 2026-11-22); cycling for bosses with more layers than colours.
 * Neighbours alternate light and dark (and shift hue), so the edge of the layer emptying always
 * stands out against the one underneath (the user, 2026-11-22). An even count keeps the alternation when it cycles.
 */
const LAYER_COLORS = ['#b46cff', '#3b1a78', '#ff7ad9', '#23307a', '#e6c2ff', '#6e1460'];
const layerColor = (n: number) => LAYER_COLORS[((n % LAYER_COLORS.length) + LAYER_COLORS.length) % LAYER_COLORS.length];

export function BossBar({ boss }: { boss: NonNullable<HudInfo['boss']> }) {
  const layerHp = Math.max(1e-9, boss.layerHp);
  // Layers left (the one emptying counts), and how full the top one is.
  const layers = Math.max(1, Math.ceil(boss.hp / layerHp - 1e-9));
  const top = Math.max(0, Math.min(1, (boss.hp - (layers - 1) * layerHp) / layerHp));
  // Counted from the first layer: the one emptying now, and the next one under it.
  const total = Math.max(1, Math.round(boss.maxHp / layerHp));
  const now = total - layers;
  return (
    <div className="boss-bar">
      <span className="boss-name">Leviathan</span>
      <span className="boss-row">
        <span className="boss-health" style={layers > 1 ? { background: layerColor(now + 1) } : undefined}>
          <span style={{ width: `${top * 100}%`, background: layerColor(now) }} />
        </span>
        <span className="boss-layers" title="Layers left: each is your whole fleet's health">
          {layers > 1 ? `×${layers}` : ''}
        </span>
      </span>
    </div>
  );
}
