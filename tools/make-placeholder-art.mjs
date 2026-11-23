// Generates the placeholder pixel art as PNG files in public/assets/.
//
//   npm run make-art            -> only creates files that don't exist yet
//   npm run make-art -- --force -> overwrites everything (careful: replaces your art!)
//   --out <folder>              -> writes there instead of public/assets (used by the art sheet's scan)
//
// Every file written to public/assets is recorded in tools/placeholders.json (see placeholders.mjs).
//
// No libraries needed: this file includes a tiny PNG writer.

import { deflateSync } from 'node:zlib';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordPlaceholder } from './placeholders.mjs';

const OUT_ARG = process.argv.indexOf('--out');
const OUT_DIR = OUT_ARG >= 0 ? process.argv[OUT_ARG + 1] : fileURLToPath(new URL('../public/assets/', import.meta.url));
const RECORD = OUT_ARG < 0;
const FORCE = process.argv.includes('--force');

// ---------- Tiny PNG writer ----------
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(img) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0);
  ihdr.writeUInt32BE(img.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    raw[y * (img.w * 4 + 1)] = 0; // filter: none
    Buffer.from(img.data.buffer, y * img.w * 4, img.w * 4).copy(raw, y * (img.w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- Simple pixel canvas ----------
class Img {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }
  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  set(x, y, c) {
    if (!this.inside(x, y)) return;
    this.data.set(c, (y * this.w + x) * 4);
  }
  alpha(x, y) {
    return this.inside(x, y) ? this.data[(y * this.w + x) * 4 + 3] : 0;
  }
  // Copy another image into this one at (ox, oy).
  blit(src, ox, oy) {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const i = (y * src.w + x) * 4;
        if (src.data[i + 3]) this.set(ox + x, oy + y, src.data.subarray(i, i + 4));
      }
  }
}

const hex = (s, a = 255) => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
  a,
];
const CLEAR = [0, 0, 0, 0];

// Deterministic random numbers, so the art is the same every run.
function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Per-pixel noise that stays the same for the same (x, y).
const noise = (x, y, s = 0) => rng(x * 7919 + y * 104729 + s * 15485863)();

function inPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function fillPolygon(img, pts, colorAt) {
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (inPolygon(x + 0.5, y + 0.5, pts)) img.set(x, y, colorAt(x, y));
}
// Adds a 1-pixel outline around everything that is drawn.
function outline(img, color) {
  const edge = [];
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (!img.alpha(x, y) && (img.alpha(x - 1, y) || img.alpha(x + 1, y) || img.alpha(x, y - 1) || img.alpha(x, y + 1)))
        edge.push([x, y]);
  for (const [x, y] of edge) img.set(x, y, color);
}
function disc(img, cx, cy, r, color) {
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) img.set(x, y, color);
}

// ---------- Ships (all drawn facing RIGHT) ----------
const FIGHTER_HULL = [
  [29, 16], [22, 12], [14, 11], [9, 5], [5, 5], [8, 12], [5, 14],
  [5, 18], [8, 20], [5, 27], [9, 27], [14, 21], [22, 20],
];

function playerFighter() {
  const img = new Img(32, 32);
  const P = { hull: hex('#4a90d9'), dark: hex('#2c5a9e'), light: hex('#9fd3ff'), tip: hex('#e8fbff'), engine: hex('#ffb347'), line: hex('#0e1a33') };
  fillPolygon(img, FIGHTER_HULL, (x, y) => (y >= 16 ? P.dark : y <= 13 && x > 14 ? P.light : P.hull));
  for (const y of [5, 26]) for (const x of [6, 7, 8]) img.set(x, y, P.tip); // wing tips
  disc(img, 21, 16, 1.6, P.tip); // cockpit
  for (let y = 14; y <= 17; y++) { img.set(4, y, P.engine); img.set(3, y, hex('#ff7a3a')); }
  outline(img, P.line);
  return img;
}

function wreckFighter() {
  const img = new Img(32, 32);
  const r = rng(42);
  const P = { hull: hex('#6b6f78'), dark: hex('#44474f'), burn: hex('#2a2a2e'), ember: hex('#ff7a3a'), line: hex('#16171b') };
  fillPolygon(img, FIGHTER_HULL, (x, y) => (y >= 16 ? P.dark : P.hull));
  // Punch holes and burn marks.
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      if (!img.alpha(x, y)) continue;
      const n = r();
      if (n < 0.1) img.set(x, y, CLEAR);
      else if (n < 0.25) img.set(x, y, P.burn);
    }
  for (const [x, y] of [[12, 15], [18, 18], [9, 22]]) img.set(x, y, P.ember);
  outline(img, P.line);
  return img;
}

// ---------- Bigger tiers (2, 3, 4) ----------
// Same simple style as the tier-1 fighter, scaled up, with more engines and
// wing guns the higher the tier. Blues sit at hue ~200° like the user's art,
// strong enough (saturation >= 40%) for the game to recolour them red for enemies.
const TIER_CANVAS = { 2: 96, 3: 144, 4: 216 };
const TIER_HULL_SCALE = { 2: 1.8, 3: 2.75, 4: 4.1 };
// Tiers 5-8 (ships and wrecks only): canvas and hull keep growing 1.5x per tier, so the hull
// stays about as wide as the ship's hit circle (CONFIG radius 14 x 1.5 per tier).
for (let t = 5; t <= 8; t++) {
  TIER_CANVAS[t] = Math.round((64 * 1.5 ** (t - 1)) / 2) * 2;
  TIER_HULL_SCALE[t] = 1.2 * 1.5 ** (t - 1);
}
const TIER_BLUES = { hull: hex('#41a6d9'), dark: hex('#28739e'), light: hex('#7ecff2'), tip: hex('#e8fbff'), line: hex('#0e1a33') };
const TIER_GREYS = { hull: hex('#6b6f78'), dark: hex('#44474f'), light: hex('#80848d'), tip: hex('#9a9ea6'), line: hex('#16171b') };

function rect(img, x0, y0, w, h, color) {
  for (let y = Math.round(y0); y < Math.round(y0 + h); y++)
    for (let x = Math.round(x0); x < Math.round(x0 + w); x++) img.set(x, y, color);
}

/** Hull, wing guns, stripes and cockpit of a tier-N ship, without outline or flames. */
function drawTierHull(img, tier, P) {
  const C = TIER_CANVAS[tier], k = TIER_HULL_SCALE[tier];
  const cx = C / 2, cy = C / 2;
  const map = ([x, y]) => [cx + (x - 17) * k, cy + (y - 16) * k];
  // Wing guns (one per side), drawn first so the hull overlaps their base.
  for (const side of [-1, 1]) rect(img, cx - 6 * k, cy + side * 4.6 * k - k * 0.5, 13 * k, k, P.tip);
  fillPolygon(img, FIGHTER_HULL.map(map), (x, y) => (y >= cy ? P.dark : y <= cy - 3 * k && x > cx - 3 * k ? P.light : P.hull));
  // One light stripe per tier across the body.
  for (let i = 0; i < tier; i++) rect(img, cx - k * (1 + i * 1.6), cy - 2.5 * k, Math.max(1, k * 0.5), 5 * k, P.light);
  disc(img, cx + 4 * k, cy, 1.6 * k, P.tip); // cockpit
  return { C, k, cx, cy };
}

/** Where the engines sit: one per tier, stacked at the back. */
function enginePositions(tier) {
  const C = TIER_CANVAS[tier], k = TIER_HULL_SCALE[tier];
  const ys = [];
  for (let i = 0; i < tier; i++) ys.push(C / 2 + (i - (tier - 1) / 2) * 2.4 * k);
  return { x: C / 2 - 13 * k, ys, k };
}

function tierFighter(tier, thrust = 'idle') {
  const C = TIER_CANVAS[tier];
  const img = new Img(C, C);
  drawTierHull(img, tier, TIER_BLUES);
  const e = enginePositions(tier);
  for (const y of e.ys) rect(img, e.x, y - e.k * 0.7, e.k * 1.2, e.k * 1.4, hex('#ffb347'));
  outline(img, TIER_BLUES.line);
  // Flames go on after the outline, so they glow instead of having a border.
  if (thrust !== 'idle') {
    const len = (thrust === 'boost' ? 7 : 3.5) * e.k;
    const cols = thrust === 'boost' ? ['#ffffff', '#ffe066', '#ffb347', '#ff7a3a'] : ['#ffe066', '#ffb347', '#ff7a3a'];
    for (const y of e.ys)
      for (let d = 0; d < len; d++) {
        const half = Math.max(0.5, e.k * 0.6 * (1 - d / len));
        const c = hex(cols[Math.min(cols.length - 1, Math.floor((d / len) * cols.length))]);
        rect(img, e.x - 1 - d, y - half, 1, half * 2, c);
      }
  }
  return img;
}

function tierWreck(tier) {
  const C = TIER_CANVAS[tier];
  const img = new Img(C, C);
  const r = rng(42 + tier);
  drawTierHull(img, tier, TIER_GREYS);
  const burn = hex('#2a2a2e'), ember = hex('#ff7a3a');
  for (let y = 0; y < C; y++)
    for (let x = 0; x < C; x++) {
      if (!img.alpha(x, y)) continue;
      // Holes and burns in clumps, so they read at any size.
      const n = noise(Math.floor(x / tier), Math.floor(y / tier), 3);
      if (n < 0.1) img.set(x, y, CLEAR);
      else if (n < 0.25) img.set(x, y, burn);
      else if (r() < 0.004 * tier) img.set(x, y, ember);
    }
  outline(img, TIER_GREYS.line);
  return img;
}

// ---------- Projectiles ----------
// One image per tier, used by both teams (blue, recoloured red for enemies).
function bullet(tier = 1) {
  const k = 1.5 ** (tier - 1);
  const S = Math.round(8 * k / 2) * 2;
  const img = new Img(S, S);
  const len = Math.round(6 * k), thick = Math.max(2, Math.round(2 * k));
  const cols = ['#28739e', '#41a6d9', '#7ecff2', '#e8fbff', '#ffffff'];
  const x0 = Math.floor((S - len) / 2), y0 = Math.floor((S - thick) / 2);
  for (let i = 0; i < len; i++) {
    const c = hex(cols[Math.min(cols.length - 1, Math.floor((i / len) * cols.length))]);
    for (let j = 0; j < thick; j++) img.set(x0 + i, y0 + j, c);
  }
  return img;
}

