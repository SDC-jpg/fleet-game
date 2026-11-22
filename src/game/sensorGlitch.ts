// Sensor glitch (CONFIG.leviathan.sensorGlitch, the user's experiment, 2026-11-22): while a
// Leviathan is alive, your sensors are unreliable. False readings appear (a Leviathan edge
// arrow and radar dot where there's none, drifting like the real one), the real reading drops out
// now and then (its arrow or its radar dot, never both at once), and indicators glitch: for a
// tenth of a second, rows of pixels jump sideways with colour fringes (render.ts draws arrows that
// way, Game.ts the radar). Only looks: nothing here changes how the game plays.

import { CONFIG } from './config';
import { controlledShip, type GameState } from './world';

/** A false Leviathan reading: where, which way it drifts, its age and life, and its glitch. */
export interface Decoy {
  x: number;
  y: number;
  angle: number;
  age: number;
  life: number;
  /** Seconds of glitch left (0 = none) and the glitch's own random number (its rows). */
  glitch: number;
  glitchSeed: number;
}

export interface SensorGlitch {
  decoys: Decoy[];
  nextDecoy: number;
  /** Seconds the real arrow / the real radar dot stay hidden (0 = shown). */
  hideArrow: number;
  hideRadar: number;
  nextDropout: number;
  /** Glitches on the real arrow and the whole radar (seconds left, and their random numbers). */
  arrowGlitch: number;
  arrowSeed: number;
  radarGlitch: number;
  radarSeed: number;
}

const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
const seed = () => (Math.random() * 0x100000000) >>> 0;

/** Keep the sensor glitch going while a Leviathan is alive (state.sensor; null = none). */
export function updateSensorGlitch(state: GameState, dt: number) {
  const G = CONFIG.leviathan.sensorGlitch;
  const boss = state.ships.find((s) => s.leviathan && !s.dead && !s.leviathan.dying);
  const me = controlledShip(state);
  if (!G.enabled || !boss || !me) {
    state.sensor = null;
    return;
  }
  const g = (state.sensor ??= {
    decoys: [],
    nextDecoy: between(G.decoyEvery),
    hideArrow: 0,
    hideRadar: 0,
    nextDropout: between(G.dropoutEvery),
    arrowGlitch: 0,
    arrowSeed: 0,
    radarGlitch: 0,
    radarSeed: 0,
  });
  // False readings: they appear around you and drift like a swimming Leviathan, turning a little.
  g.nextDecoy -= dt;
  if (g.nextDecoy <= 0) {
    g.nextDecoy = between(G.decoyEvery);
    const screen = Math.max(state.view.w, state.view.h, 800);
    const a = Math.random() * Math.PI * 2;
    const d = between(G.decoyScreens) * screen;
    g.decoys.push({ x: me.x + Math.cos(a) * d, y: me.y + Math.sin(a) * d, angle: Math.random() * Math.PI * 2, age: 0, life: between(G.decoyLife), glitch: 0, glitchSeed: 0 });
  }
  const speed = CONFIG.leviathan.speed;
  for (const d of g.decoys) {
    d.age += dt;
    d.angle += (Math.random() - 0.5) * 2 * dt;
    d.x += Math.cos(d.angle) * speed * dt;
    d.y += Math.sin(d.angle) * speed * dt;
  }
  g.decoys = g.decoys.filter((d) => d.age < d.life);
  // Losing the real reading: its arrow or its radar dot, never both at once.
  g.hideArrow = Math.max(0, g.hideArrow - dt);
  g.hideRadar = Math.max(0, g.hideRadar - dt);
  g.nextDropout -= dt;
  if (g.nextDropout <= 0 && g.hideArrow <= 0 && g.hideRadar <= 0) {
    g.nextDropout = between(G.dropoutEvery);
    if (Math.random() < 0.5) g.hideArrow = between(G.dropoutLife);
    else g.hideRadar = between(G.dropoutLife);
  }
  // Glitches: each indicator on its own, about every glitchEvery seconds.
  const chance = dt / G.glitchEvery;
  g.arrowGlitch = Math.max(0, g.arrowGlitch - dt);
  if (g.arrowGlitch <= 0 && Math.random() < chance) [g.arrowGlitch, g.arrowSeed] = [G.glitchTime, seed()];
  g.radarGlitch = Math.max(0, g.radarGlitch - dt);
  if (g.radarGlitch <= 0 && Math.random() < chance) [g.radarGlitch, g.radarSeed] = [G.glitchTime, seed()];
  for (const d of g.decoys) {
    d.glitch = Math.max(0, d.glitch - dt);
    if (d.glitch <= 0 && Math.random() < chance) [d.glitch, d.glitchSeed] = [G.glitchTime, seed()];
  }
}

/** A small random number generator from a seed (the same glitch looks the same for its whole tenth of a second). */
export function glitchRandom(s: number) {
  let x = s || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 100000) / 100000;
  };
}
