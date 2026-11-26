// Particles: small visual-only dots (e.g. from thrusters, or a missile's
// trail). They don't affect the game, so they live with the drawing code, not
// in world.ts. Each kind's look is a sprite in the manifest (a short flipbook,
// e.g. a dot shrinking away); amounts and speeds are set per emitter in
// ShipArt (art.json). CONFIG.particles.max caps how many exist at once.

import type { PixelRenderer } from '../engine/renderer';
import type { Assets } from '../engine/assets';
import { randRange } from '../engine/math';
import { CONFIG } from './config';
import { mountWorldAngle, particleSettings, shipPointToWorld, type ArtLayout, type ArtLayoutsFile, type ParticleSettings } from './artLayout';
import { emittersOf, parentToWorld, type EffectEmitter, type ParticleParent } from './effectParticles';

interface Particle {
  sprite: string;
  /** Where it is and how fast it goes: in the world, or (bound to a parent) in the parent's own frame, in its image's pixels. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  drag: number;
  /** Bound to a parent (an effect): it follows the parent's movement, turning and scale. */
  parent?: ParticleParent;
  /** Unbound particles from an effect: drawn this size (the effect's scale when born) and turned this way. */
  size?: number;
  turn?: number;
}

/** Whole particles for rate × dt, plus a chance for the fraction (low rates still come out right over time). */
const countFor = (perSecond: number, dt: number) => {
  const n = perSecond * dt;
  return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
};

export class Particles {
  private list: Particle[] = [];

