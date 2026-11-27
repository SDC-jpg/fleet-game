// The game rules: ships, fleets, tiers and merging, shooting, wrecks, enemy waves.
// No drawing happens here, only updating numbers.

import { newAllyState, updateAllies, type AllyState } from './allyRun';
import { onRescueHit, raidTarget, rescueShielded, rollRescue, updateRescue, updateRescueLeader, type ActiveRescue } from './rescueRun';
import { newGroupMods, type GroupMods } from './upgrades';
import { updateSensorGlitch, type SensorGlitch } from './sensorGlitch';
import { approach, clamp, distSq, randRange, turnToward, wrapAngle } from '../engine/math';
import { rarityWeights } from './rarity';
import { CONFIG, SHIP_TYPES, type EnemyVariant, type FormationMode, type Rarity, type ShipType, type ShipTypeId, type SkillId, type SkillStat } from './config';
import { eliteXp, enemyHealthMultiplier, isFleetWave, killXp, loneEnemyCount, tierCounts, waveFleetValue, waveGapBase } from './curves';
export { tierCounts } from './curves';
import { interceptMissiles } from './newSkills';
import { gunsOf, type GunSpec } from './guns';
import { recordHit, type DamageHit, type HitPoint } from './damage';
import { pointHitsShip, rayHitsShip } from './hitShape';
import type { WeaponType } from './artLayout';
import { drawCards, gainXp } from './progress';
import { defaultMergeAllow, dropItem, maybeDropItem, rollItem, noBonus, unlockSlots, updateLoot, type FleetBonus, type Item, type Loot, type MergeOrder, type QolDrop } from './equipment';
import { makeEliteSkills, updateEliteSkills, updateSkills } from './skills';
import type { SkillObj } from './moreSkills';
import { startBossIntro, updateBossIntro, type BossIntro } from './leviathanIntro';
import { startLeviathanDeath, updateLeviathanDeath } from './leviathanDeath';
import { onLeviathanHit, parasiteSlow, updateLeviathanAttacks, updateOrbSpawning, updateParasite, type Blood, type Orb, type ParasiteState } from './leviathanAttacks';
import { currentLeviathanLayout, followHead, tickRift, makeLeviathanBody, updateBodyHits, updateFins, updateFlashes, updateLeviathanAI, updatePieceRoll, type LeviathanBody } from './leviathan';

export type Team = 'player' | 'enemy';
export type Thrust = 'idle' | 'move' | 'boost';

/** Ships slower than this count as idle (engine off) for picking their image. */
const MOVING_SPEED = 25;

/** Numbers that depend on a ship's tier (worked out once, see statsFor). */
export interface ShipStats {
  radius: number;
  maxHp: number;
  shots: number;
  bulletDamage: number;
  bulletSpeed: number;
  bulletLife: number;
  bulletRadius: number;
  range: number;
  gunOffset: number;
  /** Seconds between volleys (bigger tiers fire slower but hit harder). */
  fireCooldown: number;
  /** Turn speed in radians per second (bigger tiers turn slower). */
  turnRate: number;
  /** Size compared to tier 1 (1, 1.5, 2.25...). */
  size: number;
}

export interface Ship {
  id: number;
  team: Team;
  type: ShipTypeId;
  /** 1 = basic ship. 16 ships of one tier merge into 1 of the next. */
  tier: number;
  stats: ShipStats;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  /** Seconds until each gun (see gunsOf) can fire again. Empty until it first fires. */
  gunTimers: number[];
  /** A fly-by attacker's current run (CONFIG.enemyTactics): the way it's flying (radians) and which side of its target it passes. */
  run?: { dir: number; side: number };
  /** Where each gun points now, from the ship's facing (radians; turrets turn, fixed guns don't). */
  gunAim: number[];
  fleet: Fleet;
  dead: boolean;
  /** The merge this ship is part of (it can't shoot or be hit meanwhile). */
  merge: Merge | null;
  /** A merging ship that has already flown into the core (hidden until the merge ends). */
  absorbed: boolean;
  /** What the engine is doing. Picks the image: normal, ".move" or ".boost". */
  thrust: Thrust;
  /** Seconds left frozen (Freeze skill): it can't move, turn or shoot meanwhile. */
  frozen: number;
  /** Its own design (a manifest ship sprite with its layout), instead of its type's art: a rescue's ships (docs/RESCUES.md). */
  design?: string;
  /** Hue shift of its hull, 0–100 (rescue ships' setting, ShipArt → Rescues). */
  hue?: number;
  /** Power multiplier (ally ships' setting, ShipArt → Allies): × its health (set when it's made) and its guns' and skills' damage. */
  power?: number;
  /** An ally ship's skills (ShipArt → Allies → Skills), used like an elite's (updateEliteSkills). */
  allyKit?: EliteInfo;
  /** One of a rescue's ships (its rescue's id): on your side, not in your fleet (rescueRun.ts). */
  rescueOf?: string;
  /** A raider: an enemy sent to keep a rescue under pressure (rescueRun.ts). It goes for the rescue, and gives nothing when destroyed (no XP, item, wreck or kill stats: no endless supply to farm). */
  raider?: boolean;
  /** One of a rescue's first attackers: it goes for the rescue (not for you) and warps away when the rescue ends; normal rewards. */
  rescueAttacker?: boolean;
  /** A called ally's leader: the direction (radians, on the screen) from your flagship to the spot it escorts you from, picked when it arrives. */
  escortAngle?: number;
  /** One of an ally's ships you called (its rescue's id): on your side, not in your fleet (allyRun.ts). */
  allyOf?: string;
  /** Seconds left of its white hit flash (CONFIG.hitFlash; 0 = none). Just for looks. */
  hitFlash?: number;
  /** When its next hit flash may start (state.time): a short gap after each, so steady fire blinks. */
  hitFlashNext?: number;
  /** Seconds left scrambled (Scramble skill): it turns and flies at random, shooting wherever it faces. */
  scrambled: number;
  /** Scrambled: the random direction it's turning toward, and seconds until it picks another. */
  scrambleAngle: number;
  scrambleTimer: number;
  /** Seconds left hijacked (Hijack skill): it fights for the other side meanwhile. */
  hijacked: number;
  /** The team it belonged to before it was hijacked (null = not hijacked). */
  hijackedFrom: Team | null;
  /** Enemy variant (its own art; its guns fire this weapon type), or null for a standard ship. */
  variant: EnemyVariant | null;
  /**
   * A reinforcement on its way to your fleet (CONFIG.reinforcements): dashing in from `from` to `to`
   * over `time` seconds, then flying to your fleet ('join'). null = an ordinary ship.
   */
  reinforcement: { phase: 'dash' | 'join'; fromX: number; fromY: number; toX: number; toY: number; time: number } | null;
  /** Seconds it can't be damaged (reinforcements: Infinity on the way, a moment after joining). */
  immune: number;
  /** What its AI is aiming at right now (null = nothing); drawn as a targeting line for symbol ships. */
  target: Ship | null;
  /**
   * While its fleet is cloaked: a still copy of it where it was last seen.
   * Enemies aim at this instead (see findNearestEnemy). null = not hidden.
   */
  ghost: Ship | null;
  /** Damage a Shield (skill) will still absorb, and seconds until it fades. */
  shield: number;
  shieldTime: number;
  /** Set for elite enemies: their skills, and the laser warning countdown. */
  elite: EliteInfo | null;
  /** Set for a Leviathan (boss): its body, which follows the head (this ship). See leviathan.ts. */
  leviathan: LeviathanBody | null;
  /** Set for a Leviathan's parasite: latched onto one of your ships, or flying (leviathanAttacks.ts). */
  parasite: ParasiteState | null;
  /** Hits waiting to become damage marks on its hull (damage.ts; the drawing side takes them). */
  hits?: DamageHit[];
  /** Its 3D tilt for drawing (CONFIG.volume; radians, smoothed): bank into turns, pitch with speeding up and slowing; and last step's facing and forward speed, to measure them. */
  bank: number;
  pitch: number;
  lastAngle: number;
  lastForward: number;
  /** What dealt the hit that destroyed it (see DamageSource). */
  killedBy?: DamageSource;
  /** Enemies: came as part of a fleet formation (not a lone fighter). */
  inFleet?: boolean;
  /** Personal randomness so ships in a formation don't move in perfect sync. */
  quirk: { phaseX: number; phaseY: number; speedX: number; speedY: number; delay: number };
}

/** What makes a ship an elite enemy. */
export interface EliteInfo {
  skills: OwnedSkill[];
  /** Seconds left of the laser warning line (0 = not charging). The laser fires when it reaches 0. */
  laserCharge: number;
  /** Its health compared to a normal ship of its tier (its Shield skill matches it). */
  healthScale: number;
}

/** 15 ships flying into a 16th (the core), which then becomes one tier bigger. */
export interface Merge {
  core: Ship;
  parts: Ship[];
  time: number;
}

/** A group of ships that fly together. The leader decides where the fleet goes. */
export interface Fleet {
  team: Team;
  leader: Ship | null;
  members: Ship[];
  /** Recent leader positions, oldest first, so followers can react with a delay. */
  trail: LeaderSample[];
  /** Which ship the trail belongs to (reset when the leader changes). */
  trailLeaderId: number;
  /** Your fleet: the direction toward the cursor from the flagship. Wingmen turn toward it at their own speed. */
  aim?: number;
  /** Seconds left of a dash (Space), counting down to 0. */
  dashTime: number;
  /** Speed multiplier at the start of the current dash (fades to 1). */
  dashPower: number;
  /** Direction of the current dash. */
  dashX: number;
  dashY: number;
  /** Force Dash: enemies already hit during the current dash. */
  dashHits?: Set<Ship>;
  /** Set for a chevron of a swarm wave: it flies its own curving path (see updateEnemyLeader). */
  swarm: SwarmInfo | null;
  /** Followers' fixed places around the leader (x forward, y right; a rescue's formation from ShipArt), by ship id; turned with the leader's heading. */
  fixedSlots?: Map<number, { x: number; y: number }>;
  /** Those places turned by this heading (radians) instead of the leader's way of travel (an escorting ally: turned on the spot toward your aim at `allies.formationTurnRate`, so it doesn't swing round when you turn). */
  fixedHeading?: number;
  /** Seconds left cloaked (Cloaking skill): enemies can't see its ships, only where they were. */
  cloak: number;
}

/** A swarm chevron's path and shape. */
export interface SwarmInfo {
  /** Which way the whole swarm curves: 1 or -1 (the same for every chevron of a wave). */
  turn: number;
  /** How far away it started (the curve tightens as it gets closer). */
  from: number;
  /** Each follower's spot behind the leader (x forward, y sideways) and its row (0 = front). */
  slots: Map<number, { x: number; y: number; row: number }>;
}

/** Where the leader was, and what it was doing, at one moment. */
interface LeaderSample {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  /** Where the fleet wants to face (your fleet: toward the cursor; others: the leader's facing). */
  aim: number;
  boosting: boolean;
}

export const newFleet = (team: Team): Fleet => ({
  team,
  leader: null,
  members: [],
  trail: [],
  trailLeaderId: 0,
  dashTime: 0,
  dashPower: 1,
  dashX: 0,
  dashY: 0,
  swarm: null,
  cloak: 0,
});

export interface Bullet {
  team: Team;
  /** Base sprite name; the tier picks the size (see tierSprite in render.ts). */
  sprite: string;
  tier: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  radius: number;
  /** Homing missiles: how fast they turn toward `target` (0 = fly straight). */
  homing: number;
  target: Ship | null;
  /** Missiles: which way it points (it turns before speeding off, so this can differ from its movement). */
  facing?: number;
  /** Missiles: which way the ship that launched it faced at launch (with no target, a missile heads that way). */
  launchAngle?: number;
  /** Missiles: its speed when it started speeding off. */
  boostFrom?: number;
  /** Missiles: seconds after launch when it fires up (lights its thruster), and whether it has. */
  igniteAt?: number;
  lit?: boolean;
  /** Missiles: out of fuel. It tumbles, harmless, until its life runs out (CONFIG.missiles.tumbleTime). */
  spent?: boolean;
  /** A spent missile's spin (radians per second). */
  spin?: number;
  /** What fired it, for the kills-by-weapon stats (missing = a ship's gun). */
  source?: DamageSource;
  /** The ship whose gun fired it (its shots never hit parasites latched onto it). */
  owner?: Ship;
  /** Point Defense Cannon round: it only hits enemy missiles (shooting them down), never ships. */
  interceptor?: boolean;
}

export interface Wreck {
  type: ShipTypeId;
  tier: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  life: number;
}

/**
 * Something that should make a sound. The rules only announce it; Game.ts
 * plays it (louder near the middle of the screen, panned left/right).
 */
export interface SoundEvent {
  /** Base sound name; the tier picks a bigger version (see Game.ts). */
  name: string;
  tier: number;
  x: number;
  y: number;
  /** Extra volume factor, 0–1. */
  volume: number;
  /** Not tied to a place (alerts, game over): always full volume, centred. */
  global: boolean;
}

/** A visual effect that plays once (explosion, hit spark...). */
/** A spinning piece of a destroyed flagship (drawing only; see CONFIG.death). */
export interface Debris {
  team: Team;
  /** Which piece of the vfx.debris sheet (each frame is a different piece). */
  piece: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  age: number;
  life: number;
  scale: number;
}

export interface Effect {
  sprite: string;
  /** Picks a bigger version of the effect for bigger ships, if the art exists. */
  tier: number;
  x: number;
  y: number;
  angle: number;
  age: number;
  /** Drawn this many times its normal size (e.g. a Repulse ring with a reach upgrade). */
  scale: number;
  /**
   * For an effect that belongs to a point on an object (a missile's impact burst):
   * the object's sprite and tier, which way it faced, and the point's name (see art.json).
   */
  at?: { sprite: string; tier: number; angle: number; point: string };
}

/** Ships destroyed on each side this run (merged ships don't count as losses). */
export interface RunStats {
  kills: number;
  /** What the destroyed enemies were worth, in tier-1 ships. */
  killValue: number;
  losses: number;
  lossValue: number;
  /** Items picked up. */
  itemsCollected: number;
  /** Merges done in the Merge Module (each uses 3 items). */
  merges: number;
  /** Distress beacon rescues that succeeded (missing in older records). */
  rescues?: number;
  /** Enemies destroyed per tier ("1", "2"...). */
  killsByTier: Record<string, number>;
  /** Enemies destroyed per enemy class: "elite", "swarm", "fleet" (in an enemy fleet formation) or "lone". */
  killsByClass: Record<string, number>;
  /** What destroyed them: "gun" (your ships' guns), "merge" (merge bursts), "hijack" (ships you took over), or a skill id. */
  killsBySource: Record<string, { kills: number; value: number }>;
  /** Times each of your skills was used. */
  skillUses: Record<string, number>;
  /** Damage dealt to enemies by source (same names as killsBySource; health actually taken, after shields). For the bot tests' weapon comparison. */
  damageBySource: Record<string, number>;
}

/** What dealt a hit (for the kills-by-weapon stats): "gun", "merge", "hijack", or a skill id. */
export type DamageSource = string;

/** Empty run stats (also fills in what older saved stats don't have). */
export const emptyStats = (from: Partial<RunStats> = {}): RunStats => ({
  kills: 0,
  killValue: 0,
  losses: 0,
  lossValue: 0,
  itemsCollected: 0,
  merges: 0,
  ...from,
  killsByTier: { ...from.killsByTier },
  killsByClass: { ...from.killsByClass },
  killsBySource: Object.fromEntries(Object.entries(from.killsBySource ?? {}).map(([k, v]) => [k, { ...v }])),
  skillUses: { ...from.skillUses },
  damageBySource: { ...from.damageBySource },
});

/** Fleet value at one moment (one point per wave, for the end-of-run graph). */
export interface HistoryPoint {
  time: number;
  wave: number;
  value: number;
}

/** A skill you've picked, with its rank (1–5) and seconds until it's ready again. */
export interface OwnedSkill {
  id: SkillId;
  rank: number;
  timer: number;
  /** Crescent Strike: which way the last one curved (they alternate). */
  flip?: number;
  /** Upgrades from rank-up cards, as multipliers (1 = none, 1.15 = +15%). */
  mods: Record<SkillStat, number>;
  /** An ally ship's skill: it also helps your fleet (Shield covers your ships near it, Cloaking hides your fleet too). */
  share?: boolean;
}

/** A level-up card. */
export type Card =
  | { kind: 'skill'; skill: SkillId }
  /** Rank-up for a skill you have: `stat` gets +`amount` (0.15 = +15%). */
  | { kind: 'rank'; skill: SkillId; stat: SkillStat; rarity: Rarity; amount: number }
  /** A shared upgrade (upgrades.ts UPGRADE_GROUPS: e.g. "energy:power" = Energy weapons' damage): +`amount` to every skill that reads it. */
  | { kind: 'group'; group: string; rarity: Rarity; amount: number }
  | { kind: 'damage' }
  | { kind: 'fireRate' }
  | { kind: 'repair' };

/** A laser beam, drawn for a moment after it fires (it hits instantly). */
export interface Beam {
  team: Team;
  tier: number;
  x: number;
  y: number;
  angle: number;
  length: number;
  /** Width compared to normal (beam size upgrades). */
  width: number;
  age: number;
}

/**
 * An energy gun's beam while it's on (CONFIG.guns.types.energy): attached to its gun, traced
 * every step to the first thing in its way (`hit`, or null = it runs on to `length`).
 */
export interface EnergyBeam {
  ship: Ship;
  /** Which of the ship's guns. */
  gun: number;
  team: Team;
  tier: number;
  /** Damage per second while it touches a ship. */
  dps: number;
  source: DamageSource;
  /** The shot's random aim error (radians), kept while it's on. */
  error: number;
  age: number;
  /** Where it starts and points this step, and how long it is. */
  x: number;
  y: number;
  angle: number;
  length: number;
  /** Where it's burning something (a ship, a Shield bubble or a Force Wall), or null. */
  hit: { x: number; y: number } | null;
  /** The ship it's burning (its hull, not just its hit circle, is drawn as where it ends: shipDamage.ts hullDepth), or null. */
  target?: Ship | null;
}

/** A mine waiting for an enemy to come near. */
export interface Mine {
  team: Team;
  tier: number;
  x: number;
  y: number;
  /** Seconds since it was dropped (it arms after CONFIG.mines.armTime). */
  age: number;
  damage: number;
  triggerRadius: number;
  blastRadius: number;
  /** Size compared to normal (blast size upgrades), for drawing the blast. */
  scale: number;
}