// ---------- Effects (flipbooks: frames side by side) ----------
function explosionSheet(S = 32) {
  const F = 8;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const t = f / (F - 1);
    const frame = new Img(S, S);
    const radius = (4 + t * 11) * (S / 32);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2);
        const n = noise(x, y, 1);
        if (d > radius * (0.75 + 0.35 * n)) continue;
        if (noise(x, y, f + 10) < t ** 1.6 * 0.9) continue; // breaks up over time
        const k = d / radius + t * 0.8; // how "cool" this pixel is
        const c = k < 0.4 ? '#ffffff' : k < 0.7 ? '#ffe066' : k < 1.0 ? '#ffb347' : k < 1.3 ? '#e2522f' : k < 1.6 ? '#7a2a22' : '#3a3438';
        frame.set(x, y, hex(c));
      }
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Flagship explosion: bigger and longer than a ship's. A white-hot core that swells into fire and smoke,
// with a pale blue shockwave ring racing out and sparks thrown off. 12 frames, plays once.
function flagshipExplosionSheet(S = 96) {
  const F = 12, c = S / 2, k = S / 96;
  const sheet = new Img(S * F, S);
  const ring = hex('#cfe9ff'), ringDim = hex('#7fb4e0');
  for (let f = 0; f < F; f++) {
    const t = f / (F - 1);
    const frame = new Img(S, S);
    // Fireball: grows fast, then breaks up into smoke.
    const radius = (6 + 24 * Math.sqrt(t)) * k;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        const n = noise(Math.floor(x / Math.max(1, k * 2)), Math.floor(y / Math.max(1, k * 2)), 5);
        if (d > radius * (0.7 + 0.4 * n)) continue;
        if (noise(Math.floor(x / Math.max(1, k * 2)), Math.floor(y / Math.max(1, k * 2)), f + 30) < t ** 1.4 * 0.95) continue;
        const heat = d / radius + t * 0.9;
        const col = heat < 0.35 ? '#ffffff' : heat < 0.6 ? '#fff2a8' : heat < 0.9 ? '#ffc04d' : heat < 1.2 ? '#f0602f' : heat < 1.5 ? '#8a2c22' : '#3a3438';
        frame.set(x, y, hex(col));
      }
    // Shockwave ring: thin, racing out to the edge and fading.
    if (f >= 1 && f <= 8) {
      const rr = (8 + (S / 2 - 10 * k) * ((f - 1) / 7)) ;
      const w = Math.max(1, 2 * k * (1 - (f - 1) / 9));
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
          if (Math.abs(d - rr) < w && noise(x, y, f + 60) > (f - 1) / 10) frame.set(x, y, f < 5 ? ring : ringDim);
        }
    }
    // Sparks: short streaks flying outward in the first frames.
    if (f <= 6) {
      const r = rng(900 + f);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + r() * 0.3;
        const dist = (10 + f * 6 + r() * 6) * k;
        for (let j = 0; j < Math.max(2, 3 * k); j++) {
          const px = Math.round(c + Math.cos(a) * (dist + j)), py = Math.round(c + Math.sin(a) * (dist + j));
          if (px >= 0 && py >= 0 && px < S && py < S) frame.set(px, py, hex(j === 0 ? '#fff2a8' : '#ffb347'));
        }
      }
    }
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Debris: 6 jagged hull pieces (grey plates, some with a sky blue team-colour stripe), 12×12 each.
// Each frame is a different piece, not an animation; the game picks one per piece and spins it.
function debrisSheet() {
  const S = 12, F = 6;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const r = rng(500 + f);
    const n = 5 + Math.floor(r() * 3);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5;
      const d = 2.5 + r() * 3.2;
      pts.push([6 + Math.cos(a) * d, 6 + Math.sin(a) * d]);
    }
    const stripe = f % 2 === 0;
    fillPolygon(frame, pts, (x, y) => (stripe && Math.abs(y - 6 - (x - 6) * 0.4) < 1.2 ? TIER_BLUES.hull : (x + y) % 5 === 0 ? TIER_GREYS.dark : TIER_GREYS.light));
    outline(frame, TIER_GREYS.line);
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

