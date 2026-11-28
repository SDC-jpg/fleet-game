// Distress beacons in a run (docs/RESCUES.md; settings CONFIG.rescue; the rescues themselves are
// made in ShipArt and loaded from rescues.json: rescues.ts). Now and then a wave also brings a
// beacon: a rescue's ship or fleet holding its ground against attackers well off-screen, a few
// seconds into the wave. Ignoring it costs nothing: its attackers go only for it and leave with it. Its ships are on your side but not in your fleet (a fleet of their own, kept with the
// enemy fleets like a hijacked ship's, with their own AI: updateRescueLeader). Phases:
//   beacon  – not seen yet: nothing can hurt it (so it can't be lost before you get there);
//   fight   – seen (its card is up): out of combat for calmTime → warp; from now until it ends,
//             raiders keep coming for it (CONFIG.rescue.raids; they give nothing, so they can't be farmed);
//   warp    – its warp drive charges over warpTime; each hit adds hitDelay back;
//   success – warped out: joins your ally pool (allies.ts) and drops an item; the card says so;
//   lost    – all its ships destroyed: "SIGNAL LOST".
// When it ends, raiders and attackers still alive warp away. Never visited: it fades after beaconTime.
// The card (RescueCard.tsx) reads state.rescue.

import { CONFIG } from './config';
import { makeAllyKit } from './skills';
import { randRange } from '../engine/math';
import { addAlly, loadAllyPool, saveAllySlots } from './allies';
import { rollItem } from './equipment';
import { enemyHealthMultiplier, waveFleetValue } from './curves';
import { linesOf, wavesAway, type LineKind, type Rescue, type RescuesFile } from './rescues';
import { addEffect, addSound, addShipFor, controlledShip, layoutDefaultFormation, newFleet, spawnEnemyFleetNear, tierValue, type GameState, type Ship } from './world';

/** The rescues the game can pick from (Game.ts sets them from rescues.json). */
let defs: RescuesFile | null = null;
export const setRescueDefs = (file: RescuesFile | null) => {
  defs = file;
  // Fleets on the default formation get their places worked out now (the file may hold older ones).
  for (const r of file?.rescues ?? []) if (!r.manualFormation) layoutDefaultFormation(r.ships);
};
/** A rescue by id (allies are rescues), if it exists. */
export const rescueDef = (id: string) => defs?.rescues.find((r) => r.id === id);
/** Every rescue (the Allies tab lists those in your pool). */
export const rescueDefs = () => defs;
/** The rescues a beacon can lead to: available in game (ShipArt's checkbox) and with ships. */
const playable = () => defs?.rescues.filter((r) => r.available !== false && r.ships.length) ?? [];
/** Rescues a beacon can lead to: not ones already in your ally pool (the user, 2026-11-27). */
const beaconable = () => {
  const pool = loadAllyPool();
  return playable().filter((r) => !pool[r.id]);
};

export type RescuePhase = 'beacon' | 'fight' | 'warp' | 'success' | 'lost';

/** A rescue in progress (state.rescue). */
export interface ActiveRescue {
  def: Rescue;
  phase: RescuePhase;
  /** Its spot (it holds around it). */
  x: number;
  y: number;
  ships: Ship[];
  /** Its ships' health added up, now and at the start. */
  hp: number;
  maxHp: number;
  /** Seconds without damage (fight), warp charge done (seconds, warp), and seconds in this phase. */
  calm: number;
  warp: number;
  t: number;
  /** Seconds since the beacon appeared (its blinking and beeps count from it). */
  age: number;
  /** Seconds since it was first seen (the intro line waits for it), and until the next help line. */
  cardTime: number;
  helpIn: number;
  saidIntro: boolean;
  saidCritical: boolean;
  /** What the commander is saying now, and for how much longer (seconds). */
  speech: { text: string; left: number } | null;
  /** The card's glitch: seconds left, its random number, and seconds until it may glitch again. */
  glitch: number;
  glitchSeed: number;
  glitchIn: number;
  /** Seconds until the next raiding group (CONFIG.rescue.raids). */
  raidIn: number;
  /** Raiding groups sent so far (every `respiteAfter`, a longer pause). */
  raidsSent?: number;
}

