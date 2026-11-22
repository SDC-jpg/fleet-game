// Smooth glow behind effects (a sprite's "glow" in manifest.json, set in ShipArt's Effects section).
//
// The game draws into a small pixel buffer that is enlarged onto the screen, so a soft glow
// can't live there (it would come out in blocks). Instead, each glowing sprite drawn this frame
// is also remembered, and at the end of the frame its glow is drawn on a canvas of its own laid
// over the game canvas: at a lower resolution than the screen (it's soft anyway; the browser
// stretches it smoothly) and blended with the picture beneath by CSS `mix-blend-mode`, one canvas
// per blend mode.
//
// A glow follows the image's outline (like Photoshop's Outer Glow): its silhouette is grown by
// `spread` game pixels, blurred by `softness`, coloured, and cut away where the image itself is,
// so it sits behind the image. Each frame's glow is made once per size and reused (glowImage).
//
// With the CRT screen effect on, the canvases stay hidden and the CRT shader blends them into the
// picture itself (crt.ts), so the glows curve, stripe and scanline with everything else.

import type { Frame } from './assets';

export type GlowMode = 'color-dodge' | 'linear-dodge';
export const GLOW_MODES: GlowMode[] = ['color-dodge', 'linear-dodge'];
export const GLOW_MODE_LABELS: Record<GlowMode, string> = { 'color-dodge': 'Color Dodge', 'linear-dodge': 'Linear Dodge' };

/** A sprite's glow (manifest "glow"). Sizes are in game pixels, so the glow grows with the zoom like the art. */
export interface Glow {
  /** "#rrggbb". */
  color: string;
  mode: GlowMode;
  /** 0–1. */
  opacity: number;
  /** How far the glow stays solid around the image before it starts to fade (game pixels). */
  spread: number;
  /** How far it fades out beyond that (game pixels; the blur). */
  softness: number;
  /** Switched off, settings kept. */
  hidden?: boolean;
}

/** What "+ Glow" starts with: a blue glow like the user's beam mockup. */
export const DEFAULT_GLOW: Glow = { color: '#3a7bff', mode: 'linear-dodge', opacity: 0.8, spread: 2, softness: 10 };

/** The glow canvas is this many screen pixels per glow pixel on a 1080-tall screen (more on bigger screens). */
const GLOW_PIXELS_PER_1080 = 2;

type Op = { frame: Frame; m: DOMMatrix; ax: number; ay: number; alpha: number };
type Group = { glow: Glow; ops: Op[] };

const canFilter = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
const cssMode = (mode: GlowMode) =>
  mode === 'color-dodge' ? 'color-dodge' : typeof CSS !== 'undefined' && CSS.supports('mix-blend-mode', 'plus-lighter') ? 'plus-lighter' : 'screen';

export class GlowLayers {
  private layers = new Map<GlowMode, { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; used: boolean }>();
  private groups = new Map<string, Group>();
  /** Scratch canvases: the silhouettes, the grown and coloured glow, and a small one for the blur fallback. */
  private shape = document.createElement('canvas');
  private grown = document.createElement('canvas');
  private small = document.createElement('canvas');
  /** Off = remember nothing and hide the canvases. */
  enabled = true;
  /** Screen pixels per glow-canvas pixel, as of the last `render`. */
  down = 1;

  private screen: HTMLCanvasElement;

  constructor(screen: HTMLCanvasElement) {
    this.screen = screen;
    // Laid over the game canvas, in the order of GLOW_MODES (the CRT canvas, added later, goes between).
    let after: Element = screen;
    for (const mode of GLOW_MODES) {
      const canvas = document.createElement('canvas');
      canvas.className = 'glow-canvas';
      canvas.style.display = 'none';
      canvas.style.mixBlendMode = cssMode(mode);
      after.after(canvas);
      after = canvas;
      this.layers.set(mode, { canvas, ctx: canvas.getContext('2d')!, used: false });
    }
  }

  /** Forget last frame's glowing sprites. */
  begin() {
    this.groups.clear();
  }