function hitSheet(S = 16) {
  const F = 4, k = S / 16, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const len = [2, 4, 6, 7][f];
    const col = hex(['#ffffff', '#ffe066', '#ffb347', '#e2522f'][f]);
    if (f < 2) disc(frame, c, c, (2.2 - f * 0.7) * k, hex('#ffffff'));
    for (let i = 1 + f; i <= len; i++)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        if (i % 2 || f < 2) rect(frame, c + (dx * i - 0.5) * k + 0.5, c + (dy * i - 0.5) * k + 0.5, Math.max(1, k), Math.max(1, k), col);
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Energy beam impact (world.ts traceEnergyBeam): a looping searing spot where a beam burns
// something. The image faces right = back toward the shooter (the game turns it), so the sparks
// spray back out of the cut. Core white, sparks in team sky blue (recoloured per side).
function laserImpactSheet(S = 16) {
  const F = 4, k = S / 16, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    // Sparks: short streaks in a cone pointing right, different each frame.
    for (let i = 0; i < 6; i++) {
      const a = (noise(i, f, 3) - 0.5) * 2.2;
      const len = (3 + noise(i, f, 9) * 4) * k;
      for (let t = 1.5 * k; t < len; t += 0.5) {
        const x = Math.round(c + Math.cos(a) * t - 0.5), y = Math.round(c + Math.sin(a) * t - 0.5);
        frame.set(x, y, hex(t < len * 0.5 ? '#9fdcff' : '#3fb6ff'));
      }
    }
    disc(frame, c, c, (f % 2 ? 2.6 : 3.2) * k, hex('#3fb6ff'));
    disc(frame, c, c, (f % 2 ? 1.5 : 2) * k, hex('#ffffff'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

function recruitSheet(S = 48) {
  const F = 6, k = S / 48;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const r = (6 + f * 3.1) * k;
    const thick = (3 - f * 0.4) * k;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2);
        if (Math.abs(d - r) < thick / 2 + 0.5 && noise(x, y, 7) > f * 0.12)
          frame.set(x, y, hex(f < 2 ? '#e8fbff' : f < 4 ? '#9fd3ff' : '#4a90d9'));
      }
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Merge flash: a bright burst and a ring of light when 16 ships become one.
function mergeSheet(S) {
  const F = 8, R = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const t = f / (F - 1);
    const frame = new Img(S, S);
    const ring = R * (0.25 + t * 0.7);
    const core = R * 0.45 * (1 - t) ** 1.5;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - R, y + 0.5 - R);
        const a = Math.atan2(y + 0.5 - R, x + 0.5 - R);
        if (d < core) frame.set(x, y, hex(d < core * 0.5 ? '#ffffff' : '#ffe066'));
        else if (Math.abs(d - ring) < Math.max(1, R * 0.05 * (1 - t))) frame.set(x, y, hex(t < 0.5 ? '#ffffff' : '#ffe066'));
        // Rays that fade out.
        else if (t < 0.6 && d < ring && Math.floor(((a + Math.PI) / (2 * Math.PI)) * 24) % 3 === 0 && noise(x, y, f + 30) < 0.5 - t * 0.7)
          frame.set(x, y, hex('#ffb347'));
      }
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Dash trail: speed streaks streaming back from the ship (the ship sits at the
// right edge, see anchorX in the manifest). Sky blue parts get team colours.
function dashSheet(W, H) {
  const F = 6, k = H / 28;
  const sheet = new Img(W * F, H);
  const streaks = [
    { y: 0, len: 1, col: '#e8fbff', thick: 3 },
    { y: -0.45, len: 0.75, col: '#41a6d9', thick: 2 },
    { y: 0.45, len: 0.75, col: '#41a6d9', thick: 2 },
    { y: -0.85, len: 0.45, col: '#7ecff2', thick: 2 },
    { y: 0.85, len: 0.45, col: '#7ecff2', thick: 2 },
  ];
  for (let f = 0; f < F; f++) {
    const t = f / (F - 1);
    const frame = new Img(W, H);
    for (const st of streaks) {
      const len = Math.round((W - 4) * st.len * (1 - t * 0.75));
      const th = Math.max(1, Math.round(st.thick * k * (1 - t * 0.4)));
      const y0 = Math.round(H / 2 + st.y * (H / 2 - 3) - th / 2);
      // Streaks start a little behind the ship's centre and break into dashes as they fade.
      const x1 = W - Math.round(8 * k);
      const dash = Math.max(2, Math.round(8 * k));
      const gap = Math.round(dash * t * 0.8);
      for (let x = x1 - len; x < x1; x++) {
        if ((x1 - x) % dash < gap) continue;
        rect(frame, x, y0, 1, th, hex(st.col));
      }
    }
    outline(frame, hex('#0e1a33'));
    sheet.blit(frame, f * W, 0);
  }
  return sheet;
}

// ---------- UI ----------
// Wreck marker: four corner brackets that pulse in and out (loops), so wrecks
// stand out from the stars when zoomed out.
function wreckMarker(S = 48) {
  const F = 6;
  const sheet = new Img(S * F, S);
  const arm = Math.round(S * 0.22);
  const th = Math.max(2, Math.round(S / 24));
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const inset = 2 + Math.round((1 - Math.cos((f / F) * Math.PI * 2)) * S * 0.04);
    const c = hex('#ffcf5a');
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const x = sx ? S - inset - arm : inset;
      const y = sy ? S - inset - th : inset;
      rect(frame, x, y, arm, th, c); // horizontal arm
      rect(frame, sx ? S - inset - th : inset, sy ? S - inset - arm : inset, th, arm, c); // vertical arm
    }
    outline(frame, hex('#2a1d05'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Elite marker: an orange ring with eight spikes, slowly pulsing in and out. Drawn under elite enemies.
function eliteMarker(S = 56, color = '#ff8a3a', tip = '#ffd08a', line = '#2a1205') {
  const F = 6;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const pulse = (1 - Math.cos((f / F) * Math.PI * 2)) * S * 0.025;
    const R = S / 2 - 4 - pulse;
    const th = Math.max(1.2, S / 40);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2;
        const d = Math.hypot(dx, dy);
        const a = Math.atan2(dy, dx);
        // Spikes point outward at 8 angles.
        const spike = Math.max(0, 1 - Math.abs(((a / (Math.PI / 4)) % 1 + 1.5) % 1 - 0.5) * 6) * S * 0.08;
        if (Math.abs(d - R) < th || (d > R && d < R + spike)) frame.set(x, y, hex(d > R + th ? tip : color));
      }
    outline(frame, hex(line));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Command ring around the ship you fly, doubling as the boost stamina meter.
// 33 frames: frame N has N/32 of the ring lit, filling clockwise from the top.
function commandRing(S = 44) {
  const STEPS = 32;
  const sheet = new Img(S * (STEPS + 1), S);
  const R = S / 2 - 2;
  for (let f = 0; f <= STEPS; f++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2;
        if (Math.abs(Math.hypot(dx, dy) - R) >= 0.7) continue;
        // 0 at the top, growing clockwise, 0–1.
        const turn = ((Math.atan2(dy, dx) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI);
        const lit = turn < f / STEPS;
        sheet.set(f * S + x, y, hex(lit ? '#9fd3ff' : '#4a5a70', lit ? 200 : 90));
      }
  return sheet;
}

// Edge-of-screen arrow, pointing right.
function edgeArrow(fill, dark) {
  const img = new Img(11, 11);
  fillPolygon(img, [[9.5, 5.5], [2, 1.5], [4, 5.5], [2, 9.5]], () => hex(fill));
  outline(img, hex(dark));
  return img;
}

// Loot edge dot: a small round dot in the rarity's colour (7×7 with a dark outline).
function lootDot(fill) {
  const img = new Img(7, 7);
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (Math.hypot(x + 0.5 - 3.5, y + 0.5 - 3.5) < 2.6) img.set(x, y, hex(fill));
  outline(img, hex('#14171f'));
  return img;
}

// Hijack marker: a small heart over a hijacked ship, painted in team sky blue so the game
// recolours it for the side the ship now fights for (blue = yours, red = the enemy's).
function hijackHeart() {
  const rows = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
  const img = new Img(9, 8);
  rows.forEach((row, y) => [...row].forEach((c, x) => c === '#' && img.set(x + 1, y + 1, hex(x < 3 && y < 2 ? '#9fdcff' : '#3fb6ff'))));
  outline(img, hex('#14171f'));
  return img;
}

// CRT screen effect (src/engine/crt.ts): one repeat of the screen's colour stripes, from left to
// right. The game tiles it across the screen (and over the HUD), each image pixel as wide as the
// "Stripe size" setting. A plain technical texture: red, green and blue columns like a tube's grille.
function crtMask() {
  const img = new Img(3, 1);
  ['#ff2020', '#20ff20', '#2020ff'].forEach((c, x) => img.set(x, 0, hex(c)));
  return img;
}

// Commander view symbols (docs/COMMANDER-VIEW.md): a HUD mark per ship tier, in its side's colour,
// with a soft glow around it. T1 dot, T2 hollow square, T3 diamond with a dot, T4 ring with a dot,
// T5 diamond with a square, T6 triangle with a dot, T7 double diamond, T8 hollow square with a diamond.
// Each image is 15×15, centred.
function hudSymbol(tier, color) {
  const S = 15, c = 7;
  const core = new Img(S, S);
  const on = (x, y) => core.set(x, y, hex(color));
  const d1 = (x, y) => Math.abs(x - c) + Math.abs(y - c); // diamond distance
  const dmax = (x, y) => Math.max(Math.abs(x - c), Math.abs(y - c)); // square distance
  const dr = (x, y) => Math.hypot(x - c, y - c);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dot = dmax(x, y) <= 1 && d1(x, y) <= 1;
      let hit = false;
      if (tier === 1) hit = dmax(x, y) <= 1;
      else if (tier === 2) hit = dmax(x, y) === 3;
      else if (tier === 3) hit = d1(x, y) === 4 || dot;
      else if (tier === 4) hit = Math.abs(dr(x, y) - 4.5) < 0.6 || dot;
      else if (tier === 5) hit = d1(x, y) === 6 || dmax(x, y) === 2;
      else if (tier === 6) hit = (y === c + 4 && Math.abs(x - c) <= 5) || (y <= c + 4 && y >= c - 5 && Math.abs(Math.abs(x - c) - (y - (c - 5)) / 1.8) < 0.6) || dot;
      else if (tier === 7) hit = d1(x, y) === 6 || d1(x, y) === 3;
      else hit = dmax(x, y) === 6 || d1(x, y) === 3;
      if (hit) on(x, y);
    }
  // Glow: see-through pixels around the mark, fading with distance.
  const img = new Img(S, S);
  const [r, g, b] = hex(color);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (core.data[(y * S + x) * 4 + 3]) {
        img.set(x, y, [r, g, b, 255]);
        continue;
      }
      let best = 9;
      for (let yy = Math.max(0, y - 2); yy <= Math.min(S - 1, y + 2); yy++)
        for (let xx = Math.max(0, x - 2); xx <= Math.min(S - 1, x + 2); xx++)
          if (core.data[(yy * S + xx) * 4 + 3]) best = Math.min(best, Math.hypot(xx - x, yy - y));
      if (best <= 2.3) img.set(x, y, [r, g, b, best <= 1.01 ? 110 : best <= 1.5 ? 70 : 32]);
    }
  return img;
}

// A small wreck in the commander view: a grey dot with a faint glow.
function hudWreck() {
  const img = new Img(7, 7);
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 7; x++) {
      const d = Math.hypot(x - 3, y - 3);
      if (d <= 1.2) img.set(x, y, [150, 156, 170, 255]);
      else if (d <= 2.6) img.set(x, y, [150, 156, 170, d <= 2 ? 80 : 35]);
    }
  return img;
}

// A symbol ship's shot (commander view): a 3-pixel streak, bright head on the right, team sky blue.
function hudShot() {
  const img = new Img(3, 1);
  img.set(0, 0, [63, 182, 255, 110]);
  img.set(1, 0, hex('#3fb6ff'));
  img.set(2, 0, hex('#bfe8ff'));
  return img;
}

// Mythic loot edge dot: the same dot cycling through pastels (8 looping frames).
function lootDotHolo() {
  const F = 8;
  const sheet = new Img(7 * F, 7);
  for (let f = 0; f < F; f++) {
    const frame = new Img(7, 7);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (Math.hypot(x + 0.5 - 3.5, y + 0.5 - 3.5) < 2.6) frame.set(x, y, pastel((f * 360) / F));
    outline(frame, hex('#14171f'));
    sheet.blit(frame, f * 7, 0);
  }
  return sheet;
}

// Crisis Jump warp-out (at the spot a ship leaves): a violet ring collapses into the ship while white streaks
// stretch forward (to the right = the jump direction), ending in a thin flash. 8 frames, plays once.
function warpOutSheet(S = 64) {
  const F = 8, c = S / 2, k = S / 64;
  const sheet = new Img(S * F, S);
  const ring = hex('#c890ff'), white = hex('#f4f0ff'), pale = hex('#9f7ad9');
  for (let f = 0; f < F; f++) {
    const t = f / (F - 1);
    const frame = new Img(S, S);
    const rr = (26 * (1 - t) + 1) * k;
    if (f < 6)
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) if (Math.abs(Math.hypot(x + 0.5 - c, y + 0.5 - c) - rr) < 0.9 * k) frame.set(x, y, ring);
    // Streaks shooting forward, longer each frame.
    const r = rng(70 + f);
    for (let i = 0; i < 7; i++) {
      const y = Math.round(c + (i - 3) * 3 * k * (1 - t * 0.7));
      const len = Math.round((4 + t * 26) * k * (0.6 + r() * 0.6));
      const x0 = Math.round(c - 4 * k + t * 6 * k);
      for (let x = x0; x < Math.min(S, x0 + len); x++) frame.set(x, y, x - x0 < len * 0.5 ? white : pale);
    }
    // A thin flash line at the end.
    if (f >= 5) rect(frame, c - 10 * k, c - 0.5, (20 + (f - 5) * 8) * k, Math.max(1, k), white);
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Crisis Jump warp-in (where a ship arrives): streaks rush in from behind (the left) into a white flash,
// and a violet ring bursts outward. 8 frames, plays once.
function warpInSheet(S = 64) {
  const F = 8, c = S / 2, k = S / 64;
  const sheet = new Img(S * F, S);
  const ring = hex('#c890ff'), white = hex('#f4f0ff'), pale = hex('#9f7ad9');
  for (let f = 0; f < F; f++) {
    const t = f / (F - 1);
    const frame = new Img(S, S);
    // Streaks arriving from behind, shrinking into the middle.
    if (f < 4) {
      const r = rng(90 + f);
      for (let i = 0; i < 7; i++) {
        const y = Math.round(c + (i - 3) * 3 * k * (1 - t));
        const len = Math.round((28 - f * 7) * k * (0.6 + r() * 0.6));
        for (let x = Math.max(0, c - len); x <= c; x++) frame.set(x, y, c - x < len * 0.4 ? white : pale);
      }
    }
    // The flash, then the ring bursting out.
    if (f >= 2 && f <= 4) disc(frame, c, c, (6 - Math.abs(f - 3) * 2) * k, white);
    if (f >= 3) {
      const rr = (4 + (f - 3) * 6) * k;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) if (Math.abs(Math.hypot(x + 0.5 - c, y + 0.5 - c) - rr) < 0.9 * k && noise(x, y, f) > (f - 3) / 6) frame.set(x, y, ring);
    }
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Point Defense Cannon: a small grey turret with a thin barrel, facing right (sky blue base = team colour). 8×6.
function pdcCannon() {
  const img = new Img(8, 6);
  disc(img, 2.5, 3, 2.2, TIER_BLUES.hull);
  rect(img, 3, 2.5, 5, 1, TIER_GREYS.tip);
  outline(img, TIER_GREYS.line);
  return img;
}

// Ship gun turret for ShipArt's Gun mounts (parts/gun-turret-N.png, N = gun size 1-4): a grey
// round base with a barrel facing right. The image is centred on the base (the pivot), so the
// left half is empty. Not team-coloured (ships keep their own colours).
function gunTurret(n) {
  const k = 1.5 ** (n - 1);
  const r = 2.6 * k;
  const len = Math.round(5.5 * k);
  const w = 2 * (Math.ceil(r) + len) + 2;
  const h = 2 * Math.ceil(r) + 3;
  const img = new Img(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const bw = Math.max(1, Math.round(1.2 * k));
  rect(img, cx, cy - bw / 2, Math.ceil(r) + len, bw, TIER_GREYS.tip);
  disc(img, cx, cy, r, hex('#8a90a0'));
  disc(img, cx - r * 0.25, cy - r * 0.25, r * 0.45, hex('#b8bcc6'));
  outline(img, TIER_GREYS.line);
  return img;
}

// PDC shot: a tiny bright dot (2×2, no outline so it stays tiny).
function pdcShot() {
  const img = new Img(2, 2);
  rect(img, 0, 0, 2, 2, hex('#fff2a8'));
  return img;
}

// Time Dilation: a pale blue ring of clock ticks spreading out and fading. 8 frames, plays once.
function timeDilationSheet(S = 96) {
  const F = 8, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const rr = 8 + (S / 2 - 10) * (f / (F - 1));
    for (let i = 0; i < 24; i++) {
      if (f > 4 && i % 2) continue;
      const a = (i / 24) * Math.PI * 2;
      for (let t = -1.5; t <= 1.5; t += 0.5) frame.set(Math.round(c + Math.cos(a) * (rr + t)), Math.round(c + Math.sin(a) * (rr + t)), hex(f < 4 ? '#dff6ff' : '#9fd3ff'));
    }
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Elite edge arrow: bigger than the others, orange with a pale tip.
function eliteArrow() {
  const img = new Img(15, 15);
  fillPolygon(img, [[13.5, 7.5], [2, 1.5], [5, 7.5], [2, 13.5]], (x) => hex(x > 9 ? '#ffd08a' : '#ff8a3a'));
  outline(img, hex('#2a1205'));
  return img;
}

// Distress beacon edge arrow (docs/RESCUES.md): the elite arrow's shape in green.
function rescueArrow() {
  const img = new Img(15, 15);
  fillPolygon(img, [[13.5, 7.5], [2, 1.5], [5, 7.5], [2, 13.5]], (x) => hex(x > 9 ? '#d4ffe0' : '#3fd07a'));
  outline(img, hex('#062012'));
  return img;
}

// Leviathan edge arrow: the elite arrow's shape in the Leviathan's purples.
function leviathanArrow() {
  const img = new Img(15, 15);
  fillPolygon(img, [[13.5, 7.5], [2, 1.5], [5, 7.5], [2, 13.5]], (x) => hex(x > 9 ? '#e2c4ff' : '#a05cff'));
  outline(img, hex('#1a0630'));
  return img;
}

// ---------- Rescues (docs/RESCUES.md) ----------
// A rescue commander's portrait placeholder: 51×51, a plain head and shoulders.
function rescuePortrait() {
  const img = new Img(51, 51);
  rect(img, 0, 0, 51, 51, hex('#0c1a14'));
  fillPolygon(img, [[6, 51], [10, 40], [18, 35], [33, 35], [41, 40], [45, 51]], () => hex('#2f6a4e'));
  disc(img, 25.5, 22, 10.5, hex('#c9b28f'));
  fillPolygon(img, [[13, 18], [17, 9], [25.5, 6], [34, 9], [38, 18], [33, 14], [18, 14]], () => hex('#3d3a33'));
  rect(img, 20, 22, 3, 2, hex('#1a1a1a'));
  rect(img, 28, 22, 3, 2, hex('#1a1a1a'));
  rect(img, 22, 28, 7, 1, hex('#6b4f3a'));
  return img;
}
// A rescue ship placeholder: a boxy civilian freighter (tan hull, teal cabin), facing right.
function rescueFreighter() {
  const img = new Img(72, 48);
  rect(img, 10, 14, 44, 20, hex('#b79a6a'));
  rect(img, 14, 10, 12, 4, hex('#9c8257'));
  rect(img, 14, 34, 12, 4, hex('#9c8257'));
  rect(img, 30, 10, 12, 4, hex('#9c8257'));
  rect(img, 30, 34, 12, 4, hex('#9c8257'));
  fillPolygon(img, [[54, 16], [66, 20], [66, 28], [54, 32]], () => hex('#c9ad7b'));
  rect(img, 56, 20, 6, 8, hex('#3fb6a8'));
  rect(img, 4, 18, 6, 4, hex('#6b6f7a'));
  rect(img, 4, 26, 6, 4, hex('#6b6f7a'));
  for (const x of [16, 26, 36, 46]) rect(img, x, 18, 1, 12, hex('#8a744d'));
  outline(img, hex('#1d1a14'));
  return img;
}

// ---------- Backgrounds (tile seamlessly) ----------
// The two star layers use different, large tile sizes (512 and 768) so their
// repeats rarely line up and the eye can't spot a grid.
// Star counts keep the same density as the original 128×128 tiles.
function starsFar() {
  const S = 512;
  const img = new Img(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) img.set(x, y, hex('#05060d'));
  const r = rng(7);
  for (let i = 0; i < Math.round(70 * (S / 128) ** 2); i++) {
    const x = Math.floor(r() * S), y = Math.floor(r() * S);
    img.set(x, y, hex(['#262a40', '#3a3f5c', '#5a6080'][Math.floor(r() * 3)]));
  }
  return img;
}
function starsNear() {
  const S = 768;
  const img = new Img(S, S);
  const r = rng(99);
  for (let i = 0; i < Math.round(18 * (S / 128) ** 2); i++) {
    const x = Math.floor(r() * S), y = Math.floor(r() * S);
    const c = hex(['#cfd8ff', '#ffffff', '#ffe6b0', '#b0d8ff'][Math.floor(r() * 4)]);
    img.set(x, y, c);
    if (r() < 0.3) {
      const dim = [c[0], c[1], c[2], 110];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) img.set((x + dx + S) % S, (y + dy + S) % S, dim);
    }
  }
  return img;
}

// ---------- Write files ----------
// ---------- Skills ----------

// Laser beam segment: repeated along the beam. White core, sky blue edges (team
// colour). 5 frames, plays once: the beam narrows away.
function laserSegment(tier = 1) {
  const k = 1.5 ** (tier - 1);
  const W = 8, H = Math.max(6, Math.round(6 * k)) + 2, F = 5;
  const sheet = new Img(W * F, H);
  const mid = (H - 1) / 2;
  for (let f = 0; f < F; f++) {
    const half = ((H - 2) / 2) * (1 - f / F) + 0.4;
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H; y++) {
        const d = Math.abs(y - mid);
        if (d > half) continue;
        sheet.set(f * W + x, y, hex(d < half * 0.45 ? '#ffffff' : '#41a6d9'));
      }
  }
  return sheet;
}

// Laser warning line: a thin dashed line (sky blue = team colour) that flickers. 2 frames, looping.
// Same height as the laser segment of its tier, so it lines up with the beam.
function laserWarning(tier = 1) {
  const k = 1.5 ** (tier - 1);
  const W = 8, H = Math.max(6, Math.round(6 * k)) + 2, F = 2;
  const sheet = new Img(W * F, H);
  const th = Math.max(1, Math.round(k));
  const y0 = Math.round((H - th) / 2);
  for (let f = 0; f < F; f++)
    for (let x = 0; x < 5; x++)
      for (let y = y0; y < y0 + th; y++) sheet.set(f * W + ((x + f * 4) % W), y, hex(f ? '#7ecff2' : '#41a6d9'));
  return sheet;
}

// Thruster particle: a small dot that shrinks away (2×2, then one pixel twice).
function particleDot(color) {
  const sheet = new Img(6, 2);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [4, 0]]) sheet.set(x, y, hex(color));
  return sheet;
}

// Missile: grey body, sky blue fins (team colour), orange flame. Faces right.
// Drawn at half the size it was until 2026-11-15 (on the same pixel grid: fewer, not smaller, pixels).
function missile(tier = 1) {
  const k = 0.5 * 1.5 ** (tier - 1);
  const W = Math.round(12 * k) + 2, H = Math.round(7 * k) + 2;
  const img = new Img(W, H);
  const cy = H / 2;
  const sx = (v) => 1 + v * k, sy = (v) => cy + v * k;
  fillPolygon(img, [[sx(3), sy(-3)], [sx(5), sy(-1)], [sx(5), sy(1)], [sx(3), sy(3)], [sx(1.5), sy(3)], [sx(2.5), sy(0)], [sx(1.5), sy(-3)]], () => hex('#41a6d9'));
  fillPolygon(img, [[sx(3), sy(-1)], [sx(9), sy(-1)], [sx(11), sy(0)], [sx(9), sy(1)], [sx(3), sy(1)]], () => hex('#c9ced8'));
  // Dark nozzle at the back (the flame is a separate image, shown once the missile fires up).
  fillPolygon(img, [[sx(1), sy(-0.8)], [sx(3), sy(-0.8)], [sx(3), sy(0.8)], [sx(1), sy(0.8)]], () => hex('#4a4f5c'));
  outline(img, hex('#1a1d26'));
  return img;
}

// Missile trail particle: a pale grey puff that shrinks away (2×2, then one pixel twice, darker).
function trailDot() {
  const sheet = new Img(6, 2);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) sheet.set(x, y, hex('#c9ced8'));
  sheet.set(2, 0, hex('#9aa0ad'));
  sheet.set(4, 0, hex('#6b6f78'));
  return sheet;
}

// Missile flame (a ship part, placed in ShipArt), pointing right like the missile, nozzle at its right end. 3 flickering frames.
function missileFlame(tier = 1) {
  const k = 0.5 * 1.5 ** (tier - 1);
  const W = Math.max(3, Math.round(7 * k)), H = Math.max(2, Math.round(3 * k));
  const F = 3;
  const sheet = new Img(W * F, H);
  const cy = (H - 1) / 2;
  for (let f = 0; f < F; f++) {
    const len = W * [1, 0.7, 0.85][f];
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H; y++) {
        const fromNozzle = W - 1 - x; // 0 at the nozzle
        if (fromNozzle >= len) continue;
        const half = (H / 2) * (1 - fromNozzle / len) + 0.3;
        if (Math.abs(y - cy) > half) continue;
        const t = fromNozzle / len;
        sheet.set(f * W + x, y, hex(t < 0.3 ? '#fff4c2' : t < 0.65 ? '#ffb347' : '#e2522f'));
      }
  }
  return sheet;
}

// Missile impact: a small round burst (white flash, orange fireball and ring, then grey specks). 6 frames, plays once.
// Rounder and much smaller than a ship's explosion.
function missileHitSheet(S = 20) {
  const F = 6, k = S / 20, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    if (f === 0) disc(frame, c, c, 3 * k, hex('#ffffff'));
    if (f === 1) {
      disc(frame, c, c, 5 * k, hex('#ffb347'));
      disc(frame, c, c, 3 * k, hex('#fff4c2'));
    }
    if (f >= 2 && f <= 3) {
      // An orange ring growing outward, with a dimmer centre.
      const r = (5 + f * 1.5) * k;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
          if (Math.abs(d - r) < 1.1 * k) frame.set(x, y, hex(f === 2 ? '#ffb347' : '#e2522f'));
          else if (d < r - 1.1 * k && f === 2) frame.set(x, y, hex('#7a3a2a'));
        }
    }
    if (f >= 4) {
      // Grey specks drifting out.
      const r = (8 + (f - 4) * 1.2) * k;
      for (let i = 0; i < 8; i++) {
        if (f === 5 && i % 2) continue;
        const a = (i / 8) * Math.PI * 2 + 0.3;
        rect(frame, c + Math.cos(a) * r - 0.5 * k, c + Math.sin(a) * r - 0.5 * k, Math.max(1, k), Math.max(1, k), hex('#8a8f9c'));
      }
    }
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Mine: a dark round body with four spikes and a light that blinks (sky blue = team colour). 2 looping frames.
function mine(tier = 1) {
  const k = 1.5 ** (tier - 1);
  const S = Math.round(12 * k) + 2, F = 2;
  const sheet = new Img(S * F, S);
  const c = S / 2, r = 3.5 * k;
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    disc(frame, c, c, r, hex('#5d6578'));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      rect(frame, Math.round(c + dx * (r + 1) - 1), Math.round(c + dy * (r + 1) - 1), 2, 2, hex('#8a93a6'));
    disc(frame, c, c, Math.max(1, 1.4 * k), hex(f === 0 ? '#7ecff2' : '#28739e'));
    outline(frame, hex('#14171f'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Mine blast: a quick orange-white burst that grows into a ring and breaks up. 7 frames, plays once.
function mineBlast(S = 112) {
  const F = 7;
  const sheet = new Img(S * F, S);
  const c = S / 2;
  for (let f = 0; f < F; f++) {
    const grow = (f + 1) / F;
    const R = (c - 2) * (0.35 + 0.65 * grow);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (f < 2 && d < R * 0.8) sheet.set(f * S + x, y, hex(d < R * 0.4 ? '#ffffff' : '#ffd34a'));
        else if (Math.abs(d - R) < 2.5 - f * 0.25 && noise(x, y, f) > f / F) sheet.set(f * S + x, y, hex(f < 4 ? '#ffb347' : '#ff7a3c'));
      }
  }
  return sheet;
}

// Shield bubble: a shimmering mint ring around a ship. 4 looping frames.
function shieldSheet(S = 40) {
  const F = 4;
  const sheet = new Img(S * F, S);
  const R = S / 2 - 1.5;
  for (let f = 0; f < F; f++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2;
        const d = Math.hypot(dx, dy);
        if (d > R + 0.5) continue;
        const a = Math.atan2(dy, dx);
        // A brighter band slides around the ring.
        const shine = 0.5 + 0.5 * Math.cos(a * 2 - (f / F) * Math.PI * 2);
        if (d > R - 1.2) sheet.set(f * S + x, y, hex('#7fe0b0', Math.round(110 + 120 * shine)));
        else if (d > R - 3) sheet.set(f * S + x, y, hex('#7fe0b0', 45));
        else sheet.set(f * S + x, y, hex('#7fe0b0', 18));
      }
  return sheet;
}

// Repulse shockwave: a pale ring racing outward and breaking up. 6 frames, plays once.
function repulseRing(S = 304) {
  const F = 6;
  const sheet = new Img(S * F, S);
  const c = S / 2;
  for (let f = 0; f < F; f++) {
    const R = (c - 3) * ((f + 1) / F);
    const thick = 4 - f * 0.4;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (Math.abs(d - R) > thick) continue;
        if (f >= 3 && noise(x, y, f) < (f - 2) / F) continue;
        sheet.set(f * S + x, y, hex(Math.abs(d - R) < thick * 0.4 ? '#ffffff' : '#bfe6ff'));
      }
  }
  return sheet;
}

// Freeze cone: pale ice light sweeping out in front of the ship (faces right;
// the ship sits at the left middle). 6 frames, plays once: it reaches out, then breaks up.
function freezeCone(L = 220, halfDeg = 30) {
  const F = 6;
  const W = L + 4, H = Math.ceil(2 * L * Math.tan((halfDeg * Math.PI) / 180)) + 4;
  const sheet = new Img(W * F, H);
  const cy = H / 2, half = (halfDeg * Math.PI) / 180;
  for (let f = 0; f < F; f++) {
    const reach = L * Math.min(1, (f + 1) / 3);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - 2, dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        if (dx <= 0 || d > reach || Math.abs(Math.atan2(dy, dx)) > half) continue;
        const edge = d > reach - 3 || Math.abs(Math.abs(Math.atan2(dy, dx)) - half) < 0.02;
        if (f >= 3 && noise(x, y, f) < (f - 2) / 4) continue;
        // Solid sparkles only: see-through pixels look muddy against dark space.
        if (edge) sheet.set(f * W + x, y, hex('#dff6ff'));
        else if (noise(x, y, 99) > 0.985) sheet.set(f * W + x, y, hex('#ffffff'));
        else if (noise(x, y, 98) > 0.975) sheet.set(f * W + x, y, hex('#9fe8ff'));
      }
  }
  return sheet;
}

// Frozen: an icy shell with little spikes over a frozen ship. 2 looping frames (a glint moves).
function frozenShell(S = 40) {
  const F = 2;
  const sheet = new Img(S * F, S);
  const c = S / 2, R = S / 2 - 3;
  for (let f = 0; f < F; f++) {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (Math.abs(d - R) < 1) sheet.set(f * S + x, y, hex('#dff6ff', 220));
        else if (d < R) sheet.set(f * S + x, y, hex('#9fe8ff', 50));
      }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      for (let t = 0; t < 3; t++) {
        const x = Math.round(c + Math.cos(a) * (R + t)), y = Math.round(c + Math.sin(a) * (R + t));
        if (x >= 0 && y >= 0 && x < S && y < S) sheet.set(f * S + x, y, hex('#ffffff'));
      }
    }
    const g = f === 0 ? [c - R * 0.5, c - R * 0.5] : [c + R * 0.3, c - R * 0.6];
    rect(sheet, Math.round(f * S + g[0]), Math.round(g[1]), 2, 2, hex('#ffffff'));
  }
  return sheet;
}

