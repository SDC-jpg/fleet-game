// Ship guns: where they are (from the ship's layout in art.json, made in ShipArt),
// and how hard and how often each one fires (worked out here, so every ship of a
// tier deals about the same damage per second whatever its guns; see CONFIG.guns).
// Firing itself is in world.ts (fireGuns).

import { CONFIG, SHIP_TYPES, type EnemyVariant, type ShipTypeId } from './config';
import type { ArtLayoutsFile, Gun, WeaponType } from './artLayout';
import type { Ship } from './world';

/** A gun ready to use: its layout plus the numbers worked out for it. */
export interface GunSpec {
  /** Where its shots start, from the ship's centre (game pixels; +x forward, +y down). */
  x: number;
  y: number;
  /** Where it points when not turning (radians, from the ship's facing). */
  angle: number;
  size: number;
  type: WeaponType;
  turret: boolean;
  image?: string;
  /** Hue shift of its image, 0–100 (Gun.hue). */
  hue?: number;
  /** Explosive guns: missiles per shot (they share its damage). */
  missiles: number;
  /** Turrets: how far they turn either side of `angle`, and how fast (radians, per second). */
  arc: number;
  turnRate: number;
  /** Seconds between shots (before fire-rate bonuses and AI slowdowns). */
  interval: number;
  /** Damage per shot (before damage bonuses). */
  damage: number;
  /** Its own range set in ShipArt (game pixels), or undefined = the ship's default (defaultGunReach). */
  range?: number;
}

/**
 * How far away a ship opens fire with its guns by default (game pixels): its tier's range
 * (SHIP_TYPES range × rangePerTier per tier), × explosive enemyTargetRange for enemy and called
 * ally ships with missile guns (they fire from further away). A gun's own `range` replaces it.
 */
export function defaultGunReach(type: ShipTypeId, tier: number, longMissiles: boolean) {
  return SHIP_TYPES[type].range * CONFIG.tiers.rangePerTier ** (tier - 1) * (longMissiles ? CONFIG.guns.types.explosive.enemyTargetRange : 1);
}

/**
 * A ship's art name before its tier: enemy ships (and each enemy variant) have their
 * own art. A hijacked ship keeps the art (and guns) of the side it came from.
 */
export function shipArtBase(s: Pick<Ship, 'type' | 'team' | 'hijackedFrom' | 'variant'> & { design?: string }) {
  // A ship with its own design (a rescue's ship, docs/RESCUES.md) uses it whatever its side.
  if (s.design) return s.design;
  const sprites = SHIP_TYPES[s.type].sprites;
  if ((s.hijackedFrom ?? s.team) !== 'enemy') return sprites.ship;
  return s.variant ? sprites.enemyVariants[s.variant] : sprites.enemyShip;
}

/** The weapon type a ship design's standard guns fire: an enemy variant's own, otherwise ballistic. */
export function artWeapon(artBase: string): WeaponType {
  for (const t of Object.values(SHIP_TYPES))
    for (const [variant, name] of Object.entries(t.sprites.enemyVariants)) if (name === artBase) return variant as EnemyVariant;
  return 'ballistic';
}

/** "ship.fighter" at tier 3 → "ship.fighter.t3" (tier 1 has no suffix). */
/** A design's art name at a tier ("ship.fighter.t3"); a rescue ship's own design has no tier versions. */
export const tierName = (base: string, tier: number) => (tier === 1 || base.startsWith('ship.rescue-') ? base : `${base}.t${tier}`);

/** The standard guns for a tier (used when a ship has no guns placed): 1 at tier 1, 2 side by side above. */
export function defaultGuns(type: ShipTypeId, tier: number, weapon: WeaponType = 'ballistic'): Gun[] {
  const t = SHIP_TYPES[type];
  const size = CONFIG.tiers.sizePerTier ** (tier - 1);
  const x = Math.round(t.gunOffset * size);
  // Explosive guns say how many missiles they fire per shot (the default number).
  const extra = weapon === 'explosive' ? { missiles: CONFIG.guns.types.explosive.missiles } : {};
  if (tier === 1) return [{ x, y: 0, angle: 0, size: 1, type: weapon, turret: false, ...extra }];
  // Spread across 80% of the ship's width, like the guns before they could be placed.
  const side = Math.round(t.radius * size * 0.4);
  return [-side, side].map((y) => ({ x, y, angle: 0, size: tier, type: weapon, turret: false, ...extra }));
}