/** Is a ship one of a rescue's? */
export const isRescueShip = (s: Ship) => !!s.rescueOf;

/**
 * At the start of a wave (not a Leviathan's: its wave returns before this): maybe a beacon
 * (CONFIG.rescue), arriving `delay` seconds later, once the fighting is on (elite and swarm waves
 * too). Not while one is on or due, never two waves in a row. It comes even if you've cleared the
 * wave by then (see updateRescue).
 */
export function rollRescue(state: GameState) {
  const R = CONFIG.rescue;
  if (!R.enabled || state.rescue || state.rescueIn > 0 || !beaconable().length || state.wave < R.fromWave) return;
  if (state.wave - state.lastRescueWave < 2 || Math.random() >= R.chance) return;
  state.rescueIn = randRange(...R.delay);
  state.lastRescueWave = state.wave;
}

/** Is a beacon's blink on now? Its edge arrow, ring and the card's SOS blink together (CONFIG.rescue.blinkRate). */
export const rescueBlinkOn = (r: ActiveRescue) => (r.age * CONFIG.rescue.blinkRate) % 1 < 0.5;

/** A beacon decided at a wave's start arrives when its delay runs out (not while a Leviathan comes or fights). */
function tickRescueDue(state: GameState, dt: number, spawnDistance: number) {
  if (state.rescueIn <= 0) return;
  state.rescueIn -= dt;
  if (state.rescueIn > 0) return;
  state.rescueIn = 0;
  if (state.bossIntro || state.ships.some((s) => s.leviathan)) return;
  startRescue(state, spawnDistance);
}

/** Bring a random rescue in, just off-screen ahead of your flagship, with its attackers. */
export function startRescue(state: GameState, spawnDistance: number, test = false) {
  const R = CONFIG.rescue;
  const me = controlledShip(state);
  // The test key (Shift+R) may bring back one you've recruited when none are left.
  let list = beaconable();
  if (!list.length && test) list = playable();
  if (!me || !list.length || state.rescue) return;
  // One whose power suits this wave (CONFIG.rescue.power); none = the nearest.
  const fits = list.filter((r) => wavesAway(r, state.wave) === 0);
  const best = Math.min(...list.map((r) => wavesAway(r, state.wave)));
  const pool = fits.length ? fits : list.filter((r) => wavesAway(r, state.wave) === best);
  const def = pool[Math.floor(Math.random() * pool.length)];
  // Well off-screen in any direction: you have to go there on purpose (its edge arrow shows the way).
  const a = Math.random() * Math.PI * 2;
  const d = spawnDistance * R.distance;
  const x = me.x + Math.cos(a) * d;
  const y = me.y + Math.sin(a) * d;
  // Its ships: a fleet of their own on your side, in the formation made in ShipArt, facing you.
  const facing = a + Math.PI;
  const fleet = newFleet('enemy');
  const ships = def.ships.map((sh) => {
    const s = addShipFor(state, 'player', sh.tier, fleet, facing);
    s.design = sh.design;
    s.hue = sh.hue;
    s.power = sh.power;
    s.allyKit = makeAllyKit(sh.skills);
    s.rescueOf = def.id;
    // Health: an enemy of its tier this wave, × CONFIG.rescue.health (not your equipment's).
    const hp = Math.max(1, Math.round((sh.power ?? 1) * s.stats.maxHp / Math.max(0.01, state.bonus.health) / CONFIG.playerHpMultiplier * enemyHpScale(state) * R.health));
    s.stats.maxHp = hp;
    s.hp = hp;
    // Its place: x forward / y right of the fleet's middle, turned to its facing.
    const c = Math.cos(facing);
    const sn = Math.sin(facing);
    s.x = x + sh.x * c - sh.y * sn;
    s.y = y + sh.x * sn + sh.y * c;
    return s;
  });
  fleet.leader = ships[0];
  fleet.fixedSlots = new Map(ships.slice(1).map((s, i) => [s.id, { x: def.ships[i + 1].x - def.ships[0].x, y: def.ships[i + 1].y - def.ships[0].y }]));
  // (Kept with the other fleets that fly themselves, so its ships get their orders every step.)
  state.enemyFleets.push(fleet);
  // Its attackers, around it. They go for it, not for you, and leave when it ends (so it can be ignored).
  const attackers = spawnEnemyFleetNear(state, x, y, R.attackersDistance, Math.max(1, waveFleetValue(state.wave) * R.attackersValue));
  for (const s of attackers?.members ?? []) s.rescueAttacker = true;
  const maxHp = ships.reduce((sum, s) => sum + s.stats.maxHp, 0);
  state.rescue = {
    def,
    phase: 'beacon',
    x,
    y,
    ships,
    hp: maxHp,
    maxHp,
    calm: 0,
    warp: 0,
    t: 0,
    age: 0,
    cardTime: 0,
    helpIn: randRange(...R.helpEvery),
    saidIntro: false,
    saidCritical: false,
    speech: null,
    glitch: 0,
    glitchSeed: 0,
    glitchIn: 0,
    raidIn: randRange(...R.raids.every),
  };
  state.lastRescueWave = state.wave;
  // Its card shows at once with the SOS line (said only now), and the first of its beeps.
  say(state.rescue, 'sos');
  addSound(state, 'sfx.rescue-beep', { x, y }, 1, 1, true);
}