// ---------- Newer skills (docs/SKILLS.md) ----------
// Sky blue parts are the team colour (recoloured red for elites). Tier-1 size;
// the game scales them up for bigger ships and size cards.

// Gatling bolt: a thin streak, pale tip, yellow tail (yellow so it stands out; not team-coloured). Faces right.
function gatlingBolt() {
  const img = new Img(12, 4);
  rect(img, 1, 1, 7, 2, hex('#ffd34a'));
  rect(img, 8, 1, 3, 2, hex('#fff6c8'));
  return img;
}

// Crescent: a golden crescent (opening to the right) with a pale edge. One frame; the game spins it.
function crescentBlade(S = 40) {
  const img = new Img(S, S);
  const c = S / 2, R = S / 2 - 2;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      const cut = Math.hypot(x + 0.5 - (c + R * 0.45), y + 0.5 - c);
      if (d > R || cut < R * 0.9) continue;
      img.set(x, y, hex(d > R - 2 ? '#fff2a8' : '#ffd34a'));
    }
  outline(img, hex('#5a3a10'));
  return img;
}

// Arc segment: a jagged electric line (white core, sky blue glow), repeated along the arc.
// 4 frames, plays once: the zigzag changes and it fades.
function arcSegment() {
  const W = 8, H = 12, F = 4;
  const sheet = new Img(W * F, H);
  for (let f = 0; f < F; f++) {
    const r = rng(300 + f);
    let y = H / 2;
    for (let x = 0; x < W; x++) {
      y = Math.max(2, Math.min(H - 3, y + Math.round((r() - 0.5) * 4)));
      if (f < 3) sheet.set(f * W + x, y - 1, hex('#41a6d9'));
      sheet.set(f * W + x, y, hex(f < 3 ? '#ffffff' : '#7ecff2'));
      if (f < 2) sheet.set(f * W + x, y + 1, hex('#41a6d9'));
    }
  }
  return sheet;
}