export interface GameState {
  /** Where you aim (the cursor, world pixels), each step: called allies shoot at what you're attacking. */
  aim: { x: number; y: number };
  /** Clock for animations. Keeps running after game over. */
  time: number;
  /** How long you've survived (stops at game over). */
  survived: number;
  ships: Ship[];
  bullets: Bullet[];
  wrecks: Wreck[];
  effects: Effect[];
  /** Spinning pieces of a destroyed flagship. */
  debris: Debris[];
  /** Screen shake: seconds left, and how strong it started (screen pixels). */
  shake: { time: number; strength: number };
  /** Game time when the run ended (the end-of-run screen waits CONFIG.death.screenDelay after it). */
  gameOverAt: number;
  /**
   * The blow that destroyed your last ship: it hangs on in slow motion (Game.ts slows time and zooms in)
   * until `ready`, then explodes as usual.
   */
  finalBlow: { ship: Ship; ready: boolean } | null;
  merges: Merge[];
  /** Sounds announced this step. Game.ts plays and clears them. */
  sounds: SoundEvent[];
  playerFleet: Fleet;
  enemyFleets: Fleet[];
  wave: number;
  waveTimer: number;
  /** Length of the current gap between waves (for the wave timer bar). */
  waveLength: number;
  /** Whether the next elite slot brings a swarm instead (rolled one wave ahead, so the HUD can say so). */
  nextSwarm: boolean;
  /** Reinforcements (CONFIG.reinforcements): times they came this run, when last (seconds survived), and their fleets on the way. */
  reinforcementsUsed: number;
  lastReinforcementAt: number;
  reinforcementFleets: Fleet[];
  /** When the "reinforcements" announcement started (state.time). */
  reinforcementAlertTime: number;
  /** Test key V: the variant its last squadron was (they take turns). */
  testVariant?: EnemyVariant;
  /** Seconds until you can dash again (0 = ready). */
  dashCooldown: number;
  /** Your level, and XP gathered toward the next one. */
  level: number;
  xp: number;
  /** Level-ups waiting for a card to be picked. */
  pendingLevels: number;
  /** Seconds since a level-up started waiting for its cards (they appear after CONFIG.levels.cardDelay). */
  cardDelay: number;
  /** Game time before which level-up cards wait (the explosion of the kill that levelled you up is still playing). */
  cardWaitUntil: number;
  /** The level-up cards on offer (the game is paused while there are some). */
  cards: Card[] | null;
  /** The offered card waiting for "replace your skill?" to be answered (pickCard), or null. */
  confirmCard: number | null;
  /** Skills you've picked, in the order you got them. */
  skills: OwnedSkill[];
  /** Skills you replaced with another, kept with their rank and upgrades: picking one again brings it back as it was. */
  setAside: OwnedSkill[];
  /** Every level-up card taken this run, in order (the pause screen's Cards tab). */
  cardsTaken: Card[];
  /** Level-up screen: held cards moved to the discard pile, still in effect; they can be taken back until a card is taken or skipped, then they're destroyed. */
  discardPile: Card[];
  /** Rerolls and banishes left this run (level-up screen). */
  rerolls: number;
  banishes: number;
  /** Cards banished this run, by cardKey (progress.ts): never offered again. */
  banished: string[];
  /** Which of your weapon skills (left click) is selected, counting only weapons in the order you got them. Only that one fires (1, 2, 3 or the mouse wheel switch). */
  activeWeapon: number;
  /** Extra damage and fire rate from bonus cards (0.1 = +10%). */
  cardBonus: { damage: number; fireRate: number };
  /** Skill upgrades from equipped Mythic items' card bonuses (added to your skills' own; see modsOf). */
  skillBonus: Partial<Record<SkillId, Partial<Record<SkillStat, number>>>>;
  /** Shared upgrades (upgrades.ts): from cards (with each group's rank) and from Mythic equipment. Your skills only. */
  groupMods: GroupMods;
  /** All bonuses for your whole fleet, from cards and equipment (1 = none, 1.1 = +10%). See updateBonuses. */
  bonus: FleetBonus;
  /** Every item you've found (your inventory, equipped or not). */
  items: Item[];
  /**
   * Equipment slots, in order: 3 per tier (slots 0–2 for tier 1, 3–5 for tier 2...),
   * up to CONFIG.items.maxSlotTier. Each holds an item id or null (empty).
   */
  slots: (number | null)[];
  /** Set when items, slots or unlocks change, so Game.ts saves them (see save.ts). */
  equipmentChanged: boolean;
  /** Highest tier whose slots are unlocked (reached with your biggest ship, up to maxSlotTier). */
  unlockedTier: number;
  /** Items floating in space, waiting to be picked up. */
  loot: Loot[];
  /** The last item picked up, and when (for a short message on screen). */
  /** Items picked up in every run so far (saved): enough of them brings the Merge Module. */
  looted: number;
  /** Your Merge Module (saved): 0 = none, 1 = Merge Module, 2–4 = Merge Mk. II–IV (Load, QuickMerge, AutoMerge). */
  mergeLevel: number;
  /** Rarities QuickMerge and AutoMerge may use (saved; set in the module's settings, Mk. III and up). */
  mergeAllow: Rarity[];
  /** Whether QuickMerge and AutoMerge use the least rare items first ('low', default) or the rarest ('high') (saved; Mk. III and up). */
  mergeOrder: MergeOrder;
  /** AutoMerge is switched on (saved; Mk. IV). */
  autoMerge: boolean;
  /** A quality-of-life drop just picked up (the game opens its screen, then clears this). */
  unlocked: QolDrop | null;
  found: { item: Item; time: number } | null;
  beams: Beam[];
  /** Energy guns' beams that are on (each stays on for a while, see EnergyBeam). */
  energyBeams: EnergyBeam[];
  /** How far a beam with nothing in its way reaches (energy.reachScreens × the screen's diagonal; set each step). */
  beamReach: number;
  /** What the camera shows (game pixels, top left and size) and screen pixels per game pixel, as of the last frame drawn (set by Game.ts; w 0 = unknown, e.g. bot runs). */
  view: { x: number; y: number; w: number; h: number; scale: number };
  /** The Leviathan's sensor glitch (sensorGlitch.ts) while one is alive, else null. */
  sensor: SensorGlitch | null;
  /** A distress beacon's rescue in progress (rescueRun.ts), or null; and the wave the last one came. */
  rescue: ActiveRescue | null;
  lastRescueWave: number;
  /** Seconds until a beacon decided at this wave's start arrives (0 = none due; CONFIG.rescue.delay). */
  rescueIn: number;
  /** Your allies this run (allyRun.ts): who's in each slot, each slot's cooldown, and those you've called. */
  allies: AllyState;
  mines: Mine[];
  /** Things the newer skills left in the world for a moment (crescents, ion balls, lances...). */
  skillObjs: SkillObj[];
  /** The Leviathan's energy balls and blood shots (leviathanAttacks.ts). */
  orbs: Orb[];
  blood: Blood[];
  /** Your fleet was dashing last step (a new dash shakes parasites off). */
  parasitesShaken: boolean;
  /** Items still to pop out of a destroyed Leviathan, one after another (CONFIG.leviathan.loot). */
  lootFountains: { x: number; y: number; items: Item[]; next: number }[];
  /** A Leviathan has come this run (with CONFIG.leviathan.spawn.oncePerRun, no more come). */
  leviathanCame: boolean;
  /** The Leviathan's entrance playing (leviathanIntro.ts), or null. */
  bossIntro: BossIntro | null;
  /** A Leviathan's final blow: time slows (Game.ts) until `ready`, like finalBlow. */
  bossFinal: { ship: Ship; ready: boolean } | null;
  /** The chance the next wave is a Leviathan (it grows each wave from CONFIG.leviathan.spawn.fromWave), and whether it is (decided one wave ahead). */
  leviathanChance: number;
  nextLeviathan: boolean;
  /** Whether elites come this run (CONFIG.elite.enabled, or the test key O). */
  elitesEnabled: boolean;
  /** Elites spawned so far this run (each new one gets more skills). */
  /** How ships fill formation rings (CONFIG.formationMode; the test key F switches it). */
  formationMode: FormationMode;
  elitesSpawned: number;
  /** Elites spawned with skills (from CONFIG.elite.skillsFromWave); each new one gets more skills. */
  skilledElites: number;
  /** An elite is waiting to come (its wave brought an enemy fleet, so it comes next wave). */
  eliteDue: boolean;
  /** When the last elite arrived (for the "Elite incoming" message). */
  eliteAlertTime: number;
  /** When the last swarm wave arrived (for the "Swarm incoming" message). */
  swarmAlertTime: number;
  /** Skills of the elites announced by the current "Elite incoming" warning (Tech Scanner shows them). */
  eliteAlertSkills: SkillId[][];
  /** Point Defense Cannons (your skill): ammo (0–1), whether they ran dry and wait to reload, the missile they're locked on, each cannon's aim. */
  pdc: { ammo: number; dry: boolean; target: Bullet | null; cannons: { angle: number; timer: number }[]; firing: boolean };
  /** Time Dilation: seconds left of everything except your fleet running slow. */
  timeDilation: number;
  /** Boost stamina, 0–1 (shown by the ring around the ship you fly). */
  boostStamina: number;
  /** True after the bar ran dry, until it refills to CONFIG.boost.restartAt. */
  boostLocked: boolean;
  /** Seconds since you last boosted (the bar refills after CONFIG.boost.rechargeDelay). */
  boostRest: number;
  stats: RunStats;
  history: HistoryPoint[];
  /** Highest fleet value reached this run (the score). */
  maxFleetSize: number;
  /** Highest ship tier reached this run. */
  maxTier: number;
  zoom: number;
  gameOver: boolean;
  /** Test mode: your ships take no damage. */
  invincible: boolean;
  nextId: number;
  /** How long an effect's animation lasts. Comes from the art, so it's passed in. */
  effectDuration: (sprite: string, tier: number) => number;
}

/** What the player is doing this step. Aim is in world coordinates. */
export interface Controls {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  fire: boolean;
  boost: boolean;
  /** Dash pressed this step (Space). */
  dash: boolean;
  /** Right click pressed this step: use your defence skills. */
  defend: boolean;
  /** Right click held (Force Wall draws while it's held). */
  defendHeld?: boolean;
}

export const typeOf = (ship: Ship): ShipType => SHIP_TYPES[ship.type];

// ---------- Tiers ----------

/** How many tier-1 ships a ship of this tier is worth (1, 16, 256...). */
export const tierValue = (tier: number) => CONFIG.tiers.shipsPerMerge ** (tier - 1);

/** Total worth of a fleet in tier-1 ships. */
export const fleetValue = (fleet: Fleet) => fleet.members.reduce((sum, s) => sum + tierValue(s.tier), 0);

/** All tier numbers (health, damage, shot speed...) for a ship type, team and tier. */
export function statsFor(type: ShipTypeId, team: Team, tier: number): ShipStats {
  const t = SHIP_TYPES[type];
  const T = CONFIG.tiers;
  const k = tier - 1;
  const size = T.sizePerTier ** k;
  const power = T.powerPerTier ** k;
  const shots = tier === 1 ? 1 : T.shotsPerVolley;
  // Slower firing is made up for by harder shots, so damage per second is unchanged.
  const slower = T.fireIntervalPerTier ** k;
  const bulletSpeed = t.bulletSpeed * T.shotSpeedPerTier ** k;
  const travel = t.bulletSpeed * t.bulletLife * T.rangePerTier ** k;
  return {
    radius: t.radius * size,
    maxHp: Math.round(t.maxHp * power * (team === 'player' ? CONFIG.playerHpMultiplier : 1)),
    shots,
    bulletDamage: (t.bulletDamage * power * slower) / shots,
    bulletSpeed,
    bulletLife: travel / bulletSpeed,
    bulletRadius: 2 * (size - 1),
    range: t.range * T.rangePerTier ** k,
    gunOffset: t.gunOffset * size,
    fireCooldown: t.fireCooldown * slower,
    // Slower per tier, but never slower than a ship of slowestTurnTier.
    turnRate: t.turnRate * T.turnRatePerTier ** Math.min(k, T.slowestTurnTier - 1),
    size,
  };
}

// ---------- Setup ----------

export function createGame(effectDuration: (sprite: string, tier: number) => number): GameState {
  const state: GameState = {
    time: 0,
    survived: 0,
    ships: [],
    bullets: [],
    wrecks: [],
    effects: [],
    debris: [],
    shake: { time: 0, strength: 0 },
    gameOverAt: 0,
    finalBlow: null,
    merges: [],
    sounds: [],
    playerFleet: newFleet('player'),
    enemyFleets: [],
    wave: 0,
    waveTimer: CONFIG.firstWaveDelay,
    waveLength: CONFIG.firstWaveDelay,
    nextSwarm: Math.random() < CONFIG.swarm.chance,
    reinforcementsUsed: 0,
    lastReinforcementAt: -Infinity,
    reinforcementFleets: [],
    reinforcementAlertTime: -Infinity,
    dashCooldown: 0,
    level: 1,
    xp: 0,
    pendingLevels: 0,
    cardDelay: 0,
    cardWaitUntil: 0,
    cards: null,
    confirmCard: null,
    skills: [],
    setAside: [],
    cardsTaken: [],
    discardPile: [],
    rerolls: CONFIG.cards.rerollsPerRun,
    banishes: CONFIG.cards.banishesPerRun,
    banished: [],
    activeWeapon: 0,
    cardBonus: { damage: 0, fireRate: 0 },
    skillBonus: {},
    groupMods: newGroupMods(),
    bonus: noBonus(),
    items: [],
    slots: Array(CONFIG.items.slotsPerTier * CONFIG.items.maxSlotTier).fill(null),
    unlockedTier: 1,
    equipmentChanged: false,
    loot: [],
    found: null,
    looted: 0,
    mergeLevel: 0,
    mergeAllow: defaultMergeAllow(),
    mergeOrder: 'low',
    autoMerge: false,
    unlocked: null,
    beams: [],
    energyBeams: [],
    beamReach: 4000,
    view: { x: 0, y: 0, w: 0, h: 0, scale: 1 },
    sensor: null,
    rescue: null,
    lastRescueWave: -99,
    aim: { x: 0, y: 0 },
    rescueIn: 0,
    allies: newAllyState(),
    mines: [],
    skillObjs: [],
    orbs: [],
    blood: [],
    parasitesShaken: false,
    bossIntro: null,
    bossFinal: null,
    lootFountains: [],
    leviathanCame: false,
    leviathanChance: 0,
    nextLeviathan: false,
    elitesEnabled: CONFIG.elite.enabled,
    formationMode: CONFIG.formationMode,
    elitesSpawned: 0,
    skilledElites: 0,
    eliteDue: false,
    eliteAlertTime: -Infinity,
    swarmAlertTime: -Infinity,
    eliteAlertSkills: [],
    pdc: { ammo: 1, dry: false, target: null, cannons: [{ angle: 0, timer: 0 }, { angle: 0, timer: 0 }], firing: false },
    timeDilation: 0,
    boostStamina: 1,
    boostLocked: false,
    boostRest: 0,
    stats: emptyStats(),
    history: [{ time: 0, wave: 0, value: 1 }],
    maxFleetSize: 1,
    maxTier: 1,
    zoom: CONFIG.zoomSteps[0].zoom,
    gameOver: false,
    invincible: false,
    nextId: 1,
    effectDuration,
  };
  const flagship = addShip(state, 'player', 'fighter', 1, state.playerFleet, 0, 0, -Math.PI / 2);
  state.playerFleet.leader = flagship;
  return state;
}

/** Detail steps (CONFIG.detail): one per tier your biggest ship this run is past fullSizeUpTo. */
export const detailSteps = (state: GameState) => Math.max(0, state.maxTier - CONFIG.detail.fullSizeUpTo);

/**
 * Commander view (CONFIG.commander): the biggest tier drawn as symbols, 0 = none. Once your
 * biggest ship right now is fromTier or more, all but the top realTiers tiers are symbols.
 */
export function symbolTierMax(state: GameState) {
  const C = CONFIG.commander;
  let top = 0;
  for (const s of state.playerFleet.members) if (!s.dead) top = Math.max(top, s.tier);
  return top >= C.fromTier ? top - C.realTiers : 0;
}

/**
 * Is this ship drawn as a symbol? Commander view (tier at most `max`), or so small after the
 * detail steps that it would be smaller than a tier-1 ship. Elites always stay ships.
 */
export const drawnAsSymbol = (state: GameState, s: Ship, max = symbolTierMax(state)) =>
  !s.elite && !s.leviathan && !s.parasite && !isGuest(s) && (s.tier <= max || s.tier - detailSteps(state) < 1);

/** How much smaller the world is drawn for the detail steps (1 = normal). */
export const detailFactor = (state: GameState) => CONFIG.tiers.sizePerTier ** -detailSteps(state);

/** Zoom follows the biggest fleet/tier you've had, so it doesn't jump back and forth in a fight. */
export function zoomFor(state: GameState) {
  let zoom = Infinity;
  for (const step of CONFIG.zoomSteps) {
    const reached = state.maxFleetSize >= (step.minFleet ?? 0) && state.maxTier >= (step.minTier ?? 0);
    if (reached) zoom = Math.min(zoom, step.zoom);
  }
  // While a Leviathan is on the field, never closer than with a tier-3 fleet.
  if (state.ships.some((s) => s.leviathan)) for (const step of CONFIG.zoomSteps) if ((step.minTier ?? 0) <= 3) zoom = Math.min(zoom, step.zoom);
  return zoom;
}

/**
 * Replace your fleet with a fresh one worth `value` (resuming an interrupted
 * run): the same ships merging would give (tierCounts), around the middle,
 * flown by one of the biggest. Everything else on the field is cleared.
 */
export function rebuildPlayerFleet(state: GameState, value: number) {
  state.ships = [];
  state.bullets = [];
  state.wrecks = [];
  state.effects = [];
  state.merges = [];
  state.beams = [];
  state.energyBeams = [];
  state.mines = [];
  state.skillObjs = [];
  state.loot = [];
  state.debris = [];
  state.finalBlow = null;
  state.enemyFleets = [];
  state.reinforcementFleets = [];
  state.orbs = [];
  state.blood = [];
  state.bossIntro = null;
  state.bossFinal = null;
  state.lootFountains = [];
  state.playerFleet = newFleet('player');
  const counts = tierCounts(Math.max(1, Math.round(value)));
  let leader: Ship | null = null;
  for (let tier = counts.length; tier >= 1; tier--)
    for (let i = 0; i < counts[tier - 1]; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = leader ? 60 + Math.random() * 60 : 0;
      const ship = addShip(state, 'player', 'fighter', tier, state.playerFleet, Math.cos(a) * r, Math.sin(a) * r, -Math.PI / 2);
      leader ??= ship;
    }
  state.playerFleet.leader = leader;
}

function addShip(
  state: GameState,
  team: Team,
  type: ShipTypeId,
  tier: number,
  fleet: Fleet,
  x: number,
  y: number,
  angle: number,
) {
  const stats = shipStats(state, type, team, tier);
  const ship: Ship = {
    id: state.nextId++,
    team,
    type,
    tier,
    stats,
    x,
    y,
    vx: 0,
    vy: 0,
    angle,
    hp: stats.maxHp,
    gunTimers: [],
    gunAim: [],
    fleet,
    dead: false,
    merge: null,
    absorbed: false,
    thrust: 'idle',
    frozen: 0,
    scrambled: 0,
    scrambleAngle: 0,
    scrambleTimer: 0,
    hijacked: 0,
    hijackedFrom: null,
    variant: null,
    reinforcement: null,
    immune: 0,
    target: null,
    ghost: null,
    shield: 0,
    shieldTime: 0,
    elite: null,
    leviathan: null,
    parasite: null,
    bank: 0,
    pitch: 0,
    lastAngle: angle,
    lastForward: 0,
    quirk: {
      phaseX: Math.random() * Math.PI * 2,
      phaseY: Math.random() * Math.PI * 2,
      speedX: randRange(CONFIG.driftSpeedMin, CONFIG.driftSpeedMax),
      speedY: randRange(CONFIG.driftSpeedMin, CONFIG.driftSpeedMax),
      delay: Math.random() * CONFIG.followDelayRandom,
    },
  };
  state.ships.push(ship);
  fleet.members.push(ship);
  return ship;
}

