// Effect particles: an effect (a manifest sprite such as "boss.leviathan.charge-ball" or
// "vfx.explosion") can give off particles of its own, set per effect in ShipArt → Effects (purple
// panel, Particles) and saved in its manifest entry (`particles`, a list of emitters, like its glow).
// An effect without the field uses DEFAULT_EFFECT_PARTICLES (an empty list = none).
//
// Each emitter is either a "burst" (particles fly out from a point in a cone) or "inward" (born
// anywhere in a circle, rushing to its middle, arriving as they fade: a charge gathering in).
// "Bind to parent": its particles live in the effect's own frame, so they follow its every move,
// turn and size change (a charge ball's sparks stay on the ball while the Leviathan swims about);
// unbound ones are left behind where they were born, like thruster particles.

import type { Assets } from '../engine/assets';

export type EmitterShape = 'burst' | 'inward';
export const EMITTER_SHAPES: EmitterShape[] = ['burst', 'inward'];
export const EMITTER_SHAPE_LABELS: Record<EmitterShape, string> = { burst: 'Burst (out from a point)', inward: 'Inward (gather to the middle)' };

/** One particle emitter of an effect. Distances in game pixels of the effect's image (× the effect's scale). */
export interface EffectEmitter {
  /** The particle's look: a manifest sprite ("vfx.particle.charge"). */
  sprite: string;
  shape: EmitterShape;
  /** Particles per second. */
  perSecond: number;
  /** Seconds each particle lasts (inward: the time it takes to reach the middle). */
  life: number;
  /** Burst: starting speed (game pixels per second). */
  speed: number;
  /** Burst: which way they fly, in degrees (0 = right in the image as drawn, 90 = down). */
  direction: number;
  /** Burst: width of the cone they fly out in, in degrees (360 = every direction). */
  angle: number;
  /** How quickly they slow down (0 = never). */
  drag: number;
  /** Born anywhere within this distance of the emitter's point (inward: the circle they gather from). */
  radius: number;
  /** The emitter's point: offset from the effect's anchor, in its image's pixels (x right, y down as drawn). */
  x: number;
  y: number;
  /** Bind to parent: the particles follow the effect's movement, turning and scale while they live. */
  bind: boolean;
  /** Drawn over the ships (true) or under them. */
  front: boolean;
  /** Switched off for now (kept in the list). */
  hidden?: boolean;
}

export const defaultEmitter = (sprite = 'vfx.particle.charge'): EffectEmitter => ({
  sprite,
  shape: 'burst',
  perSecond: 30,
  life: 0.5,
  speed: 60,
  direction: 0,
  angle: 360,
  drag: 1,
  radius: 0,
  x: 0,
  y: 0,
  bind: false,
  front: true,
});

/** Effects' particles until set in ShipArt (the charge ball's sparks used to be CONFIG.leviathan.beam settings). */
export const DEFAULT_EFFECT_PARTICLES: Record<string, EffectEmitter[]> = {
  'boss.leviathan.charge-ball': [{ ...defaultEmitter('vfx.particle.charge'), shape: 'inward', perSecond: 70, life: 0.35, radius: 60, drag: 0, bind: true, front: true }],
};

/** An effect's emitters (its manifest entry's, else the defaults for it or its tier-1 version). */
export function emittersOf(assets: Assets, sprite: string): EffectEmitter[] {
  const own = assets.entryOf(sprite)?.particles;
  if (own) return own;
  return DEFAULT_EFFECT_PARTICLES[sprite] ?? DEFAULT_EFFECT_PARTICLES[sprite.replace(/\.t\d+$/, '')] ?? [];
}

/** Where an effect is now (its particles' parent): updated by whoever draws it, every frame. */
export interface ParticleParent {
  x: number;
  y: number;
  /** Radians, as the effect is drawn. */
  angle: number;
  scale: number;
}

/** A parent kept per thing (an Effect, a Leviathan's attack...), so bound particles keep following the same one. */
const parents = new WeakMap<object, ParticleParent>();
export function parentOf(thing: object, x: number, y: number, angle: number, scale: number): ParticleParent {
  let p = parents.get(thing);
  if (!p) parents.set(thing, (p = { x, y, angle, scale }));
  p.x = x;
  p.y = y;
  p.angle = angle;
  p.scale = scale;
  return p;
}

/** Where a point of the parent's frame (image pixels) is in the world now. */
export function parentToWorld(p: ParticleParent, lx: number, ly: number) {
  const c = Math.cos(p.angle) * p.scale;
  const s = Math.sin(p.angle) * p.scale;
  return { x: p.x + lx * c - ly * s, y: p.y + lx * s + ly * c };
}