// Spark where an arc strikes: a small white-blue star. 4 frames, plays once.
function arcSparkSheet(S = 16) {
  const F = 4, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const len = [3, 5, 6, 6][f];
    for (let i = 0; i <= len; i++)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
        if (f >= 2 && i < f) continue;
        const x = Math.round(c + dx * i - 0.5), y = Math.round(c + dy * i - 0.5);
        if (x >= 0 && y >= 0 && x < S && y < S) sheet.set(f * S + x, y, hex(i < 2 ? '#ffffff' : '#7ecff2'));
      }
  }
  return sheet;
}

// Ion ball: a small glowing ball (sky blue rim, white middle). 2 frames, looping pulse.
function ionBall() {
  const S = 10, F = 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    disc(frame, 5, 5, f ? 4.2 : 3.6, hex('#41a6d9'));
    disc(frame, 5, 5, f ? 2.2 : 1.8, hex('#ffffff'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Ion pop: a burst the size of the blast (radius 35), white core then a sky blue ring breaking up. 6 frames, plays once.
function ionPopSheet(S = 72) {
  const F = 6, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const R = (c - 2) * ((f + 1) / F);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (f < 2 && d < R * 0.6) sheet.set(f * S + x, y, hex('#ffffff'));
        else if (Math.abs(d - R) < 2 && !(f >= 3 && noise(x, y, f) < (f - 2) / F)) sheet.set(f * S + x, y, hex(f < 3 ? '#7ecff2' : '#41a6d9'));
      }
  }
  return sheet;
}

// Plasma lance segment: white core, sky blue edges, repeated along the blade. 2 frames, looping flicker.
function lanceSegment() {
  const W = 8, H = 14, F = 2;
  const sheet = new Img(W * F, H);
  for (let f = 0; f < F; f++)
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H; y++) {
        const d = Math.abs(y - (H - 1) / 2);
        const half = f ? 6 : 5.4;
        if (d > half) continue;
        sheet.set(f * W + x, y, hex(d < 2 ? '#ffffff' : d < 4 ? '#7ecff2' : '#41a6d9'));
      }
  return sheet;
}

// Plasma hit: a small pale blue flash. 3 frames, plays once.
function plasmaHitSheet(S = 12) {
  const F = 3, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    disc(frame, c, c, [5, 4, 2.5][f], hex(['#ffffff', '#7ecff2', '#41a6d9'][f]));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Split beam streak: thin white core, sky blue edges, repeated along the streak.
function splitBeamSegment() {
  const W = 6, H = 6;
  const img = new Img(W, H);
  for (let x = 0; x < W; x++) {
    img.set(x, 1, hex('#41a6d9'));
    img.set(x, 2, hex('#ffffff'));
    img.set(x, 3, hex('#ffffff'));
    img.set(x, 4, hex('#41a6d9'));
  }
  return img;
}

// Split burst: a small flash with two short prongs (the split). 4 frames, plays once.
function splitBurstSheet(S = 16) {
  const F = 4, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    if (f < 3) disc(frame, c, c, [4, 3, 1.8][f], hex(f ? '#7ecff2' : '#ffffff'));
    for (const a of [-0.6, 0.6])
      for (let i = 2 + f; i < 4 + f * 1.5; i++) frame.set(Math.round(c + Math.cos(a) * i), Math.round(c + Math.sin(a) * i), hex('#41a6d9'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Laser pod: a small grey pod with a sky blue lens at the front (faces right). 2 frames, the lens blinks.
function podSheet() {
  const S = 12, F = 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    fillPolygon(frame, [[2, 3], [8, 3], [10.5, 6], [8, 9], [2, 9]], () => hex('#8a93a6'));
    rect(frame, 3, 5, 3, 2, hex('#5d6578'));
    rect(frame, 8, 5, 2, 2, hex(f ? '#ffffff' : '#41a6d9'));
    outline(frame, hex('#10131a'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Pod shot: a thin, bright laser streak.
function podShot() {
  const img = new Img(12, 2);
  rect(img, 0, 0, 8, 2, hex('#41a6d9'));
  rect(img, 8, 0, 4, 2, hex('#ffffff'));
  return img;
}

// Gravity well: thin sky blue spiral arms and a dotted rim around a dark middle
// (256 px = radius 128; the game scales it to the well's radius and turns it). 4 frames, looping.
function gravityWellSheet(S = 256) {
  const F = 4, c = S / 2, R = c - 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - c, dy = y + 0.5 - c;
        const d = Math.hypot(dx, dy);
        if (d > R) continue;
        const a = Math.atan2(dy, dx);
        // Three arms winding inward.
        const arm = Math.sin(3 * a + (d / R) * 9 - (f / F) * Math.PI * 2);
        if (Math.abs(d - R) < 0.8 && Math.floor(a * 40) % 2 === 0) sheet.set(f * S + x, y, hex('#7ecff2', 160));
        else if (arm > 0.97 && d > 8) sheet.set(f * S + x, y, hex('#41a6d9', Math.round(40 + 150 * (1 - d / R))));
        else if (d < 8) sheet.set(f * S + x, y, hex('#10131a', 200));
      }
  return sheet;
}

// Scramble wave: a tall band of jittery static (sky blue and white), facing right. 2 frames, looping.
function scrambleWaveSheet() {
  const W = 12, H = 152, F = 2;
  const sheet = new Img(W * F, H);
  for (let f = 0; f < F; f++)
    for (let y = 0; y < H; y++) {
      const r = rng(500 + y * 3 + f);
      const x0 = Math.floor(r() * 6);
      // Taper at the ends of the band.
      if (r() < Math.abs(y - H / 2) / (H / 2) - 0.2) continue;
      for (let x = x0; x < x0 + 3 + Math.floor(r() * 3); x++) sheet.set(f * W + x, y, hex(r() < 0.3 ? '#ffffff' : '#41a6d9'));
    }
  return sheet;
}

// Scrambled marker: a little yellow glitchy "?" above a scrambled ship. 2 frames, looping.
function scrambledSheet() {
  const S = 10, F = 2;
  const sheet = new Img(S * F, S);
  const q = ['.###.', '#...#', '...#.', '..#..', '.....', '..#..'];
  for (let f = 0; f < F; f++) {
    q.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && sheet.set(f * S + x + 2 + (f && y < 2 ? 1 : 0), y + 2, hex('#ffd34a'))));
    sheet.set(f * S + (f ? 1 : 8), f ? 7 : 1, hex('#ffffff'));
  }
  return sheet;
}

// Ring (Wrecksplosion reach, an elite's scrap charge warning): a thin dashed sky blue
// circle (128 px = radius 64; the game scales it). 4 frames, plays once (fading).
function ringSheet(S = 128) {
  const F = 4, c = S / 2, R = c - 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        const a = Math.atan2(y + 0.5 - c, x + 0.5 - c);
        if (Math.abs(d - R) < 1 && Math.floor((a + Math.PI) * 24) % 2 === 0) sheet.set(f * S + x, y, hex(f < 2 ? '#7ecff2' : '#41a6d9', 255 - f * 50));
      }
  return sheet;
}

// Tractor beam segment: pale dashed rungs between sky blue rails, repeated along the beam. 2 frames, looping.
function tractorSegment() {
  const W = 8, H = 8, F = 2;
  const sheet = new Img(W * F, H);
  for (let f = 0; f < F; f++)
    for (let x = 0; x < W; x++) {
      sheet.set(f * W + x, 1, hex('#41a6d9'));
      sheet.set(f * W + x, 6, hex('#41a6d9'));
      if ((x + f * 4) % 8 < 2) for (let y = 2; y < 6; y++) sheet.set(f * W + x, y, hex('#dff6ff', 200));
    }
  return sheet;
}

// Force wall segment: a shimmering band (white core, sky blue glow). 3 frames, looping shimmer.
function forceWallSegment() {
  const W = 10, H = 8, F = 3;
  const sheet = new Img(W * F, H);
  for (let f = 0; f < F; f++)
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H; y++) {
        const d = Math.abs(y - (H - 1) / 2);
        const shine = (x + f * 3) % 10 < 3;
        if (d < 1) sheet.set(f * W + x, y, hex('#ffffff'));
        else if (d < 2.5) sheet.set(f * W + x, y, hex(shine ? '#dff6ff' : '#7ecff2', 220));
        else if (d < 4) sheet.set(f * W + x, y, hex('#41a6d9', 120));
      }
  return sheet;
}

// Force wall hit: a small ripple where a shot is stopped. 4 frames, plays once.
function wallHitSheet(S = 16) {
  const F = 4, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++)
        if (Math.abs(Math.hypot(x + 0.5 - c, y + 0.5 - c) - (2 + f * 1.8)) < 0.7) sheet.set(f * S + x, y, hex(f < 2 ? '#ffffff' : '#7ecff2'));
  return sheet;
}

// Cloak shimmer: a ring of sparkles that spreads and fades as a fleet vanishes (or a ship is hijacked). 6 frames, plays once.
function cloakSheet(S = 48) {
  const F = 6, c = S / 2;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const R = 6 + f * 3;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + f * 0.2;
      const x = Math.round(c + Math.cos(a) * R), y = Math.round(c + Math.sin(a) * R);
      if (x >= 0 && y >= 0 && x < S && y < S && (i + f) % 3) sheet.set(f * S + x, y, hex(i % 2 ? '#ffffff' : '#7ecff2'));
    }
  }
  return sheet;
}