/** A tier's damage per second (before bonuses): a tier-1 ship's, × powerPerTier per tier. */
export function tierDps(type: ShipTypeId, tier: number) {
  const t = SHIP_TYPES[type];
  return (t.bulletDamage / t.fireCooldown) * CONFIG.tiers.powerPerTier ** (tier - 1);
}

/**
 * Work out each gun's shot interval and damage: the tier's damage per second is
 * shared between the guns by size (a gun's weight is powerPerTier^(size − 1)),
 * a bigger gun fires slower with harder shots, and the weapon type changes both.
 */
export function balanceGuns(type: ShipTypeId, tier: number, guns: Gun[]): GunSpec[] {
  const G = CONFIG.guns;
  const T = CONFIG.tiers;
  const t = SHIP_TYPES[type];
  const budget = tierDps(type, tier);
  const weight = (g: Gun) => T.powerPerTier ** (Math.max(1, g.size) - 1);
  const total = guns.reduce((sum, g) => sum + weight(g), 0);
  return guns.map((g) => {
    const size = Math.max(1, Math.round(g.size));
    const kind = G.types[g.type] ?? G.types.ballistic;
    const interval = t.fireCooldown * T.fireIntervalPerTier ** (size - 1) * kind.rate;
    return {
      x: g.x,
      y: g.y,
      angle: (g.angle * Math.PI) / 180,
      size,
      type: g.type,
      turret: g.turret,
      image: g.image,
      hue: g.hue,
      missiles: Math.max(1, Math.round(g.missiles ?? G.types.explosive.missiles)),
      arc: (G.turretArc * Math.PI) / 180,
      turnRate: G.turretTurnRate * G.turretTurnRatePerSize ** (size - 1),
      interval,
      damage: ((budget * weight(g)) / total) * interval * kind.efficiency,
      range: g.range && g.range > 0 ? g.range : undefined,
    };
  });
}

let layouts: ArtLayoutsFile | null = null;
const cache = new Map<string, GunSpec[]>();

/** Give the gun rules the art layouts (Game.ts does this once art.json is loaded). */
export function setGunLayouts(data: ArtLayoutsFile | null) {
  layouts = data;
  cache.clear();
}

/** The guns placed on a ship design in ShipArt, or the standard ones. */
export function gunLayout(type: ShipTypeId, artBase: string, tier: number): Gun[] {
  const placed = layouts?.ships[tierName(artBase, tier)]?.guns;
  return placed && placed.length ? placed : defaultGuns(type, tier, artWeapon(artBase));
}

/** A ship's guns (worked out once per design and tier). */
export function gunsOf(s: Pick<Ship, 'type' | 'team' | 'hijackedFrom' | 'tier' | 'variant'> & { design?: string }): GunSpec[] {
  const base = shipArtBase(s);
  const key = `${s.type}|${base}|${s.tier}`;
  let specs = cache.get(key);
  if (!specs) {
    specs = balanceGuns(s.type, s.tier, gunLayout(s.type, base, s.tier));
    cache.set(key, specs);
  }
  return specs;
}

/**
 * For ShipArt: the guns a ship sprite's layout has, or the standard ones for its design and
 * tier if none are placed ("ship.enemy-energy.t2" → 2 energy guns).
 */
export function layoutGunsOrDefault(layout: { guns?: Gun[] } | undefined, sprite: string, type: ShipTypeId = 'fighter'): Gun[] {
  if (layout?.guns?.length) return layout.guns;
  const tier = Number(/\.t(\d+)$/.exec(sprite)?.[1] ?? 1);
  return defaultGuns(type, tier, artWeapon(sprite.replace(/\.t\d+$/, '')));
}