/** A ship's tier stats, with your fleet's health bonus (equipment) for your ships, and the wave's health growth for enemies. */
function shipStats(state: GameState, type: ShipTypeId, team: Team, tier: number) {
  const stats = statsFor(type, team, tier);
  if (team === 'player') stats.maxHp = Math.round(stats.maxHp * state.bonus.health);
  else stats.maxHp = Math.max(1, Math.round(stats.maxHp * enemyHealthMultiplier(state.wave)));
  return stats;
}

/** A guest on your side: a rescue's ship or an ally you called (not your fleet: no losses, wrecks, symbols, hijacking). */
export const isGuest = (s: Ship) => !!s.rescueOf || !!s.allyOf;

/** The ship the player is currently flying (null if the whole fleet is gone). */
export const controlledShip = (state: GameState) => state.playerFleet.leader;

/** True for a ship flying into another one to merge (not the one it merges into). */
export const isMergePart = (s: Ship) => s.merge !== null && s.merge.core !== s;

// ---------- Formation ----------

/** Room each ship needs in a formation. Grows with tier. */
const spacingOf = (s: Ship) => CONFIG.formationSpacing * s.stats.size;

/** Followers in formation order: biggest ships first (inner rings), then oldest first. */
const formationOrder = (followers: Ship[]) => followers.sort((a, b) => b.tier - a.tier || a.id - b.id);

type Slot = { x: number; y: number; ring: number };

/** Spots around the leader for each follower (already in formation order), using the chosen method. */
export function formationSlots(mode: FormationMode, leader: Ship, followers: Ship[]) {
  return mode === 'fill' ? fillSlots(leader, followers) : originalSlots(leader, followers);
}

/**
 * An ally fleet's default formation (ShipArt → Allies → "Use default fleet formation"): its ships'
 * places (x forward, y right of ship #1, its flagship) laid out like your own fleet's rings, the
 * biggest ships nearest, as if each had joined your fleet in list order. Changes `ships` in place.
 */
export function layoutDefaultFormation(ships: { tier: number; x: number; y: number }[], mode: FormationMode = CONFIG.formationMode) {
  if (!ships.length) return;
  const fake = ships.map((s, i) => ({ id: i, tier: s.tier, stats: { size: statsFor('fighter', 'player', s.tier).size } }) as unknown as Ship);
  const followers = formationOrder(fake.slice(1));
  const slots = formationSlots(mode, fake[0], followers);
  ships[0].x = 0;
  ships[0].y = 0;
  followers.forEach((f, k) => {
    ships[f.id].x = Math.round(slots[k].x);
    ships[f.id].y = Math.round(slots[k].y);
  });
}

/**
 * "Fill": rings are spaced to fit the biggest ship in them, and smaller ships
 * fill whatever room is left, so a lone big ship doesn't leave its ring empty.
 * Each tier in a ring is spread evenly around it, and every ship takes up room
 * by its own size. With only tier-1 ships this gives the same rings as Original.
 */
function fillSlots(leader: Ship, followers: Ship[]) {
  const slots: Slot[] = [];
  let ring = 0;
  let prevRadius = 0;
  let prevSpacing = spacingOf(leader);
  let i = 0;
  while (i < followers.length) {
    ring++;
    const biggest = spacingOf(followers[i]);
    const radius = prevRadius + (prevSpacing + biggest) / 2;
    const room = 2 * Math.PI * radius;
    // Take ships (biggest first) while they fit around the ring; always at least one.
    const members: Ship[] = [];
    let used = 0;
    while (i < followers.length) {
      const sp = spacingOf(followers[i]);
      if (members.length > 0 && used + sp > room) break;
      members.push(followers[i++]);
      used += sp;
    }
    // Spread each tier evenly: a ship's place is its share through its own tier (bigger first on ties).
    const perTier = new Map<number, number>();
    for (const s of members) perTier.set(s.tier, (perTier.get(s.tier) ?? 0) + 1);
    const seen = new Map<number, number>();
    const placed = members
      .map((s) => {
        const k = seen.get(s.tier) ?? 0;
        seen.set(s.tier, k + 1);
        return { s, at: (k + 0.5) / perTier.get(s.tier)! };
      })
      .sort((a, b) => a.at - b.at || b.s.tier - a.s.tier);
    // Each ship gets an arc by its size; spare room is shared out so the ring stays even.
    const scale = (2 * Math.PI) / used;
    let a = -Math.PI / 2 + (ring % 2 === 0 ? Math.PI / members.length : 0);
    const angleOf = new Map<Ship, number>();
    for (const { s } of placed) {
      const arc = spacingOf(s) * scale;
      angleOf.set(s, a + arc / 2);
      a += arc;
    }
    // Slots stay in formation order (followers[i] gets slots[i]).
    for (const s of members) {
      const t = angleOf.get(s)!;
      slots.push({ x: Math.cos(t) * radius, y: Math.sin(t) * radius, ring });
    }
    prevRadius = radius;
    prevSpacing = biggest;
  }
  return slots;
}

/**
 * "Original": ships fill rings around the leader. Each ring holds one tier, spaced
 * to fit that tier, and a ring that isn't full spreads its ships evenly.
 * With only tier-1 ships this gives rings of 6, 12, 18...
 */
function originalSlots(leader: Ship, followers: Ship[]) {
  const slots: Slot[] = [];
  let ring = 0;
  let prevRadius = 0;
  let prevSpacing = spacingOf(leader);
  let i = 0;
  while (i < followers.length) {
    ring++;
    const tier = followers[i].tier;
    const spacing = spacingOf(followers[i]);
    const radius = prevRadius + (prevSpacing + spacing) / 2;
    const capacity = Math.max(1, Math.floor((2 * Math.PI * radius) / spacing));
    let n = 0;
    while (i + n < followers.length && n < capacity && followers[i + n].tier === tier) n++;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + (ring % 2 === 0 ? Math.PI / n : 0) - Math.PI / 2;
      slots.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius, ring });
    }
    i += n;
    prevRadius = radius;
    prevSpacing = spacing;
  }
  return slots;
}

/** Remember where the leader is this step. Starts fresh when the leader changes. */
function recordTrail(fleet: Fleet, leader: Ship, dt: number) {
  const sample = { x: leader.x, y: leader.y, vx: leader.vx, vy: leader.vy, angle: leader.angle, aim: fleet.aim ?? leader.angle, boosting: leader.thrust === 'boost' };
  if (fleet.trailLeaderId !== leader.id) {
    fleet.trail = [];
    fleet.trailLeaderId = leader.id;
  }
  fleet.trail.push(sample);
  const keep = Math.ceil(CONFIG.followDelayMaxTotal / dt) + 1;
  if (fleet.trail.length > keep) fleet.trail.splice(0, fleet.trail.length - keep);
}

/** Where the leader was `delay` seconds ago (or as far back as we remember). */
function trailAt(fleet: Fleet, delay: number, dt: number): LeaderSample {
  const back = Math.min(Math.round(delay / dt), fleet.trail.length - 1);
  return fleet.trail[fleet.trail.length - 1 - back];
}

// ---------- Update ----------

export function updateGame(state: GameState, controls: Controls, dt: number, spawnDistance: number) {
  state.time += dt;
  state.aim = { x: controls.aimX, y: controls.aimY };
  // Energy beams with nothing in the way reach this far (spawnDistance is half the screen's diagonal plus a margin).
  state.beamReach = CONFIG.guns.types.energy.reachScreens * 2 * Math.max(100, spawnDistance - CONFIG.spawnMargin);
  updateEffects(state, dt);
  updateDebris(state, dt);
  // After the end, the world keeps going for a moment so you see your flagship go up; then it stops.
  if (state.gameOver && state.time - state.gameOverAt >= CONFIG.death.screenDelay) return;
  if (!state.gameOver) state.survived += dt;
  // Time Dilation: everything except your fleet runs slow (enemies, their shots and skills).
  state.timeDilation = Math.max(0, state.timeDilation - dt);
  const edt = state.timeDilation > 0 ? dt * CONFIG.timeDilation.slowTo : dt;
  const dtOf = (s: Ship) => (s.team === 'player' ? dt : edt);
  state.dashCooldown = Math.max(0, state.dashCooldown - dt);
  for (const f of [state.playerFleet, ...state.enemyFleets]) f.dashTime = Math.max(0, f.dashTime - (f.team === 'player' ? dt : edt));

  updatePlayerLeader(state, controls, dt);
  updateReinforcements(state, dt);
  for (const fleet of [state.playerFleet, ...state.enemyFleets]) updateFleet(state, fleet, fleet.team === 'player' ? dt : edt);
  updateSkills(state, controls, dt);
  updateEliteSkills(state, edt);
  updateScrambled(state, dt);
  updateHijacked(state, dt);
  updateMerges(state, dt);
  separateShips(state, dt);

  const fleetSlow = parasiteSlow(state);
  for (const s of state.ships) {
    // Frozen enemies hang still (Freeze skill). Your frozen ships can still move, but not shoot.
    // A Leviathan is only slowed (CONFIG.leviathan.freezeSlow).
    const slowed = s.leviathan && s.frozen > 0 ? CONFIG.leviathan.freezeSlow : 1;
    if (s.hitFlash) s.hitFlash = Math.max(0, s.hitFlash - dt);
    if (s.frozen > 0) {
      s.frozen = Math.max(0, s.frozen - dt);
      if (s.team === 'enemy' && !s.leviathan) {
        s.vx = s.vy = 0;
        continue;
      }
    }
    // Parasites latched onto your ships slow your whole fleet.
    const k = slowed * (s.team === 'player' ? fleetSlow : 1);
    s.x += s.vx * dtOf(s) * k;
    s.y += s.vy * dtOf(s) * k;
    for (let i = 0; i < s.gunTimers.length; i++) s.gunTimers[i] -= dtOf(s);
  }
  updateShipTilt(state, dt);
  // A Leviathan's body follows where its head went.
  for (const s of state.ships)
    if (s.leviathan) {
      followHead(s.leviathan, s.x, s.y, s.angle);
      tickRift(s.leviathan, dtOf(s));
      updateFins(s.leviathan, dtOf(s));
      updatePieceRoll(s.leviathan, dtOf(s));
      updateBodyHits(state, s, dtOf(s));
      updateFlashes(s.leviathan, dtOf(s));
    }

  updateEnergyBeams(state, dt, edt);
  updateBullets(state, dt, edt);
  updateLeviathanAttacks(state, edt);
  removeDeadShips(state);
  updateWrecks(state, dt);
  updateLootFountains(state, dt);
  updateLoot(state, dt);
  startMerges(state);
  promoteFlagship(state);
  if (state.gameOver) return;
  updateWaves(state, dt, spawnDistance);
  updateSensorGlitch(state, dt);
  updateRescue(state, dt, spawnDistance);
  updateAllies(state, dt);
  if (state.bossIntro) updateBossIntro(state, dt, spawnDistance);
  maybeSendReinforcements(state, spawnDistance);
  // A level-up shows its cards after a short delay, so the kill that caused it can play out first.
  if (!state.cards && state.pendingLevels > 0) {
    state.cardDelay += dt;
    if (state.cardDelay >= CONFIG.levels.cardDelay && state.time >= state.cardWaitUntil) {
      state.cardDelay = 0;
      state.cards = drawCards(state);
    }
  }

  const fleet = state.playerFleet;
  state.maxFleetSize = Math.max(state.maxFleetSize, fleetValue(fleet));
  for (const s of fleet.members) state.maxTier = Math.max(state.maxTier, s.tier);
  unlockSlots(state);
  state.zoom = zoomFor(state);
  if (fleet.members.length === 0) {
    state.gameOver = true;
    state.gameOverAt = state.time;
    state.history.push({ time: state.survived, wave: state.wave, value: 0 });
    addSound(state, 'sfx.gameover', { x: 0, y: 0 }, 1, 1, true);
  }
}

/** Steer a ship's velocity toward a desired velocity, limited by its acceleration. */
function steer(ship: Ship, wantVx: number, wantVy: number, accel: number, dt: number) {
  const dvx = wantVx - ship.vx;
  const dvy = wantVy - ship.vy;
  const len = Math.hypot(dvx, dvy);
  const maxStep = accel * dt;
  if (len <= maxStep) {
    ship.vx = wantVx;
    ship.vy = wantVy;
  } else {
    ship.vx += (dvx / len) * maxStep;
    ship.vy += (dvy / len) * maxStep;
  }
}

/** Speed factor for moving in direction (mx, my) while facing `angle`: faster forward, slower backward. */
function directionFactor(angle: number, mx: number, my: number) {
  const ds = CONFIG.directionalSpeed;
  // 1 = moving straight ahead, 0 = sideways, -1 = backing straight away.
  const dot = mx * Math.cos(angle) + my * Math.sin(angle);
  return dot >= 0 ? 1 + (ds.forward - 1) * dot : 1 + (1 - ds.backward) * dot;
}

/** How much faster a fleet moves right now because of a dash (fades from its start power to 1×). */
function dashMultiplier(fleet: Fleet) {
  if (fleet.dashTime <= 0) return 1;
  return 1 + (fleet.dashPower - 1) * (fleet.dashTime / CONFIG.dash.duration);
}

function updatePlayerLeader(state: GameState, c: Controls, dt: number) {
  const ship = controlledShip(state);
  if (!ship || ship.dead) return;
  const fleet = state.playerFleet;
  const t = typeOf(ship);
  const len = Math.hypot(c.moveX, c.moveY);
  let mx = len > 0 ? c.moveX / len : 0;
  let my = len > 0 ? c.moveY / len : 0;
  if (c.dash && state.dashCooldown <= 0) startDash(state, fleet, ship, mx, my);
  // Dashing without steering keeps going in the dash direction.
  if (fleet.dashTime > 0 && len === 0) {
    mx = fleet.dashX;
    my = fleet.dashY;
  }
  const steering = mx !== 0 || my !== 0;
  // Boost only counts while you're actually steering somewhere. A dash outdoes it.
  const boosting = spendBoostStamina(state, ship, c.boost && len > 0, dt);
  const mul = Math.max(boosting ? t.boostMultiplier * state.bonus.boostSpeed : 1, dashMultiplier(fleet));
  const speed = t.maxSpeed * state.bonus.speed * mul * directionFactor(ship.angle, mx, my);
  steer(ship, mx * speed, my * speed, t.accel * mul, dt);
  if (boosting && ship.thrust !== 'boost') addSound(state, 'sfx.boost', ship, ship.tier);
  // A dash doesn't change the thrusters (only Shift boost does).
  ship.thrust = boosting ? 'boost' : steering ? 'move' : 'idle';
  // The fleet faces the cursor: the flagship at its own (tier) turn speed, wingmen at theirs.
  fleet.aim = Math.atan2(c.aimY - ship.y, c.aimX - ship.x);
  ship.angle = turnToward(ship.angle, fleet.aim, ship.stats.turnRate * dt);
  // Turrets follow the cursor even when not firing.
  fireGuns(state, ship, dt, c.aimX, c.aimY, 'player', c.fire && !ship.merge && ship.frozen <= 0);
}

/**
 * Shift boost drains stamina while held and refills after a short rest. Running
 * dry locks boost until the bar is partly refilled, so it doesn't stutter on and off.
 * Returns whether the ship boosts this step.
 */
function spendBoostStamina(state: GameState, ship: Ship, wants: boolean, dt: number) {
  const b = CONFIG.boost;
  if (wants && !state.boostLocked && state.boostStamina > 0) {
    // Bigger ships have more boost time.
    const duration = b.duration * b.durationPerTier ** (ship.tier - 1) * state.bonus.stamina;
    state.boostStamina = Math.max(0, state.boostStamina - dt / duration);
    state.boostRest = 0;
    if (state.boostStamina === 0) state.boostLocked = true;
    return true;
  }
  state.boostRest += dt;
  if (state.boostRest >= b.rechargeDelay) state.boostStamina = Math.min(1, state.boostStamina + dt / b.rechargeTime);
  if (state.boostStamina >= b.restartAt) state.boostLocked = false;
  return false;
}

/**
 * Space: every ship in the fleet is kicked to 8× speed at once (more when
 * zoomed out), in the direction you're steering or where you face, fading back
 * over half a second.
 */
function startDash(state: GameState, fleet: Fleet, leader: Ship, mx: number, my: number) {
  const d = CONFIG.dash;
  if (mx === 0 && my === 0) {
    mx = Math.cos(leader.angle);
    my = Math.sin(leader.angle);
  }
  // Zoomed out, the screen shows more of the world, so the dash gets stronger to match.
  const zoomScale = d.scaleWithZoom ? CONFIG.zoomSteps[0].zoom / (state.zoom * detailFactor(state)) : 1;
  fleet.dashPower = 1 + (d.speedMultiplier - 1) * zoomScale;
  const speed = typeOf(leader).maxSpeed * state.bonus.speed * directionFactor(leader.angle, mx, my) * fleet.dashPower;
  fleet.dashTime = d.duration;
  fleet.dashHits = new Set();
  fleet.dashX = mx;
  fleet.dashY = my;
  state.dashCooldown = d.cooldown;
  for (const s of fleet.members) {
    if (isMergePart(s)) continue;
    s.vx = mx * speed;
    s.vy = my * speed;
  }
  addSound(state, 'sfx.dash', leader, leader.tier);
}

/** A direction (radians) and how far either side of it a ship may aim. */
export interface FireArc {
  center: number;
  half: number;
}

/** Nearest enemy within `maxDist` (and inside `arc`, if given). */
export function findNearestEnemy(state: GameState, ship: Ship, maxDist: number, arc?: FireArc): Ship | null {
  let best: Ship | null = null;
  let bestD = maxDist * maxDist;
  for (const real of state.ships) {
    if (real.team === ship.team || real.dead || real.merge) continue;
    // A cloaked ship can't be seen: aim at where it was last seen instead.
    const other = real.ghost ?? real;
    const d = distSq(ship.x, ship.y, other.x, other.y);
    if (d >= bestD) continue;
    if (arc && Math.abs(wrapAngle(Math.atan2(other.y - ship.y, other.x - ship.x) - arc.center)) > arc.half) continue;
    bestD = d;
    best = other;
  }
  return best;
}