// Hijack pulse: a wavy sky blue ring (256 px = radius 128; the game grows it as the pulse spreads).
function hijackPulseRing(S = 256) {
  const img = new Img(S, S);
  const c = S / 2, R = c - 4;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c;
      const wave = R + Math.sin(Math.atan2(dy, dx) * 12) * 2.5;
      const d = Math.abs(Math.hypot(dx, dy) - wave);
      if (d < 1) img.set(x, y, hex('#ffffff'));
      else if (d < 2.2) img.set(x, y, hex('#41a6d9'));
    }
  return img;
}

// Skill and card icons (16×16, flat shapes with a dark outline).
function icon16(draw) {
  const img = new Img(16, 16);
  draw(img);
  outline(img, hex('#10131a'));
  return img;
}
const SKILL_ICONS = {
  laser: (img) => {
    rect(img, 1, 6, 4, 4, hex('#8a93a6'));
    rect(img, 5, 7, 10, 2, hex('#ffffff'));
    rect(img, 5, 6, 10, 1, hex('#7ecff2'));
    rect(img, 5, 9, 10, 1, hex('#7ecff2'));
  },
  missiles: (img) => {
    for (const [x, y] of [[2, 10], [6, 5], [9, 11]]) {
      rect(img, x, y, 5, 2, hex('#c9ced8'));
      rect(img, x - 2, y, 2, 2, hex('#ffb347'));
    }
  },
  mines: (img) => {
    disc(img, 8, 8, 4.5, hex('#5d6578'));
    for (const [x, y] of [[7, 1], [7, 13], [1, 7], [13, 7]]) rect(img, x, y, 2, 2, hex('#8a93a6'));
    disc(img, 8, 8, 1.6, hex('#ff6b5a'));
  },
  shield: (img) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
        if (d < 7 && d > 5) img.set(x, y, hex('#7fe0b0'));
        else if (d <= 5) img.set(x, y, hex('#2f6b55'));
      }
  },
  repulse: (img) => {
    disc(img, 8, 8, 2, hex('#ffffff'));
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
        if (Math.abs(d - 4.5) < 0.6 || Math.abs(d - 7) < 0.6) img.set(x, y, hex('#bfe6ff'));
      }
  },
  freeze: (img) => {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      for (let t = -6; t <= 6; t++) img.set(Math.round(8 + Math.cos(a) * t - 0.5), Math.round(8 + Math.sin(a) * t - 0.5), hex('#dff6ff'));
    }
    disc(img, 8, 8, 1.5, hex('#9fe8ff'));
  },
  gatling: (img) => {
    rect(img, 1, 5, 5, 6, hex('#8a93a6'));
    for (const y of [5, 8, 11]) rect(img, 6, y - 1, 3, 1, hex('#c9ced8'));
    for (const [x, y] of [[10, 4], [12, 7], [10, 10]]) rect(img, x, y, 4, 1, hex('#ffd34a'));
  },
  crescent: (img) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
        if (d < 7 && Math.hypot(x + 0.5 - 11, y + 0.5 - 8) > 6) img.set(x, y, hex(d > 5.5 ? '#fff2a8' : '#ffd34a'));
      }
  },
  'arc-impulse': (img) => {
    fillPolygon(img, [[9, 0.5], [3, 9], [7.5, 9], [6, 15.5], [13, 6], [8.5, 6]], () => hex('#7ecff2'));
    rect(img, 7, 6, 2, 3, hex('#ffffff'));
  },
  'ion-cloud': (img) => {
    for (const [x, y, r] of [[5, 5, 2.6], [11, 4, 2], [9, 10, 3], [4, 11, 2]]) {
      disc(img, x, y, r, hex('#41a6d9'));
      disc(img, x, y, r * 0.45, hex('#ffffff'));
    }
  },
  'plasma-lance': (img) => {
    rect(img, 1, 6, 4, 4, hex('#8a93a6'));
    rect(img, 5, 6, 10, 4, hex('#41a6d9'));
    rect(img, 5, 7, 10, 2, hex('#ffffff'));
  },
  'split-beam': (img) => {
    rect(img, 1, 7, 7, 2, hex('#ffffff'));
    for (let i = 0; i < 7; i++) {
      img.set(8 + i, 7 - i, hex('#7ecff2'));
      img.set(8 + i, 8 + i, hex('#7ecff2'));
    }
  },
  'laser-pods': (img) => {
    for (const [x, y] of [[2, 2], [2, 10], [7, 6]]) {
      rect(img, x, y, 4, 4, hex('#8a93a6'));
      rect(img, x + 4, y + 1, 1, 2, hex('#41a6d9'));
    }
    rect(img, 12, 7, 3, 1, hex('#ffffff'));
  },
  'gravity-well': (img) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const dx = x + 0.5 - 8, dy = y + 0.5 - 8, d = Math.hypot(dx, dy);
        if (d < 7 && Math.sin(2 * Math.atan2(dy, dx) + d * 0.9) > 0.5) img.set(x, y, hex('#7ecff2'));
      }
    disc(img, 8, 8, 1.6, hex('#10131a'));
  },
  scramble: (img) => {
    for (let y = 1; y < 15; y++) {
      const x0 = 4 + ((y * 7) % 5);
      rect(img, x0, y, 3, 1, hex(y % 3 ? '#41a6d9' : '#ffffff'));
    }
    rect(img, 1, 6, 3, 4, hex('#ffd34a'));
  },
  wrecksplosion: (img) => {
    fillPolygon(img, [[2, 10], [6, 6], [10, 8], [13, 4], [14, 12], [5, 14]], () => hex('#6b6f78'));
    for (const [x, y, r] of [[6, 5, 2.6], [11, 6, 2], [9, 3, 1.5]]) disc(img, x, y, r, hex('#ffb347'));
    disc(img, 7, 5, 1.2, hex('#ffffff'));
  },
  'tractor-beam': (img) => {
    rect(img, 1, 6, 3, 4, hex('#8a93a6'));
    for (let x = 4; x < 11; x++) {
      img.set(x, 6, hex('#41a6d9'));
      img.set(x, 9, hex('#41a6d9'));
      if (x % 2) for (let y = 7; y < 9; y++) img.set(x, y, hex('#dff6ff'));
    }
    fillPolygon(img, [[11, 5], [15, 6], [14.5, 11], [11, 11]], () => hex('#6b6f78'));
  },
  'force-wall': (img) => {
    for (let y = 1; y < 15; y++) {
      const x = Math.round(7 + Math.sin(y * 0.45) * 3);
      rect(img, x, y, 3, 1, hex('#7ecff2'));
      img.set(x + 1, y, hex('#ffffff'));
    }
    rect(img, 1, 7, 3, 2, hex('#ff6b5a'));
  },
  cloak: (img) => {
    fillPolygon(img, [[2, 4], [13, 8], [2, 12], [5, 8]], () => hex('#2a3248'));
    for (const [x, y] of [[3, 4], [6, 6], [10, 7], [6, 10], [3, 11], [12, 8]]) img.set(x, y, hex('#dff6ff'));
  },
  hijack: (img) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) if (Math.abs(Math.hypot(x + 0.5 - 8, y + 0.5 - 8) - 6.5) < 0.7) img.set(x, y, hex('#41a6d9'));
    fillPolygon(img, [[5, 5], [11, 8], [5, 11]], () => hex('#ff6b5a'));
    rect(img, 9, 7, 3, 2, hex('#41a6d9'));
  },
  pdc: (img) => {
    // Two small turrets with streams of tiny shots.
    for (const y of [4, 11]) {
      disc(img, 4, y, 2.2, hex('#8a93a6'));
      rect(img, 5, y - 0.5, 4, 1, hex('#c9ced8'));
      for (const x of [10, 12, 14]) img.set(x, y, hex('#fff2a8'));
    }
  },
  cannibalize: (img) => {
    // A small ship broken into parts, flowing into a green repair cross.
    fillPolygon(img, [[1, 3], [5, 5], [1, 7]], () => hex('#8a93a6'));
    for (const [x, y] of [[6, 7], [7, 9], [5, 10]]) img.set(x, y, hex('#c9ced8'));
    rect(img, 10, 6, 2, 8, hex('#7fe07f'));
    rect(img, 7, 9, 8, 2, hex('#7fe07f'));
  },
  'time-dilation': (img) => {
    // An hourglass.
    fillPolygon(img, [[3, 2], [13, 2], [8, 8]], () => hex('#9fd3ff'));
    fillPolygon(img, [[8, 8], [13, 14], [3, 14]], () => hex('#41a6d9'));
    rect(img, 3, 1, 10, 1, hex('#c9ced8'));
    rect(img, 3, 14, 10, 1, hex('#c9ced8'));
  },
  'force-dash': (img) => {
    // Speed lines into a burst.
    for (const y of [4, 8, 12]) rect(img, 1, y, 6, 1, hex('#9fd3ff'));
    disc(img, 11, 8, 3.2, hex('#ffb347'));
    disc(img, 11, 8, 1.4, hex('#fff2a8'));
  },
  'crisis-jump': (img) => {
    // Two rings: where you were (faint) and where you warp to.
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        if (Math.abs(Math.hypot(x + 0.5 - 4, y + 0.5 - 11) - 2.5) < 0.6) img.set(x, y, hex('#5d6578'));
        if (Math.abs(Math.hypot(x + 0.5 - 11, y + 0.5 - 5) - 3.5) < 0.7) img.set(x, y, hex('#c890ff'));
      }
    for (const [x, y] of [[6, 9], [8, 7]]) img.set(x, y, hex('#c890ff'));
  },
  'tech-scanner': (img) => {
    // A scanner sweep over a dot.
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) if (Math.abs(Math.hypot(x + 0.5 - 8, y + 0.5 - 8) - 6.5) < 0.6) img.set(x, y, hex('#7fe0b0'));
    for (let t = 0; t <= 6; t++) img.set(Math.round(8 + t * 0.7), Math.round(8 - t * 0.7), hex('#7fe0b0'));
    disc(img, 5, 10, 1.4, hex('#ff9a3a'));
  },
  radar: (img) => {
    // A small screen with dots.
    rect(img, 1, 3, 14, 10, hex('#16233a'));
    for (const [x, y, c] of [[8, 8, '#ffffff'], [4, 5, '#e0484a'], [12, 10, '#e0484a'], [11, 5, '#ff9a3a'], [6, 11, '#41a6d9']]) rect(img, x, y, 1, 1, hex(c));
  },
  'card-damage': (img) => {
    fillPolygon(img, [[8, 0.5], [10, 6], [15.5, 6], [11, 9.5], [13, 15.5], [8, 11.5], [3, 15.5], [5, 9.5], [0.5, 6], [6, 6]], () => hex('#ff7a3c'));
    disc(img, 8, 8.5, 2, hex('#ffd34a'));
  },
  'card-fire-rate': (img) => {
    for (const x0 of [1, 6, 11]) fillPolygon(img, [[x0, 3], [x0 + 2, 3], [x0 + 5, 8], [x0 + 2, 13], [x0, 13], [x0 + 3, 8]], () => hex('#ffd34a'));
  },
  'card-repair': (img) => {
    rect(img, 6, 2, 4, 12, hex('#7fe07f'));
    rect(img, 2, 6, 12, 4, hex('#7fe07f'));
  },  // Shared upgrade cards (2026-11-22): a chevron in each weapon tag's colour, the Multiplier, defences.
  'card-group-explosive': (img) => groupChevron(img, '#ff9a3a', '#ffe0b0'),
  'card-group-energy': (img) => groupChevron(img, '#b07cff', '#e6d4ff'),
  'card-group-ballistic': (img) => groupChevron(img, '#d8d0b0', '#ffffff'),
  'card-group-multiplier': (img) => {
    // A "×" over two stacked dots: more of everything.
    for (let t = 0; t < 9; t++) {
      img.set(3 + t, 3 + t, hex('#ffd34a'));
      img.set(4 + t, 3 + t, hex('#ffd34a'));
      img.set(11 - t, 3 + t, hex('#ffd34a'));
      img.set(12 - t, 3 + t, hex('#ffd34a'));
    }
    disc(img, 3, 13, 1.4, hex('#fff2a8'));
    disc(img, 12, 13, 1.4, hex('#fff2a8'));
  },
  'card-group-defence': (img) => {
    // A shield with an up arrow.
    fillPolygon(img, [[2, 2], [14, 2], [14, 9], [8, 14.5], [2, 9]], () => hex('#5fd08a'));
    fillPolygon(img, [[8, 4], [11.5, 8], [9.5, 8], [9.5, 11], [6.5, 11], [6.5, 8], [4.5, 8]], () => hex('#e8fff0'));
  },
};