  /**
   * Spawn about kind.perSecond × dt particles at (x, y), flying toward `angle` (radians), spread over the kind's cone.
   * The emitter moved at (vx, vy) during this step: the particles are born at evenly spaced moments within the
   * step, each where the emitter was then and already aged a little. A fast emitter (a missile) leaves an evenly
   * spaced trail, and a higher spawn rate packs it tighter.
   */
  emit(kind: ParticleSettings, x: number, y: number, angle: number, dt: number, vx = 0, vy = 0) {
    const n = kind.perSecond * dt;
    // Whole particles, plus a chance for the fraction, so low rates still produce the right amount over time.
    const count = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      if (this.list.length >= CONFIG.particles.max) return;
      // Anywhere in a cone kind.angle degrees wide, centred on `angle` (360 = any direction).
      const a = angle + ((randRange(-0.5, 0.5) * Math.min(360, kind.angle)) / 180) * Math.PI;
      const speed = kind.speed * randRange(0.7, 1.3);
      // Evenly spaced through the step (the first one born latest, nearest the emitter).
      const back = ((i + 0.5) / count) * dt;
      const pvx = Math.cos(a) * speed;
      const pvy = Math.sin(a) * speed;
      this.list.push({
        sprite: kind.sprite,
        x: x - vx * back + pvx * back,
        y: y - vy * back + pvy * back,
        vx: pvx,
        vy: pvy,
        age: back,
        life: kind.life * randRange(0.8, 1.2),
        drag: kind.drag,
      });
    }
  }

  /**
   * An effect's particles (its emitters, effectParticles.ts) for this step, from `parent` (where the
   * effect is now). Bound emitters' particles stay in the parent's frame and follow it; the others are
   * set loose in the world. `back` (if given) takes the emitters drawn under the ships.
   */
  emitEffect(assets: Assets, sprite: string, parent: ParticleParent, dt: number, back: Particles | null = null) {
    for (const em of emittersOf(assets, sprite)) if (!em.hidden) (em.front || !back ? this : back).emitFrom(em, parent, dt);
  }

  /** One emitter's particles for this step (see emitEffect). */
  emitFrom(em: EffectEmitter, parent: ParticleParent, dt: number) {
    const count = countFor(em.perSecond, dt);
    for (let i = 0; i < count && this.list.length < CONFIG.particles.max; i++) {
      // Born anywhere within its radius of the emitter's point (evenly over the circle's area).
      const a = Math.random() * Math.PI * 2;
      const d = em.radius * Math.sqrt(Math.random());
      const lx = em.x + Math.cos(a) * d;
      const ly = em.y + Math.sin(a) * d;
      const life = Math.max(0.02, em.life * randRange(0.8, 1.2));
      let lvx: number;
      let lvy: number;
      if (em.shape === 'inward') {
        // Straight in to the emitter's point, arriving as it fades.
        lvx = (em.x - lx) / life;
        lvy = (em.y - ly) / life;
      } else {
        const dir = ((em.direction + randRange(-0.5, 0.5) * Math.min(360, em.angle)) * Math.PI) / 180;
        const speed = em.speed * randRange(0.7, 1.3);
        lvx = Math.cos(dir) * speed;
        lvy = Math.sin(dir) * speed;
      }
      if (em.bind) {
        this.list.push({ sprite: em.sprite, x: lx, y: ly, vx: lvx, vy: lvy, age: 0, life, drag: em.drag, parent });
      } else {
        // Loose in the world: where the parent puts it now, moving the way the parent faces now.
        const at = parentToWorld(parent, lx, ly);
        const c = Math.cos(parent.angle) * parent.scale;
        const s = Math.sin(parent.angle) * parent.scale;
        this.list.push({ sprite: em.sprite, x: at.x, y: at.y, vx: lvx * c - lvy * s, vy: lvx * s + lvy * c, age: 0, life, drag: em.drag, size: parent.scale, turn: parent.angle });
      }
    }
  }

  /**
   * Particles from a ship's or object's mounts: every mount that gives off
   * particles in this state does so from its VFX point, out the back of the mount.
   * (vx, vy) is how fast the ship or object is moving (spreads the particles along its path).
   */
  /** `scale`: the art is drawn this much bigger (see tierArt), so the mounts sit further out. */
  emitMounts(
    data: ArtLayoutsFile,
    layout: ArtLayout | undefined,
    state: string,
    x: number,
    y: number,
    angle: number,
    dt: number,
    vx = 0,
    vy = 0,
    scale = 1,
    /** Where a point of the art sits now (a banking ship's tilted hull: render.ts shipVolume); missing = where it's drawn flat. */
    spot?: (x: number, y: number) => { x: number; y: number },
  ) {
    if (!layout) return;
    for (const m of layout.mounts) {
      if (!m.emit?.[state]) continue;
      const at = spot ? spot(m.x + m.vfxX, m.y + m.vfxY) : { x: m.x + m.vfxX, y: m.y + m.vfxY };
      const p = shipPointToWorld(at.x * scale, at.y * scale, x, y, angle);
      this.emit(particleSettings(data, m, state), p.x, p.y, mountWorldAngle(m, angle) + Math.PI, dt, vx, vy);
    }
  }

  update(dt: number) {
    for (const p of this.list) {
      p.age += dt;
      // Drag slows particles down smoothly (the same at any frame rate).
      if (p.drag > 0) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }

  /** Each particle plays its flipbook stretched over its life (so it ends on the last frame). */
  draw(r: PixelRenderer, assets: Assets) {
    for (const p of this.list) {
      const sprite = assets.get(p.sprite);
      const frames = sprite.frames.length;
      const frame = Math.min(frames - 1, Math.floor((p.age / p.life) * frames));
      const t = sprite.fps > 0 ? (frame + 0.5) / sprite.fps : 0;
      if (p.parent) {
        // Bound: where the parent is now, turned and sized with it.
        const at = parentToWorld(p.parent, p.x, p.y);
        r.seeded(p).drawSprite(sprite, at.x, at.y, p.parent.angle, t, 1, false, p.parent.scale);
      } else r.seeded(p).drawSprite(sprite, p.x, p.y, p.turn ?? 0, t, 1, false, p.size ?? 1);
    }
  }

  clear() {
    this.list = [];
  }
}