function updateFleet(state: GameState, fleet: Fleet, dt: number) {
  const leader = fleet.leader;
  if (!leader) return;
  if (fleet.team === 'enemy') updateEnemyLeader(state, leader, dt);
  recordTrail(fleet, leader, dt);

  // Ships flying into a merge are steered by updateMerges instead.
  const followers = formationOrder(fleet.members.filter((s) => s !== leader && !isMergePart(s)));
  // A swarm chevron keeps its V shape; other fleets fly in rings.
  const slots = fleet.swarm || fleet.fixedSlots ? [] : formationSlots(state.formationMode, leader, followers);
  followers.forEach((ship, i) => {
    const t = typeOf(ship);
    const q = ship.quirk;
    const speedMul = ship.team === 'enemy' ? CONFIG.enemySpeedMultiplier : 1;
    const fixed = fleet.fixedSlots?.get(ship.id);
    const chevron = fleet.swarm ? (fleet.swarm.slots.get(ship.id) ?? { x: 0, y: 0, row: 0 }) : fleet.fixedSlots ? { x: fixed?.x ?? 0, y: fixed?.y ?? 0, row: 0 } : null;
    const ring = chevron ? chevron.row + 1 : slots[i].ring;
    // React to where the leader was a moment ago. Outer rings react later,
    // so turns ripple outward through the formation.
    // During a dash everyone follows the leader with no delay, so the formation stays together.
    const dashing = fleet.dashTime > 0;
    // A called ally's ships hold their places tightly (bodyguards stay at their flagship's side): no delay.
    const tight = !!ship.allyOf;
    const delay = dashing || tight ? 0 : CONFIG.followDelay + (ring - 1) * CONFIG.followDelayPerRing + q.delay;
    const past = trailAt(fleet, delay, dt);
    const off = chevron ? (fleet.fixedHeading !== undefined ? turned(chevron, fleet.fixedHeading) : chevronSpot(chevron, past)) : slots[i];
    // Each ship drifts gently around its spot in its own slow loop.
    const driftX = Math.sin(state.time * q.speedX * Math.PI * 2 + q.phaseX) * CONFIG.driftAmount;
    const driftY = Math.sin(state.time * q.speedY * Math.PI * 2 + q.phaseY) * CONFIG.driftAmount;
    // Fly toward the spot, matching the (delayed) leader's speed.
    const tx = past.x + off.x + driftX - ship.x;
    const ty = past.y + off.y + driftY - ship.y;
    const stiffness = tight ? CONFIG.allies.formationStiffness : CONFIG.followStiffness;
    let wantVx = past.vx + tx * stiffness;
    let wantVy = past.vy + ty * stiffness;
    const wantLen = Math.hypot(wantVx, wantVy);
    // Your fleet's speed and boost-speed bonuses (equipment) apply to every ship in it.
    const yours = ship.team === 'player';
    const boostMul = Math.max(past.boosting ? t.boostMultiplier * (yours ? state.bonus.boostSpeed : 1) : 1, dashMultiplier(fleet));
    let maxV = t.maxSpeed * speedMul * (yours ? state.bonus.speed : 1) * 1.5 * boostMul;
    // Allies keep up with their leader however fast it escorts you (like the leader catching up with you).
    if (tight) maxV = Math.max(maxV, Math.hypot(past.vx, past.vy) * 1.15 + Math.hypot(tx, ty) * 1.5);
    if (wantLen > maxV) {
      wantVx *= maxV / wantLen;
      wantVy *= maxV / wantLen;
    }
    steer(ship, wantVx, wantVy, t.accel * boostMul * (tight ? CONFIG.allies.catchUpAccel : 1), dt);
    const moving = Math.hypot(ship.vx, ship.vy) > MOVING_SPEED;
    // When the leader boosts, the whole formation boosts to keep up (a dash doesn't change the thrusters).
    ship.thrust = !moving ? 'idle' : past.boosting ? 'boost' : 'move';
    // With nothing to shoot, face where the fleet wanted to face (your fleet: toward the cursor), swaying a little.
    // Each ship turns at its own speed, so small ships don't wait for a slow, big leader.
    const sway = Math.sin(state.time * q.speedX * Math.PI * 2 + q.phaseY) * CONFIG.idleSway;
    // Only shoot at things roughly where the fleet aims right now (your fleet: the cursor; others: the leader's facing).
    const arcDeg = ship.team === 'enemy' ? CONFIG.enemyFireArc : CONFIG.allyFireArc;
    // A called ally's ships shoot at what you're attacking, whichever way they face.
    if (ship.allyOf) aimAndShoot(state, ship, dt, past.aim + sway, undefined, allyTarget(state));
    else aimAndShoot(state, ship, dt, past.aim + sway, { center: fleet.aim ?? leader.angle, half: (arcDeg * Math.PI) / 180 });
  });
}

/** How far away a ship opens fire by default: its tier's range, longer for enemy and ally ships with missile guns (defaultGunReach). */
function defaultReach(ship: Ship) {
  const longMissiles = (ship.team === 'enemy' || !!ship.allyOf) && gunsOf(ship).some((g) => g.type === 'explosive');
  return ship.stats.range * (longMissiles ? CONFIG.guns.types.explosive.enemyTargetRange : 1);
}

/** How far away a ship picks targets: its default reach, or its longest gun's own range (set in ShipArt) if longer. */
function shipReach(ship: Ship) {
  let reach = defaultReach(ship);
  for (const g of gunsOf(ship)) if (g.range && g.range > reach) reach = g.range;
  return reach;
}

/**
 * AI: turn toward the nearest enemy in range and shoot. Otherwise face `idleAngle`.
 * With an `arc`, only targets inside it count and the ship never turns outside it.
 */
function aimAndShoot(state: GameState, ship: Ship, dt: number, idleAngle: number, arc?: FireArc, prefer?: Ship | null) {
  ship.target = null;
  // Frozen ships can't aim; scrambled ones turn and shoot at random (updateScrambled).
  if (ship.frozen > 0 || ship.scrambled > 0) return;
  // An elite holds still while its laser warning shows, so the warning line is where the beam will go.
  if (ship.elite && ship.elite.laserCharge > 0) return;
  // Merging ships hold fire.
  // Enemy ships with missile (explosive) guns open fire from farther away.
  // (Called allies too: they fire missiles from beside you.)
  const reach = shipReach(ship);
  // A preferred target (a called ally: what you're attacking) when it's in reach; otherwise the nearest.
  const preferred = prefer && !prefer.dead && distSq(prefer.x, prefer.y, ship.x, ship.y) <= reach * reach ? prefer : null;
  const target = ship.merge ? null : (preferred ?? findNearestEnemy(state, ship, reach, arc));
  ship.target = target;
  if (!target) {
    ship.angle = turnToward(ship.angle, idleAngle, ship.stats.turnRate * dt);
    restTurrets(ship, dt);
    return;
  }
  const enemy = ship.team === 'enemy';
  let aimX = target.x;
  let aimY = target.y;
  if (enemy ? CONFIG.enemyLeadsTargets : CONFIG.allyLeadsTargets) {
    // Aim where the target will be when the bullet arrives.
    const travel = Math.hypot(target.x - ship.x, target.y - ship.y) / ship.stats.bulletSpeed;
    aimX += target.vx * travel;
    aimY += target.vy * travel;
  }
  let want = Math.atan2(aimY - ship.y, aimX - ship.x);
  // Aiming ahead of a moving target must not take the ship outside its arc.
  if (arc) want = arc.center + clamp(wrapAngle(want - arc.center), -arc.half, arc.half);
  ship.angle = turnToward(ship.angle, want, ship.stats.turnRate * dt);
  // Each gun fires when it points at the aim point (fixed guns: when the hull does; turrets turn by themselves).
  const mul = enemy ? CONFIG.enemyFireCooldownMultiplier : CONFIG.allyFireCooldownMultiplier;
  const spread = enemy ? CONFIG.enemyAimSpread : CONFIG.allyAimSpread;
  fireGuns(state, ship, dt, aimX, aimY, 'ai', true, spread, mul);
}

/** A chevron spot (behind the leader) turned to where the leader is heading. */
function chevronSpot(spot: { x: number; y: number }, past: LeaderSample) {
  return turned(spot, Math.hypot(past.vx, past.vy) > MOVING_SPEED ? Math.atan2(past.vy, past.vx) : past.angle);
}

/** A place (x forward, y right) turned to a heading. */
function turned(spot: { x: number; y: number }, heading: number) {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return { x: spot.x * c - spot.y * s, y: spot.x * s + spot.y * c };
}

function updateEnemyLeader(state: GameState, ship: Ship, dt: number) {
  if (ship.leviathan) {
    // Dying: its death plays out instead (leviathanDeath.ts).
    if (ship.leviathan.dying) return updateLeviathanDeath(state, ship, dt);
    updateOrbSpawning(state, ship, ship.leviathan, dt);
    return updateLeviathanAI(state, ship, dt);
  }
  if (ship.parasite) return updateParasite(state, ship, dt);
  if (ship.rescueOf) return updateRescueLeader(state, ship, dt, steer, (st, sh, d, angle) => aimAndShoot(st, sh, d, angle), findNearestEnemy, typeOf(ship).accel);
  const t = typeOf(ship);
  const speed = t.maxSpeed * CONFIG.enemySpeedMultiplier;
  // A raider goes for the rescue it was sent against (rescueRun.ts), whatever else is near.
  const target = ((ship.raider || ship.rescueAttacker) && ship.team === 'enemy' && raidTarget(state, ship)) || findNearestEnemy(state, ship, Infinity);
  // An ally you called (fight role; its default behaviour, "escort"): it keeps a spot beside your
  // fleet and shoots at what you're attacking (allyTarget), keeping up with boosts and dashes and
  // warping back if left far behind. (Other behaviours, like a rear guard, may come later.)
  const me = ship.allyOf ? controlledShip(state) : null;
  if (me) {
    const A = CONFIG.allies;
    const dx = me.x - ship.x;
    const dy = me.y - ship.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > A.warpBackDistance) return warpAllyBack(state, ship, me);
    return escort(state, ship, me, dt);
  }
  if (!target) {
    steer(ship, 0, 0, t.accel, dt);
    return;
  }
  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const d = Math.hypot(dx, dy) || 1;
  const swarm = ship.fleet.swarm;
  if (swarm) {
    // A swarm chevron doesn't fly straight at you: it heads a little to one side,
    // so it curves in. The angle shrinks as it gets close, so it swirls past and around you.
    const S = CONFIG.swarm;
    const far = clamp(d / swarm.from, 0, 1);
    const off = ((S.curveNear + (S.curveFar - S.curveNear) * far) * Math.PI) / 180;
    const heading = Math.atan2(dy, dx) + off * swarm.turn;
    steer(ship, Math.cos(heading) * speed, Math.sin(heading) * speed, t.accel, dt);
    aimAndShoot(state, ship, dt, heading);
    ship.thrust = Math.hypot(ship.vx, ship.vy) > MOVING_SPEED ? 'move' : 'idle';
    return;
  }
  // Elites keep their distance and circle (they have skills to use); others fight by their guns.
  if (!ship.elite) {
    flyTactics(state, ship, target, speed, t.accel, dt);
  } else {
    const nx = dx / d;
    const ny = dy / d;
    if (d > CONFIG.enemyPreferredDistance) {
      steer(ship, nx * speed, ny * speed, t.accel, dt);
    } else {
      const dir = ship.id % 2 ? 1 : -1;
      steer(ship, -ny * speed * 0.6 * dir, nx * speed * 0.6 * dir, t.accel, dt);
    }
  }
  aimAndShoot(state, ship, dt, Math.atan2(dy, dx));
  ship.thrust = Math.hypot(ship.vx, ship.vy) > MOVING_SPEED ? 'move' : 'idle';
}

/**
 * What you're attacking, for called allies: the enemy nearest your aim point (the cursor) within
 * `CONFIG.allies.engageRange` of your flagship; none there = the enemy nearest your flagship within it.
 */
function allyTarget(state: GameState): Ship | null {
  const me = controlledShip(state);
  if (!me) return null;
  const R = CONFIG.allies.engageRange;
  let best: Ship | null = null;
  let bd = Infinity;
  let near: Ship | null = null;
  let nd = Infinity;
  for (const s of state.ships) {
    if (s.team !== 'enemy' || s.dead || s.merge || s.ghost) continue;
    const dMe = distSq(s.x, s.y, me.x, me.y);
    if (dMe > R * R) continue;
    const dAim = distSq(s.x, s.y, state.aim.x, state.aim.y);
    if (dAim < bd) [bd, best] = [dAim, s];
    if (dMe < nd) [nd, near] = [dMe, s];
  }
  return best ?? near;
}

/**
 * A called ally's leader, escorting you: it holds a spot beside your fleet (on the side it's on,
 * across from where you aim, just clear of your fleet's edge), matching your speed and catching up
 * faster than you, and shoots at what you're attacking (allyTarget). Its ships keep their places around it.
 */
function escort(state: GameState, ship: Ship, me: Ship, dt: number) {
  const A = CONFIG.allies;
  const t = typeOf(ship);
  // Its spot: picked once (the way it is from you when it arrives) and kept, so it doesn't swing
  // round you when you turn.
  if (ship.escortAngle === undefined || !Number.isFinite(ship.escortAngle)) ship.escortAngle = Math.atan2(ship.y - me.y, ship.x - me.x);
  // Its formation turns on the spot (around its flagship) to face where you aim, at a steady pace,
  // so ships flanking its flagship stay at its sides.
  const aimAt = Math.atan2(state.aim.y - me.y, state.aim.x - me.x);
  if (ship.fleet.fixedHeading === undefined) ship.fleet.fixedHeading = aimAt;
  else {
    const turn = wrapAngle(aimAt - ship.fleet.fixedHeading);
    const most = ((A.formationTurnRate * Math.PI) / 180) * dt;
    ship.fleet.fixedHeading = wrapAngle(ship.fleet.fixedHeading + Math.max(-most, Math.min(most, turn)));
  }
  // Just clear of your fleet, but well inside the screen (fleets may overlap a little; ships push apart).
  const v0 = state.view;
  const onScreen = v0.w > 0 ? Math.min(v0.w, v0.h) * A.escortScreenShare : Infinity;
  const out = Math.min(fleetRadius(state.playerFleet) + fleetRadius(ship.fleet) + A.escortGap, Math.max(fleetRadius(state.playerFleet) + ship.stats.radius, onScreen));
  const spotX = me.x + Math.cos(ship.escortAngle) * out;
  const spotY = me.y + Math.sin(ship.escortAngle) * out;
  const dx = spotX - ship.x;
  const dy = spotY - ship.y;
  const d = Math.hypot(dx, dy);
  // Your velocity plus a pull toward the spot, faster the further off it is.
  let vx = me.vx + dx * A.escortStiffness;
  let vy = me.vy + dy * A.escortStiffness;
  const most = Math.max(t.maxSpeed, Math.hypot(me.vx, me.vy) * 1.15 + d * 1.5);
  const v = Math.hypot(vx, vy);
  if (v > most) {
    vx *= most / v;
    vy *= most / v;
  }
  steer(ship, vx, vy, t.accel * A.catchUpAccel, dt);
  const speed = Math.hypot(ship.vx, ship.vy);
  ship.thrust = speed > t.maxSpeed * 1.2 ? 'boost' : speed > MOVING_SPEED ? 'move' : 'idle';
  // Nothing to shoot: face where you aim.
  aimAndShoot(state, ship, dt, Math.atan2(state.aim.y - me.y, state.aim.x - me.x), undefined, allyTarget(state));
}

/** How far a fleet's ships spread from its leader (game pixels, their own size included). */
function fleetRadius(fleet: Fleet) {
  const l = fleet.leader;
  if (!l) return 0;
  let r = l.stats.radius;
  for (const m of fleet.members) r = Math.max(r, Math.hypot(m.x - l.x, m.y - l.y) + m.stats.radius);
  return r;
}

/** What an enemy ship fights with: energy guns (it holds off), missiles (it fires and backs off), or plain guns (fly-bys). */
function tacticOf(ship: Ship): 'standoff' | 'skirmish' | 'flyby' {
  const guns = gunsOf(ship);
  if (guns.some((g) => g.type === 'energy')) return 'standoff';
  if (guns.some((g) => g.type === 'explosive')) return 'skirmish';
  return 'flyby';
}

/**
 * An enemy leader (its fleet follows in formation) moving by its guns (CONFIG.enemyTactics):
 * gun ships make fly-by passes beside your fleet; energy ships hold at their range, fanned out
 * around you; missile ships close in to fire, then back off while their missiles reload. Never
 * closer than the two fleets' edges plus a margin, so they don't fly into your formation.
 */
function flyTactics(state: GameState, ship: Ship, target: Ship, speed: number, accel: number, dt: number) {
  const A = CONFIG.enemyTactics;
  const tactic = tacticOf(ship);
  const reach = shipReach(ship);
  // Your whole fleet, not just the ship it targets: its formation's edge.
  const them = target.fleet.leader ?? target;
  const clear = fleetRadius(target.fleet) + fleetRadius(ship.fleet) + A.margin;
  if (tactic === 'flyby') {
    // A run past them: aim for a point beside and beyond them; once well past, turn for a run the other way.
    let run = ship.run;
    const ux = run ? Math.cos(run.dir) : 0;
    const uy = run ? Math.sin(run.dir) : 0;
    const past = run ? (ship.x - them.x) * ux + (ship.y - them.y) * uy : Infinity;
    if (!run || past > A.overshoot * reach) {
      run = ship.run = { dir: Math.atan2(them.y - ship.y, them.x - ship.x), side: run ? -run.side : ship.id % 2 ? 1 : -1 };
    }
    const cx = Math.cos(run.dir);
    const cy = Math.sin(run.dir);
    const pass = Math.max(clear, A.passDistance * reach);
    const ahead = A.overshoot * reach + 60;
    const wx = them.x + cx * ahead - cy * pass * run.side;
    const wy = them.y + cy * ahead + cx * pass * run.side;
    const d = Math.hypot(wx - ship.x, wy - ship.y) || 1;
    steer(ship, ((wx - ship.x) / d) * speed, ((wy - ship.y) / d) * speed, accel, dt);
    return;
  }
  ship.run = undefined;
  let dist: number;
  let bearing = Math.atan2(ship.y - them.y, ship.x - them.x);
  if (tactic === 'standoff') {
    dist = Math.max(clear, A.standoff * reach);
    // Fan out: edge away from other energy ships holding off around the same fleet.
    const fan = (A.fanAngle * Math.PI) / 180;
    for (const o of state.ships) {
      if (o === ship || o.team !== ship.team || o.dead || !o.fleet || o.fleet.leader !== o || o.elite || tacticOf(o) !== 'standoff') continue;
      const ob = Math.atan2(o.y - them.y, o.x - them.x);
      const diff = wrapAngle(bearing - ob);
      if (Math.abs(diff) < fan) bearing += Math.sign(diff || (ship.id < o.id ? 1 : -1)) * (fan - Math.abs(diff)) * Math.min(1, dt * 2);
    }
  } else {
    // How far through reloading its missile guns are: just fired = 1, ready = 0.
    let reload = 0;
    gunsOf(ship).forEach((g, i) => {
      if (g.type === 'explosive') reload = Math.max(reload, clamp((ship.gunTimers[i] ?? 0) / (g.interval * CONFIG.enemyFireCooldownMultiplier), 0, 1));
    });
    dist = Math.max(clear, (A.fireDistance + (A.reloadDistance - A.fireDistance) * reload) * reach);
  }
  // Onto its spot, keeping up with them.
  const sx = them.x + Math.cos(bearing) * dist;
  const sy = them.y + Math.sin(bearing) * dist;
  let vx = them.vx + (sx - ship.x) * A.stiffness;
  let vy = them.vy + (sy - ship.y) * A.stiffness;
  const v = Math.hypot(vx, vy);
  if (v > speed) {
    vx *= speed / v;
    vy *= speed / v;
  }
  steer(ship, vx, vy, accel, dt);
}

/**
 * Hijack a ship for `duration` seconds: it leaves its fleet and fights alone for
 * the other side (it flies at and shoots its old allies), then switches back.
 */
export function hijackShip(state: GameState, s: Ship, duration: number) {
  // Reinforcements on their way (immune) can't be taken over.
  if (s.hijacked > 0 || s.merge || s.dead || s.immune > 0 || s.leviathan || s.parasite || isGuest(s)) return;
  const from = s.team;
  leaveFleet(state, s);
  // On its own, it flies and fights like a lone enemy fighter does (updateEnemyLeader).
  const solo = newFleet('enemy');
  solo.leader = s;
  solo.members.push(s);
  s.fleet = solo;
  state.enemyFleets.push(solo);
  s.team = from === 'player' ? 'enemy' : 'player';
  s.hijackedFrom = from;
  s.hijacked = duration;
  s.ghost = null;
}

