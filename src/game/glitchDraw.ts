// The sensor glitch's look on a whole canvas (the Leviathan's radar glitch, the rescue card's hit
// glitch): bands of rows jump sideways and colours split. Drawing only.

import { CONFIG } from './config';
import { glitchRandom } from './sensorGlitch';

/**
 * The sensor glitch on a whole canvas (the radar): bands of rows jump sideways, and red and cyan
 * copies split off to each side. `seed` keeps it the same for the glitch's tenth of a second.
 */
export function glitchCanvas(c: HTMLCanvasElement, seed: number, shiftScale = 1, fringeAlpha = 0.55) {
  const G = CONFIG.leviathan.sensorGlitch;
  const dpr = window.devicePixelRatio || 1;
  const w = c.width;
  const h = c.height;
  if (!w || !h) return;
  const copy = document.createElement('canvas');
  copy.width = w;
  copy.height = h;
  const cc = copy.getContext('2d')!;
  cc.drawImage(c, 0, 0);
  const ctx = c.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const rand = glitchRandom(seed);
  // Rows in bands of a few pixels, some shifted.
  const shiftPx = G.glitchShift * 2 * dpr * shiftScale;
  for (let y = 0; y < h; ) {
    const band = Math.max(1, Math.round((2 + rand() * 10) * dpr));
    const dx = rand() < 0.4 ? Math.round((rand() * 2 - 1) * shiftPx) : 0;
    ctx.drawImage(copy, 0, y, w, band, dx, y, w, band);
    y += band;
  }
  // Colour fringes over it.
  const fringe = Math.max(1, Math.round(G.glitchFringe * 2 * dpr));
  const shifted = document.createElement('canvas');
  shifted.width = w;
  shifted.height = h;
  const sc = shifted.getContext('2d')!;
  sc.drawImage(c, 0, 0);
  for (const [color, dx] of [
    ['#ff3040', -fringe],
    ['#30e0ff', fringe],
  ] as const) {
    const t = document.createElement('canvas');
    t.width = w;
    t.height = h;
    const tc = t.getContext('2d')!;
    tc.drawImage(shifted, 0, 0);
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = color;
    tc.fillRect(0, 0, w, h);
    ctx.globalAlpha = fringeAlpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(t, dx, 0);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