/** An upgrade chevron (pointing up) in a tag's colours. */
function groupChevron(img, color, tip) {
  for (const y0 of [8, 3]) fillPolygon(img, [[8, y0], [14.5, y0 + 5.5], [12, y0 + 7.5], [8, y0 + 4], [4, y0 + 7.5], [1.5, y0 + 5.5]], (x, y) => hex(y < y0 + 2.5 ? tip : color));
}

// ---------- Equipment ----------

// Item icons (16×16): one per bonus type.
const ITEM_ICONS = {
  damage: (img) => {
    // Crosshair.
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) if (Math.abs(Math.hypot(x + 0.5 - 8, y + 0.5 - 8) - 5.5) < 0.8) img.set(x, y, hex('#ff7a3c'));
    rect(img, 7, 1, 2, 5, hex('#ff7a3c'));
    rect(img, 7, 10, 2, 5, hex('#ff7a3c'));
    rect(img, 1, 7, 5, 2, hex('#ff7a3c'));
    rect(img, 10, 7, 5, 2, hex('#ff7a3c'));
  },
  'fire-rate': (img) => {
    // Three shells.
    for (const x of [2, 7, 12]) {
      rect(img, x, 5, 3, 8, hex('#ffd34a'));
      rect(img, x, 3, 3, 2, hex('#c9ced8'));
    }
  },
  health: (img) => {
    // Armour plate.
    fillPolygon(img, [[2, 2], [14, 2], [14, 9], [8, 14.5], [2, 9]], () => hex('#8a93a6'));
    rect(img, 7, 4, 2, 7, hex('#7fe07f'));
    rect(img, 5, 6, 6, 2, hex('#7fe07f'));
  },
  speed: (img) => {
    // Thruster with a flame.
    rect(img, 6, 2, 5, 8, hex('#8a93a6'));
    fillPolygon(img, [[6, 10], [11, 10], [8.5, 15.5]], () => hex('#ffb347'));
  },
  stamina: (img) => {
    // Fuel cell.
    rect(img, 4, 3, 8, 12, hex('#5d6578'));
    rect(img, 6, 1, 4, 2, hex('#8a93a6'));
    rect(img, 5, 8, 6, 6, hex('#7ecff2'));
  },
  'boost-speed': (img) => {
    // Double chevron pointing right.
    for (const x0 of [2, 8]) fillPolygon(img, [[x0, 2], [x0 + 3, 2], [x0 + 7, 8], [x0 + 3, 14], [x0, 14], [x0 + 4, 8]], () => hex('#c890ff'));
  },
  'skill-rate': (img) => {
    // Lightning bolt.
    fillPolygon(img, [[9, 0.5], [3, 9], [7.5, 9], [6, 15.5], [13, 6], [8.5, 6]], () => hex('#ffd34a'));
  },
};

// Loot crate: a small box with a pulsing glow in its rarity's colour. 4 looping frames.
function lootCrate(color) {
  const S = 20, F = 4;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const glow = 7 + [0, 1, 2, 1][f];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2);
        if (Math.abs(d - glow) < 0.8) frame.set(x, y, hex(color));
      }
    rect(frame, 6, 6, 8, 8, hex('#8a6a3c'));
    rect(frame, 6, 9, 8, 2, hex(color));
    rect(frame, 9, 6, 2, 8, hex(color));
    outline(frame, hex('#14171f'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// A pastel colour around the colour wheel (hue in degrees), as [r, g, b, 255].
function pastel(h) {
  const l = 0.8, sat = 0.85;
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4), 255];
}

// Mythic loot crate: like the others, but its glow and bands cycle through pastel colours. 8 looping frames.
function lootCrateHolo() {
  const S = 20, F = 8;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const c = pastel((f * 360) / F);
    const glow = 7 + [0, 1, 2, 1][f % 4];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2);
        if (Math.abs(d - glow) < 0.8) frame.set(x, y, pastel(((f * 360) / F + Math.atan2(y - S / 2, x - S / 2) * 57.3) % 360 + 360));
      }
    rect(frame, 6, 6, 8, 8, hex('#8a6a3c'));
    rect(frame, 6, 9, 8, 2, c);
    rect(frame, 9, 6, 2, 8, c);
    outline(frame, hex('#14171f'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Merge Module drop: a small green circuit board with gold pins and a white pulsing ring. 4 looping frames.
// Merge Module upgrades (Mk. II–IV) use the same picture with a ring in their rarity's colour.
function mergeModuleLoot(ring = '#f4f8ff') {
  const S = 24, F = 4;
  const sheet = new Img(S * F, S);
  for (let f = 0; f < F; f++) {
    const frame = new Img(S, S);
    const glow = 9 + [0, 1, 2, 1][f];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2);
        if (Math.abs(d - glow) < 0.8) frame.set(x, y, hex(ring));
      }
    rect(frame, 7, 7, 10, 10, hex('#2f8a4a'));
    for (let i = 0; i < 3; i++) {
      rect(frame, 8 + i * 3, 5, 1, 2, hex('#e6c25a'));
      rect(frame, 8 + i * 3, 17, 1, 2, hex('#e6c25a'));
      rect(frame, 5, 8 + i * 3, 2, 1, hex('#e6c25a'));
      rect(frame, 17, 8 + i * 3, 2, 1, hex('#e6c25a'));
    }
    rect(frame, 10, 10, 4, 4, hex('#14171f'));
    rect(frame, 11, 11, 2, 2, hex('#9fffc0'));
    outline(frame, hex('#14171f'));
    sheet.blit(frame, f * S, 0);
  }
  return sheet;
}

// Shimmer sparkle: a small 4-pointed star that grows and fades. 5 frames, played once.
function shimmerSheet() {
  const S = 7, F = 5;
  const sheet = new Img(S * F, S);
  const sizes = [1, 2, 3, 2, 1];
  for (let f = 0; f < F; f++) {
    const n = sizes[f];
    const c = f === 2 ? hex('#ffffff') : hex('#cfe8ff');
    for (let i = -n; i <= n; i++) {
      sheet.set(f * S + 3 + i, 3, c);
      sheet.set(f * S + 3, 3 + i, c);
    }
  }
  return sheet;
}

// Game cursor (shown while the cursor is locked): a small white crosshair with a dark outline.
function cursorCross() {
  const img = new Img(13, 13);
  for (let i = 0; i < 13; i++) {
    if (i >= 5 && i <= 7) continue;
    img.set(i, 6, hex('#f4f8ff'));
    img.set(6, i, hex('#f4f8ff'));
  }
  img.set(6, 6, hex('#f4f8ff'));
  outline(img, hex('#14171f'));
  return img;
}