/**
 * The most a ship of this tier banks and pitches (degrees, CONFIG.volume): full up to tier 2, then
 * each tier `perTier` of the one before, never below minBank / minPitch.
 */
export function tiltLimits(tier: number) {
  const V = CONFIG.volume;
  const k = V.perTier ** Math.max(0, tier - V.smallerFromTier + 1);
  return { bank: Math.max(V.minBank, V.maxBank * k), pitch: Math.max(V.minPitch, V.maxPitch * k) };
}

/** The tilt drawing step for a tier (radians): CONFIG.volume.step, finer for big tiers (at least 3 steps each way). */
export function tiltStep(tier: number) {
  const most = tiltLimits(tier);
  return (Math.min(CONFIG.volume.step, most.bank / 3, most.pitch) * Math.PI) / 180;
}

/**
 * Each ship's 3D tilt for drawing (CONFIG.volume): it banks into turns (turning right = its right
 * side dips) and pitches its nose up while speeding up, down while slowing. Just for looks.
 */
function updateShipTilt(state: GameState, dt: number) {
  if (dt <= 0) return;
  const V = CONFIG.volume;
  const rad = Math.PI / 180;
  const k = Math.min(1, V.response * dt);
  for (const s of state.ships) {
    if (s.leviathan || s.parasite) continue;
    const turn = wrapAngle(s.angle - s.lastAngle) / dt;
    const forward = s.vx * Math.cos(s.angle) + s.vy * Math.sin(s.angle);
    const accel = (forward - s.lastForward) / dt;
    s.lastAngle = s.angle;
    s.lastForward = forward;
    // How much of its full bank and pitch (−1..1); a slow-turning big ship reaches full bank at its own top turning speed.
    const topTurn = Math.min(1, (s.stats.turnRate * V.bankPerTurn) / V.maxBank);
    const bankShare = clamp((turn * V.bankPerTurn) / V.maxBank / topTurn, -1, 1);
    const pitchShare = clamp(((accel / 100) * V.pitchPerAccel) / V.maxPitch, -1, 1);
    const most = tiltLimits(s.tier);
    const bank = bankShare * most.bank * rad;
    const pitch = pitchShare * most.pitch * rad;
    s.bank += (bank - s.bank) * k;
    s.pitch += (pitch - s.pitch) * k;
  }
}

/** Take a ship out of its fleet (a new leader takes over if it was leading). */
function leaveFleet(state: GameState, s: Ship) {
  const fleet = s.fleet;
  fleet.members = fleet.members.filter((m) => m !== s);
  if (fleet.leader === s) fleet.leader = pickNewLeader(fleet, s);
  if (fleet === state.playerFleet && fleet.leader) addSound(state, 'sfx.command', s, 1, 1, true);
}

/** Hijacked ships count down; when it ends they switch back (yours rejoin your fleet). */
function updateHijacked(state: GameState, dt: number) {
  for (const s of state.ships) {
    if (s.hijacked <= 0 || s.dead) continue;
    s.hijacked -= dt;
    if (s.hijacked > 0) continue;
    s.hijacked = 0;
    s.team = s.hijackedFrom ?? s.team;
    if (s.hijackedFrom === 'player' && !state.gameOver) {
      leaveFleet(state, s);
      s.fleet = state.playerFleet;
      state.playerFleet.members.push(s);
    }
    s.hijackedFrom = null;
  }
}

/**
 * Scrambled ships (Scramble skill) ignore their orders: each turns toward a
 * random direction (a new one every CONFIG.scramble.changeEvery seconds), drifts
 * that way, and fires wherever it happens to face.
 */
function updateScrambled(state: GameState, dt: number) {
  const S = CONFIG.scramble;
  for (const s of state.ships) {
    if (s.scrambled <= 0) continue;
    s.scrambled = Math.max(0, s.scrambled - dt);
    if (s.frozen > 0 || s.merge) continue;
    s.scrambleTimer -= dt;
    if (s.scrambleTimer <= 0) {
      s.scrambleTimer = S.changeEvery;
      s.scrambleAngle = Math.random() * Math.PI * 2;
    }
    const t = typeOf(s);
    s.angle = turnToward(s.angle, s.scrambleAngle, s.stats.turnRate * 2 * dt);
    const speed = t.maxSpeed * S.scrambledSpeed * (s.team === 'enemy' ? CONFIG.enemySpeedMultiplier : 1);
    steer(s, Math.cos(s.angle) * speed, Math.sin(s.angle) * speed, t.accel, dt);
    // Shoots wherever it faces.
    const enemy = s.team === 'enemy';
    const mul = enemy ? CONFIG.enemyFireCooldownMultiplier : CONFIG.allyFireCooldownMultiplier;
    const ahead = s.stats.range;
    fireGuns(state, s, dt, s.x + Math.cos(s.angle) * ahead, s.y + Math.sin(s.angle) * ahead, 'forward', true, enemy ? CONFIG.enemyAimSpread : CONFIG.allyAimSpread, mul);
  }
}

/**
 * Gently push apart ships of the same team that overlap. A fleet's leader is
 * never pushed by its own followers: they move aside instead, so the ship you
 * fly always goes exactly where you steer.
 */
function separateShips(state: GameState, dt: number) {
  const ships = state.ships;
  for (let i = 0; i < ships.length; i++)
    for (let j = i + 1; j < ships.length; j++) {
      const a = ships[i];
      const b = ships[j];
      // A Leviathan is never pushed (its body hits knock ships away instead: leviathan.ts updateBodyHits).
      if (a.team !== b.team || a.merge || b.merge || a.leviathan || b.leviathan || a.parasite || b.parasite) continue;
      // Your ships can pass over/under each other (as if at different heights).
      if (a.team === 'player' && !CONFIG.playerShipsCollide) continue;
      const minD = a.stats.radius + b.stats.radius;
      const d2 = distSq(a.x, a.y, b.x, b.y);
      if (d2 >= minD * minD || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = ((minD - d) / d) * 200 * dt;
      const px = (a.x - b.x) * push;
      const py = (a.y - b.y) * push;
      const sameFleet = a.fleet === b.fleet;
      const aLeads = sameFleet && a.fleet.leader === a;
      const bLeads = sameFleet && b.fleet.leader === b;
      // Normally both share the push. If one is the leader, the other takes all of it.
      const aShare = aLeads ? 0 : bLeads ? 2 : 1;
      const bShare = bLeads ? 0 : aLeads ? 2 : 1;
      a.vx += px * aShare;
      a.vy += py * aShare;
      b.vx -= px * bShare;
      b.vy -= py * bShare;
    }
}

/** A ship's guns, with its gun timers and turret angles set up the first time (all its guns start in step). */
function shipGuns(ship: Ship) {
  const guns = gunsOf(ship);
  if (ship.gunTimers.length !== guns.length) {
    const start = Math.random() * 0.5;
    ship.gunTimers = guns.map(() => start);
    ship.gunAim = guns.map((g) => g.angle);
  }
  return guns;
}

/** Turrets with nothing to aim at turn back to their resting direction. */
function restTurrets(ship: Ship, dt: number) {
  shipGuns(ship).forEach((g, i) => {
    if (g.turret) ship.gunAim[i] = turnToward(ship.gunAim[i], g.angle, g.turnRate * dt);
  });
}

/**
 * Turn turrets toward (aimX, aimY) (within their arc) and, if `trigger`, fire every gun
 * that's ready and pointing at it. Modes: 'player' = the ship you fly (fixed guns fire
 * wherever they point, turrets once they point at the cursor); 'ai' = a gun fires only
 * when it points at the aim point; 'forward' = scrambled, every gun fires wherever it points.
 * `cooldownMul` slows AI firing (CONFIG.enemyFireCooldownMultiplier...).
 */
function fireGuns(
  state: GameState,
  ship: Ship,
  dt: number,
  aimX: number,
  aimY: number,
  mode: 'player' | 'ai' | 'forward',
  trigger: boolean,
  spread = 0,
  cooldownMul = 1,
) {
  const guns = shipGuns(ship);
  const cos = Math.cos(ship.angle);
  const sin = Math.sin(ship.angle);
  // AI ships fire a little irregularly; one random wait and aim error per volley.
  const jitter = mode === 'player' ? 1 : randRange(0.85, 1.15);
  const error = randRange(-spread, spread);
  const fired = new Set<WeaponType>();
  guns.forEach((g, i) => {
    const gx = ship.x + g.x * cos - g.y * sin;
    const gy = ship.y + g.x * sin + g.y * cos;
    const want = Math.atan2(aimY - gy, aimX - gx);
    if (g.turret) {
      const rest = ship.angle + g.angle;
      const goal = g.angle + clamp(wrapAngle(want - rest), -g.arc, g.arc);
      ship.gunAim[i] = turnToward(ship.gunAim[i], goal, g.turnRate * dt);
    }
    if (!trigger || ship.gunTimers[i] > 0) return;
    // AI ships fire each gun only at what's within its range (its own, or the ship's default).
    if (mode === 'ai' && Math.hypot(aimX - gx, aimY - gy) > (g.range ?? defaultReach(ship))) return;
    const dir = ship.angle + (g.turret ? ship.gunAim[i] : g.angle);
    const free = mode === 'forward' || (mode === 'player' && !g.turret);
    if (!free && Math.abs(wrapAngle(want - dir)) >= CONFIG.guns.aimTolerance) return;
    const wait = g.interval * cooldownMul * jitter;
    // Your fleet's fire-rate bonus makes the wait between shots shorter.
    ship.gunTimers[i] = ship.team === 'player' ? wait / state.bonus.fireRate : wait;
    if (g.type === 'energy') fireEnergyGun(state, ship, g, i, error);
    else if (g.type === 'explosive') fireExplosiveGun(state, ship, g, gx, gy, dir + error, aimX, aimY);
    else addBullet(state, ship, gx, gy, dir + error, 'gun', g);
    fired.add(g.type);
  });
  // One sound per weapon type per volley. Your wingmen are quieter than the ship you fly.
  const enemy = ship.team === 'enemy';
  const volume = enemy || ship === controlledShip(state) ? 1 : CONFIG.audio.allyShotVolume;
  for (const type of fired) {
    const sound = type === 'energy' ? 'sfx.laser' : type === 'explosive' ? 'sfx.missile' : enemy ? 'sfx.shoot.enemy' : 'sfx.shoot';
    addSound(state, sound, ship, ship.tier, volume);
  }
}

/** What a gun's kills count as in the statistics: "gun" (ballistic) or "gun-energy"/"gun-explosive"; Hijack for ships you took over. */
function gunSource(ship: Ship, type: WeaponType): DamageSource {
  if (ship.hijackedFrom === 'enemy' && ship.team === 'player') return 'hijack';
  return type === 'ballistic' ? 'gun' : `gun-${type}`;
}

/**
 * An energy gun's shot: a beam that stays on for a while (CONFIG.guns.types.energy.duration),
 * burning whatever it touches. A gun whose beam is still on keeps that beam going instead of
 * starting a second one: the damage it had left is added to the new shot's.
 */
export function fireEnergyGun(state: GameState, ship: Ship, g: GunSpec, gun: number, error: number) {
  const D = CONFIG.guns.types.energy.duration;
  // (Enemies' beams hit harder: they hold back at range.)
  const damage = (ship.power ?? 1) * g.damage * (ship.rescueOf ? CONFIG.rescue.gunDamage : ship.allyOf ? CONFIG.allies.gunDamage : ship.team === 'player' ? state.bonus.damage : CONFIG.guns.types.energy.enemyDamage);
  const old = state.energyBeams.find((b) => b.ship === ship && b.gun === gun);
  if (old) {
    const left = old.dps * Math.max(0, D - old.age);
    old.dps = (left + damage) / D;
    old.age = 0;
    old.error = error;
    return;
  }
  const beam: EnergyBeam = {
    ship,
    gun,
    team: ship.team,
    tier: g.size,
    dps: damage / D,
    source: gunSource(ship, 'energy'),
    error,
    age: 0,
    x: ship.x,
    y: ship.y,
    angle: 0,
    length: 0,
    hit: null,
  };
  state.energyBeams.push(beam);
  traceEnergyBeam(state, beam);
}

/** Put a beam on its gun (where it is and points now) and find the first thing in its way. Returns the ship it touches, if any. */
function traceEnergyBeam(state: GameState, b: EnergyBeam): Ship | null {
  const ship = b.ship;
  const g = shipGuns(ship)[b.gun];
  if (!g) return null;
  const cos = Math.cos(ship.angle);
  const sin = Math.sin(ship.angle);
  b.x = ship.x + g.x * cos - g.y * sin;
  b.y = ship.y + g.x * sin + g.y * cos;
  b.angle = ship.angle + (g.turret ? ship.gunAim[b.gun] : g.angle) + b.error;
  const dx = Math.cos(b.angle);
  const dy = Math.sin(b.angle);
  let best = state.beamReach;
  let target: Ship | null = null;
  // Ships of the other side: their hit shape, or the round Shield bubble (or immunity) around them.
  for (const s of state.ships) {
    if (s.team === b.team || s.dead || s.merge || s.absorbed) continue;
    let t: number | null;
    if (s.shield > 0 || s.immune > 0) {
      const r = s.stats.radius * CONFIG.guns.types.energy.shieldRadius;
      const along = (s.x - b.x) * dx + (s.y - b.y) * dy;
      const side = (s.x - b.x) * dy - (s.y - b.y) * dx;
      t = Math.abs(side) >= r || along + Math.sqrt(r * r - side * side) < 0 ? null : Math.max(0, along - Math.sqrt(r * r - side * side));
    } else t = rayHitsShip(s, b.x, b.y, dx, dy);
    if (t !== null && t < best) [best, target] = [t, s];
  }
  // Force Walls of the other side.
  for (const o of state.skillObjs) {
    if (o.kind !== 'wall' || o.team === b.team || o.age >= o.life || !o.points) continue;
    for (let i = 0; i + 1 < o.points.length; i++) {
      const t = rayHitsSegment(b.x, b.y, dx, dy, o.points[i], o.points[i + 1]);
      if (t !== null && t < best) [best, target] = [t, null];
    }
  }
  b.length = best;
  b.hit = best < state.beamReach ? { x: b.x + dx * best, y: b.y + dy * best } : null;
  b.target = target;
  return target;
}

/** How far along a ray (from x, y going dx, dy) it crosses segment a–b, or null if it doesn't. */
function rayHitsSegment(x: number, y: number, dx: number, dy: number, a: { x: number; y: number }, b: { x: number; y: number }) {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const d = dx * ey - dy * ex;
  if (Math.abs(d) < 1e-9) return null;
  const t = ((a.x - x) * ey - (a.y - y) * ex) / d;
  const u = ((a.x - x) * dy - (a.y - y) * dx) / d;
  return t >= 0 && u >= 0 && u <= 1 ? t : null;
}

/**
 * Energy beams each step: follow their guns, burn what they touch (when it's destroyed, the
 * beam carries on to what's behind next step) and switch off after their time, or when their
 * ship is gone, frozen, merging or changed sides.
 */
export function updateEnergyBeams(state: GameState, dt: number, edt: number) {
  const D = CONFIG.guns.types.energy.duration;
  state.energyBeams = state.energyBeams.filter((b) => {
    const s = b.ship;
    const bdt = b.team === 'player' ? dt : edt;
    b.age += bdt;
    if (b.age >= D || s.dead || s.merge || s.absorbed || s.team !== b.team || s.frozen > 0) return false;
    const target = traceEnergyBeam(state, b);
    // (The point it burns, going the beam's way: the marks find the hull from there.)
    if (target) damageShip(state, target, b.dps * bdt, b.source, b.hit ? { x: b.hit.x, y: b.hit.y, vx: Math.cos(b.angle), vy: Math.sin(b.angle) } : undefined);
    return true;
  });
}

/**
 * An explosive gun's shot: small homing missiles (flying like the Missiles skill's), fanned out
 * around where the gun points, all locked on the enemy nearest the aim point in front of the gun.
 */
function fireExplosiveGun(state: GameState, ship: Ship, g: GunSpec, x0: number, y0: number, a: number, aimX: number, aimY: number) {
  const X = CONFIG.guns.types.explosive;
  const M = CONFIG.missiles;
  // This gun's own number of missiles per shot (ShipArt); they share the shot's damage.
  const n = g.missiles;
  const spread = (X.spread * Math.PI) / 180;
  const half = (M.lockArc * Math.PI) / 360;
  let target: Ship | null = null;
  let best = Infinity;
  for (const s of state.ships) {
    if (s.team === ship.team || s.dead || s.merge || s.ghost) continue;
    if (distSq(s.x, s.y, x0, y0) > M.lockRange ** 2) continue;
    if (Math.abs(wrapAngle(Math.atan2(s.y - y0, s.x - x0) - a)) > half) continue;
    const d = distSq(s.x, s.y, aimX, aimY);
    if (d < best) [best, target] = [d, s];
  }
  const damage = (ship.power ?? 1) * (g.damage / n) * (ship.rescueOf ? CONFIG.rescue.gunDamage : ship.allyOf ? CONFIG.allies.gunDamage : ship.team === 'player' ? state.bonus.damage : 1);
  for (let i = 0; i < n; i++) {
    const m = a + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * spread) + randRange(-0.08, 0.08);
    state.bullets.push({
      team: ship.team,
      sprite: 'projectile.missile',
      source: gunSource(ship, 'explosive'),
      tier: g.size,
      x: x0,
      y: y0,
      vx: ship.vx + Math.cos(m) * M.ejectSpeed,
      vy: ship.vy + Math.sin(m) * M.ejectSpeed,
      life: M.life,
      damage,
      radius: 2 * CONFIG.tiers.sizePerTier ** (g.size - 1),
      homing: M.turnRate,
      target,
      facing: m,
      launchAngle: a,
      igniteAt: randRange(M.igniteMin, M.igniteMax),
    });
  }
}

/**
 * Extra speed a shot fired at `angle` gets from its ship's movement (CONFIG.shotInherit): the part of the
 * ship's velocity along the shot (never negative), capped at the ship's normal top speed so boost and
 * dash add nothing extra.
 */
export function inheritedSpeed(state: GameState, ship: Ship, angle: number) {
  const I = CONFIG.shotInherit;
  const along = ship.vx * Math.cos(angle) + ship.vy * Math.sin(angle);
  if (along <= 0 || I.share <= 0) return 0;
  // Up to its top boost speed (with your speed and boost-speed bonuses): boosting adds to its shots, a dash doesn't go past that.
  const t = typeOf(ship);
  const yours = ship.team === 'player';
  const top = t.maxSpeed * (yours ? state.bonus.speed : 1) * CONFIG.directionalSpeed.forward * t.boostMultiplier * (yours ? state.bonus.boostSpeed : 1);
  return (I.capAtTopSpeed ? Math.min(along, top) : along) * I.share;
}

/** Shot numbers (speed, reach, size) for a gun of each size, by ship type and team. */
const gunShotStats = new Map<string, ShipStats>();
function shotStatsFor(ship: Ship, size: number) {
  const key = `${ship.type}|${ship.team}|${size}`;
  let st = gunShotStats.get(key);
  if (!st) gunShotStats.set(key, (st = statsFor(ship.type, ship.team, size)));
  return st;
}