/** The wave's enemy health growth (rescue ships keep up with their attackers). */
const enemyHpScale = (state: GameState) => enemyHealthMultiplier(state.wave);

/** No damage reaches a rescue's ships before you've seen it (it can't be lost before you get there). */
export function rescueShielded(state: GameState, s: Ship) {
  return !!s.rescueOf && state.rescue?.phase === 'beacon';
}

/** A rescue ship took damage: its calm starts over, a charging warp loses time, and the card may glitch. */
export function onRescueHit(state: GameState, s: Ship) {
  const r = state.rescue;
  if (!r || s.rescueOf !== r.def.id) return;
  const R = CONFIG.rescue;
  r.calm = 0;
  if (r.phase === 'warp') r.warp = Math.max(0, r.warp - R.hitDelay);
  if (r.glitchIn <= 0) {
    r.glitch = R.glitchTime;
    r.glitchSeed = (Math.random() * 0x100000000) >>> 0;
    r.glitchIn = R.glitchEvery;
  }
}

/** The commander says a line of this kind (a random one; not the same as the last). */
function say(r: ActiveRescue, kind: LineKind) {
  if (!defs) return;
  const lines = linesOf(defs, r.def, kind);
  if (!lines.length) return;
  const options = lines.length > 1 ? lines.filter((l) => l !== r.speech?.text) : lines;
  r.speech = { text: options[Math.floor(Math.random() * options.length)], left: CONFIG.rescue.speechTime };
}

