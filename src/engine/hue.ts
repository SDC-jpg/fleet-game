// Hue shift: a copy of a sprite with every pixel's hue turned around the colour wheel by a share
// (0–1 = 0–360°), keeping its lightness, saturation and see-through parts. Made once per sprite
// and shift (in 1% steps), then kept, so drawing it costs nothing more. Used for rescue ships'
// hue setting (ShipArt → Rescues).

import type { Sprite } from './assets';

const cache = new WeakMap<Sprite, Map<number, Sprite>>();

/** `sprite` with its hues turned by `shift` of a full turn (0 or 1 = unchanged). */
export function hueShifted(sprite: Sprite, shift: number): Sprite {
  const step = Math.round((((shift % 1) + 1) % 1) * 100);
  if (step === 0) return sprite;
  let byShift = cache.get(sprite);
  if (!byShift) cache.set(sprite, (byShift = new Map()));
  let out = byShift.get(step);
  if (!out) {
    const turn = step / 100;
    const frames = sprite.frames.map((f) => {
      const c = document.createElement('canvas');
      c.width = f.w;
      c.height = f.h;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(f.image, f.sx, f.sy, f.w, f.h, 0, 0, f.w, f.h);
      const img = g.getImageData(0, 0, f.w, f.h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const [r, gg, b] = turnHue(d[i], d[i + 1], d[i + 2], turn);
        d[i] = r;
        d[i + 1] = gg;
        d[i + 2] = b;
      }
      g.putImageData(img, 0, 0);
      return { image: c, sx: 0, sy: 0, w: f.w, h: f.h };
    });
    out = { ...sprite, frames };
    byShift.set(step, out);
  }
  return out;
}

/** One colour with its hue turned by `turn` (0–1), through HSL. Greys stay grey. */
function turnHue(r: number, g: number, b: number, turn: number): [number, number, number] {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const c = max - min;
  if (c === 0) return [r, g, b];
  const s = c / (1 - Math.abs(2 * l - 1));
  let h = max === R ? ((G - B) / c) % 6 : max === G ? (B - R) / c + 2 : (R - G) / c + 4;
  h = (((h / 6 + turn) % 1) + 1) % 1;
  // Back to RGB.
  const k = (n: number) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