/** One shot from `ship`, starting at (x, y): from one of its guns (that gun's size and damage), or with the ship's own tier numbers. */
function addBullet(state: GameState, ship: Ship, x: number, y: number, angle: number, source: DamageSource = 'gun', gun?: GunSpec) {
  const st = gun ? shotStatsFor(ship, gun.size) : ship.stats;
  // Faster when the ship flies the same way; it lasts a little less, so its reach stays the same.
  const speed = st.bulletSpeed + inheritedSpeed(state, ship, angle);
  state.bullets.push({
    // A ship you took over (Hijack) fighting for you counts as Hijack's work.
    source: ship.hijackedFrom === 'enemy' && ship.team === 'player' ? 'hijack' : source,
    team: ship.team,
    sprite: typeOf(ship).sprites.bullet,
    tier: gun ? gun.size : ship.tier,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    // A gun with a long range (ShipArt) sends its shots at least that far.
    life: Math.max(st.bulletLife * st.bulletSpeed, (gun?.range ?? 0) * 1.05) / speed,
    damage: (ship.power ?? 1) * (gun ? gun.damage : st.bulletDamage) * (ship.rescueOf ? CONFIG.rescue.gunDamage : ship.allyOf ? CONFIG.allies.gunDamage : ship.team === 'player' ? state.bonus.damage : 1),
    radius: st.bulletRadius,
    homing: 0,
    target: null,
    owner: ship,
  });
}

/**
 * Damage a ship: a Shield soaks it up first, then health. Your ships take no
 * damage in invincible test mode. Returns true if this destroyed it.
 */
export function damageShip(state: GameState, s: Ship, amount: number, source: DamageSource = 'gun', at?: HitPoint) {
  if (s.dead) return false;
  // Reinforcements on their way (and just after joining) can't be hurt; nor a rescue you haven't seen yet.
  if (s.immune > 0 || rescueShielded(state, s)) return false;
  if (s.shield > 0) {
    const absorbed = Math.min(s.shield, amount);
    s.shield -= absorbed;
    amount -= absorbed;
  }
  // Damage dealt to enemies, by what dealt it (weapon comparison stats).
  // (Not the Leviathan's own damage to enemy ships: that isn't yours.)
  if (s.team === 'enemy' && amount > 0 && !source.startsWith('leviathan')) state.stats.damageBySource[source] = (state.stats.damageBySource[source] ?? 0) + Math.min(amount, Math.max(0, s.hp));
  // (Test key G: your ships can't be destroyed; a rescue's still can.)
  if (!(s.team === 'player' && state.invincible && !isGuest(s))) s.hp -= amount;
  // A short white flash (not the Leviathan: it has its own purple one).
  if (amount > 0 && !s.leviathan && (s.hitFlashNext ?? 0) <= state.time) {
    s.hitFlash = CONFIG.hitFlash.time;
    s.hitFlashNext = state.time + CONFIG.hitFlash.time + CONFIG.hitFlash.gap;
  }
  // A rescue's ship: its calm starts over, a charging warp loses time.
  if (amount > 0 && s.rescueOf) onRescueHit(state, s);
  // Where it landed, for the marks on its hull (damage.ts).
  recordHit(s, amount, source, at);
  if (s.hp <= 0) {
    s.dead = true;
    s.killedBy = source;
  }
  // A Leviathan's hit piece flashes; every 1/20 of its health is a wound (leviathanAttacks.ts).
  if (s.leviathan && amount > 0) onLeviathanHit(state, s, at, amount, source);
  return s.dead;
}

/** Turn a homing missile toward its target, or the nearest enemy if its target is gone. */
/**
 * A missile's flight (times in CONFIG.missiles): it drifts out of the ship,
 * turns to face its target, then speeds up to top speed while homing in.
 */
function steerMissile(state: GameState, b: Bullet, dt: number) {
  const M = CONFIG.missiles;
  // Out of fuel: no more thrust or steering, it just tumbles and slows down.
  if (b.spent) {
    b.facing = (b.facing ?? 0) + (b.spin ?? 0) * dt;
    const keep = Math.max(0, 1 - M.tumbleDrag * dt);
    b.vx *= keep;
    b.vy *= keep;
    return;
  }
  const age = M.life - b.life;
  // Fire up: light the thruster (drawn in render.ts), with its own small sound.
  if (!b.lit && b.igniteAt !== undefined && age >= b.igniteAt) {
    b.lit = true;
    addSound(state, 'sfx.missile-ignite', b, b.tier);
  }
  if (!b.target || b.target.dead || b.target.merge) b.target = retargetMissile(state, b);
  const facing = b.facing ?? Math.atan2(b.vy, b.vx);
  // No target (yet): head the way its ship faced at launch (it keeps looking for one meanwhile).
  const want = b.target ? Math.atan2(b.target.y - b.y, b.target.x - b.x) : (b.launchAngle ?? facing);
  // 1. Drifting straight out of the ship.
  if (age < M.ejectTime) return;
  // 2. Still drifting, turning to face the target.
  if (age < M.ejectTime + M.spinTime) {
    b.facing = facing + clamp(wrapAngle(want - facing), -M.spinRate * dt, M.spinRate * dt);
    return;
  }
  // 3. Speeding off along where it points, steering toward the target.
  b.boostFrom ??= Math.hypot(b.vx, b.vy);
  const t = Math.min(1, (age - M.ejectTime - M.spinTime) / M.rampTime);
  const speed = b.boostFrom + (M.speed - b.boostFrom) * t;
  b.facing = facing + clamp(wrapAngle(want - facing), -b.homing * dt, b.homing * dt);
  b.vx = Math.cos(b.facing) * speed;
  b.vy = Math.sin(b.facing) * speed;
}

/**
 * A new target for a missile whose target is gone (or that had none): an enemy
 * within lock range and inside the lock arc in front of the missile, the one
 * with the fewest missiles already on it (then the nearest), so the volley
 * keeps spreading across as many targets as it can.
 */
function retargetMissile(state: GameState, b: Bullet): Ship | null {
  const range = CONFIG.missiles.lockRange ** 2;
  const half = (CONFIG.missiles.lockArc * Math.PI) / 360;
  const facing = b.facing ?? Math.atan2(b.vy, b.vx);
  const onTarget = new Map<Ship, number>();
  for (const o of state.bullets) if (o !== b && o.homing > 0 && o.target) onTarget.set(o.target, (onTarget.get(o.target) ?? 0) + 1);
  let best: Ship | null = null;
  let bestN = Infinity;
  let bestD = Infinity;
  for (const s of state.ships) {
    // Missiles can't lock onto cloaked ships.
    if (s.team === b.team || s.dead || s.merge || s.ghost) continue;
    const d = distSq(b.x, b.y, s.x, s.y);
    if (d > range || Math.abs(wrapAngle(Math.atan2(s.y - b.y, s.x - b.x) - facing)) > half) continue;
    const n = onTarget.get(s) ?? 0;
    if (n < bestN || (n === bestN && d < bestD)) {
      best = s;
      bestN = n;
      bestD = d;
    }
  }
  return best;
}