/** Every step: the rescue's phases, its warp, what the commander says, and its end. */
export function updateRescue(state: GameState, dt: number, spawnDistance: number) {
  tickRescueDue(state, dt, spawnDistance);
  const r = state.rescue;
  if (!r) return;
  const R = CONFIG.rescue;
  r.t += dt;
  // A beep as each of its first blinks comes on (the first one when it appeared).
  const blinks = Math.floor(r.age * R.blinkRate);
  r.age += dt;
  const now = Math.floor(r.age * R.blinkRate);
  if (now > blinks && now < R.beeps) addSound(state, 'sfx.rescue-beep', { x: r.x, y: r.y }, 1, 1, true);
  r.ships = r.ships.filter((s) => !s.dead && state.ships.includes(s));
  r.hp = r.ships.reduce((sum, s) => sum + Math.max(0, s.hp), 0);
  r.glitch = Math.max(0, r.glitch - dt);
  r.glitchIn = Math.max(0, r.glitchIn - dt);
  if (r.speech && (r.speech.left -= dt) <= 0) r.speech = null;

  if (r.phase === 'success' || r.phase === 'lost') {
    if (r.t >= R.endTime) state.rescue = null;
    return;
  }
  if (!r.ships.length) {
    raidersLeave(state);
    return setPhase(r, 'lost');
  }
  if (r.phase === 'beacon') {
    if (seen(state, r)) setPhase(r, 'fight');
    // Never visited: it fades away quietly, attackers too (ignoring it costs nothing).
    else if (r.t >= R.beaconTime) {
      removeShips(state, new Set(r.ships));
      raidersLeave(state);
      state.rescue = null;
    }
    return;
  }
  // Seen: the card is up; the commander talks.
  r.cardTime += dt;
  if (!r.saidIntro && r.cardTime >= R.introDelay) {
    r.saidIntro = true;
    say(r, 'intro');
  }
  const critical = r.hp < r.maxHp * R.criticalBelow;
  if (critical && !r.saidCritical) {
    r.saidCritical = true;
    say(r, 'critical');
  }
  r.helpIn -= dt;
  if (r.helpIn <= 0 && r.saidIntro) {
    r.helpIn = randRange(...R.helpEvery);
    if (!r.speech) say(r, critical ? 'critical' : 'help');
  }
  // Under pressure: raiders keep coming until it's out.
  r.raidIn -= dt;
  if (r.raidIn <= 0) {
    r.raidIn = randRange(...R.raids.every);
    if (sendRaiders(state, r)) {
      // Every few groups, a respite before the next.
      r.raidsSent = (r.raidsSent ?? 0) + 1;
      if (r.raidsSent % R.raids.respiteAfter === 0) r.raidIn = R.raids.respite;
    }
  }
  // Out of combat → its warp charges; charged → it escapes.
  r.calm += dt;
  if (r.phase === 'fight' && r.calm >= R.calmTime) setPhase(r, 'warp');
  if (r.phase === 'warp') {
    r.warp += dt;
    if (r.warp >= R.warpTime) rescued(state, r);
  }
}

function setPhase(r: ActiveRescue, phase: RescuePhase) {
  r.phase = phase;
  r.t = 0;
}

/** Seen: on screen (or near your flagship when there's no camera: bot runs). */
function seen(state: GameState, r: ActiveRescue) {
  const v = state.view;
  if (v.w > 0) return r.ships.some((s) => s.x >= v.x && s.x <= v.x + v.w && s.y >= v.y && s.y <= v.y + v.h);
  const me = controlledShip(state);
  return !!me && r.ships.some((s) => Math.hypot(s.x - me.x, s.y - me.y) < CONFIG.rescue.seenDistance);
}

/** Its warp drive charged: its ships warp out, it joins your ally pool and an item drops where it was. */
function rescued(state: GameState, r: ActiveRescue) {
  removeShips(state, new Set(r.ships));
  addSound(state, 'sfx.rescue-success', { x: r.x, y: r.y }, 1, 1, true);
  addAlly(r.def.id);
  // A free ally slot: it's equipped at once (call it with its key).
  const slots = state.allies.slots;
  const free = slots.indexOf(null);
  if (free >= 0 && !slots.includes(r.def.id)) {
    slots[free] = r.def.id;
    state.allies.cooldowns[free] = 0;
    saveAllySlots(slots);
  }
  const a = Math.random() * Math.PI * 2;
  state.loot.push({ item: rollItem(state), x: r.x, y: r.y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, life: CONFIG.items.lifetime });
  state.stats.rescues = (state.stats.rescues ?? 0) + 1;
  r.ships = [];
  r.speech = null;
  raidersLeave(state);
  say(r, 'thanks');
  setPhase(r, 'success');
}

