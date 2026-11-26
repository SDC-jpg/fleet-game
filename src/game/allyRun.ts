// Allies in a run (docs/RESCUES.md; settings CONFIG.allies; who does what: each rescue's `ally`
// settings from ShipArt). You equip rescued allies in slots (pause screen → Allies; saved in this
// browser: allies.ts) and call them with keys 1, 2… (or by tapping their slot). Each warps in near
// you (its ships on your side, in a fleet of their own, like a rescue's) and, by its role:
//   fight  – fights the nearest enemies for `duration` seconds, then warps out;
//   repair – repairs every ship of yours by `repair` of its health, stays a moment, warps out;
//   supply – drops a piece of equipment, stays a moment, warps out.
// Then its slot recharges for `cooldown` seconds. Its ships can be destroyed (no loss for you).

import { CONFIG } from './config';
import { makeAllyKit } from './skills';
import { enemyHealthMultiplier } from './curves';
import { rollItem } from './equipment';
import { rescueDef } from './rescueRun';
import { addEffect, addShipFor, addSound, allyArrival, controlledShip, newFleet, statsFor, type GameState, type Ship } from './world';
import type { Rescue } from './rescues';

/** An ally you called, while it's here. */
export interface ActiveAlly {
  def: Rescue;
  slot: number;
  ships: Ship[];
  /** Seconds left before it warps out. */
  left: number;
  /** Seconds it stays in all (for the HUD's countdown bar). */
  total: number;
}

export interface AllyState {
  /** Rescue id in each slot (null = empty), from your saved choice at the start of the run. */
  slots: (string | null)[];
  /** Seconds until each slot can be called again (0 = ready). */
  cooldowns: number[];
  active: ActiveAlly[];
}

export const newAllyState = (): AllyState => ({ slots: [], cooldowns: [], active: [] });

/** Fill the slots (start of a run, or changed in the Allies tab); a changed slot keeps no cooldown. */
export function setAllySlots(state: GameState, slots: (string | null)[]) {
  const a = state.allies;
  a.cooldowns = slots.map((id, i) => (a.slots[i] === id ? (a.cooldowns[i] ?? 0) : 0));
  a.slots = [...slots];
}

/** Can slot `i` be called now? */
export function allyReady(state: GameState, i: number) {
  const a = state.allies;
  const id = a.slots[i];
  return !!id && !!rescueDef(id) && (a.cooldowns[i] ?? 0) <= 0 && !a.active.some((x) => x.slot === i) && !!controlledShip(state);
}

/** Call the ally in slot `i` (key 1, 2…): it warps in near your flagship and does its job. */
export function callAlly(state: GameState, i: number) {
  if (!allyReady(state, i)) return false;
  const A = CONFIG.allies;
  const def = rescueDef(state.allies.slots[i]!)!;
  const me = controlledShip(state)!;
  const role = def.ally.role;
  // Facing the way you face, behind you and to a side: clear of your fleet, yet on screen (allyArrival).
  const facing = me.angle;
  const mid = { x: def.ships.reduce((t, sh) => t + sh.x, 0) / def.ships.length, y: def.ships.reduce((t, sh) => t + sh.y, 0) / def.ships.length };
  const extent = Math.max(...def.ships.map((sh) => Math.hypot(sh.x - mid.x, sh.y - mid.y) + statsFor('fighter', 'player', sh.tier).radius));
  const spot = allyArrival(state, me, extent);
  const a = spot.angle;
  // (Its ships are placed around (x, y) by their formation offsets; centred on the spot.)
  const x = spot.x - (mid.x * Math.cos(facing) - mid.y * Math.sin(facing));
  const y = spot.y - (mid.x * Math.sin(facing) + mid.y * Math.cos(facing));
  const fleet = newFleet('enemy');
  const ships = def.ships.map((sh) => {
    const s = addShipFor(state, 'player', sh.tier, fleet, facing);
    s.design = sh.design;
    s.hue = sh.hue;
    s.power = sh.power;
    s.allyKit = makeAllyKit(sh.skills);
    s.allyOf = def.id;
    const hp = Math.max(1, Math.round((sh.power ?? 1) * (s.stats.maxHp / Math.max(0.01, state.bonus.health) / CONFIG.playerHpMultiplier) * enemyHealthMultiplier(state.wave) * A.health));
    s.stats.maxHp = hp;
    s.hp = hp;
    const c = Math.cos(facing);
    const sn = Math.sin(facing);
    s.x = x + sh.x * c - sh.y * sn;
    s.y = y + sh.x * sn + sh.y * c;
    // Support allies can't be hurt while they're here for a moment.
    if (role !== 'fight') s.immune = A.supportStay + 0.5;
    addEffect(state, 'vfx.warp-in', s.x, s.y, facing, s.tier);
    return s;
  });
  fleet.leader = ships[0];
  fleet.fixedSlots = new Map(ships.slice(1).map((s, k) => [s.id, { x: def.ships[k + 1].x - def.ships[0].x, y: def.ships[k + 1].y - def.ships[0].y }]));
  // (Kept with the other fleets that fly themselves, so its ships get their orders every step.)
  state.enemyFleets.push(fleet);
  addSound(state, 'sfx.reinforcements', me, 1, 1, true);
  if (role === 'repair') {
    for (const s of state.playerFleet.members) {
      if (s.dead) continue;
      s.hp = Math.min(s.stats.maxHp, s.hp + s.stats.maxHp * def.ally.repair);
      addEffect(state, 'vfx.recruit', s.x, s.y, 0, s.tier);
    }
  } else if (role === 'supply') {
    const k = Math.random() * Math.PI * 2;
    state.loot.push({ item: rollItem(state), x: me.x + Math.cos(a) * 60, y: me.y + Math.sin(a) * 60, vx: Math.cos(k) * 30, vy: Math.sin(k) * 30, life: CONFIG.items.lifetime });
  }
  const stay = role === 'fight' ? def.ally.duration : A.supportStay;
  state.allies.active.push({ def, slot: i, ships, left: stay, total: stay });
  state.allies.cooldowns[i] = def.ally.cooldown;
  return true;
}

/** Every step: cooldowns recharge; called allies count down, then warp out (or are gone if destroyed). */
export function updateAllies(state: GameState, dt: number) {
  const a = state.allies;
  // A slot recharges only once its ally has left.
  a.cooldowns = a.cooldowns.map((c, i) => (a.active.some((x) => x.slot === i) ? c : Math.max(0, c - dt)));
  for (const ally of a.active) {
    ally.ships = ally.ships.filter((s) => !s.dead && state.ships.includes(s));
    ally.left -= dt;
    if (ally.left <= 0 && ally.ships.length) warpOut(state, ally.ships);
  }
  a.active = a.active.filter((x) => x.left > 0 && x.ships.length);
}

/** Ships leave quietly through a warp (no explosion, no loss). */
function warpOut(state: GameState, ships: Ship[]) {
  for (const s of ships) {
    addEffect(state, 'vfx.warp-out', s.x, s.y, s.angle, s.tier);
    s.fleet.members = s.fleet.members.filter((m) => m !== s);
  }
  const gone = new Set(ships);
  state.ships = state.ships.filter((s) => !gone.has(s));
  state.enemyFleets = state.enemyFleets.filter((f) => f.members.length > 0);
}