function updateBullets(state: GameState, playerDt: number, enemyDt: number) {
  for (const b of state.bullets) {
    // Enemy shots run slow during Time Dilation.
    const dt = b.team === 'player' ? playerDt : enemyDt;
    if (b.homing > 0) steerMissile(state, b, dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    // A missile whose fuel ran out goes dead: no flame or trail, tumbling, harmless.
    if (b.homing > 0 && !b.spent && b.life <= 0) {
      b.spent = true;
      b.lit = false;
      b.target = null;
      b.life = CONFIG.missiles.tumbleTime;
      b.spin = randRange(-1, 1) * CONFIG.missiles.tumbleSpin;
    }
    if (b.spent) {
      bounceOffShips(state, b);
      continue;
    }
    if (b.interceptor) {
      interceptMissiles(state, b);
      continue;
    }
    for (const s of state.ships) {
      // Merging ships can't be hit: shots pass through.
      if (s.team === b.team || s.dead || s.merge) continue;
      // The ship's hit shape (its circles from ShipArt, or one round circle).
      if (!pointHitsShip(s, b.x, b.y, b.radius)) continue;
      // A ship's own shots don't hit the parasites on it.
      if (s.parasite?.host && s.parasite.host === b.owner) continue;
      damageShip(state, s, b.damage, b.source, b);
      b.life = 0;
      if (b.homing > 0) {
        // The blast shoves the ship along the missile's way: hard for a small ship, barely for a big one.
        missilePush(state, s, b);
        // Missiles burst in a small round explosion of their own.
        const e = addEffect(state, 'vfx.missile-hit', b.x, b.y, Math.random() * Math.PI * 2, b.tier);
        // It appears at the missile's impact point (placed in ShipArt).
        e.at = { sprite: b.sprite, tier: b.tier, angle: b.facing ?? Math.atan2(b.vy, b.vx), point: 'impact' };
        addSound(state, 'sfx.missile-hit', b, b.tier);
      } else {
        const e = addEffect(state, 'vfx.hit', b.x, b.y, 0, b.tier);
        // It appears at the shot's Hit point (placed in ShipArt).
        e.at = { sprite: b.sprite, tier: b.tier, angle: Math.atan2(b.vy, b.vx), point: 'hit' };
        addSound(state, 'sfx.hit', b, b.tier);
      }
      break;
    }
  }
  state.bullets = state.bullets.filter((b) => b.life > 0);
}

/**
 * A missile's blast pushes the ship it hits along the missile's way (CONFIG.damage.push): by how
 * hard it hit (its damage ÷ the ship's max health, so a big ship barely moves), less for the ship
 * you fly. The Leviathan isn't moved by anything.
 */
function missilePush(state: GameState, s: Ship, b: Bullet) {
  const P = CONFIG.damage.push;
  if (s.dead || s.leviathan || s.merge) return;
  const v = Math.hypot(b.vx, b.vy);
  if (v <= 0) return;
  const k = P.speed * Math.min(1, b.damage / s.stats.maxHp / P.fullAt) * (s === controlledShip(state) ? P.flagship : 1);
  s.vx += (b.vx / v) * k;
  s.vy += (b.vy / v) * k;
}

/** A dead missile bounces off any ship it touches (either side), doing no damage. */
function bounceOffShips(state: GameState, b: Bullet) {
  for (const s of state.ships) {
    if (s.dead || s.absorbed) continue;
    const r = s.stats.radius + b.radius;
    const dx = b.x - s.x;
    const dy = b.y - s.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;
    const d = Math.sqrt(d2) || 1;
    const nx = dx / d;
    const ny = dy / d;
    // Back out to the ship's edge, and bounce off it (relative to the ship's own movement).
    b.x = s.x + nx * r;
    b.y = s.y + ny * r;
    const into = (b.vx - s.vx) * nx + (b.vy - s.vy) * ny;
    if (into < 0) {
      b.vx -= 2 * into * nx;
      b.vy -= 2 * into * ny;
    }
  }
}

/** Seconds the "Elite incoming!" warning stays up: longer with Tech Scanner, so its skill list can be read. */
export const eliteAlertTime = (state: GameState) =>
  state.skills.some((sk) => sk.id === 'techScanner') ? CONFIG.elite.alertTimeScanner : CONFIG.elite.alertTime;

/** An enemy's class, for the kill stats: "elite", "swarm", "fleet" or "lone". New kinds of enemies go here. */
function enemyClass(s: Ship) {
  if (s.leviathan) return 'leviathan';
  if (s.parasite) return 'parasite';
  if (s.elite) return 'elite';
  if (s.fleet.swarm) return 'swarm';
  return s.inFleet ? 'fleet' : 'lone';
}

function removeDeadShips(state: GameState) {
  for (const s of state.ships) {
    if (!s.dead) continue;
    // The blow that destroys your last ship: it hangs on in slow motion first (see finalBlow).
    const fb = state.finalBlow;
    if (fb?.ship === s && !fb.ready) continue;
    if (!fb && CONFIG.death.slowmoTime > 0 && s.fleet === state.playerFleet && s.fleet.leader === s && s.fleet.members.every((m) => m.dead)) {
      state.finalBlow = { ship: s, ready: false };
      continue;
    }
    if (fb?.ship === s) state.finalBlow = null;
    // A Leviathan's death plays out first (leviathanDeath.ts); it's removed when that's over.
    if (s.leviathan) {
      if (!s.leviathan.dying) startLeviathanDeath(state, s);
      if (!s.leviathan.dying!.done) continue;
      if (state.bossFinal?.ship === s) state.bossFinal = null;
    }
    // The ship you fly gets a bigger, unique explosion with flying debris.
    if (s.fleet === state.playerFleet && s.fleet.leader === s) flagshipExplosion(state, s);
    else if (s.leviathan) {
      // (Its death already played out: leviathanDeath.ts.)
    } else if (s.parasite) {
      // A parasite pops in a purple splash.
      addEffect(state, 'boss.leviathan.blood-hit', s.x, s.y, Math.random() * Math.PI * 2, 1, 1.5);
      addSound(state, 'sfx.hit', s, 1);
    } else {
      addEffect(state, 'vfx.explosion', s.x, s.y, Math.random() * Math.PI * 2, s.tier);
      addSound(state, 'sfx.explosion', s, s.tier);
    }
    // A hijacked ship still counts for the side it came from (yours: a loss; an enemy: XP and drops).
    const wasEnemy = (s.hijackedFrom ?? s.team) === 'enemy';
    // An enemy ship the Leviathan destroyed isn't your kill: no XP, stats or item (a wreck may still drop).
    const byBeast = wasEnemy && (s.killedBy ?? '').startsWith('leviathan');
    // (A rescue's raiders give nothing either: they keep coming, so they mustn't be worth farming.)
    if (wasEnemy && (byBeast || s.raider)) {
      // nothing for you
    } else if (wasEnemy) {
      const st = state.stats;
      const value = tierValue(s.tier);
      st.kills++;
      st.killValue += value;
      st.killsByTier[s.tier] = (st.killsByTier[s.tier] ?? 0) + 1;
      const cls = enemyClass(s);
      st.killsByClass[cls] = (st.killsByClass[cls] ?? 0) + 1;
      const by = (st.killsBySource[s.killedBy ?? 'gun'] ??= { kills: 0, value: 0 });
      by.kills++;
      by.value += value;
      const levels = state.pendingLevels;
      // XP by the enemy's tier (CONFIG.levels.xpByTier), less if it's smaller than the ship you fly (xpLowerTierFactor).
      // An elite gives more, but never more than CONFIG.elite.xpMaxLevels levels' worth.
      const yourTier = controlledShip(state)?.tier ?? 1;
      const xp = s.elite || s.leviathan ? eliteXp(s.tier, yourTier, state.level) : killXp(s.tier, yourTier);
      gainXp(state, s.parasite ? xp * CONFIG.leviathan.parasites.xp : xp);
      // Levelled up: the cards wait until this kill's explosion has finished playing.
      if (state.pendingLevels > levels)
        state.cardWaitUntil = Math.max(state.cardWaitUntil, state.time + state.effectDuration('vfx.explosion', s.tier));
      if (!s.elite && !s.leviathan && !s.parasite) maybeDropItem(state, s);
    } else if (!isGuest(s)) {
      state.stats.losses++;
      state.stats.lossValue += tierValue(s.tier);
    }
    // Bigger enemies leave wrecks less often.
    // Your first kill of a run always leaves one.
    const firstKill = wasEnemy && state.stats.kills === 1 && CONFIG.firstKillWreck;
    let wreckChance = firstKill ? 1 : CONFIG.wreckChance * CONFIG.tiers.wreckChancePerTier ** (s.tier - 1);
    let wreckTier = s.tier;
    // Parasites, and enemies struck down by its entrance's lightning, leave nothing.
    if (s.parasite || s.raider || isGuest(s) || s.killedBy === 'leviathan-intro') wreckChance = 0;
    else if (s.leviathan) {
      // A Leviathan is a creature: no wreck, but a fountain of items (CONFIG.leviathan.loot), popping out one after another.
      const L = CONFIG.leviathan.loot;
      const rare = { ...rarityWeights('elite'), common: 0, uncommon: 0 };
      const low = Object.fromEntries(Object.keys(rare).map((r) => [r, 0])) as typeof rare;
      const normal = rarityWeights();
      low.common = normal.common;
      low.uncommon = normal.uncommon;
      const items = [...Array(L.rare)].map(() => rollItem(state, { weights: rare })).concat([...Array(L.common)].map(() => rollItem(state, { weights: low })));
      // Shuffled, so the rare ones come out among the others.
      items.sort(() => Math.random() - 0.5);
      state.lootFountains.push({ x: s.x, y: s.y, items, next: 0 });
      wreckChance = 0;
    } else if (s.elite) {
      // An elite always drops a wreck, a (better) item, or both.
      const drop = eliteDrop();
      if (drop !== 'wreck') dropItem(state, s, rarityWeights('elite'));
      wreckChance = firstKill || drop !== 'item' ? 1 : 0;
      // Its wreck never lets you jump too far ahead of your biggest ship.
      wreckTier = Math.min(s.tier, state.maxTier + CONFIG.elite.wreckMaxTiersAbove);
    }
    if (wasEnemy && Math.random() < wreckChance) {
      state.wrecks.push({
        type: s.type,
        tier: wreckTier,
        x: s.x,
        y: s.y,
        vx: s.vx * 0.3,
        vy: s.vy * 0.3,
        angle: s.angle,
        spin: randRange(-1, 1) / s.stats.size,
        life: CONFIG.wreckLifetime,
      });
    }
    const fleet = s.fleet;
    fleet.members = fleet.members.filter((m) => m !== s);
    if (fleet.leader === s) {
      fleet.leader = pickNewLeader(fleet, s);
      if (fleet === state.playerFleet && fleet.leader) addSound(state, 'sfx.command', s, 1, 1, true);
    }
  }
  // (A dying Leviathan stays until its death has played out.)
  state.ships = state.ships.filter((s) => !s.dead || s === state.finalBlow?.ship || (s.leviathan?.dying && !s.leviathan.dying.done));
  state.enemyFleets = state.enemyFleets.filter((f) => f.members.length > 0);
}

/** What an elite drops: 'wreck', 'item' or 'both' (odds in CONFIG.elite). */
function eliteDrop(): 'wreck' | 'item' | 'both' {
  const E = CONFIG.elite;
  const roll = Math.random() * (E.dropWreckWeight + E.dropItemWeight + E.dropBothWeight);
  if (roll < E.dropWreckWeight) return 'wreck';
  if (roll < E.dropWreckWeight + E.dropItemWeight) return 'item';
  return 'both';
}


/** When a leader dies, the closest of the biggest surviving ships takes command. */
function pickNewLeader(fleet: Fleet, old: Ship): Ship | null {
  let best: Ship | null = null;
  let bestD = Infinity;
  for (const m of fleet.members) {
    if (isMergePart(m)) continue;
    const d = distSq(m.x, m.y, old.x, old.y);
    if (!best || m.tier > best.tier || (m.tier === best.tier && d < bestD)) {
      bestD = d;
      best = m;
    }
  }
  return best ?? fleet.members[0] ?? null;
}

/** You always fly one of your biggest ships: move into a bigger one when you get it. */
function promoteFlagship(state: GameState) {
  const fleet = state.playerFleet;
  const leader = fleet.leader;
  // A flagship that's being merged into will grow by itself.
  if (!leader || leader.merge) return;
  let best = leader;
  let bestD = Infinity;
  for (const m of fleet.members) {
    if (m.merge || m.tier <= leader.tier) continue;
    const d = distSq(m.x, m.y, leader.x, leader.y);
    if (m.tier > best.tier || (m.tier === best.tier && d < bestD)) {
      best = m;
      bestD = d;
    }
  }
  fleet.leader = best;
}

// ---------- Merging ----------

/** Once your fleet is big enough, every 16 ships of the same tier start merging. */
function startMerges(state: GameState) {
  const fleet = state.playerFleet;
  const per = CONFIG.tiers.shipsPerMerge;
  if (fleetValue(fleet) < CONFIG.tiers.mergeStartsAt) return;
  const byTier = new Map<number, Ship[]>();
  for (const s of fleet.members) {
    if (s.merge) continue;
    const list = byTier.get(s.tier) ?? [];
    list.push(s);
    byTier.set(s.tier, list);
  }
  for (const ships of byTier.values()) {
    while (ships.length >= per) {
      // The flagship is the core whenever it's in the group, so you keep flying it.
      const leaderIndex = fleet.leader ? ships.indexOf(fleet.leader) : -1;
      const [core] = ships.splice(leaderIndex >= 0 ? leaderIndex : 0, 1);
      // The closest ships fly in.
      ships.sort((a, b) => distSq(a.x, a.y, core.x, core.y) - distSq(b.x, b.y, core.x, core.y));
      const parts = ships.splice(0, per - 1);
      const merge: Merge = { core, parts, time: 0 };
      core.merge = merge;
      for (const p of parts) p.merge = merge;
      state.merges.push(merge);
      addSound(state, 'sfx.merge', core, core.tier); // deeper for bigger merges
    }
  }
}

function updateMerges(state: GameState, dt: number) {
  for (const m of state.merges) {
    m.time += dt;
    const core = m.core;
    for (const p of m.parts) {
      if (p.absorbed) {
        // Ride along inside the core (hidden) until the merge finishes.
        p.x = core.x;
        p.y = core.y;
        p.vx = p.vy = 0;
        continue;
      }
      // Fly into the core, faster the further away it is.
      const t = typeOf(p);
      const dx = core.x - p.x;
      const dy = core.y - p.y;
      if (Math.hypot(dx, dy) < core.stats.radius * 0.5) {
        p.absorbed = true;
        continue;
      }
      steer(p, core.vx + dx * 4, core.vy + dy * 4, t.accel * 4, dt);
      p.thrust = 'boost';
      p.angle = turnToward(p.angle, Math.atan2(dy, dx), p.stats.turnRate * dt);
    }
  }
  const done = state.merges.filter((m) => m.time >= CONFIG.tiers.mergeDuration || m.parts.every((p) => p.absorbed));
  for (const m of done) finishMerge(state, m);
  state.merges = state.merges.filter((m) => !done.includes(m));
}

/** Remove the merged ships and grow the core one tier, at full health. */
function finishMerge(state: GameState, m: Merge) {
  const core = m.core;
  const gone = new Set(m.parts);
  core.fleet.members = core.fleet.members.filter((s) => !gone.has(s));
  state.ships = state.ships.filter((s) => !gone.has(s));
  core.tier++;
  core.stats = shipStats(state, core.type, core.team, core.tier);
  core.hp = core.stats.maxHp;
  core.merge = null;
  addEffect(state, 'vfx.merge', core.x, core.y, 0, core.tier);
  // Bonus: a ring of shots in every direction, each as strong as the new ship's normal shot.
  const n = CONFIG.tiers.mergeBurstShots;
  for (let i = 0; i < n; i++) {
    const a = core.angle + (i / n) * Math.PI * 2;
    addBullet(state, core, core.x + Math.cos(a) * core.stats.radius, core.y + Math.sin(a) * core.stats.radius, a, 'merge');
  }
  if (n > 0) addSound(state, core.team === 'enemy' ? 'sfx.shoot.enemy' : 'sfx.shoot', core, core.tier);
}

// ---------- Wrecks ----------

function updateWrecks(state: GameState, dt: number) {
  for (const w of state.wrecks) {
    // Find the closest ship in your fleet.
    let nearest: Ship | null = null;
    let nearestD = Infinity;
    for (const s of state.playerFleet.members) {
      const d = distSq(s.x, s.y, w.x, w.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = s;
      }
    }
    const r = statsFor(w.type, 'enemy', w.tier).radius;
    const magnetR = CONFIG.wreckMagnetRange + r;
    if (nearest && nearestD < magnetR * magnetR) {
      // Close enough: the wreck drifts toward that ship.
      const d = Math.sqrt(nearestD) || 1;
      w.vx += ((nearest.x - w.x) / d) * CONFIG.wreckMagnetAccel * dt;
      w.vy += ((nearest.y - w.y) / d) * CONFIG.wreckMagnetAccel * dt;
    } else {
      // Otherwise it slowly comes to a stop.
      w.vx = approach(w.vx, 0, 10 * dt);
      w.vy = approach(w.vy, 0, 10 * dt);
    }
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    w.angle += w.spin * dt;
    w.life -= dt;
    // Any ship in your fleet that touches a wreck recruits it, at the wreck's tier.
    for (const s of state.playerFleet.members) {
      const reach = r + s.stats.radius;
      if (distSq(s.x, s.y, w.x, w.y) < reach * reach) {
        const ship = addShip(state, 'player', w.type, w.tier, state.playerFleet, w.x, w.y, w.angle);
        ship.vx = s.vx;
        ship.vy = s.vy;
        addEffect(state, 'vfx.recruit', w.x, w.y, 0, w.tier);
        addSound(state, 'sfx.recruit', w, w.tier);
        w.life = 0;
        break;
      }
    }
  }
  state.wrecks = state.wrecks.filter((w) => w.life > 0);
}

// ---------- Reinforcements ----------

/**
 * Fleet HQ sends help (CONFIG.reinforcements) once you're past the wave and your fleet has
 * fallen below the share of your best this run; no more than perRun times, with a cooldown.
 */
function maybeSendReinforcements(state: GameState, spawnDistance: number) {
  const R = CONFIG.reinforcements;
  if (state.wave <= R.afterWave || state.reinforcementsUsed >= R.perRun || state.reinforcementFleets.length) return;
  if (state.survived - state.lastReinforcementAt < R.cooldown) return;
  if (fleetValue(state.playerFleet) >= R.belowShare * state.maxFleetSize) return;
  const flagship = controlledShip(state);
  if (flagship) sendReinforcements(state, flagship, spawnDistance);
}

/**
 * A friendly fleet worth an enemy fleet of this wave warps in just out of view behind your
 * flagship and dashes to a point ahead of it (along its movement), in formation.
 */
export function sendReinforcements(state: GameState, flagship: Ship, spawnDistance: number) {
  const R = CONFIG.reinforcements;
  state.reinforcementsUsed++;
  state.lastReinforcementAt = state.survived;
  state.reinforcementAlertTime = state.time;
  addSound(state, 'sfx.reinforcements', flagship, 1, 1, true);
  // Which way you're going (or facing, when still).
  const moving = Math.hypot(flagship.vx, flagship.vy) > MOVING_SPEED;
  const dir = moving ? Math.atan2(flagship.vy, flagship.vx) : flagship.angle;
  const dx = Math.cos(dir);
  const dy = Math.sin(dir);
  const toX = flagship.x + dx * R.aheadDistance;
  const toY = flagship.y + dy * R.aheadDistance;
  const fromX = flagship.x - dx * spawnDistance;
  const fromY = flagship.y - dy * spawnDistance;
  const fleet = newFleet('player');
  const counts = tierCounts(Math.max(1, Math.round(waveFleetValue(state.wave))));
  for (let t = counts.length; t >= 1; t--)
    for (let i = 0; i < counts[t - 1]; i++) addShip(state, 'player', 'fighter', t, fleet, fromX, fromY, dir);
  if (!fleet.members.length) return;
  formationOrder(fleet.members);
  fleet.leader = fleet.members[0];
  // Everyone keeps its place in the formation (facing the way they dash) while dashing in.
  const slots = formationSlots(state.formationMode, fleet.leader, fleet.members.slice(1));
  fleet.members.forEach((s, i) => {
    const slot = i === 0 ? { x: 0, y: 0 } : slots[i - 1];
    const ox = slot.x * dx - slot.y * dy;
    const oy = slot.x * dy + slot.y * dx;
    s.x = fromX + ox;
    s.y = fromY + oy;
    s.reinforcement = { phase: 'dash', fromX: s.x, fromY: s.y, toX: toX + ox, toY: toY + oy, time: 0 };
    s.immune = Infinity;
    addEffect(state, 'vfx.warp-in', s.x, s.y, dir, s.tier);
  });
  fleet.dashTime = CONFIG.dash.duration;
  state.reinforcementFleets.push(fleet);
}

/**
 * Reinforcements on their way: dashing in (eased, with the dash trail), then flying to your
 * fleet at joinSpeed, shooting at enemies in range. Touching any ship of your fleet joins it
 * (like a wreck being recruited); they stay immune for shieldAfterJoin seconds after that.
 */
function updateReinforcements(state: GameState, dt: number) {
  const R = CONFIG.reinforcements;
  for (const s of state.ships) if (s.immune > 0 && !s.reinforcement) s.immune = Math.max(0, s.immune - dt);
  for (const fleet of state.reinforcementFleets) {
    fleet.dashTime = Math.max(0, fleet.dashTime - dt);
    const flagship = controlledShip(state);
    for (const s of fleet.members) {
      const r = s.reinforcement;
      if (!r || s.dead) continue;
      if (r.phase === 'dash') {
        // Ease out: fast at first, slowing into place. The velocity moves it there this step.
        r.time = Math.min(R.dashTime, r.time + dt);
        const k = 1 - (1 - r.time / R.dashTime) ** 3;
        const x = r.fromX + (r.toX - r.fromX) * k;
        const y = r.fromY + (r.toY - r.fromY) * k;
        s.vx = (x - s.x) / dt;
        s.vy = (y - s.y) / dt;
        s.thrust = 'boost';
        if (r.time >= R.dashTime) r.phase = 'join';
        continue;
      }
      if (!flagship) continue;
      // Fly to the flagship, shooting at any enemy in range on the way.
      const t = typeOf(s);
      const a = Math.atan2(flagship.y - s.y, flagship.x - s.x);
      const speed = t.maxSpeed * R.joinSpeed;
      steer(s, Math.cos(a) * speed, Math.sin(a) * speed, t.accel * R.joinSpeed, dt);
      s.thrust = 'boost';
      aimAndShoot(state, s, dt, a);
      // Touching any ship of your fleet joins it.
      for (const m of state.playerFleet.members) {
        const reach = s.stats.radius + m.stats.radius;
        if (m.dead || distSq(s.x, s.y, m.x, m.y) >= reach * reach) continue;
        s.reinforcement = null;
        s.immune = R.shieldAfterJoin;
        s.fleet = state.playerFleet;
        state.playerFleet.members.push(s);
        addEffect(state, 'vfx.recruit', s.x, s.y, 0, s.tier);
        addSound(state, 'sfx.recruit', s, s.tier);
        break;
      }
    }
    fleet.members = fleet.members.filter((s) => s.reinforcement && !s.dead);
  }
  state.reinforcementFleets = state.reinforcementFleets.filter((f) => f.members.length);
}

// ---------- Enemy waves ----------

/**
 * What wave `wave` brings besides lone fighters: an enemy fleet (every few waves),
 * and in an elite slot either an elite or a swarm (decided ahead by `nextSwarm`).
 * An elite slot that lands on a fleet wave waits for the next wave (`eliteDue`).
 * Used to spawn the wave and, for the next wave, by the wave timer on screen.
 */
export function wavePlan(state: GameState, wave: number) {
  const E = CONFIG.elite;
  const fleet = isFleetWave(wave);
  const eliteSlot =
    state.eliteDue || ((state.elitesEnabled || CONFIG.swarm.enabled) && wave >= E.firstWave && wave % E.everyNthWave === 0);
  const special = eliteSlot && !fleet;
  const swarm = special && CONFIG.swarm.enabled && state.nextSwarm;
  const elite = special && !swarm && state.elitesEnabled;
  // A Leviathan wave brings nothing else (its entrance plays instead); decided one wave ahead.
  if (state.nextLeviathan && wave === state.wave + 1) return { fleet: false, eliteSlot, swarm: false, elite: false, leviathan: true };
  return { fleet, eliteSlot, swarm, elite, leviathan: false };
}

function updateWaves(state: GameState, dt: number, spawnDistance: number) {
  // While a Leviathan comes, fights and dies, the waves wait (the user, 2026-11-20).
  if (state.bossIntro || state.ships.some((s) => s.leviathan)) return;
  state.waveTimer -= dt;
  if (state.waveTimer > 0) return;
  state.wave++;
  // Each wave comes a little sooner than the last, with a random swing either way.
  const base = waveGapBase(state.wave);
  const swing = randRange(1 - CONFIG.waveIntervalRandom, 1 + CONFIG.waveIntervalRandom);
  state.waveTimer = Math.max(CONFIG.waveIntervalMin, base * swing);
  state.waveLength = state.waveTimer;
  state.history.push({ time: state.survived, wave: state.wave, value: fleetValue(state.playerFleet) });
  const center = controlledShip(state);
  if (!center) return;

  const room = CONFIG.maxEnemies - state.ships.filter((s) => s.team === 'enemy').length;
  // (wavePlan is asked one wave ahead for the HUD; here the wave has just begun.)
  const plan = state.nextLeviathan ? { ...wavePlan(state, state.wave + 1), leviathan: true } : wavePlan(state, state.wave);
  rollLeviathan(state, plan.elite);
  if (plan.leviathan) {
    // The Leviathan's wave: its entrance instead of the usual enemies (an elite due waits for the next wave).
    state.eliteDue = plan.eliteSlot;
    startBossIntro(state);
    return;
  }
  const firstNewId = state.nextId;
  const fleetWave = plan.fleet;

  // Every few waves an elite comes. If this wave already brings a fleet, it waits for the next one.
  // Sometimes a swarm comes instead of the elite (decided one wave ahead: nextSwarm).
  state.eliteDue = plan.eliteSlot && fleetWave;
  if (plan.swarm) spawnSwarm(state, center, spawnDistance, room);
  else if (plan.elite) spawnElite(state, center, spawnDistance);
  if (plan.swarm || plan.elite) state.nextSwarm = Math.random() < CONFIG.swarm.chance;

  if (fleetWave) {
    // One enemy fleet in formation. It grows with the wave number (see curves.ts), not with your fleet.
    spawnEnemyFleet(state, center, spawnDistance, waveFleetValue(state.wave), room);
    addSound(state, 'sfx.alert', center, 1, 1, true);
  } else {
    // A handful of lone fighters from random directions (a few more in the first waves).
    const count = Math.min(loneEnemyCount(state.wave), room);
    for (let i = 0; i < count; i++) spawnEnemyFleet(state, center, spawnDistance, 1, room);
  }
  addVariantSquadron(state, state.ships.filter((s) => s.id >= firstNewId && s.team === 'enemy' && !s.elite));
  // Now and then a distress beacon too, a few seconds into the wave (rescueRun.ts).
  rollRescue(state);
}

/**
 * Is the next wave a Leviathan? From CONFIG.leviathan.spawn.fromWave the chance grows each wave
 * (chancePerWave: 20%, 40%...) until one comes; none while one is coming or on the field, and
 * never right after a wave that brought an elite (`eliteWave`; the chance still grows).
 */
function rollLeviathan(state: GameState, eliteWave: boolean) {
  const S = CONFIG.leviathan.spawn;
  const busy = state.bossIntro !== null || state.ships.some((s) => s.leviathan);
  if (state.nextLeviathan) {
    // This wave is the one: start over.
    state.nextLeviathan = false;
    state.leviathanChance = 0;
    state.leviathanCame = true;
    return;
  }
  if (!S.enabled || busy || state.wave + 1 < S.fromWave || (S.oncePerRun && state.leviathanCame)) return;
  // At fromWave itself the chance is firstChance; after that it builds up.
  state.leviathanChance = state.wave + 1 === S.fromWave ? S.firstChance : Math.min(1, state.leviathanChance + S.chancePerWave);
  state.nextLeviathan = !eliteWave && Math.random() < state.leviathanChance;
}

/** The enemy variant a wave's squadron is (CONFIG.variants), or null for none this wave. */
export function rollVariant(wave: number): EnemyVariant | null {
  const V = CONFIG.variants;
  const open: EnemyVariant[] = [];
  if (wave >= V.explosiveFromWave) open.push('explosive');
  if (wave >= V.energyFromWave) open.push('energy');
  if (!open.length || Math.random() >= V.chance) return null;
  return open[Math.floor(Math.random() * open.length)];
}

/**
 * Sometimes (CONFIG.variants) a share of a new wave's ships are one enemy variant: those
 * spawned closest to a random one of them, so they come together as a squadron.
 */
function addVariantSquadron(state: GameState, ships: Ship[]) {
  const variant = rollVariant(state.wave);
  const n = Math.round(ships.length * CONFIG.variants.share);
  if (!variant || n < 1) return;
  const seed = ships[Math.floor(Math.random() * ships.length)];
  ships
    .map((s) => ({ s, d: distSq(s.x, s.y, seed.x, seed.y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .forEach(({ s }) => (s.variant = variant));
}

/** Spawn an enemy fleet worth `value`, made of tiers by the same rule as yours. */
function spawnEnemyFleet(state: GameState, near: Ship, distance: number, value: number, room: number, at?: number) {
  const counts = tierCounts(value);
  // Never go over the enemy limit: drop small ships first.
  let total = counts.reduce((a, b) => a + b, 0);
  for (let t = 0; t < counts.length && total > room; t++) {
    const drop = Math.min(counts[t], total - room);
    counts[t] -= drop;
    total -= drop;
  }
  if (total <= 0) return null;
  const a = at ?? Math.random() * Math.PI * 2;
  const facing = a + Math.PI;
  const fleet = newFleet('enemy');
  // Biggest ships first, so the biggest one leads.
  for (let t = counts.length - 1; t >= 0; t--)
    for (let i = 0; i < counts[t]; i++) addShip(state, 'enemy', 'fighter', t + 1, fleet, 0, 0, facing);
  const [leader, ...rest] = fleet.members;
  fleet.leader = leader;
  if (rest.length) for (const m of fleet.members) m.inFleet = true;
  // Big fleets start further out, so they don't appear on screen.
  const followers = formationOrder(rest);
  const slots = formationSlots(state.formationMode, leader, followers);
  const extent = Math.max(0, ...slots.map((s) => Math.hypot(s.x, s.y)));
  const x = near.x + Math.cos(a) * (distance + extent);
  const y = near.y + Math.sin(a) * (distance + extent);
  leader.x = x;
  leader.y = y;
  followers.forEach((s, i) => {
    s.x = x + slots[i].x;
    s.y = y + slots[i].y;
  });
  state.enemyFleets.push(fleet);
  return fleet;
}

/**
 * Where a called ally (allyRun.ts) or one warping back appears: behind you and to a side, just clear
 * of your whole fleet (its radius grows with ship count and tier), yet inside the view with
 * `arriveEdge` to spare. With no room behind, other directions are tried (sides, then ahead); if
 * nowhere has room for both, the spot with the most room, still outside your fleet's middle.
 * `extent`: the ally's own radius around that spot (its formation and ship sizes).
 */
export function allyArrival(state: GameState, me: Ship, extent: number) {
  const A = CONFIG.allies;
  const clear = fleetRadius(state.playerFleet) + extent + A.arriveGap;
  const v = state.view;
  const edge = A.arriveEdge / Math.max(0.01, v.scale);
  /** Room along angle a from your flagship before the ally would cross the view's edge. */
  const room = (a: number) => {
    if (v.w <= 0) return Infinity;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const tx = c > 1e-6 ? (v.x + v.w - me.x) / c : c < -1e-6 ? (v.x - me.x) / c : Infinity;
    const ty = sn > 1e-6 ? (v.y + v.h - me.y) / sn : sn < -1e-6 ? (v.y - me.y) / sn : Infinity;
    return Math.min(tx, ty) - extent - edge;
  };
  const side = Math.random() < 0.5 ? 1 : -1;
  let best = { a: me.angle + Math.PI + side * 0.8, room: -Infinity };
  for (const k of [0.8, 0.4, 1.2, 0, 1.6, 2.0, 2.4, Math.PI]) {
    for (const sd of [side, -side]) {
      const a = me.angle + Math.PI + sd * k;
      const r = room(a);
      if (r >= clear) return { x: me.x + Math.cos(a) * clear, y: me.y + Math.sin(a) * clear, angle: a };
      if (r > best.room) best = { a, room: r };
    }
  }
  const d = Math.max(best.room, fleetRadius(state.playerFleet) * 0.5);
  return { x: me.x + Math.cos(best.a) * d, y: me.y + Math.sin(best.a) * d, angle: best.a };
}

/** An ally left far behind (a dash, a long boost): its whole fleet warps back beside your flagship. */
function warpAllyBack(state: GameState, ship: Ship, me: Ship) {
  const fleet = ship.fleet;
  const lead = fleet.leader ?? ship;
  const spot = allyArrival(state, me, fleetRadius(fleet));
  // It picks a new escort spot from where it lands.
  lead.escortAngle = undefined;
  const ox = spot.x - lead.x;
  const oy = spot.y - lead.y;
  for (const s of fleet.members) {
    addEffect(state, 'vfx.warp-out', s.x, s.y, s.angle, s.tier);
    s.x += ox;
    s.y += oy;
    s.vx = me.vx;
    s.vy = me.vy;
    addEffect(state, 'vfx.warp-in', s.x, s.y, s.angle, s.tier);
  }
  fleet.trail = [];
}

/** A ship for a rescue (rescueRun.ts): a fighter of this tier in `fleet`, facing `facing`. */
export function addShipFor(state: GameState, team: Team, tier: number, fleet: Fleet, facing: number) {
  return addShip(state, team, 'fighter', tier, fleet, 0, 0, facing);
}

/** An enemy fleet worth `value` (up to the enemy limit), `distance` from (x, y) in a random direction (a rescue's attackers). */
/** An enemy fleet worth `value` around (x, y), `distance` out (from direction `at`, radians; random if not given). Returns it (null if there was no room). */
export function spawnEnemyFleetNear(state: GameState, x: number, y: number, distance: number, value: number, at?: number) {
  const room = CONFIG.maxEnemies - state.ships.filter((s) => s.team === 'enemy').length;
  return spawnEnemyFleet(state, { x, y } as Ship, distance, value, Math.max(1, room), at);
}

/**
 * Spawn an elite: one strong enemy that uses skills. Its tier is the biggest
 * tier an enemy fleet of this wave would have (plus CONFIG.elite.extraTiers).
 */
function spawnElite(state: GameState, near: Ship, distance: number) {
  const E = CONFIG.elite;
  const counts = tierCounts(waveFleetValue(state.wave));
  let top = 1;
  counts.forEach((n, i) => {
    if (n > 0) top = i + 1;
  });
  const a = Math.random() * Math.PI * 2;
  const fleet = newFleet('enemy');
  const ship = addShip(state, 'enemy', 'fighter', top + E.extraTiers, fleet, 0, 0, a + Math.PI);
  // Health follows the wave's enemy fleet value (smooth), with some randomness.
  const normal = ship.stats.maxHp;
  const tier1 = statsFor('fighter', 'enemy', 1).maxHp;
  const random = randRange(1 - E.healthRandom, 1 + E.healthRandom);
  ship.stats.maxHp = Math.max(1, Math.round(tier1 * E.healthPerFleetValue * waveFleetValue(state.wave) * random * enemyHealthMultiplier(state.wave)));
  ship.hp = ship.stats.maxHp;
  ship.elite = { skills: state.wave >= CONFIG.elite.skillsFromWave ? makeEliteSkills(state.skilledElites++) : [], laserCharge: 0, healthScale: ship.stats.maxHp / normal };
  ship.x = near.x + Math.cos(a) * (distance + ship.stats.radius);
  ship.y = near.y + Math.sin(a) * (distance + ship.stats.radius);
  fleet.leader = ship;
  state.enemyFleets.push(fleet);
  state.elitesSpawned++;
  // A new warning lists this elite's skills; elites arriving during the same warning are added to it.
  const showing = state.time - state.eliteAlertTime < eliteAlertTime(state);
  state.eliteAlertSkills = [...(showing ? state.eliteAlertSkills : []), ship.elite.skills.map((sk) => sk.id)];
  state.eliteAlertTime = state.time;
  addSound(state, 'sfx.alert', near, 1, 1, true);
}

/**
 * Spawn a swarm wave: many small ships (at least CONFIG.swarm.tiersBelow tiers
 * below your biggest ship, never below tier 1), in chevrons spread over a wide
 * arc on one side. Every chevron curves in toward you, turning the same way.
 */
function spawnSwarm(state: GameState, near: Ship, distance: number, room: number) {
  const S = CONFIG.swarm;
  const total = Math.min(Math.round(S.count + S.countPerWave * state.wave), S.maxCount, room);
  if (total <= 0) return;
  const top = Math.max(1, state.maxTier - S.tiersBelow);
  const smaller = top > 1 ? Math.round(total * S.smallerShare) : 0;
  const chevrons = Math.max(1, Math.round(total / S.shipsPerChevron));
  const approachAngle = Math.random() * Math.PI * 2;
  const arc = (S.arc * Math.PI) / 180;
  const turn = Math.random() < 0.5 ? 1 : -1;
  // Share the ships out so every chevron gets a mix of both sizes.
  const groups: number[][] = Array.from({ length: chevrons }, () => []);
  for (let i = 0; i < total; i++) groups[i % chevrons].push(i < total - smaller ? top : top - 1);
  groups.forEach((tiers, g) => {
    const a = approachAngle + (chevrons === 1 ? 0 : (g / (chevrons - 1) - 0.5) * arc);
    spawnChevron(state, near, distance, a, tiers, turn);
  });
  state.swarmAlertTime = state.time;
  addSound(state, 'sfx.swarm', near, 1, 1, true);
}

/** One chevron of a swarm: 2–3 rows of nested V shapes, coming from angle `a`, biggest ship leading. */
function spawnChevron(state: GameState, near: Ship, distance: number, a: number, tiers: number[], turn: number) {
  const S = CONFIG.swarm;
  const facing = a + Math.PI;
  const fleet = newFleet('enemy');
  const ships = [...tiers].sort((x, y) => y - x).map((t) => addShip(state, 'enemy', 'fighter', t, fleet, 0, 0, facing));
  const [leader, ...rest] = ships;
  fleet.leader = leader;
  const spacing = CONFIG.formationSpacing * S.spacing * leader.stats.size;
  // Spots in the leader's own frame (x forward, y sideways). Each row is a V: its
  // tip, then pairs going back along both arms. Row 0's tip is the leader.
  const rows = Math.floor(randRange(S.minRows, S.maxRows + 1));
  const perRow = Math.ceil(ships.length / rows);
  const spots: { x: number; y: number; row: number }[] = [];
  for (let row = 0; row < rows; row++)
    for (let j = row === 0 ? 1 : 0; j < perRow; j++) {
      const arm = Math.ceil(j / 2);
      const side = j % 2 ? 1 : -1;
      spots.push({ x: -row * spacing * 1.2 - arm * spacing * 0.8, y: arm === 0 ? 0 : side * arm * spacing, row });
    }
  const slots = new Map<number, { x: number; y: number; row: number }>();
  rest.forEach((s, i) => slots.set(s.id, spots[i]));
  const extent = Math.max(0, ...spots.map((p) => Math.hypot(p.x, p.y)));
  const from = distance + extent;
  fleet.swarm = { turn, from, slots };
  const c = Math.cos(facing);
  const sn = Math.sin(facing);
  leader.x = near.x + Math.cos(a) * from;
  leader.y = near.y + Math.sin(a) * from;
  for (const s of rest) {
    const p = slots.get(s.id)!;
    s.x = leader.x + p.x * c - p.y * sn;
    s.y = leader.y + p.x * sn + p.y * c;
  }
  state.enemyFleets.push(fleet);
}

// ---------- Test tools (only reachable from dev-mode keys) ----------

/** Spawns a swarm wave right away. */
export function testSpawnSwarm(state: GameState, spawnDistance: number) {
  const center = controlledShip(state);
  const room = CONFIG.maxEnemies - state.ships.filter((s) => s.team === 'enemy').length;
  if (center) spawnSwarm(state, center, spawnDistance, room);
}

/**
 * Test key: an enemy fleet as big as this wave's would be (at least 12), all of one
 * variant (explosive and energy take turns), from one direction.
 */
export function testSpawnVariants(state: GameState, spawnDistance: number) {
  const center = controlledShip(state);
  if (!center) return;
  const room = CONFIG.maxEnemies - state.ships.filter((s) => s.team === 'enemy').length;
  const first = state.nextId;
  spawnEnemyFleet(state, center, spawnDistance, Math.max(12, Math.round(waveFleetValue(Math.max(1, state.wave)))), room);
  state.testVariant = state.testVariant === 'explosive' ? 'energy' : 'explosive';
  for (const s of state.ships) if (s.id >= first && s.team === 'enemy') s.variant = state.testVariant;
}

/** Adds tier-1 ships to your fleet right next to the flagship. */
export function testAddShips(state: GameState, count: number) {
  const leader = controlledShip(state);
  if (!leader) return;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const x = leader.x + Math.cos(a) * (50 + leader.stats.radius);
    const y = leader.y + Math.sin(a) * (50 + leader.stats.radius);
    addShip(state, 'player', leader.type, 1, state.playerFleet, x, y, leader.angle);
    addEffect(state, 'vfx.recruit', x, y);
  }
}

/**
 * Adds one ship of the next tier up (one above your biggest) next to the
 * flagship. You move into it at once, as after a merge (promoteFlagship).
 */
export function testAddNextTier(state: GameState) {
  const leader = controlledShip(state);
  if (!leader) return;
  const tier = Math.max(...state.playerFleet.members.map((s) => s.tier)) + 1;
  const a = Math.random() * Math.PI * 2;
  const x = leader.x + Math.cos(a) * leader.stats.radius * 3;
  const y = leader.y + Math.sin(a) * leader.stats.radius * 3;
  addShip(state, 'player', leader.type, tier, state.playerFleet, x, y, leader.angle);
  addEffect(state, 'vfx.recruit', x, y, 0, tier);
}

/** Destroys one of your smallest ships (never the one you're flying or a merging one). */
export function testRemoveShip(state: GameState) {
  const leader = controlledShip(state);
  const candidates = state.playerFleet.members.filter((s) => s !== leader && !s.merge);
  const victim = formationOrder(candidates).pop();
  if (victim) victim.dead = true;
}

/** Destroys your whole fleet (to test the end-of-run screen). */
export function testDestroyFleet(state: GameState) {
  for (const s of state.playerFleet.members) s.dead = true;
}

/** Spawns an elite right away (even if elites are turned off). */
export function testSpawnElite(state: GameState, spawnDistance: number) {
  const center = controlledShip(state);
  if (center) spawnElite(state, center, spawnDistance);
}

/**
 * A Leviathan (boss) coming in from a random side, `distance` away from `near`.
 * Health like an elite's: it follows the wave's enemy fleet value (CONFIG.leviathan).
 */
function spawnLeviathan(state: GameState, near: Ship, distance: number) {
  spawnLeviathanFrom(state, near, distance, Math.random() * Math.PI * 2);
}

/** A Leviathan coming in from direction `a` (radians from `near`), `distance` away, heading at it. */
export function spawnLeviathanFrom(state: GameState, near: Ship, distance: number, a: number) {
  const L = CONFIG.leviathan;
  const headRadius = currentLeviathanLayout().hitRadius.head;
  const fleet = newFleet('enemy');
  const x = near.x + Math.cos(a) * (distance + headRadius);
  const y = near.y + Math.sin(a) * (distance + headRadius);
  const ship = addShip(state, 'enemy', 'fighter', L.tier, fleet, x, y, a + Math.PI);
  const tier1 = statsFor('fighter', 'enemy', 1).maxHp;
  ship.stats = { ...ship.stats, radius: headRadius };
  ship.stats.maxHp = Math.max(1, Math.round(tier1 * L.healthPerFleetValue * waveFleetValue(state.wave) * enemyHealthMultiplier(state.wave)));
  ship.hp = ship.stats.maxHp;
  ship.leviathan = makeLeviathanBody(x, y, ship.angle);
  fleet.leader = ship;
  state.enemyFleets.push(fleet);
  addSound(state, 'sfx.alert', near, 1, 1, true);
}

/** A Leviathan's parasite at (x, y) (leviathanAttacks.ts): a tiny creature, its own leader. */
export function spawnParasite(state: GameState, x: number, y: number, angle: number) {
  const P = CONFIG.leviathan.parasites;
  const ship = addShip(state, 'enemy', 'fighter', 1, newFleet('enemy'), x, y, angle);
  ship.stats = { ...ship.stats, radius: ship.stats.radius * P.size, maxHp: Math.max(1, ship.stats.maxHp * P.health) };
  ship.hp = ship.stats.maxHp;
  ship.parasite = { host: null, ox: 0, oy: 0, oa: 0, stunned: 0 };
  ship.fleet.leader = ship;
  state.enemyFleets.push(ship.fleet);
  return ship;
}

/** A destroyed Leviathan's items pop out one after another, flying outward (CONFIG.leviathan.loot). */
function updateLootFountains(state: GameState, dt: number) {
  const L = CONFIG.leviathan.loot;
  for (const f of state.lootFountains) {
    f.next -= dt;
    while (f.next <= 0 && f.items.length) {
      f.next += L.every;
      const a = Math.random() * Math.PI * 2;
      const v = randRange(L.speed[0], L.speed[1]);
      state.loot.push({ item: f.items.pop()!, x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: CONFIG.items.lifetime });
      addSound(state, 'sfx.loot', f, 1, 0.5, true);
    }
  }
  state.lootFountains = state.lootFountains.filter((f) => f.items.length);
}

/**
 * Test key 0 (dev copy only): the start of the Leviathan's first wave (CONFIG.leviathan.spawn.fromWave)
 * with a fleet worth CONFIG.leviathan.testJump.fleetValue, level testJump.level, no skills
 * (Game.ts then gives a random weapon, defence and passive). The Leviathan comes next.
 */
export function testJumpToLeviathan(state: GameState) {
  const J = CONFIG.leviathan.testJump;
  const wave = CONFIG.leviathan.spawn.fromWave;
  rebuildPlayerFleet(state, J.fleetValue);
  state.maxFleetSize = Math.max(state.maxFleetSize, J.fleetValue);
  for (const s of state.playerFleet.members) state.maxTier = Math.max(state.maxTier, s.tier);
  state.wave = wave - 1;
  state.waveTimer = 2;
  state.waveLength = 2;
  state.nextLeviathan = true;
  state.leviathanCame = false;
  state.leviathanChance = 0;
  state.eliteDue = false;
  state.level = J.level;
  state.xp = 0;
  state.pendingLevels = 0;
  state.cards = null;
  state.skills = [];
  state.setAside = [];
  state.activeWeapon = 0;
}

/** Spawns a Leviathan right away (test key B). */
export function testSpawnLeviathan(state: GameState, spawnDistance: number) {
  const center = controlledShip(state);
  if (center) spawnLeviathan(state, center, spawnDistance);
}

/** Destroys every enemy inside the given area (they can still leave wrecks). */
export function testKillEnemies(state: GameState, view: { x: number; y: number; w: number; h: number }) {
  for (const s of state.ships)
    if (s.team === 'enemy' && s.x >= view.x && s.x <= view.x + view.w && s.y >= view.y && s.y <= view.y + view.h)
      s.dead = true;
}

/** Test key [: every ship on screen (both sides) takes a gun hit of 15% of its health at a random spot on it, never destroying it (damage marks, docs/SHIP-DAMAGE.md). */
export function testDamageShips(state: GameState, view: { x: number; y: number; w: number; h: number }) {
  for (const s of state.ships) {
    if (s.dead || s.leviathan || s.parasite || s.x < view.x || s.x > view.x + view.w || s.y < view.y || s.y > view.y + view.h) continue;
    const a = Math.random() * Math.PI * 2;
    const d = Math.random() * s.stats.radius;
    damageShip(state, s, Math.min(s.stats.maxHp * 0.15, s.hp - 1), 'gun', { x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d });
  }
}

// ---------- Effects and sounds ----------

export function addSound(state: GameState, name: string, at: { x: number; y: number }, tier = 1, volume = 1, global = false) {
  state.sounds.push({ name, tier, x: at.x, y: at.y, volume, global });
}

export function addEffect(state: GameState, sprite: string, x: number, y: number, angle = 0, tier = 1, scale = 1) {
  const e: Effect = { sprite, tier, x, y, angle, age: 0, scale };
  state.effects.push(e);
  return e;
}

/**
 * The ship you fly is destroyed: a big explosion, a screen shake, and spinning hull
 * debris thrown out from it that carries on with the ship's own movement (CONFIG.death).
 */
function flagshipExplosion(state: GameState, s: Ship) {
  const D = CONFIG.death;
  addEffect(state, 'vfx.flagship-explosion', s.x, s.y, Math.random() * Math.PI * 2, s.tier);
  addSound(state, 'sfx.flagship-explosion', s, s.tier, 1, true);
  state.shake = { time: D.shakeTime, strength: D.shake };
  const size = s.stats.size;
  const count = D.debrisCount + D.debrisPerTier * (s.tier - 1);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const burst = randRange(D.debrisBurstMin, D.debrisBurstMax) * size;
    const r = Math.random() * s.stats.radius * 0.6;
    state.debris.push({
      team: s.team,
      piece: i,
      x: s.x + Math.cos(a) * r,
      y: s.y + Math.sin(a) * r,
      vx: s.vx * D.debrisMomentum + Math.cos(a) * burst,
      vy: s.vy * D.debrisMomentum + Math.sin(a) * burst,
      angle: Math.random() * Math.PI * 2,
      spin: randRange(-D.debrisSpin, D.debrisSpin),
      age: 0,
      life: randRange(D.debrisLifeMin, D.debrisLifeMax),
      scale: size * randRange(0.7, 1.1),
    });
  }
}

/** Debris drifts, spins and slows down; the screen shake fades. */
function updateDebris(state: GameState, dt: number) {
  const k = Math.exp(-CONFIG.death.debrisDrag * dt);
  for (const d of state.debris) {
    d.age += dt;
    d.vx *= k;
    d.vy *= k;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.angle += d.spin * dt;
  }
  state.debris = state.debris.filter((d) => d.age < d.life);
  state.shake.time = Math.max(0, state.shake.time - dt);
}

function updateEffects(state: GameState, dt: number) {
  for (const e of state.effects) e.age += dt;
  state.effects = state.effects.filter((e) => e.age < state.effectDuration(e.sprite, e.tier));
}