/** A raiding group (CONFIG.rescue.raids): from the rescue's far side, coming for it. Not while enough raiders are still alive. */
/** Send a raiding group at the rescue; false if none was sent (enough raiders alive already). */
function sendRaiders(state: GameState, r: ActiveRescue): boolean {
  const D = CONFIG.rescue.raids;
  const waveValue = waveFleetValue(state.wave);
  const alive = state.ships.reduce((sum, s) => sum + (s.raider && !s.dead ? tierValue(s.tier) : 0), 0);
  if (alive >= waveValue * D.maxAlive) return false;
  const me = controlledShip(state);
  const away = me ? Math.atan2(r.y - me.y, r.x - me.x) : Math.random() * Math.PI * 2;
  const at = away + randRange(-1, 1) * (D.spread * Math.PI) / 180;
  const fleet = spawnEnemyFleetNear(state, r.x, r.y, D.distance, Math.max(1, waveValue * D.value), at);
  for (const s of fleet?.members ?? []) s.raider = true;
  return true;
}

/** The rescue is over: its raiders and first attackers warp away (they came for it, not for you). */
function raidersLeave(state: GameState) {
  removeShips(state, new Set(state.ships.filter((s) => (s.raider || s.rescueAttacker) && !s.dead)));
}

/** These ships warp out (quietly removed, with the warp-out effect). */
function removeShips(state: GameState, gone: Set<Ship>) {
  if (!gone.size) return;
  for (const s of gone) {
    addEffect(state, 'vfx.warp-out', s.x, s.y, s.angle, s.tier);
    s.fleet.members = s.fleet.members.filter((m) => m !== s);
  }
  state.ships = state.ships.filter((s) => !gone.has(s));
  state.enemyFleets = state.enemyFleets.filter((f) => f.members.length > 0);
}

/** What a raider goes for: the rescue's ship nearest it (null when there's no rescue left to attack). */
export function raidTarget(state: GameState, ship: Ship): Ship | null {
  const r = state.rescue;
  if (!r || r.phase === 'success' || r.phase === 'lost') return null;
  let best: Ship | null = null;
  let bd = Infinity;
  for (const s of r.ships) {
    const d = Math.hypot(s.x - ship.x, s.y - ship.y);
    if (!s.dead && d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

/**
 * A rescue fleet's leader: it holds its spot (drifting a little), turning to face and shoot at the
 * nearest enemy. Its followers keep their places around it (Fleet.fixedSlots).
 */
export function updateRescueLeader(state: GameState, ship: Ship, dt: number, steer: (s: Ship, vx: number, vy: number, accel: number, dt: number) => void, aimAndShoot: (state: GameState, ship: Ship, dt: number, angle: number) => void, findNearestEnemy: (state: GameState, ship: Ship, range: number) => Ship | null, accel: number) {
  const r = state.rescue;
  const hx = r ? r.x : ship.x;
  const hy = r ? r.y : ship.y;
  const R = CONFIG.rescue;
  const dx = hx - ship.x;
  const dy = hy - ship.y;
  const d = Math.hypot(dx, dy);
  // Back toward its spot when it drifts too far; otherwise nearly still.
  const k = d > R.holdRadius ? 40 : 0;
  steer(ship, d > 0 ? (dx / d) * k : 0, d > 0 ? (dy / d) * k : 0, accel, dt);
  ship.thrust = d > R.holdRadius ? 'move' : 'idle';
  const target = findNearestEnemy(state, ship, Infinity);
  aimAndShoot(state, ship, dt, target ? Math.atan2(target.y - ship.y, target.x - ship.x) : ship.angle);
}