  /**
   * Remember a glowing frame drawn this frame: `m` maps the frame's pixels (anchored at ax, ay)
   * to the renderer's buffer, as the buffer's drawing transform was when it was drawn.
   */
  add(glow: Glow, frame: Frame, m: DOMMatrix, ax: number, ay: number, alpha: number) {
    if (!this.enabled || glow.hidden || glow.opacity <= 0 || alpha <= 0) return;
    const key = `${glow.mode}|${glow.color}|${glow.opacity}|${glow.spread}|${glow.softness}`;
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, (g = { glow, ops: [] }));
    g.ops.push({ frame, m, ax, ay, alpha });
  }

  /**
   * Draw this frame's glows. `bufferScale`: screen pixels per buffer pixel; `screenScale`: screen
   * pixels per game pixel. `show` false = draw them but keep the canvases hidden (the CRT effect
   * blends them in instead, from `canvasFor`).
   */
  render(bufferScale: number, screenScale: number, show = true) {
    const sw = this.screen.width;
    const sh = this.screen.height;
    const down = (this.down = Math.max(1, (sh / 1080) * GLOW_PIXELS_PER_1080));
    const w = Math.ceil(sw / down);
    const h = Math.ceil(sh / down);
    const toGlow = bufferScale / down; // glow pixels per buffer pixel
    const perGamePixel = screenScale / down; // glow pixels per game pixel
    for (const layer of this.layers.values()) {
      if (layer.used) layer.ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
      layer.used = false;
    }
    if (this.enabled)
      for (const g of this.groups.values()) {
        const layer = this.layers.get(g.glow.mode) ?? this.layers.get('linear-dodge')!;
        if (layer.canvas.width !== w || layer.canvas.height !== h) {
          layer.canvas.width = w;
          layer.canvas.height = h;
        }
        if (this.drawGroup(layer.ctx, g, toGlow, perGamePixel)) layer.used = true;
      }
    for (const layer of this.layers.values()) {
      layer.canvas.style.display = layer.used && show ? 'block' : 'none';
      layer.canvas.style.width = this.screen.style.width;
      layer.canvas.style.height = this.screen.style.height;
    }
  }

  /** This frame's glow canvas for a blend mode (covering the screen from its top left, `down` screen pixels per pixel), or null if nothing glows in that mode. */
  canvasFor(mode: GlowMode): HTMLCanvasElement | null {
    const layer = this.layers.get(mode)!;
    return layer.used ? layer.canvas : null;
  }

  /** Hide everything (e.g. while nothing is drawn). */
  hide() {
    for (const layer of this.layers.values()) layer.canvas.style.display = 'none';
  }

  /**
   * Each glowing frame's glow, made once per size (glow pixels per frame pixel, in steps of 1/8)
   * and glow look, then drawn wherever and however turned it is: no blur every frame (the user's
   * phone performance pass, 2026-11-22). Kept per frame; frames that go away take theirs along.
   */
  private cache = new WeakMap<Frame, Map<string, { canvas: HTMLCanvasElement; pad: number; s: number }>>();

  private glowImage(frame: Frame, glow: Glow, s: number, perGamePixel: number) {
    const key = `${glow.color}|${glow.spread}|${glow.softness}|${s}|${perGamePixel.toFixed(2)}`;
    let byKey = this.cache.get(frame);
    if (!byKey) this.cache.set(frame, (byKey = new Map()));
    const hit = byKey.get(key);
    if (hit) return hit;
    const spread = Math.max(0, glow.spread) * perGamePixel;
    const soft = Math.max(0, glow.softness) * perGamePixel;
    const pad = Math.ceil(spread + soft * 2 + 2);
    const bw = Math.ceil(frame.w * s) + pad * 2;
    const bh = Math.ceil(frame.h * s) + pad * 2;
    // 1. The silhouette (smoothed: this is the soft layer).
    const shape = fit(this.shape, bw, bh);
    shape.setTransform(1, 0, 0, 1, 0, 0);
    shape.clearRect(0, 0, bw, bh);
    shape.imageSmoothingEnabled = true;
    shape.drawImage(frame.image, frame.sx, frame.sy, frame.w, frame.h, pad, pad, frame.w * s, frame.h * s);
    // 2. Grown by `spread` (copies shifted around rings), then coloured.
    const grown = fit(this.grown, bw, bh);
    grown.globalCompositeOperation = 'source-over';
    grown.clearRect(0, 0, bw, bh);
    grown.drawImage(this.shape, 0, 0, bw, bh, 0, 0, bw, bh);
    if (spread >= 0.5) {
      const rings = Math.min(4, Math.ceil(spread / 2));
      for (let r = 1; r <= rings; r++) {
        const radius = (spread * r) / rings;
        const n = Math.min(32, Math.max(8, Math.ceil((2 * Math.PI * radius) / 2)));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          grown.drawImage(this.shape, 0, 0, bw, bh, Math.cos(a) * radius, Math.sin(a) * radius, bw, bh);
        }
      }
    }
    grown.globalCompositeOperation = 'source-in';
    grown.fillStyle = glow.color;
    grown.fillRect(0, 0, bw, bh);
    grown.globalCompositeOperation = 'source-over';
    // 3. Blurred by `softness` into its own canvas.
    const canvas = document.createElement('canvas');
    canvas.width = bw;
    canvas.height = bh;
    const out = canvas.getContext('2d')!;
    if (soft >= 0.5 && canFilter) {
      out.filter = `blur(${soft / 2}px)`;
      out.drawImage(this.grown, 0, 0, bw, bh, 0, 0, bw, bh);
      out.filter = 'none';
    } else if (soft >= 0.5) {
      // No canvas blur in this browser: shrink and stretch back (smoothly), which blurs too.
      const k = Math.max(1, soft / 2);
      const sw = Math.max(1, Math.round(bw / k));
      const sh = Math.max(1, Math.round(bh / k));
      const small = fit(this.small, sw, sh);
      small.clearRect(0, 0, sw, sh);
      small.imageSmoothingEnabled = true;
      small.drawImage(this.grown, 0, 0, bw, bh, 0, 0, sw, sh);
      out.imageSmoothingEnabled = true;
      out.drawImage(this.small, 0, 0, sw, sh, 0, 0, bw, bh);
    } else out.drawImage(this.grown, 0, 0, bw, bh, 0, 0, bw, bh);
    // 4. Cut away where the image itself is, so the glow sits behind it.
    out.globalCompositeOperation = 'destination-out';
    out.drawImage(this.shape, 0, 0, bw, bh, 0, 0, bw, bh);
    out.globalCompositeOperation = 'source-over';
    const made = { canvas, pad, s };
    if (byKey.size >= 24) byKey.delete(byKey.keys().next().value!);
    byKey.set(key, made);
    return made;
  }

  private drawGroup(out: CanvasRenderingContext2D, g: Group, toGlow: number, perGamePixel: number) {
    let drew = false;
    for (const op of g.ops) {
      // Frame pixels → glow pixels, then its size in steps of 1/8 (so a few cached sizes serve a growing effect).
      const m = new DOMMatrix().scale(toGlow, toGlow).multiply(op.m).translate(-op.ax, -op.ay);
      const s = Math.max(0.125, Math.round(Math.hypot(m.a, m.b) * 8) / 8);
      const img = this.glowImage(op.frame, g.glow, s, perGamePixel);
      const t = m.scale(1 / s, 1 / s).translate(-img.pad, -img.pad);
      out.setTransform(t.a, t.b, t.c, t.d, t.e, t.f);
      out.globalAlpha = Math.min(1, g.glow.opacity) * op.alpha;
      out.drawImage(img.canvas, 0, 0);
      drew = true;
    }
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalAlpha = 1;
    return drew;
  }
}

/** Make a scratch canvas at least w × h and return its context. */
function fit(c: HTMLCanvasElement, w: number, h: number) {
  if (c.width < w || c.height < h) {
    c.width = Math.max(c.width, w);
    c.height = Math.max(c.height, h);
  }
  return c.getContext('2d')!;
}
