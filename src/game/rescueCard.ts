// The rescue card (docs/RESCUES.md, the user's mockup): drawn every frame into its own canvas,
// beside the Long-Range Radar's place above the skill bar. The commander's portrait (32×32 in a
// 1 px frame), name, the ship or fleet's name and category, a blinking SOS, a big health % and bar,
// the WARP bar while its warp drive charges; "RESCUE SUCCESSFUL" / "SIGNAL LOST" at the end; a
// speech bubble above the portrait. Its colours go green → yellow → red as its health drops, and
// it glitches (row shifts, colour fringes) when the rescue is hit. Text in the pixel font
// (ui.font.pixel, art-swappable).

import { ASSET_ROOT, type Assets } from '../engine/assets';
import { CONFIG } from './config';
import { FONT_CHARS } from './render';
import { glitchCanvas } from './glitchDraw';
import { rescueBlinkOn, type ActiveRescue } from './rescueRun';

/** The card's size (CSS pixels): as tall as the radar box, and the room above it for the speech bubble. */
export const CARD_W = 386;
export const CARD_H = 110;
export const BUBBLE_H = 140;

const GREEN = [127, 224, 127];
const YELLOW = [255, 211, 74];
const RED = [255, 80, 80];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c: number[], alpha = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
/** The card's colour for its health (1 = full): green, through yellow at half, to red. */
const themeOf = (frac: number) => (frac >= 0.5 ? mix(YELLOW, GREEN, (frac - 0.5) * 2) : mix(RED, YELLOW, Math.max(0, frac) * 2));

/** Portraits, loaded once. */
/** Commander portraits are this many pixels square (their images). */
export const PORTRAIT = 32;
/** Drawn this many times their size on the card (whole number, so they stay crisp). */
const PORTRAIT_SCALE = 2;
const SHOWN = PORTRAIT * PORTRAIT_SCALE;
/** The portrait's frame: plain grey at 40% lightness. */
const PORTRAIT_FRAME = 'hsl(0, 0%, 40%)';
const portraits = new Map<string, HTMLImageElement>();
function portrait(file: string) {
  let img = portraits.get(file);
  if (!img) {
    img = new Image();
    img.src = ASSET_ROOT + file;
    portraits.set(file, img);
  }
  return img;
}

/** The pixel font recoloured, per colour (quantised so a fading colour makes only a few copies). */
const tinted = new Map<string, HTMLCanvasElement>();
function fontIn(assets: Assets, color: number[]) {
  const q = color.map((v) => Math.round(v / 16) * 16);
  const key = q.join(',');
  let c = tinted.get(key);
  if (!c) {
    const f = assets.get('ui.font.pixel').frames[0];
    const img = f.image as HTMLImageElement;
    c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = css(q);
    g.fillRect(0, 0, c.width, c.height);
    if (tinted.size > 48) tinted.clear();
    tinted.set(key, c);
  }
  return c;
}

/** A line of pixel-font text at (x, y) (top left, CSS pixels), each font pixel `scale` CSS pixels. Returns its width. */
function text(ctx: CanvasRenderingContext2D, assets: Assets, s: string, x: number, y: number, scale: number, color: number[]) {
  const font = assets.get('ui.font.pixel');
  const atlas = fontIn(assets, color);
  const cw = font.frames[0].w;
  for (let i = 0; i < s.length; i++) {
    const index = FONT_CHARS.indexOf(s[i]);
    if (index <= 0) continue;
    const f = font.frames[index];
    if (!f) continue;
    ctx.drawImage(atlas, f.sx, f.sy, f.w, f.h, x + i * cw * scale, y, f.w * scale, f.h * scale);
  }
  return s.length * cw * scale;
}
const textWidth = (assets: Assets, s: string, scale: number) => s.length * assets.get('ui.font.pixel').frames[0].w * scale;