const FILES = {
  // One image for both teams; the game recolours its blue parts for enemies.
  'ships/fighter.png': playerFighter,
  'ships/fighter-wreck.png': wreckFighter,
  'projectiles/bullet.png': () => bullet(1),
  'vfx/explosion.png': () => explosionSheet(32),
  'vfx/flagship-explosion.png': () => flagshipExplosionSheet(96),
  'vfx/debris.png': debrisSheet,
  'vfx/hit.png': () => hitSheet(16),
  'vfx/laser-impact.png': () => laserImpactSheet(16),
  'vfx/recruit.png': () => recruitSheet(48),
  'ui/command-ring.png': () => commandRing(44),
  'ui/wreck-marker.png': () => wreckMarker(48),
  'vfx/dash.png': () => dashSheet(56, 28),
  'ui/arrow-enemy.png': () => edgeArrow('#ff6b5a', '#2a0b0b'),
  'ui/arrow-wreck.png': () => edgeArrow('#b8bcc6', '#16171b'),
  'ui/arrow-loot.png': () => edgeArrow('#ffe08a', '#2a1d05'),
  'ui/loot-common.png': () => lootCrate('#e8ecf4'),
  'ui/loot-uncommon.png': () => lootCrate('#6fe07a'),
  'ui/loot-superior.png': () => lootCrate('#4aa8ff'),
  'ui/loot-rare.png': () => lootCrate('#c890ff'),
  'ui/loot-epic.png': () => lootCrate('#ffd34a'),
  'ui/loot-legendary.png': () => lootCrate('#e0484a'),
  'ui/loot-mythic.png': lootCrateHolo,
  'ui/loot-merge-module.png': () => mergeModuleLoot(),
  'ui/loot-merge-module-2.png': () => mergeModuleLoot('#6fe07a'),
  'ui/loot-merge-module-3.png': () => mergeModuleLoot('#4aa8ff'),
  'ui/loot-merge-module-4.png': () => mergeModuleLoot('#c890ff'),
  'vfx/shimmer.png': shimmerSheet,
  'ui/cursor.png': cursorCross,
  'ui/hijack-heart.png': hijackHeart,
  'ui/crt-mask.png': crtMask,
  ...Object.fromEntries(
    Object.entries({ player: '#5fc4ff', enemy: '#ff6a4a', 'enemy-energy': '#b878ff', 'enemy-explosive': '#62d66a' }).flatMap(([side, color]) =>
      [1, 2, 3, 4, 5, 6, 7, 8].map((t) => [`ui/hud-${side}-t${t}.png`, () => hudSymbol(t, color)]),
    ),
  ),
  'ui/hud-wreck.png': hudWreck,
  'projectiles/hud-shot.png': hudShot,
  ...Object.fromEntries(Object.entries(ITEM_ICONS).map(([name, draw]) => [`ui/item-${name}.png`, () => icon16(draw)])),
  'vfx/laser.png': () => laserSegment(1),
  'vfx/particle-move.png': () => particleDot('#ff9a3a'),
  'vfx/particle-boost.png': () => particleDot('#c070ff'),
  'vfx/laser-warning.png': () => laserWarning(1),
  'ui/elite-marker.png': () => eliteMarker(56),
  'ui/arrow-elite.png': eliteArrow,
  'ui/arrow-leviathan.png': leviathanArrow,
  'rescues/portrait-default.png': rescuePortrait,
  'ui/rescue-marker.png': () => eliteMarker(56, '#3fd07a', '#d4ffe0', '#062012'),
  'ui/arrow-rescue.png': rescueArrow,
  'ships/rescue-freighter.png': rescueFreighter,
  'ships/pdc-cannon.png': pdcCannon,
  ...Object.fromEntries([1, 2, 3, 4].map((n) => [`parts/gun-turret-${n}.png`, () => gunTurret(n)])),
  'projectiles/pdc-shot.png': pdcShot,
  'vfx/time-dilation.png': () => timeDilationSheet(96),
  'vfx/warp-out.png': () => warpOutSheet(64),
  'vfx/warp-in.png': () => warpInSheet(64),
  'ui/dot-loot-common.png': () => lootDot('#e8ecf4'),
  'ui/dot-loot-uncommon.png': () => lootDot('#6fe07a'),
  'ui/dot-loot-superior.png': () => lootDot('#4aa8ff'),
  'ui/dot-loot-rare.png': () => lootDot('#c890ff'),
  'ui/dot-loot-epic.png': () => lootDot('#ffd34a'),
  'ui/dot-loot-legendary.png': () => lootDot('#e0484a'),
  'ui/dot-loot-mythic.png': lootDotHolo,
  'ui/dot-loot-merge-module.png': () => lootDot('#f4f8ff'),
  'projectiles/missile.png': () => missile(1),
  'parts/flame-missile.png': () => missileFlame(1),
  'vfx/particle-trail.png': () => trailDot(),
  'vfx/missile-hit.png': () => missileHitSheet(20),
  'projectiles/mine.png': () => mine(1),
  'vfx/mine-blast.png': () => mineBlast(112),
  'vfx/shield.png': () => shieldSheet(40),
  'vfx/repulse.png': () => repulseRing(304),
  'vfx/freeze.png': () => freezeCone(220),
  'vfx/frozen.png': () => frozenShell(40),
  'projectiles/gatling.png': gatlingBolt,
  'vfx/crescent.png': () => crescentBlade(40),
  'vfx/arc.png': arcSegment,
  'vfx/arc-hit.png': () => arcSparkSheet(16),
  'vfx/ion-ball.png': ionBall,
  'vfx/ion-pop.png': () => ionPopSheet(72),
  'vfx/plasma-lance.png': lanceSegment,
  'vfx/plasma-hit.png': () => plasmaHitSheet(12),
  'vfx/split-beam.png': splitBeamSegment,
  'vfx/split-burst.png': () => splitBurstSheet(16),
  'vfx/pod.png': podSheet,
  'projectiles/pod-shot.png': podShot,
  'vfx/gravity-well.png': () => gravityWellSheet(256),
  'vfx/scramble-wave.png': scrambleWaveSheet,
  'vfx/scrambled.png': scrambledSheet,
  'vfx/wreck-blast.png': () => explosionSheet(184),
  'vfx/wreck-radius.png': () => ringSheet(128),
  'vfx/tractor-beam.png': tractorSegment,
  'vfx/force-wall.png': forceWallSegment,
  'vfx/force-wall-hit.png': () => wallHitSheet(16),
  'vfx/cloak.png': () => cloakSheet(48),
  'vfx/hijack-pulse.png': () => hijackPulseRing(256),
  ...Object.fromEntries(Object.entries(SKILL_ICONS).map(([name, draw]) => [`ui/${name.startsWith('card') ? name : 'skill-' + name}.png`, () => icon16(draw)])),
  'backgrounds/stars-far.png': starsFar,
  'backgrounds/stars-near.png': starsNear,
};

// Tiers 5-8: ship, wreck and tier effects, still growing 1.5x per tier. Missiles and their
// flames are left out: their layouts (art.json, made in ShipArt) stop at tier 4, so the game
// draws the tier-4 missile scaled up instead, keeping its flame and trail.
// Images bigger than MAX_TIER_PIXELS aren't made either (they'd be slow to load and take a lot
// of memory); the game draws the biggest smaller tier's image scaled up instead.
const MAX_TIER_PIXELS = 2048 * 2048;
const BIG_TIER_FILES = new Set();
for (const tier of [5, 6, 7, 8]) {
  const k = 1.5 ** (tier - 1);
  const even = (n) => Math.round(n / 2) * 2;
  const add = (name, draw) => {
    FILES[name] = draw;
    BIG_TIER_FILES.add(name);
  };
  FILES[`ships/fighter-t${tier}.png`] = () => tierFighter(tier);
  FILES[`ships/fighter-t${tier}-wreck.png`] = () => tierWreck(tier);
  add(`projectiles/bullet-t${tier}.png`, () => bullet(tier));
  add(`vfx/explosion-t${tier}.png`, () => explosionSheet(even(32 * k)));
  add(`vfx/flagship-explosion-t${tier}.png`, () => flagshipExplosionSheet(even(96 * k)));
  add(`vfx/warp-out-t${tier}.png`, () => warpOutSheet(even(64 * k)));
  add(`vfx/warp-in-t${tier}.png`, () => warpInSheet(even(64 * k)));
  add(`vfx/hit-t${tier}.png`, () => hitSheet(even(16 * k)));
  add(`vfx/recruit-t${tier}.png`, () => recruitSheet(even(48 * k)));
  add(`vfx/merge-t${tier}.png`, () => mergeSheet(TIER_CANVAS[tier]));
  add(`ui/command-ring-t${tier}.png`, () => commandRing(even(44 * k)));
  add(`ui/wreck-marker-t${tier}.png`, () => wreckMarker(even(48 * k)));
  add(`vfx/dash-t${tier}.png`, () => dashSheet(even(56 * k), even(28 * k)));
  add(`vfx/laser-t${tier}.png`, () => laserSegment(tier));
  add(`vfx/laser-warning-t${tier}.png`, () => laserWarning(tier));
  add(`ui/elite-marker-t${tier}.png`, () => eliteMarker(even(56 * k)));
  add(`vfx/missile-hit-t${tier}.png`, () => missileHitSheet(even(20 * k)));
  add(`projectiles/mine-t${tier}.png`, () => mine(tier));
  add(`vfx/mine-blast-t${tier}.png`, () => mineBlast(even(112 * k)));
  add(`vfx/shield-t${tier}.png`, () => shieldSheet(even(40 * k)));
  add(`vfx/repulse-t${tier}.png`, () => repulseRing(even(304 * k)));
  add(`vfx/freeze-t${tier}.png`, () => freezeCone(Math.round(220 * k)));
  add(`vfx/frozen-t${tier}.png`, () => frozenShell(even(40 * k)));
}

// Bigger tiers: everything grows 1.5× per tier.
for (const tier of [2, 3, 4]) {
  const k = 1.5 ** (tier - 1);
  const even = (n) => Math.round(n / 2) * 2;
  FILES[`ships/fighter-t${tier}.png`] = () => tierFighter(tier);
  FILES[`ships/fighter-t${tier}-move.png`] = () => tierFighter(tier, 'move');
  FILES[`ships/fighter-t${tier}-boost.png`] = () => tierFighter(tier, 'boost');
  FILES[`ships/fighter-t${tier}-wreck.png`] = () => tierWreck(tier);
  FILES[`projectiles/bullet-t${tier}.png`] = () => bullet(tier);
  FILES[`vfx/explosion-t${tier}.png`] = () => explosionSheet(even(32 * k));
  FILES[`vfx/flagship-explosion-t${tier}.png`] = () => flagshipExplosionSheet(even(96 * k));
  FILES[`vfx/warp-out-t${tier}.png`] = () => warpOutSheet(even(64 * k));
  FILES[`vfx/warp-in-t${tier}.png`] = () => warpInSheet(even(64 * k));
  FILES[`vfx/hit-t${tier}.png`] = () => hitSheet(even(16 * k));
  FILES[`vfx/laser-impact-t${tier}.png`] = () => laserImpactSheet(even(16 * k));
  FILES[`vfx/recruit-t${tier}.png`] = () => recruitSheet(even(48 * k));
  // The merge flash is sized for the ship it creates.
  FILES[tier === 2 ? 'vfx/merge.png' : `vfx/merge-t${tier}.png`] = () => mergeSheet(TIER_CANVAS[tier]);
  FILES[`ui/command-ring-t${tier}.png`] = () => commandRing(even(44 * k));
  FILES[`ui/wreck-marker-t${tier}.png`] = () => wreckMarker(even(48 * k));
  FILES[`vfx/dash-t${tier}.png`] = () => dashSheet(even(56 * k), even(28 * k));
  FILES[`vfx/laser-t${tier}.png`] = () => laserSegment(tier);
  FILES[`vfx/laser-warning-t${tier}.png`] = () => laserWarning(tier);
  FILES[`ui/elite-marker-t${tier}.png`] = () => eliteMarker(even(56 * k));
  FILES[`projectiles/missile-t${tier}.png`] = () => missile(tier);
  FILES[`parts/flame-missile-t${tier}.png`] = () => missileFlame(tier);
  FILES[`vfx/missile-hit-t${tier}.png`] = () => missileHitSheet(even(20 * k));
  FILES[`projectiles/mine-t${tier}.png`] = () => mine(tier);
  FILES[`vfx/mine-blast-t${tier}.png`] = () => mineBlast(even(112 * k));
  FILES[`vfx/shield-t${tier}.png`] = () => shieldSheet(even(40 * k));
  FILES[`vfx/repulse-t${tier}.png`] = () => repulseRing(even(304 * k));
  FILES[`vfx/freeze-t${tier}.png`] = () => freezeCone(Math.round(220 * k));
  FILES[`vfx/frozen-t${tier}.png`] = () => frozenShell(even(40 * k));
}

for (const [name, draw] of Object.entries(FILES)) {
  const path = join(OUT_DIR, name);
  if (existsSync(path) && !FORCE) {
    console.log(`skip   ${name} (already exists)`);
    continue;
  }
  const img = draw();
  if (BIG_TIER_FILES.has(name) && img.w * img.h > MAX_TIER_PIXELS) {
    console.log(`big    ${name} (${img.w}x${img.h}, too big: the game scales a smaller tier's image instead)`);
    continue;
  }
  mkdirSync(dirname(path), { recursive: true });
  const bytes = encodePng(img);
  writeFileSync(path, bytes);
  if (RECORD) recordPlaceholder(name, bytes);
  console.log(`write  ${name}`);
}