/** Words wrapped into lines of at most `max` characters. */
function wrap(s: string, max: number) {
  const lines: string[] = [];
  let line = '';
  for (const w of s.split(/\s+/)) {
    if (line && (line + ' ' + w).length > max) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines;
}

/** Draw the card for rescue `r` into `canvas` (sized here). `time`: seconds, for blinking. */
export function drawRescueCard(canvas: HTMLCanvasElement, assets: Assets, r: ActiveRescue, time: number) {
  const dpr = window.devicePixelRatio || 1;
  const W = CARD_W;
  const H = CARD_H + BUBBLE_H;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);
  const frac = r.maxHp > 0 ? r.hp / r.maxHp : 0;
  const ended = r.phase === 'success' || r.phase === 'lost';
  const theme = r.phase === 'success' ? GREEN : r.phase === 'lost' ? RED : themeOf(frac);
  const dim = theme.map((v) => Math.round(v * 0.62));
  const blinkOn = Math.floor(time * 2.5) % 2 === 0;
  // Fading out at the very end.
  ctx.globalAlpha = ended ? Math.min(1, (CONFIG.rescue.endTime - r.t) / 0.6) : 1;
  const y0 = BUBBLE_H;

  // The card: 50% dark, a 2 px frame.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(0, y0, W, CARD_H);
  ctx.strokeStyle = css(theme);
  ctx.lineWidth = 2;
  ctx.strokeRect(1, y0 + 1, W - 2, CARD_H - 2);

  // Portrait: 32×32 drawn 2× in a 1 px frame of plain grey (40% lightness; it doesn't follow the health colours).
  const px = 6;
  const py = y0 + 7;
  const img = portrait(r.def.portrait);
  if (img.complete && img.naturalWidth) ctx.drawImage(img, px + 1, py + 1, SHOWN, SHOWN);
  ctx.lineWidth = 1;
  ctx.strokeStyle = PORTRAIT_FRAME;
  ctx.strokeRect(px + 0.5, py + 0.5, SHOWN + 1, SHOWN + 1);

  // Names: commander (small), ship or fleet (bigger if it fits), category (small).
  const tx = px + SHOWN + 10;
  // (The SOS box sits top right: names use the room left of it.)
  const sx = W - 52;
  const room = sx - tx - 6;
  text(ctx, assets, r.def.commander.toUpperCase(), tx, py, 1, dim);
  const name = r.def.name.toUpperCase();
  const big = textWidth(assets, name, 2) <= room ? 2 : 1;
  text(ctx, assets, name, tx, py + (big === 2 ? 14 : 16), big, theme);
  text(ctx, assets, r.def.category.toUpperCase(), tx, py + 37, 1, dim);

  // SOS, blinking in step with the beacon's edge arrow and ring (steady once it's over).
  if (!ended && rescueBlinkOn(r)) {
    ctx.fillStyle = css([255, 160, 40]);
    ctx.fillRect(sx, py, 44, 26);
    text(ctx, assets, 'SOS', sx + 4, py + 3, 2, [26, 14, 4]);
  } else if (!ended) {
    ctx.strokeStyle = css([255, 160, 40], 0.6);
    ctx.strokeRect(sx + 0.5, py + 0.5, 43, 25);
  }

  // Health and warp sit right of the portrait, under the names.
  const rowY = y0 + 58;
  if (ended) {
    // The end: a blinking verdict instead of health and warp.
    const verdict = r.phase === 'success' ? 'RESCUE SUCCESSFUL' : 'SIGNAL LOST';
    const vw = textWidth(assets, verdict, 2);
    if (blinkOn) text(ctx, assets, verdict, Math.max(tx, tx + (W - tx - vw) / 2), rowY + 4, 2, theme);
  } else {
    // Health: a big % and a bar.
    const pct = `${Math.max(0, Math.round(frac * 100))}%`;
    text(ctx, assets, pct, tx, rowY, 2, theme);
    const bx = tx + 60;
    const bw = W - bx - 14;
    ctx.fillStyle = css(theme.map((v) => Math.round(v * 0.25)));
    ctx.fillRect(bx, rowY + 3, bw, 14);
    ctx.fillStyle = css(theme);
    ctx.fillRect(bx, rowY + 3, Math.round(bw * Math.max(0, Math.min(1, frac))), 14);
    ctx.strokeStyle = css(dim);
    ctx.strokeRect(bx + 0.5, rowY + 3.5, bw - 1, 13);
    // Warp, while it charges.
    if (r.phase === 'warp') {
      const wy = rowY + 25;
      const blue = [127, 184, 255];
      text(ctx, assets, 'WARP', tx, wy - 2, 1, blue);
      ctx.fillStyle = 'rgba(20, 40, 90, 0.8)';
      ctx.fillRect(bx, wy, bw, 6);
      const w = Math.round(bw * Math.min(1, r.warp / CONFIG.rescue.warpTime));
      const grad = ctx.createLinearGradient(bx, 0, bx + w, 0);
      grad.addColorStop(0, 'rgba(90, 160, 255, 0.9)');
      grad.addColorStop(1, 'rgba(200, 235, 255, 1)');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, wy, w, 6);
      ctx.strokeStyle = 'rgba(127, 184, 255, 0.7)';
      ctx.strokeRect(bx + 0.5, wy + 0.5, bw - 1, 5);
    }
  }

  // Speech bubble above the portrait, its tail pointing down at it. Everything in it × S (font
  // pixels 2 CSS pixels, frame 2 px; the user, 2026-11-27).
  if (r.speech) {
    const S = 2;
    const lines = wrap(r.speech.text.toUpperCase(), 29).slice(0, 4);
    const lw = Math.max(...lines.map((l) => textWidth(assets, l, S)));
    const bw = Math.min(W - 4, lw + 14 * S);
    const bh = lines.length * 12 * S + 10 * S;
    const bx = 2;
    const by = y0 - 10 * S - bh;
    ctx.fillStyle = 'rgba(8, 12, 10, 0.92)';
    ctx.strokeStyle = css(theme);
    ctx.lineWidth = S;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx + S / 2, by + S / 2, bw - S, bh - S);
    ctx.beginPath();
    ctx.moveTo(px + 12, by + bh - S / 2);
    ctx.lineTo(px + 28, y0 - 2);
    ctx.lineTo(px + 40, by + bh - S / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Hide the box's frame where the tail joins it.
    ctx.fillRect(px + 14, by + bh - 2 * S, 24, 3 * S);
    ctx.lineWidth = 1;
    lines.forEach((l, i) => text(ctx, assets, l, bx + 7 * S, by + 6 * S + i * 12 * S, S, [232, 240, 255]));
  }
  ctx.globalAlpha = 1;

  // Hit: a short glitch (rows jump, colours split).
  if (r.glitch > 0) glitchCanvas(canvas, r.glitchSeed, 0.7, 0.18);
}
