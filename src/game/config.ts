// All the tuning numbers in one place. Change these to change how the game feels.
// Distances are in game pixels, times in seconds, speeds in pixels per second.
//
// The comments here also make the public tuning page (tools/make-tuning-page.mjs):
// - A `/** ... */` comment right above a setting is its description on the page.
// - A `// == Title: note ==` line starts a new section on the page.
// Keep each description to one clear line.

/** How ships fill formation rings (see CONFIG.formationMode). */
export type FormationMode = "original" | "fill";
/** Enemy ship variants: their own art, and guns of that weapon type (CONFIG.variants). */
export type EnemyVariant = "energy" | "explosive";

export interface ShipType {
  /** Hit size (radius). Separate from the art size. */
  radius: number;
  /** Health. */
  maxHp: number;
  /** Top speed. */
  maxSpeed: number;
  /** How quickly it speeds up and slows down. */
  accel: number;
  /** Speed and acceleration multiplier while boosting (Shift, limited by CONFIG.boost). */
  boostMultiplier: number;
  /** Turn speed in radians per second (6.28 = a full circle). */
  turnRate: number;
  /** Seconds between shots. */
  fireCooldown: number;
  /** How far away AI-controlled ships start shooting. */
  range: number;
  /** Shot speed. */
  bulletSpeed: number;
  /** Seconds a shot lasts (its reach is speed × life). */
  bulletLife: number;
  /** Damage per shot. */
  bulletDamage: number;
  /** Where shots appear, measured forward from the ship's centre. */
  gunOffset: number;
  /**
   * Art names from public/assets/manifest.json.
   * - ship: your ships; enemyShip: enemy ships. Ships are drawn in their own
   *   colours (not recoloured per team). Shots are recoloured (CONFIG.teamColors).
   * - Bigger tiers add ".t2", ".t3"... (e.g. "ship.fighter.t2"). A missing
   *   tier uses the closest smaller tier's art (scaled up).
   * - Wrecks add ".wreck" to the ship name (one grey wreck for both sides).
   * - enemyVariants: the art of enemy variants (CONFIG.variants); their standard guns fire that weapon type.
   */
  sprites: { ship: string; enemyShip: string; enemyVariants: Record<EnemyVariant, string>; bullet: string };
}

/** Ship stats at tier 1. Bigger tiers are worked out from these with CONFIG.tiers. */
export const SHIP_TYPES = {
  fighter: {
    radius: 14,
    maxHp: 4,
    maxSpeed: 150,
    accel: 520,
    boostMultiplier: 2.2,
    turnRate: 9,
    fireCooldown: 0.25,
    range: 240,
    bulletSpeed: 380,
    bulletLife: 2.0,
    bulletDamage: 1,
    gunOffset: 14,
    sprites: {
      ship: "ship.fighter",
      enemyShip: "ship.enemy",
      enemyVariants: { energy: "ship.enemy-energy", explosive: "ship.enemy-explosive" },
      bullet: "projectile",
    },
  },
} satisfies Record<string, ShipType>;

export type ShipTypeId = keyof typeof SHIP_TYPES;

/**
 * Pilot skills, picked from cards at each level-up. Weapons (left click) fire
 * with your gun while you hold the button; defences (right click) go off when
 * you click. Each fires again once its cooldown is over. Numbers per skill are
 * in CONFIG (laser, missiles, mines, shield, repulse).
 */
export const SKILLS = {
  laser: {
    name: "Laser",
    enabled: true,
    side: "left",
    icon: "ui.skill.laser",
    text: "A beam that pierces every ship in a line.",
    /** What each upgradeable stat is called on rank-up cards. */
    stats: { power: "damage", rate: "fire rate", size: "beam size" },
  },
  missiles: {
    name: "Missiles",
    enabled: true,
    side: "left",
    icon: "ui.skill.missiles",
    text: "A cluster of homing missiles.",
    stats: { power: "damage", rate: "fire rate", count: "missile" },
  },
  mines: {
    name: "Mines",
    enabled: true,
    side: "left",
    icon: "ui.skill.mines",
    text: "Drops a mine that blows up when an enemy comes near.",
    stats: {
      power: "damage",
      rate: "drop rate",
      size: "blast size",
      count: "mine",
    },
  },
  shield: {
    name: "Shield",
    enabled: true,
    side: "right",
    icon: "ui.skill.shield",
    text: "A bubble that soaks up damage, on you and nearby ships.",
    stats: { power: "strength", rate: "recharge", size: "reach" },
  },
  repulse: {
    name: "Repulse",
    enabled: true,
    side: "right",
    icon: "ui.skill.repulse",
    text: "A shockwave that pushes enemies and their shots away.",
    stats: { power: "force", rate: "recharge", size: "reach" },
  },
  freeze: {
    name: "Freeze",
    enabled: true,
    side: "right",
    icon: "ui.skill.freeze",
    text: "Enemies in a cone in front of you stop moving and shooting for a moment.",
    stats: {
      power: "duration",
      rate: "recharge",
      size: "cone size",
      reach: "range",
    },
  },
  // New skills (docs/SKILLS.md). Left click:
  gatling: {
    name: "Gatling Laser",
    enabled: true,
    side: "left",
    icon: "ui.skill.gatling",
    text: "A rapid volley of laser bolts toward the cursor.",
    stats: { power: "damage", rate: "fire rate", count: "bolt" },
  },
  crescent: {
    name: "Crescent Strike",
    enabled: true,
    side: "left",
    icon: "ui.skill.crescent",
    text: "A spinning golden crescent that curves out and slices through enemies.",
    stats: { power: "damage", rate: "fire rate", size: "crescent size" },
  },
  arcImpulse: {
    name: "Arc Impulse",
    enabled: true,
    side: "left",
    icon: "ui.skill.arc-impulse",
    text: "An electric arc hits the enemy nearest the cursor, then bounces to others nearby.",
    stats: { count: "bounce", power: "damage", rate: "fire rate" },
  },
  ionCloud: {
    name: "Ion Cloud",
    enabled: true,
    side: "left",
    icon: "ui.skill.ion-cloud",
    text: "A cloud of glowing balls that each blow up after a moment.",
    stats: {
      size: "cloud size",
      count: "ball",
      power: "damage",
      rate: "fire rate",
    },
  },
  plasmaLance: {
    name: "Plasma Lance",
    enabled: true,
    side: "left",
    icon: "ui.skill.plasma-lance",
    text: "An energy blade sticks out of your ship for a moment, cutting what it touches.",
    stats: { power: "damage", rate: "fire rate", size: "blade size" },
  },
  splitBeam: {
    name: "Splitting Beam",
    enabled: true,
    side: "left",
    icon: "ui.skill.split-beam",
    text: "A fast beam that splits in two each time it hits.",
    stats: { count: "split", power: "damage", rate: "fire rate" },
  },
  laserPods: {
    name: "Laser Pods",
    enabled: true,
    side: "left",
    icon: "ui.skill.laser-pods",
    text: "Launches pods that each pick a target and shoot it with precise lasers.",
    stats: { count: "pod", power: "damage", rate: "fire rate" },
  },
  // Right click:
  gravityWell: {
    name: "Gravity Well",
    enabled: true,
    side: "right",
    icon: "ui.skill.gravity-well",
    text: "Enemies around the cursor are dragged toward it, harder near the middle.",
    stats: { size: "radius", power: "pull", rate: "recharge" },
  },
  scramble: {
    name: "Scramble",
    enabled: true,
    side: "right",
    icon: "ui.skill.scramble",
    text: "A wave of disruption in front of you: enemies it hits turn and fly at random for a while.",
    stats: { power: "duration", rate: "recharge", size: "wave width" },
  },
  // Batch 3. Left click:
  wrecksplosion: {
    name: "Wrecksplosion",
    enabled: false,
    side: "left",
    icon: "ui.skill.wrecksplosion",
    text: "Every wreck near the cursor blows up, hurting enemies around it. Uses up those wrecks, but hits hard.",
    stats: { power: "damage", rate: "fire rate" },
  },
  tractorBeam: {
    name: "Tractor Beam",
    enabled: false,
    side: "left",
    icon: "ui.skill.tractor-beam",
    text: "Grabs a nearby wreck and hurls it at the enemy nearest the cursor. Uses up the wreck, but hits hard.",
    stats: { count: "beam", power: "damage", rate: "fire rate" },
  },
  // Right click:
  forceWall: {
    name: "Force Wall",
    enabled: true,
    side: "right",
    icon: "ui.skill.force-wall",
    text: "Hold right click to draw a wall with the cursor. Enemies and their shots can't cross it.",
    stats: { power: "drawing time", rate: "recharge" },
  },
  cloak: {
    name: "Cloaking",
    enabled: true,
    side: "right",
    icon: "ui.skill.cloak",
    text: "Your fleet turns invisible for a moment. Enemies keep shooting where you were.",
    stats: { power: "duration", rate: "recharge" },
  },
  hijack: {
    name: "Hijack",
    enabled: true,
    side: "right",
    icon: "ui.skill.hijack",
    text: "A pulse at your cursor turns the enemies it reaches (up to a total fleet value) against their allies for a while.",
    stats: { power: "fleet value", rate: "recharge" },
  },

  cannibalize: {
    name: "Cannibalize",
    enabled: true,
    side: "right",
    icon: "ui.skill.cannibalize",
    text: "Breaks down one of your tier-1 ships to repair your flagship.",
    stats: { power: "repair", rate: "recharge" },
    elites: false,
  },
  timeDilation: {
    name: "Time Dilation",
    enabled: true,
    side: "right",
    icon: "ui.skill.time-dilation",
    text: "Everything except your fleet slows to half speed for a few seconds.",
    stats: { power: "duration", rate: "recharge" },
    elites: false,
  },
  // Passive (always on, no button):
  pdc: {
    name: "Point Defense Cannons",
    enabled: true,
    side: "passive",
    icon: "ui.skill.pdc",
    text: "Two rapid-fire cannons on your flagship shoot down incoming missiles by themselves, while they have ammo.",
    stats: { size: "lock range", power: "ammo", rate: "reload speed" },
    elites: false,
  },
  forceDash: {
    name: "Force Dash",
    enabled: true,
    side: "passive",
    icon: "ui.skill.force-dash",
    text: "Enemies your fleet dashes through take damage.",
    stats: { power: "damage", size: "impact size" },
    elites: false,
  },
  crisisJump: {
    name: "Crisis Jump",
    enabled: true,
    side: "passive",
    icon: "ui.skill.crisis-jump",
    text: "When your flagship drops below 1/5 health, your fleet warps ahead to a safer spot.",
    stats: {},
    elites: false,
  },
  techScanner: {
    name: "Tech Scanner",
    enabled: true,
    side: "passive",
    icon: "ui.skill.tech-scanner",
    text: "The \"Elite incoming\" warning also shows which skills each elite carries.",
    stats: {},
    elites: false,
  },
  radar: {
    name: "Long-Range Radar",
    enabled: true,
    side: "passive",
    icon: "ui.skill.radar",
    text: "A minimap above your XP bar shows your fleet, enemies, elites, wrecks and loot far around you.",
    stats: { reach: "radar range" },
    elites: false,
  },
} satisfies Record<
  string,
  {
    name: string;
    /** false = the skill is switched off: never offered on cards or items, never used by elites. */
    enabled: boolean;
    /** left = weapon (left click, one selected at a time), right = defence (right click), passive = always on. */
    side: "left" | "right" | "passive";
    /** false = elites never get it (skills only you can use). */
    elites?: false;
    icon: string;
    text: string;
    /** The stats its rank-up cards can improve, and what each is called (count: one item, e.g. "missile"). */
    stats: Partial<Record<SkillStat, string>>;
  }
>;

export type SkillId = keyof typeof SKILLS;

/** True if a skill exists and is switched on (`enabled` in SKILLS). Old saves may name skills that no longer exist. */
export const skillEnabled = (id: string): id is SkillId =>
  (SKILLS as Record<string, { enabled: boolean }>)[id]?.enabled === true;

/** Every skill that is switched on. */
export const enabledSkills = () =>
  (Object.keys(SKILLS) as SkillId[]).filter(skillEnabled);

/**
 * Skill tags (card consolidation pass, 2026-11-22): labels shown on cards for now; they don't
 * change anything yet (tag effects and tier-2 weapons with two tags: docs/SKILLS.md). The damage
 * tags match how the game treats each skill's hits (damage.ts); field = force fields and pushes,
 * tech = sensors, systems and tricks.
 */
export const SKILL_TAG_INFO = {
  explosive: { name: 'Explosive', color: '#ff9a3a' },
  energy: { name: 'Energy', color: '#b07cff' },
  ballistic: { name: 'Ballistic', color: '#d8d0b0' },
  field: { name: 'Field', color: '#5fd08a' },
  tech: { name: 'Tech', color: '#6fb8ff' },
} as const;
export type SkillTag = keyof typeof SKILL_TAG_INFO;

/** Each skill's tags (more advanced skills may have two). */
export const SKILL_TAGS: Record<SkillId, SkillTag[]> = {
  laser: ['energy'],
  missiles: ['explosive'],
  mines: ['explosive'],
  gatling: ['energy'],
  crescent: ['energy'],
  arcImpulse: ['energy'],
  ionCloud: ['energy', 'explosive'],
  plasmaLance: ['energy'],
  splitBeam: ['energy'],
  laserPods: ['energy'],
  wrecksplosion: ['explosive'],
  tractorBeam: ['ballistic'],
  shield: ['field'],
  repulse: ['field'],
  freeze: ['field'],
  gravityWell: ['field'],
  scramble: ['tech'],
  forceWall: ['field'],
  cloak: ['tech'],
  hijack: ['tech'],
  cannibalize: ['tech'],
  timeDilation: ['tech'],
  pdc: ['ballistic'],
  forceDash: ['field'],
  crisisJump: ['tech'],
  techScanner: ['tech'],
  radar: ['tech'],
};

/**
 * What a rank-up card improves: power (damage, strength...), rate (shorter
 * cooldown), size, count (more missiles or mines, whole numbers) or reach
 * (Freeze's range).
 */
export type SkillStat = "power" | "rate" | "size" | "count" | "reach";

/**
 * Rarity of cards and equipment, from tier 1 (Common) to 7 (Mythic): name and
 * colour. Mythic is holographic (its colour cycles through pastels; `color` is
 * used where it can't). Odds and bonuses are in CONFIG.rarity.
 */
export const RARITIES = {
  common: { name: "Common", color: "#e8ecf4" },
  uncommon: { name: "Uncommon", color: "#6fe07a" },
  superior: { name: "Superior", color: "#4aa8ff" },
  rare: { name: "Rare", color: "#c890ff" },
  epic: { name: "Epic", color: "#ffd34a" },
  legendary: { name: "Legendary", color: "#e0484a" },
  mythic: { name: "Mythic", color: "#f4c8ff", holo: true },
} as Record<string, { name: string; color: string; holo?: boolean }>;

/** Every rarity, from tier 1 (Common) to tier 7 (Mythic). */
export const RARITY_ORDER = [
  "common",
  "uncommon",
  "superior",
  "rare",
  "epic",
  "legendary",
  "mythic",
] as const;

export type Rarity = (typeof RARITY_ORDER)[number];

/**
 * Equipment: each item gives your whole fleet one bonus. Its size depends on
 * its rarity (see CONFIG.items for the common-rarity bonus of each).
 */
export const ITEM_STATS = {
  damage: {
    name: "Targeting Computer",
    bonus: "damage",
    icon: "ui.item.damage",
  },
  fireRate: {
    name: "Autoloader",
    bonus: "fire rate",
    icon: "ui.item.fire-rate",
  },
  health: { name: "Hull Plating", bonus: "max health", icon: "ui.item.health" },
  speed: { name: "Thrusters", bonus: "speed", icon: "ui.item.speed" },
  stamina: { name: "Fuel Cells", bonus: "boost time", icon: "ui.item.stamina" },
  boostSpeed: {
    name: "Afterburner",
    bonus: "boost speed",
    icon: "ui.item.boost-speed",
  },
  skillRate: {
    name: "Capacitor",
    bonus: "skill recharge",
    icon: "ui.item.skill-rate",
  },
};

export type ItemStat = keyof typeof ITEM_STATS;

export const CONFIG = {
  /**
   * Shots, lasers and other effects are shared by both teams. Team-colour parts are
   * painted in a hue inside hueMin–hueMax, and each team turns those pixels by its own
   * number of degrees (0 red, 120 green, 200 sky blue, 240 blue, 300 magenta).
   * Ships aren't recoloured: enemies have their own art (SHIP_TYPES sprites.enemyShip).
   */
  teamColors: {
    /** Lowest hue (degrees) counted as team colour. */
    hueMin: 180,
    /** Highest hue (degrees) counted as team colour. */
    hueMax: 230,
    /** Greys with less saturation than this (0–1) are left alone, even if faintly blue. */
    minSaturation: 0.4,
    /** How far your team turns the hue (0 = keep sky blue). */
    player: 0,
    /** How far enemies turn the hue (170 turns sky blue into red). */
    enemy: 170,
  },

  /**
   * shipsPerMerge ships of one tier merge into 1 ship of the next tier up. Fleet value
   * counts what every ship is worth in tier-1 ships (T2 = shipsPerMerge, T3 = shipsPerMerge², ...).
   */
  tiers: {
    /** Ships of one tier that merge into one ship of the next tier. */
    shipsPerMerge: 12,
    /** Merging only starts once your fleet value reaches this. */
    mergeStartsAt: 18,
    /** Each tier up multiplies health and damage per second by this. */
    powerPerTier: 8,
    /** Shots per volley for tier 2 and up (tier 1 fires 1). Damage is split between them. */
    shotsPerVolley: 2,
    /** Each tier up multiplies hit size, gun position and shot size by this. */
    sizePerTier: 1.5,
    /** Each tier up multiplies shot speed by this. */
    shotSpeedPerTier: 1.2,
    /** Each tier up multiplies shot reach and AI firing range by this. */
    rangePerTier: 1.5,
    /** Each tier up fires this many times slower, with harder shots so damage per second is unchanged. */
    fireIntervalPerTier: 1.25,
    /** Each tier up multiplies turn speed by this (0.5 = half as fast), so big ships feel heavy. */
    turnRatePerTier: 0.5,
    /** Turning stops getting slower past this tier: bigger ships turn as fast as this tier (the slowest any ship gets). */
    slowestTurnTier: 4,
    /** Each tier up multiplies an enemy's chance of leaving a wreck by this. */
    wreckChancePerTier: 0.4,
    /** Longest time (seconds) the merging ships take to fly together. */
    mergeDuration: 1,
    /** Shots fired in a ring when a merge finishes, each as strong as the new ship's normal shot (0 = off). */
    mergeBurstShots: 32,
  },

  /**
   * The ship you fly is faster moving toward where it faces (the mouse) and
   * slower backing away. Sideways is normal speed, with a smooth blend between.
   */
  /**
   * Reinforcements (a comeback help): after wave `afterWave`, when losses bring your fleet value
   * below `belowShare` of your best this run, Fleet HQ warps in a friendly fleet worth what an enemy
   * fleet of this wave would be. It dashes in to a point ahead of you, then flies to your fleet and
   * joins it (like recruiting wrecks), shooting at enemies on the way. It can't be damaged until
   * shortly after joining.
   */
  reinforcements: {
    /** They can only come after this wave. */
    afterWave: 30,
    /** They come when your fleet value drops below this share of your best fleet value this run. */
    belowShare: 0.7,
    /** Times per run they can come. */
    perRun: 1,
    /** Seconds of play before they can come again (matters only if perRun is more than 1). */
    cooldown: 300,
    /** They dash in to this far ahead of your flagship, along the way it's moving (game pixels). */
    aheadDistance: 300,
    /** Seconds the dash in takes (they warp in just out of view behind you). */
    dashTime: 0.8,
    /** Speed while flying to join your fleet, compared to a ship's normal top speed. */
    joinSpeed: 2.2,
    /** Seconds they stay immune to damage after joining your fleet. */
    shieldAfterJoin: 0.5,
    /** Seconds the "reinforcements" announcement shows. */
    alertSeconds: 4,
  },

  /**
   * Enemy variants: ships with their own art whose guns fire energy beams or missiles instead of
   * shots. Some waves bring a squadron of one variant: a share of the wave's ships, those spawned
   * closest together. Elites never are variants.
   */
  variants: {
    /** Chance (0–1) that a wave brings a squadron of one variant. */
    chance: 0.3,
    /** Share of the wave's ships (elites aside) that are of that variant. */
    share: 0.5,
    /** First wave explosive (missile) enemies can come. */
    explosiveFromWave: 7,
    /** First wave energy (beam) enemies can come. When both can, each is as likely. */
    energyFromWave: 12,
  },

  /**
   * Leviathan (boss, first version: only flies and can be shot; no attacks or spawn rules yet, test
   * key B). A head and a chain of body segments that follow exactly where the head flew. One shared
   * health pool: hitting any segment hurts it. How its body is put together (segments, gaps, hit
   * circles, pivots) is art, set in ShipArt (Bosses → Leviathan); these are how it behaves.
   */
  leviathan: {
    /** Cruising speed (pixels per second; a tier-1 ship flies 150). */
    speed: 140,
    /** How fast it can turn while cruising (radians per second); with the speed, this sets how tight it curves. */
    turnRate: 1.6,
    /** It circles its target at about this distance between attacks. */
    circleDistance: 280,
    /** How quickly it speeds up or slows down (pixels per second, each second). */
    accel: 340,
    /** Off-screen, it catches up: beyond catchUpFrom from its target it swims faster, reaching catchUpSpeed catchUpOver further out (your ships fly 150, 330 boosting). */
    catchUpFrom: 600,
    catchUpOver: 400,
    catchUpSpeed: 450,
    /**
     * Sensor glitch (experimental, the user's 2026-11-22 notes): while a Leviathan is alive, your
     * sensors show false Leviathan readings (edge arrows and radar dots identical to the real one),
     * sometimes lose the real one (its arrow or its radar dot, never both at once), and glitch:
     * rows of pixels jump sideways with colour fringes for a moment, on single arrows or the whole radar.
     */
    sensorGlitch: {
      /** false = none of it. */
      enabled: true,
      /** Seconds between false readings (at random between). */
      decoyEvery: [1.5, 4] as [number, number],
      /** Seconds each false reading lasts (at random between). */
      decoyLife: [0.5, 3] as [number, number],
      /** Where a false reading appears: this many screens (the view's longer side) from your flagship, at random between (beyond 0.5 = off-screen, so it shows as an arrow). */
      decoyScreens: [0.7, 2.2] as [number, number],
      /** Seconds between losing the real reading (its arrow or radar dot), and how long it's gone (at random between). */
      dropoutEvery: [4, 9] as [number, number],
      dropoutLife: [0.5, 3] as [number, number],
      /** Glitches: each indicator (every arrow, and the radar) glitches on average this often (seconds), for glitchTime seconds. */
      glitchEvery: 1.6,
      glitchTime: 0.1,
      /** Rows of pixels jump this far sideways (art pixels on arrows, screen pixels on the radar), and colours split this far apart. */
      glitchShift: 3,
      glitchFringe: 1,
    },
    /**
     * Rift jump (the user, 2026-11-22): left more than `screens` screens behind (the view's longer
     * side, from your flagship to its nearest piece), it dives into a rift opening just ahead of its
     * head and comes out of another inside your view, `insetMin`–`insetMax` screen pixels in from the
     * edges, heading toward you (± `aimSpread` degrees). Not while it attacks; `cooldown` seconds
     * between jumps.
     */
    rift: {
      /** How far behind (screens) before it jumps. */
      screens: 2,
      /** Seconds between jumps (from one jump to the next). */
      cooldown: 10,
      /** Where it comes out: this many screen pixels in from the view's edges (at random between). */
      insetMin: 50,
      insetMax: 100,
      /** Never closer than this to your flagship when it comes out (game pixels). */
      minFromFlagship: 220,
      /** It comes out heading toward your flagship, give or take this many degrees. */
      aimSpread: 35,
      /** Seconds the rifts take to open (its head reaches the first as it opens) and to close behind its tail. */
      openTime: 0.7,
      closeTime: 0.6,
      /** Rift image size (boss.leviathan.rift, the entrance's rift). */
      scale: 1.3,
    },
    /**
     * Roars: it turns its head to the side toward your flagship, opens its mouth and roars (a little
     * screen shake). Always when it first comes into view, then now and then while not attacking.
     */
    roar: {
      /** Seconds a roar lasts (its head turns first, then the mouth opens); about as long as the roar sound (3.5 s, fading out). */
      time: 2.5,
      /** "In view": its head within this distance of your flagship (the fight's view is about 540 from the middle to the top). */
      inView: 480,
      /** Seconds between roars during the fight (random between the two). */
      every: [12, 22] as [number, number],
      /** Screen shake: strength in screen pixels. */
      shake: 3,
    },
    /**
     * Ram: it slows and pulls its head back (flashing, roaring), then charges straight at where your
     * fleet was, its head hitting much harder, then swings round in a wide turn. Never during its beam.
     */
    ram: {
      /** Seconds between rams (counted while it isn't attacking). */
      every: 6,
      /** It only rams a target within this distance of its head. */
      range: 900,
      /** Seconds of warning before it charges. */
      warnTime: 0.6,
      /** Its speed while warning (it nearly stops, turning to face its target). */
      warnSpeed: 30,
      /** How fast its head pulls back while warning (pixels per second). */
      pullBack: 50,
      /** Charging speed. */
      speed: 430,
      /** Most seconds a charge lasts. */
      time: 1.1,
      /** Its turn rate while charging (low: it charges almost straight, so you can dodge). */
      steer: 0.35,
      /** Seconds of the wide turn after a charge, back to cruising speed. */
      recoverTime: 1.6,
      /** Turn rate during that recovery (lower than cruising: a wide swing). */
      recoverTurnRate: 0.8,
      /** Damage from its head while charging, as a share of the ship's full health (its body's normal hit: body.damage). */
      headDamage: 0.1,
      /** Knock from its head while charging (pixels per second). */
      headKnockback: 520,
      /** How bright its head flashes when the warning starts (0–1). */
      warnFlash: 0.8,
    },
    /**
     * Energy balls: every few seconds of combat it lets go of a crackling ball that drifts toward your
     * fleet (wandering a little) and pulses, hurting every ship near it (either side). They can't be
     * hurt (shots pass through) and stay until the Leviathan dies.
     */
    orbs: {
      /** Seconds of combat between balls. */
      every: 3,
      /** "Combat" = your flagship within this distance of its head. */
      combatRange: 1100,
      /** Most balls at once. */
      max: 40,
      /** How fast a ball homes in on a ship of yours (pixels per second; your ships fly 150). */
      speed: 140,
      /** A ball homes in on your nearest ship within this distance; otherwise it keeps to its spot in the cloud. */
      attractRange: 380,
      /** ...but only while it's within this distance of the Leviathan's middle: fly away from the beast and its balls fall back to the cloud. */
      leash: 600,
      /** The cloud around the Leviathan's middle: each ball's spot is between these distances from it (game pixels). */
      cloud: [120, 420] as [number, number],
      /** How fast the spots circle the Leviathan (radians per second). */
      cloudTurn: 0.25,
      /** Fastest a ball flies back to its spot (faster than the Leviathan catching up, 450, so the cloud keeps up). */
      followSpeed: 500,
      /** How quickly a ball changes speed and direction (higher = snappier). */
      steer: 3,
      /** How much its path wanders either side of straight at you (radians). */
      wander: 0.9,
      /** How quickly the wander changes (cycles per second). */
      wanderSpeed: 0.35,
      /** A ball bursts when one of your ships comes this close to its middle (game pixels, plus the ship's own size). Until 2026-11-22 they pulsed every 2 s instead (5%, reach 70). */
      contactRadius: 14,
      /** Reach of the burst's shockwave from the ball's middle (game pixels; the pulse ring's art, boss.leviathan.orb-pulse, is drawn for 70 and scaled to this). 140 until the user's "2/3" (2026-11-22). */
      radius: 93,
      /** The shockwave pushes the ships it hits straight out from its middle: this speed (pixels per second) at the middle, fading to half at its edge. Never the Leviathan or merging ships. */
      push: 280,
      /** Blood shots it sprays out (the same as a wound's: they fly and burst on ships, CONFIG.leviathan.wounds). */
      bloodShots: 5,
      /** Damage to every ship the shockwave reaches (either side, not the Leviathan), as a share of that ship's full health. */
      damage: 0.2,
      /** Screen shake when one bursts (game pixels; a roar is 3). */
      shake: 2,
    },
    /**
     * Wounds: every time it loses 1/count of its health, the blow that did it sprays purple blood
     * shots in all directions from where it landed (hurting either side), its piece flashes with a
     * ripple, and parasites burst out, except from its head or tail (blood only).
     */
    wounds: {
      /** Wounds over its whole health (20 = one every 5%). */
      count: 20,
      /** Blood shots per wound. */
      bloodShots: 24,
      /** Their speed (pixels per second), ± bloodSpeedRandom of it. */
      bloodSpeed: 260,
      bloodSpeedRandom: 0.35,
      /** Seconds each blood shot flies. */
      bloodLife: 4,
      /** How quickly blood shots slow down (share of their speed lost per second; 0.6 until 2026-11-20, now they fly about twice as far). */
      bloodDrag: 0.02,
      /** Damage per blood burst to each ship it reaches, as a share of the ship's full health. */
      bloodDamage: 0.03,
      /** A blood shot's size for hitting ships (game pixels). */
      bloodRadius: 4,
      /** When a blood shot hits a ship it bursts: every ship within this distance (game pixels, plus its own size) takes bloodDamage. */
      bloodBlastRadius: 45,
      /** Parasites per wound (a random number between these). */
      parasitesMin: 15,
      parasitesMax: 20,
    },
    /**
     * Parasites: little creatures that burst from its wounds and latch onto your ships, slowing your
     * whole fleet (more parasites = slower). Dashing shakes them loose. They can be shot like any enemy
     * (not by the ship carrying them).
     */
    parasites: {
      /** Most parasites alive at once (more wounds add none while at this). */
      max: 80,
      /** Their hit size, as a share of a tier-1 ship's. */
      size: 0.5,
      /** Their health, as a share of a tier-1 enemy's (with the wave's health growth). */
      health: 0.5,
      /** Flying speed (pixels per second). */
      speed: 230,
      /** How quickly they change speed and direction (pixels per second, each second). */
      accel: 600,
      /** Speed they burst out of a wound at. */
      burstSpeed: 200,
      /** Your fleet's speed drops by this share per latched parasite... */
      slowPerParasite: 0.03,
      /** ...but never by more than this. */
      maxSlow: 0.5,
      /** A dash flings latched parasites off at this speed... */
      shakeSpeed: 260,
      /** ...and they tumble, harmless, for this many seconds before coming back. */
      stunTime: 1.2,
      /** XP for destroying one, as a share of a tier-1 enemy's (there can be hundreds per fight). */
      xp: 0.25,
    },
    /**
     * When it comes: from `fromWave`, each wave adds `chancePerWave` to the chance that the next wave
     * is a Leviathan (20%, 40%, 60%...) until one comes, never right after a wave with an elite; that
     * wave's usual enemies don't come (its intro plays instead, and the first lightning strike destroys
     * every enemy ship left, leaving nothing). The waves wait until it's dead; the build-up starts again
     * after. While one is on the field the camera is never closer than at a tier-3 fleet.
     */
    spawn: {
      /** Off = it only comes with the test keys. */
      enabled: true,
      fromWave: 27,
      chancePerWave: 0.2,
      /** The chance at fromWave itself, the first time (1 = it always comes then, for testing; the user, 2026-11-20). Later build-ups use chancePerWave. */
      firstChance: 1,
      /** Only one Leviathan per run (for now; the user, 2026-11-20). Off = the build-up starts again after each one. */
      oncePerRun: true,
    },
    /** What it drops: items of Superior (blue) rarity or better, and items below that, popping out one after another like a fountain. */
    loot: {
      /** Items of Superior (blue) rarity or better (with an elite's odds among those). */
      rare: 3,
      /** Items below Superior (Common or Uncommon, normal odds). */
      common: 5,
      /** Seconds between items. */
      every: 0.15,
      /** How fast they fly out (pixels per second, random between the two). */
      speed: [120, 300] as [number, number],
    },
    /** Test key 0 (dev copy only): jump to the start of fromWave with a fleet worth this (a career bot's median there) and a random weapon, defence and passive at this level. */
    testJump: {
      /** Your fleet's value after the jump. */
      fleetValue: 317,
      /** Your level after the jump. */
      level: 8,
    },
    /**
     * Its entrance: words typing across the top of the screen, distant purple lightning far beyond the
     * stars, a flash as a rift tears open there, its silhouette rushing out of it (glowing, then dark),
     * then it comes for you. Times in seconds from the start.
     */
    intro: {
      text: "The fabric of space grows thin...",
      /** The words are drawn with the pixel font (ui.font.pixel) inside the game picture (so the CRT effect covers them): this many screen pixels per font pixel on a 1080-tall screen (rounded to whole game pixels). */
      textPixel: 4,
      /** Where the words sit: share of the screen's height from the top to their middle. */
      textAt: 0.24,
      /** Their colour and their shadow's (one font pixel down and right). */
      textColor: "#eadcff",
      textShadow: "#24083f",
      /** Letters typed per second. */
      typeSpeed: 18,
      /** The words stay until this time, then fade out over textFade. */
      textUntil: 5,
      textFade: 1,
      /** Lightning crackles from this time until the words are gone, one bolt every boltGap seconds (random between the two). */
      lightningFrom: 0.5,
      boltGap: [0.12, 0.45] as [number, number],
      /** Seconds each bolt shows. */
      boltLife: 0.3,
      /** How much the distant layer moves with your fleet (0 = not at all, 1 = like your ships; the stars are 0.3 and 0.6). */
      parallax: 0.03,
      /** The flash and the rift tearing open. */
      riftAt: 6.4,
      /** The whole-screen flash: strength (0–1) and seconds it takes to fade. */
      flash: 0.65,
      flashTime: 0.6,
      /** The rift's size (× its image; on a 1080-tall screen). */
      riftScale: 1.6,
      /** Its silhouette comes out this long after the rift opens... */
      silhouetteAfter: 0.5,
      /** ...this fast (its own pixels per second)... */
      silhouetteSpeed: 800,
      /** ...this big (× its real size; it's far away)... */
      silhouetteScale: 0.55,
      /** ...each piece glowing white-purple as it comes out, fading to dark over this many seconds. */
      glowFade: 0.9,
      /** The rift closes this long after the tail is out. */
      closeAfter: 0.6,
      /** Then, this long after, it enters the fight (from where its silhouette went: up and to the left). */
      enterAfter: 1.5,
      /** Silhouette colours: its dark body and the glow. */
      dark: "#0d0616",
      glow: "#f0d8ff",
    },
    /**
     * Its death: time slows and the view zooms in a little (like your last ship's), then purple
     * explosions consume its pieces one after another from the one hit outward, pulses of light run
     * along the body and shockwaves race out, ending in one last huge shockwave.
     */
    death: {
      /** Slow motion: real seconds, speed of time meanwhile, and zoom in. */
      slowmoTime: 1.0,
      slowmoScale: 0.15,
      slowmoZoom: 1.3,
      /** Seconds between neighbouring pieces exploding (spreading out from the one hit). */
      spread: 0.18,
      /** Explosions per piece, over blastTime seconds, each this big (random between the two). */
      blasts: 4,
      blastTime: 0.5,
      blastScale: [1.3, 2.4] as [number, number],
      /** A pulse of light runs along the body this often (seconds), crossing each piece this much later. */
      pulseEvery: 0.3,
      pulseDelay: 0.025,
      /** A shockwave from an exploding piece this often (seconds), this big. */
      shockEvery: 0.45,
      shockScale: 3.5,
      /** The last, huge shockwave, and seconds after the last piece before it's over. */
      finalShockScale: 8,
      endDelay: 0.6,
      /** Screen shake strength while it dies (screen pixels). */
      shake: 6,
    },
    /** Hit flashes on its pieces (drawn as a light silhouette over the piece, fading out). */
    flash: {
      /** Flash on a piece hit by any shot (0–1). */
      hit: 0.35,
      /** Flash on the piece hit by a wound (every 1/20 of its health), rippling into its neighbours. */
      wound: 1,
      /** How fast flashes fade (per second). */
      fade: 5,
      /** A wound's flash ripples this many pieces each way... */
      rippleReach: 3,
      /** ...weaker by this much per piece... */
      rippleFalloff: 0.55,
      /** ...and this many seconds later per piece. */
      rippleDelay: 0.05,
      /** The flash colour (purple-white). */
      color: "#f0d8ff",
    },
    /** Its head watches your flagship: straight (top view) while the flagship is within this many degrees of straight ahead. */
    frontViewAngle: 20,
    /** Past frontViewAngle and up to this many degrees off straight ahead it shows the half-side head; further round (to its side or behind), the side head. */
    sideViewAngle: 60,
    /** Further round than this (degrees, i.e. behind it), the head keeps looking over the shoulder it already uses instead of flipping sides. */
    behindAngle: 150,
    /** Seconds the flagship must stay in another direction before the head starts to change view (either way), so it doesn't flicker. */
    sideViewHold: 0.15,
    /** Seconds the head shows the half-side view on its way between the top and side views (a quick in-between). */
    viewStepTime: 0.08,
    /** Its charged beam: it points its nose at your flagship with its head turned fully to the side, opens its mouth and charges (a ball grows, sparks rush in, a warning line shows where it will fire), then fires a huge beam for a few seconds that slowly follows your flagship. */
    beam: {
      /** Seconds after it appears before its first beam. */
      firstDelay: 5,
      /** Seconds between the end of one beam and the start of the next. */
      every: 14,
      /** It only starts a beam while your flagship is within this distance of its head. */
      range: 1100,
      /** Longest it spends turning its nose onto your flagship (and its head fully to the side) before it charges anyway (seconds). */
      aimTime: 1.5,
      /** It starts charging once its head is fully turned and your flagship is within this many degrees of where its nose (the beam) points. */
      aimTolerance: 15,
      /** Seconds of charging (the ball grows; the warning line shows). */
      chargeTime: 2,
      /** Seconds of firing. */
      fireTime: 3,
      /** Its head's speed while aiming, charging and firing (it drifts slowly, pixels per second). */
      moveSpeed: 45,
      /** While charging, how fast its aim (the warning line) follows your flagship, in pixels per second where your flagship is. Faster than your ships (150), so the warning stays on you. */
      chargeTrackSpeed: 220,
      /** While firing, how fast the beam sweeps toward your flagship, in pixels per second where your flagship is. Just below a ship's top speed (150), so you can outrun it (boost makes it easier). */
      fireTrackSpeed: 130,
      /** Width of the part that hurts (game pixels; the art is about 50 thick). */
      width: 44,
      /** Damage each second to every ship it touches, as a share of that ship's full health (0.5 = destroyed in 2 s; shields absorb it first). */
      damagePerSecond: 0.15,
      /** Push on its head when the beam fires (pixels per second, fading out). */
      recoil: 160,
      /** How quickly the recoil push fades (per second). */
      recoilFade: 5,
      /** Screen shake when it fires: seconds. */
      shakeTime: 0.35,
      /** Screen shake when it fires: strength in screen pixels. */
      shake: 6,
      /** The beam is this much thicker the moment it fires, settling to normal over `burstTime`. */
      burstScale: 1.35,
      /** Seconds the beam takes to settle from `burstScale` to its normal thickness. */
      burstTime: 0.25,
      /** Seconds it takes to thin out and vanish at the end. */
      fadeTime: 0.25,
      /** The charge ball's size when charging starts (1 = its image's size, reached when fully charged). */
      ballStart: 0.15,
      /** How far the ball shakes about while charging (game pixels, growing with the charge). */
      ballQuiver: 1.5,
    },
    /** Joints in each fin (where it bends); the fin image is cut into one more slice than this. */
    finJoints: 2,
    /** How quickly a fin's first joint catches up with its root when the body turns (higher = stiffer). */
    finStiffness: 9,
    /** The same at the fin's tip (lower = it trails and flows more). */
    finTipStiffness: 4,
    /** How far fins sway by themselves at their tips (degrees), so they look alive when swimming straight. */
    finSway: 7,
    /** Sways per second. */
    finSwaySpeed: 0.6,
    /** Health = this × the wave's enemy fleet value × a tier-1 enemy's health (like elites, which use 8). Tuned with bots (2026-11-19) for a fight of a few minutes around wave 30 (100); 2/3 of that since 2026-11-22 (the user). */
    healthPerFleetValue: 66.7,
    /**
     * Its damage marks (docs/SHIP-DAMAGE.md, like ships' but flesh): hits tear and burn its body
     * pieces (not its head), coloured from its own textures; each wound (blood bursting out) leaves
     * a big gash glowing inside, charred around; steady blood instead of smoke.
     */
    damage: {
      /** A wound's gash: as big as a hit taking this share of a piece's health. */
      woundStrength: 0.6,
      /** A wound's charred rim (pixels wide). */
      woundRim: 2,
      /** Most marks on one piece. */
      maxMarks: 6,
      /** Inside a torn mark: raw flesh (repeats across the piece). */
      torn: 'boss.leviathan.damage-torn',
      /** Inside a wound's gash: glowing flesh (repeats). */
      inside: 'boss.leviathan.damage-inside',
      /** Around a mark, and its burns: charred flesh (repeats). */
      char: 'boss.leviathan.damage-char',
      /** Its burns' colours from hottest (left) to cold (right). */
      heat: 'boss.leviathan.damage-heat',
      /** Purple blood drops instead of smoke (from burns and below smokeBelow of its health; particle settings as for thrusters). */
      drops: { sprite: 'boss.leviathan.particle-blood', perSecond: 8, speed: 18, angle: 360, life: 1.2, drag: 0.6 },
      /** Spurts of blood instead of sparks (below sparksBelow of its health). */
      spurt: { sprite: 'boss.leviathan.particle-blood', perSecond: 1, speed: 60, angle: 360, life: 0.5, drag: 2 },
      /** Its pieces each give off this share of a ship's drops and spurts (there are many of them). */
      perPiece: 0.3,
    },
    /**
     * The Leviathan: each body piece (and its head, in every view) rolls along its length as
     * it turns, so a bend rolls down the body like a wave. No pitch. Its shape: ShipArt → Bosses →
     * Leviathan → Volume.
     */
    roll: {
      /** Most roll (degrees). */
      maxBank: 30,
      /** Roll per turning speed: degrees for each radian per second the piece turns. */
      bankPerTurn: 14,
      /** How quickly the roll follows (per second). */
      response: 5,
      /** Its head's most roll (degrees): instead of rolling with its turns, the head leans toward its next change of picture (top ↔ half-side ↔ side), most just before the change, so the roll and the picture change read as one turn. */
      headLead: 30,
      /** Drawn in steps of this many degrees. */
      step: 4,
    },
    /** Frozen (Freeze skill), it's never stopped: it swims, turns and attacks at this share of its normal pace. */
    freezeSlow: 0.5,
    /**
     * Its body hits: any ship touching any piece (either side; it's a beast) is pushed out and knocked
     * away, and takes damage (once per `cooldown` per ship). Nothing pushes it back: it always swims on.
     */
    body: {
      /** Damage per hit, as a share of the ship's full health (shields absorb it first). */
      damage: 0.03,
      /** Seconds before the same ship can be hurt by its body again (it's still pushed out meanwhile). */
      cooldown: 0.5,
      /** How hard a hit knocks the ship away from the piece (pixels per second added to its speed). */
      knockback: 260,
      /** Share of the body's own speed (along the piece) added to the knock, so a passing body sweeps ships along. */
      carry: 0.6,
    },
    /** Tier it counts as (XP for destroying it and its damage later). */
    tier: 4,
  },

  /**
   * Ship guns, placed per ship in ShipArt (art.json). Every ship of a tier has the same damage per
   * second budget (a tier-1 ship's bulletDamage / fireCooldown, × powerPerTier per tier), shared
   * between its guns by size: a gun's share is powerPerTier^(size − 1) out of the total. A gun fires
   * at fireCooldown × fireIntervalPerTier^(size − 1) × its type's rate, with the damage that makes up
   * its share, × its type's efficiency. Ships with no guns placed get 1 gun at tier 1, 2 side by side above.
   */
  guns: {
    /** How fast a size-1 turret turns (radians per second); hulls turn at 9 at tier 1. */
    turretTurnRate: 8,
    /** Each gun size up multiplies turret turn speed by this. */
    turretTurnRatePerSize: 0.7,
    /** How far a turret can turn either side of its resting direction (degrees; 180 = all the way round). */
    turretArc: 135,
    /** A gun (fixed, or a turret on an AI ship) fires when its target is within this many radians of where it points. */
    aimTolerance: 0.25,
    /**
     * Per weapon type: rate = how many times longer it waits between shots (stronger shots, same damage
     * per second); efficiency = damage multiplier, because equal raw damage isn't equal danger
     * (beams hit every ship in a line, missiles rarely miss).
     */
    types: {
      /** Plain shots (today's guns). */
      ballistic: { rate: 1, efficiency: 1 },
      /**
       * Searing beams (Laser skill art): each shot stays on for `duration` seconds, attached to its gun
       * (it sweeps as the ship turns). It stops at the first enemy ship, Shield bubble or Force Wall in its
       * way and burns it for as long as it touches (the shot's damage spread over `duration`; a gun that
       * fires again while its beam is on keeps the one beam going, with the damage left added). With
       * nothing in the way it reaches `reachScreens` × the screen's diagonal. If what it burns is
       * destroyed, it carries on to whatever is behind. `width` is for a size-1 gun (grows like ship size).
       * `shieldRadius`: a shielded ship's bubble, × its hit radius. `enemyDamage`: enemy ships' energy
       * beams do this many times their normal damage (they hold back at range, CONFIG.enemyTactics).
       */
      energy: { rate: 2.5, efficiency: 0.6, width: 4, duration: 0.8, reachScreens: 2, shieldRadius: 1.4, enemyDamage: 1.2 },
      /**
       * Small homing missiles (they fly like the Missiles skill's, CONFIG.missiles): `missiles` per
       * shot by default (each gun can set its own in ShipArt), sharing the shot's damage, fanned out
       * up to `spread` degrees either side of where the gun points. `enemyTargetRange`: enemy ships
       * with explosive guns start firing at targets this many times farther than their normal shot range.
       */
      explosive: { rate: 3, efficiency: 0.75, missiles: 1, spread: 20, enemyTargetRange: 2 },
    },
  },

  /**
   * Damage marks (2026-11-20, docs/SHIP-DAMAGE.md; game/damage.ts, shipDamage.ts): hits leave marks
   * on ships' hulls where they land (gun shots tear plating open). Just for looks.
   */
  damage: {
    /** Marks on ships at all. */
    enabled: true,
    /** Hits remembered on a ship until they're drawn as marks (the latest ones). */
    pendingHits: 8,
    /** Most marks on a tier-1 ship. */
    maxMarks: 6,
    /** Each tier up allows this many more marks. */
    marksPerTier: 3,
    /** A mark's smallest radius, as a share of the ship's size (square root of its hull area). */
    sizeMin: 0.05,
    /** How much bigger a harder hit makes it: this share of the ship's size × the square root of the hit's strength (damage ÷ max health). */
    sizePerStrength: 0.25,
    /** Largest mark radius (art pixels). */
    sizeMax: 9,
    /** A new hit this close to a mark (× its radius) grows that mark instead of making another. */
    mergeReach: 1.2,
    /** How ragged a mark's edge is (0 = round). */
    ragged: 0.45,
    /** Torn edges: the hull's own colour darkened to this share. */
    edgeShade: 0.45,
    /** Marks at least this big (radius, art pixels) get a torn edge; smaller ones are all hole. */
    edgeFrom: 2.5,
    /** Marks follow health: below this share of its lost health in marks (strengths added up), a ship gets extra marks; repaired, marks above 1.2 × its lost health go. */
    followHealth: 0.5,
    /** Strength of an extra mark added to follow health. */
    extraStrength: 0.08,
    /** Energy burns: a spot's radius as a share of a torn mark's for the same hit. */
    burnSize: 0.7,
    /** Smallest burn radius (art pixels): a beam's touch. */
    burnMin: 0.8,
    /** The Laser's line across the hull: its half width as a share of a burn spot's radius. */
    lineWidth: 0.5,
    /** Seconds a white-hot burn takes to cool down to scorch. */
    coolTime: 1.5,
    /** How far scorch turns the hull toward the scorch texture (0–1). */
    scorchMix: 0.85,
    /** Burn strength (damage ÷ max health, added up over a moment) that makes a puff of smoke rise from the burn. */
    smokeFrom: 0.08,
    /** How fast that added-up burn fades (per second), so slow trickles never smoke. */
    burnFade: 0.1,
    /** Seconds a burn smokes. */
    smokeTime: 3,
    /** Most smoking spots on a ship at once. */
    smokeSpots: 3,
    /** Smoke particles from a burn (per second for a tier-1 ship, more for bigger ones; speed, spread, life, drag as for thruster particles). */
    smoke: { sprite: 'vfx.particle.smoke', perSecond: 8, speed: 12, angle: 360, life: 1.4, drag: 1 },
    /** Missile hits: a torn mark ringed by a burn this warm (0–1 of white hot). */
    missileHeat: 1,
    /** The burn ring's radius as a multiple of the hole's. */
    missileBurnSize: 1.6,
    /** Missile blasts push the ship they hit along the missile's way (game pixels per second), most for hits taking at least `fullAt` of its max health; the ship you fly is pushed `flagship` × as much. */
    push: { speed: 140, fullAt: 0.25, flagship: 0.35 },
    /** Debris knocked off by gun hits: chance per hit = this × its strength (damage ÷ max health). */
    debrisChance: 5,
    /** Missile hits knock debris off this many times as often. */
    missileDebris: 1.5,
    /** Debris pieces per hit: 1, plus up to this many per unit of strength. */
    debrisPerStrength: 12,
    /** Most debris pieces from one hit. */
    debrisMax: 6,
    /** A debris piece's size (art pixels across): the smallest, and the most for the hardest hits. */
    debrisSize: [1, 3],
    /** How fast debris flies off (game pixels per second, random between these). */
    debrisSpeed: [30, 110],
    /** How long a debris piece lasts (seconds, random between these). */
    debrisLife: [0.8, 1.8],
    /** How fast debris spins (turns per second, at most). */
    debrisSpin: 2,
    /** How much of the ship's own speed its debris keeps. */
    debrisMomentum: 0.7,
    /** Most debris pieces at once. */
    debrisMaxPieces: 300,
    /** Below this share of its health a ship gives off sparks from its damaged spots now and then. */
    sparksBelow: 0.5,
    /** Spark bursts per second at nearly no health (fewer the healthier it is). */
    sparkBursts: 2.5,
    /** Sparks per burst (random between). */
    sparkCount: [2, 5],
    /** A spark particle (speed, spread, life, drag as for thruster particles). */
    spark: { sprite: 'vfx.particle.spark', perSecond: 1, speed: 70, angle: 360, life: 0.35, drag: 2 },
    /** Below this share of its health a ship trails steady smoke from its damaged spots. */
    smokeBelow: 0.25,
    /** That smoke's particles per second per spot (tier 1; more for bigger ships). */
    lowSmoke: 6,
    /** How many of its damaged spots smoke. */
    lowSmokeSpots: 2,
  },

  /**
   * Ship volume (2026-11-20, engine/tilt.ts): ships (yours and enemies) bank into turns and pitch as
   * they speed up or slow down, drawn as a 3D hull guessed from their outline (shape per ship in
   * ShipArt → Volume). Just for looks: hits and guns work as before. Settings → General switches it.
   */
  volume: {
    /** On by default (each player can switch it off in Settings → General). */
    enabled: true,
    /** Most bank (degrees, rolling along its length into a turn). */
    maxBank: 30,
    /** Bank per turning speed: degrees of bank for each radian per second it turns. */
    bankPerTurn: 22,
    /** Most pitch (degrees; nose up while speeding up, down while slowing). */
    maxPitch: 10,
    /** Pitch per acceleration: degrees for each 100 pixels per second gained (or lost) each second. */
    pitchPerAccel: 2.5,
    /** How quickly the tilt follows (per second; lower = smoother, lazier). */
    response: 6,
    /** From this tier on, each tier tilts this share of the tier before (the user, 2026-11-20: tier 3 half of tier 2, tier 4 half of tier 3...). */
    smallerFromTier: 3,
    perTier: 0.5,
    /** ...but never less than this much bank and pitch (degrees). */
    minBank: 3,
    minPitch: 1,
    /** The tilt is drawn in steps of this many degrees (each step's picture is made once and kept); finer for big tiers, so a few degrees still show (at least 3 steps each way). */
    step: 5,
    /** Light: the side tilting toward the light steps to lighter colours of its own palette (the user preferred it off). */
    light: false,
    /** Most milliseconds per frame spent making new tilted pictures (a ship is drawn flat that frame if its picture isn't ready). */
    budgetMs: 4,
  },

  /**
   * Ship hit shapes (game/hitShape.ts): circles placed along the hull in ShipArt, so shots, missiles
   * and beams respect a ship's general shape. Ships without one use their round hit radius.
   */
  hitShape: {
    /** Pixels added around every circle, so shots that graze the hull still count (0 = exactly as placed). */
    padding: 0,
  },

  /**
   * Shots get a push from the moving ship that fires them: the part of its movement that points the same
   * way as the shot (flying sideways or backing away adds nothing). Their reach stays the same.
   */
  shotInherit: {
    /** Share of that movement added to the shot (1 = all of it, 0 = none). */
    share: 1,
    /** The added speed never goes past the ship's top boost speed (with its speed and boost-speed bonuses): boosting carries over to its shots, a dash adds nothing past that. */
    capAtTopSpeed: true,
  },

  directionalSpeed: {
    /** Speed multiplier when moving straight toward the cursor. */
    forward: 1.2,
    /** Speed multiplier when backing straight away from the cursor. */
    backward: 0.82,
  },

  /** Shift boost runs on stamina, shown by the ring around the ship you fly. */
  boost: {
    /** Seconds of boost from a full bar, for a tier-1 ship you fly. */
    duration: 3,
    /** Each tier up multiplies boost time by this (an empty bar still refills in rechargeTime). */
    durationPerTier: 1.5,
    /** Seconds to refill an empty bar. */
    rechargeTime: 6,
    /** Seconds after you stop boosting before the bar starts refilling. */
    rechargeDelay: 0.75,
    /** After running dry, boost unlocks once the bar refills to this share (0–1). */
    restartAt: 0.3,
  },

  /**
   * Experience and levels. Each enemy destroyed gives the XP its tier is worth in
   * xpByTier (its own table, not linked to fleet value). The XP needed for the next
   * level grows each level: firstLevelXp × growth^(level − 1). The tuning page's
   * Progression preview shows the level you'd reach by each wave.
   */
  levels: {
    /** XP for destroying an enemy of each tier (tier 1 first). Tiers past the end of the list keep growing by its last step. */
    xpByTier: [1, 3, 9, 27, 81, 243, 729, 2187],
    /** Enemies smaller than the ship you fly: XP × this per tier below it (1 = full XP; 0.5 = half per tier). Never less than 1 XP. */
    xpLowerTierFactor: 1,
    /** XP needed to go from level 1 to level 2. */
    firstLevelXp: 15,
    /** Each level needs this many times more XP than the last (1 = always the same). */
    growth: 1.24,
    /** Least seconds between reaching a level and the cards appearing. They also wait for the explosion of the kill that did it to finish. */
    cardDelay: 0.5,
  },

  /** Level-up cards. */
  cards: {
    /** Cards to choose from at each level-up. */
    choices: 3,
    /** Most cards you can hold (the user, 2026-11-22). With them full, a new card replaces one you pick (or you discard one first, or skip). Repairs works at once and isn't held. */
    capacity: 10,
    /** Rerolls per run: deal 3 new cards instead of the ones on offer. */
    rerollsPerRun: 1,
    /** Banishes per run: take one offered card away, from this screen and every later offer this run (a new card takes its place). */
    banishesPerRun: 1,
    /** Most weapon skills (left click) you can have at once. With them full, new weapon cards still come up and replace one (after asking). */
    maxWeapons: 1,
    /** Most defence skills (right click) you can have at once. With them full, new defence cards still come up and replace one (after asking). */
    maxDefences: 1,
    /** Most passive skills (always on, no button) you can have at once. */
    maxPassives: 4,
    /** How much more likely a new-skill card is than a bonus card. */
    newSkillWeight: 3,
    /** How likely each card offering a skill that would replace one of yours is, compared to a bonus card (there are many of them, so it's low). */
    replaceSkillWeight: 0.3,
    /** How much more likely a rank-up card (for a skill you have) is than a bonus card. */
    rankUpWeight: 3,
    /** Highest rank a skill can reach (rank 1 = just picked). */
    maxRank: 10,
    /** Bonus card: extra damage for the whole fleet (0.1 = +10%). */
    damageBonus: 0.1,
    /** Bonus card: faster firing for the whole fleet (0.1 = +10%). */
    fireRateBonus: 0.1,
  },

  /**
   * Rarity of rank-up cards and dropped items (tiers 1–7): how often each comes
   * up (weights) and how big its bonus is (0.1 = +10%; items scale their own
   * Common bonus the same way). Each bonus is rolled within ± spread of that.
   */
  rarity: {
    /** How often Common (tier 1) comes up, compared to the others. */
    commonWeight: 60,
    /** How often Uncommon (tier 2) comes up. */
    uncommonWeight: 25,
    /** How often Superior (tier 3, was called Rare) comes up. */
    superiorWeight: 11,
    /** How often Rare (tier 4, was called Epic) comes up. */
    rareWeight: 4,
    /** How often Epic (tier 5) comes up. */
    epicWeight: 1,
    /** How often Legendary (tier 6) comes up. */
    legendaryWeight: 0.25,
    /** How often Mythic (tier 7) comes up. */
    mythicWeight: 0.05,
    /** Common bonus. */
    commonBonus: 0.1,
    /** Uncommon bonus. */
    uncommonBonus: 0.15,
    /** Superior bonus. */
    superiorBonus: 0.22,
    /** Rare bonus. */
    rareBonus: 0.32,
    /** Epic bonus. */
    epicBonus: 0.46,
    /** Legendary bonus. */
    legendaryBonus: 0.66,
    /** Mythic bonus. */
    mythicBonus: 0.95,
    /** Random spread around each bonus (0.2 = up to 20% lower or higher). */
    spread: 0.2,
    /** Quantity cards (more missiles or mines): how many a Common card adds (whole numbers). */
    commonCount: 1,
    /** Uncommon quantity card. */
    uncommonCount: 1,
    /** Superior quantity card. */
    superiorCount: 2,
    /** Rare quantity card. */
    rareCount: 2,
    /** Epic quantity card. */
    epicCount: 3,
    /** Legendary quantity card. */
    legendaryCount: 4,
    /** Mythic quantity card. */
    mythicCount: 5,
  },

  /**
   * Equipment items: rare drops from destroyed enemies. Each gives the whole
   * fleet one bonus; rarer items give more (scaled like CONFIG.rarity's card
   * bonuses: Epic is about 3× Common). Slots = slotsPerTier × your highest tier this run.
   */
  items: {
    /** Chance a destroyed tier-1 enemy drops an item. */
    dropChance: 0.03,
    /** Bigger enemies drop more often: chance × (their value ^ this). 0.5 = a value-16 enemy is 4× as likely. */
    dropChanceGrowth: 0.5,
    /** Seconds before an item nobody picked up disappears. */
    lifetime: 120,
    /** Equipment slots per tier of your biggest ship so far. */
    slotsPerTier: 3,
    /** Highest tier that unlocks slots (10 × 3 = 30 slots at most). */
    maxSlotTier: 10,
    /** Common Targeting Computer: extra damage (0.05 = +5%). */
    damageBonus: 0.05,
    /** Common Autoloader: faster firing. */
    fireRateBonus: 0.05,
    /** Common Hull Plating: more max health. */
    healthBonus: 0.08,
    /** Common Thrusters: faster flying. */
    speedBonus: 0.04,
    /** Common Fuel Cells: longer boost. */
    staminaBonus: 0.1,
    /** Common Afterburner: faster boost. */
    boostSpeedBonus: 0.05,
    /** Common Capacitor: skills recharge faster. */
    skillRateBonus: 0.05,
    /** Substats (extra Damage or Hitpoints bonuses, rolled one rarity lower) on Legendary items. */
    legendarySubstats: 1,
    /** Substats on Mythic items (the same type can come up twice). */
    mythicSubstats: 2,
    /** Chance a Mythic item also carries a level-up card's bonus (fleet damage, fire rate, or a skill upgrade). */
    mythicCardChance: 0.5,
    /** Merging 3 Mythic items gives a "+N" Mythic: its bonuses × (1 + this × N). */
    plusBonus: 0.1,
    /** Items looted (all runs together) before the Merge Module drops from the next enemy destroyed. */
    mergeModuleAfter: 100,
    /** Items looted before the (Uncommon) Merge Mk. II upgrade drops: its button can Load the 3 lowest-rarity items that merge. */
    mergeMk2After: 300,
    /** Items looted before the (Superior) Merge Mk. III upgrade drops: QuickMerge (load and merge in one click), with rarity settings. */
    mergeMk3After: 900,
    /** Items looted before the (Rare) Merge Mk. IV upgrade drops: AutoMerge (merges by itself every autoMergeEvery seconds while on). */
    mergeMk4After: 2700,
    /** Mk. II: seconds between items going into the slots when loading, and before the button turns back to Merge. */
    mergeLoadDelay: 0.3,
    /** Mk. III: seconds between items going into the slots with QuickMerge, and before it merges. */
    quickMergeDelay: 0.1,
    /** Mk. IV: seconds between AutoMerges while it's on. */
    autoMergeEvery: 12,
    /** QuickMerge and AutoMerge may use items up to this rarity at first (changed in the module's settings). */
    quickMergeUpTo: "epic" as Rarity,
    /** How strongly a quality-of-life drop (like the Merge Module) drifts toward you (pixels per second). */
    qolDriftSpeed: 25,
  },

  /** Laser skill: an instant beam that hits every enemy along it. Damage and size grow with your ship's tier. */
  laser: {
    /** Seconds between beams. */
    cooldown: 3,
    /** Damage to each ship it hits (tier 1). */
    damage: 6,
    /** Beam length (tier 1; grows like shot reach). */
    length: 420,
    /** Beam width (tier 1; grows with ship size). */
    width: 6,
  },

  /**
   * Missiles skill: a volley of homing missiles. They're pushed out of the ship
   * (all pointing where it points), turn to face their targets, then speed off.
   * The volley is shared out across every enemy in range, so it only focuses
   * on one target when nothing else is in range.
   */
  missiles: {
    /** Seconds between volleys. */
    cooldown: 3.5,
    /** Missiles per volley. */
    count: 4,
    /** Damage per missile (tier 1). */
    damage: 2,
    /** Speed missiles are pushed out of the ship at, along their launch direction (added to the ship's own speed). */
    ejectSpeed: 40,
    /** Launch directions spread up to this far either side of where the ship faces (degrees), as if from tubes around the ship. */
    launchSpread: 70,
    /** Seconds they drift straight out before turning. */
    ejectTime: 0.3,
    /** Seconds they spend turning to face their target, still drifting. */
    spinTime: 0.3,
    /** Each missile "fires up" (lights its thruster, with a sound) at a random moment between these (seconds after launch). */
    igniteMin: 0.3,
    /** The latest a missile fires up (seconds after launch). */
    igniteMax: 0.6,
    /** How fast they turn while doing so (radians per second; 20 = about a full turn in 0.3 s). */
    spinRate: 20,
    /** Top speed, reached rampTime seconds after they start speeding off. */
    speed: 1000,
    /** Seconds to go from drifting to top speed. */
    rampTime: 0.6,
    /** How fast they steer toward their target while speeding (radians per second). */
    turnRate: 0.2,
    /** Fuel: seconds after launch that a missile keeps flying and steering. Then it goes dead and tumbles. */
    life: 4,
    /** Seconds a dead missile (out of fuel) tumbles on, harmless, bouncing off ships, before it disappears. */
    tumbleTime: 3,
    /** Fastest a dead missile spins (radians per second; each picks a random spin up to this, either way). */
    tumbleSpin: 8,
    /** How quickly a dead missile slows down (share of its speed lost per second; 0 = it keeps going). */
    tumbleDrag: 0.5,
    /** How far away a target can be (game pixels). */
    lockRange: 1200,
    /** Width of the cone in front of the ship that targets must be in (degrees). */
    lockArc: 90,
  },

  /** Mines skill: drops a mine behind you that blows up when an enemy comes near. */
  mines: {
    /** Seconds between mines. */
    cooldown: 2.5,
    /** Seconds before a new mine can go off. */
    armTime: 0.4,
    /** An enemy this close sets it off (tier 1). */
    triggerRadius: 40,
    /** Everything this close takes damage when it blows (tier 1). */
    blastRadius: 55,
    /** Blast damage (tier 1). */
    damage: 8,
    /** Mines dropped at once (more come from upgrade cards), spread out side by side. */
    count: 1,
    /** Seconds before an untouched mine fizzles out. */
    life: 12,
  },

  /** Shield skill: a bubble on you and nearby ships of your fleet that soaks up damage. */
  shield: {
    /** Seconds between shields. */
    cooldown: 4,
    /** Damage each shield absorbs (tier 1, times your health bonus for being the player). */
    amount: 4,
    /** Seconds a shield lasts. */
    duration: 2.5,
    /** Ships of your fleet this close (tier 1) get a shield too. */
    radius: 80,
  },

  /** Repulse skill: a shockwave that pushes enemies away, hurts them a little and wipes out their shots. */
  repulse: {
    /** Seconds between shockwaves. */
    cooldown: 3,
    /** Reach (tier 1; grows with ship size). */
    radius: 150,
    /** How hard enemies are pushed (speed added, pixels per second). Repulse does no damage. */
    push: 420,
  },

  /** Freeze skill: enemies in a cone in front of you stop moving and shooting for a while. */
  freeze: {
    /** Seconds between freezes. */
    cooldown: 4,
    /** Seconds enemies stay frozen. */
    duration: 2,
    /** Cone length (tier 1; grows with ship size). */
    length: 220,
    /** Cone half-width in degrees (each side of where you face). */
    angle: 30,
    /** Each "range" upgrade card makes the cone reach this many times further. */
    reachPerCard: 1.2,
  },

  /** Gatling Laser skill: a rapid volley of laser bolts toward the cursor. */
  gatling: {
    /** Seconds between volleys. */
    cooldown: 1.2,
    /** Bolts per volley (bolt cards add more). */
    bolts: 6,
    /** Seconds between bolts in a volley. */
    boltInterval: 0.06,
    /** Random aim change per bolt, either way (degrees). */
    spread: 4,
    /** Bolt speed. */
    speed: 1200,
    /** How far a bolt flies (tier 1; grows with the ship's shot range per tier). */
    range: 450,
    /** Damage per bolt (tier 1). A bolt stops at the first ship it hits. */
    damage: 0.7,
  },

  /** Crescent Strike skill: a spinning crescent that curves out from the ship, cutting through enemies. */
  crescent: {
    /** Seconds between crescents. */
    cooldown: 2.5,
    /** Damage to each enemy it passes through (once per enemy). */
    damage: 5,
    /** Hit radius (tier 1; grows with ship size and size cards). */
    radius: 20,
    /** How far it flies (tier 1). */
    distance: 600,
    /** Seconds it flies. */
    flightTime: 0.6,
    /** How much it curves over its flight (degrees). It curves left and right in turn. */
    curve: 90,
    /** Spin speed of the picture (turns per second). */
    spin: 3,
  },

  /** Arc Impulse skill: an arc hits the enemy nearest the cursor, then bounces to nearby enemies. */
  arcImpulse: {
    /** Seconds between arcs. */
    cooldown: 3,
    /** Damage of the first hit (tier 1). */
    damage: 5,
    /** Bounces after the first hit (bounce cards add more). */
    bounces: 3,
    /** Each bounce does this much of the one before (0.85 = 85%). */
    falloff: 0.85,
    /** Furthest the first target can be from your ship (tier 1). */
    range: 500,
    /** The first target must be inside a cone this many degrees wide in front of the ship (45 = 22.5° either side). Bounces can go anywhere. */
    cone: 45,
    /** Furthest a bounce can jump (tier 1). */
    bounceRange: 220,
    /** Seconds between jumps, so the chain can be seen. */
    jumpDelay: 0.05,
  },

  /** Ion Cloud skill: a cloud of glowing balls that each blow up after a short random time. */
  ionCloud: {
    /** Seconds between clouds. */
    cooldown: 3.5,
    /** Balls per cloud (ball cards add more). */
    balls: 8,
    /** How far an elite's cloud travels toward its target before it stops (tier 1; × the ship's size). */
    distance: 300,
    /** Your clouds travel this share of the way from the screen's middle to its edge (the way you aim), so they always burst on screen: the further out you're zoomed, the further they reach. */
    screenShare: 0.8,
    /** Seconds the cloud takes to get there. */
    travelTime: 0.5,
    /** How far balls spread from the cloud's middle (tier 1; cloud size cards make it bigger). */
    spread: 60,
    /** Shortest time before a ball blows up (seconds). */
    fuseMin: 0.6,
    /** Longest time before a ball blows up (seconds). */
    fuseMax: 1.2,
    /** Blast radius of each ball (tier 1; cloud size cards make it bigger). */
    blastRadius: 35,
    /** Damage of each ball's blast (tier 1). */
    damage: 1.5,
  },

  /** Plasma Lance skill: an energy blade sticks out of the front of your ship for a moment. */
  plasmaLance: {
    /** Seconds between lances (counted from when it appears). */
    cooldown: 4,
    /** Seconds the blade stays out. */
    duration: 1.5,
    /** Blade length (tier 1; grows with ship size and size cards). */
    length: 180,
    /** Blade width (tier 1). */
    width: 12,
    /** Damage to each enemy touching the blade, every tickTime (tier 1). */
    damage: 1.5,
    /** Seconds between damage ticks. */
    tickTime: 0.25,
  },

  /** Splitting Beam skill: a fast beam that splits in two each time it hits an enemy. */
  splitBeam: {
    /** Seconds between beams. */
    cooldown: 3,
    /** Damage of the first beam (tier 1). */
    damage: 5,
    /** Times it can split (split cards add more, up to maxSplits). 1 = one beam, then two. */
    splits: 1,
    /** Most splits, whatever the cards (5 = up to 32 beams at the end). */
    maxSplits: 5,
    /** Each new beam does this much of its parent's damage (0.6 = 60%). */
    falloff: 0.6,
    /** Angle of each new beam either side of its parent's direction (degrees). */
    splitAngle: 35,
    /** Beam speed. */
    speed: 1000,
    /** How far the first beam flies (tier 1; grows with shot range per tier). */
    range: 600,
    /** How far each split beam flies (tier 1). */
    splitRange: 300,
    /** Length of the beam's streak (tier 1). */
    streak: 36,
  },

  /** Laser Pods skill: pods glide out in front of you, each picks a target and shoots it with precise lasers. */
  laserPods: {
    /** Seconds between launches. */
    cooldown: 4,
    /** Pods per launch (pod cards add more). */
    pods: 3,
    /** Width of the cone they're launched in (degrees). */
    cone: 60,
    /** How far they glide out before stopping (tier 1). */
    glide: 80,
    /** Seconds they take to glide out. */
    glideTime: 0.3,
    /** Seconds they keep shooting after stopping. */
    duration: 2.5,
    /** Seconds between a pod's shots. */
    shotInterval: 0.5,
    /** Damage per shot (tier 1). */
    damage: 1,
    /** Shot speed (they aim ahead of moving targets, so they rarely miss). */
    shotSpeed: 1500,
    /** Closest a target can be (they pick close to mid-range targets, tier 1). */
    minRange: 100,
    /** Furthest a target can be (tier 1). */
    maxRange: 600,
  },

  /** Gravity Well skill (right click): enemies around the cursor are pulled toward it, harder near the middle. */
  gravityWell: {
    /** Seconds between wells. */
    cooldown: 5,
    /** Seconds a well lasts. */
    duration: 2.5,
    /** Radius (tier 1; radius cards make it bigger). */
    radius: 125,
    /** How visible its swirl is (1 = fully, 0.7 = 30% see-through). */
    alpha: 0.7,
    /** Pull speed at the very middle (falls to nothing at the edge). Pull cards make it stronger. */
    pull: 300,
  },

  /** Scramble skill (right click): a wave in front of you; enemies it hits turn and fly at random for a while. */
  scramble: {
    /** Seconds between waves. */
    cooldown: 5,
    /** Seconds enemies stay scrambled. */
    duration: 2.5,
    /** Wave width (tier 1; wave width cards make it wider). */
    width: 150,
    /** Wave speed. */
    speed: 900,
    /** How far the wave goes (tier 1). */
    distance: 700,
    /** A scrambled ship picks a new random direction this often (seconds). */
    changeEvery: 0.4,
    /** A scrambled ship's speed compared to normal. */
    scrambledSpeed: 0.6,
  },

  /** Wrecksplosion skill: every wreck near the cursor blows up. It hits about twice as hard as other skills, as it uses up recruits. */
  wrecksplosion: {
    /** Seconds between uses (it stays ready while there's no wreck in reach). */
    cooldown: 4,
    /** Wrecks within this distance of the cursor blow up (tier 1; grows with ship size). */
    radius: 300,
    /** Blast radius of a tier-1 wreck (×1.5 per wreck tier above 1). */
    blastRadius: 90,
    /** Blast damage of a tier-1 wreck (×1.5 per wreck tier above 1, and grows with your ship's tier). */
    damage: 16,
    /** Each wreck tier above 1 multiplies blast size and damage by this. */
    perWreckTier: 1.5,
  },

  /** Tractor Beam skill: hurls nearby wrecks at enemies. It hits about twice as hard as other skills, as it uses up recruits. */
  tractorBeam: {
    /** Seconds between uses (it stays ready while there's no wreck in reach). */
    cooldown: 3.5,
    /** How far from your ship it can grab a wreck (tier 1; grows with ship size). */
    grabRange: 350,
    /** Wrecks thrown per use (beam cards add more). */
    beams: 1,
    /** Seconds the beam holds the wreck while it speeds up. */
    beamTime: 0.3,
    /** Top speed of a thrown wreck. */
    speed: 900,
    /** How fast a thrown wreck turns toward its target (radians per second). */
    turnRate: 3,
    /** Seconds a thrown wreck flies before it breaks up. */
    life: 2.5,
    /** Damage to the enemy hit by a tier-1 wreck (×perWreckTier per wreck tier above 1, and grows with your ship's tier). */
    damage: 20,
    /** Enemies near the one hit take this share of the damage (0.5 = half). */
    splash: 0.5,
    /** Splash radius (tier 1). */
    splashRadius: 50,
  },

  /** Force Wall skill (right click, hold): draw a wall with the cursor that enemies and their shots can't cross. */
  forceWall: {
    /** Seconds between walls (counted from when the wall is finished). */
    cooldown: 6,
    /** Seconds you can draw (drawing time cards add more). */
    drawTime: 0.24,
    /** Most wall length you may draw per second of drawing time (tier 1). Letting go early ends the wall where it is. */
    lengthPerSecond: 800,
    /** Seconds the finished wall lasts. */
    life: 4,
    /** Wall thickness for blocking (tier 1). */
    thickness: 6,
    /** Points along the wall are at least this far apart (smaller = smoother). */
    step: 10,
  },

  /** Cloaking skill (right click): your fleet turns invisible; enemies keep aiming where your ships were. */
  cloak: {
    /** Seconds between cloaks. */
    cooldown: 9,
    /** Seconds the cloak lasts. */
    duration: 3,
    /** How far (game pixels) the starfield seen through a cloaked ship is shifted. */
    refraction: 2,
    /** How visible your own cloaked ships stay to you (0 = not at all, 1 = fully). */
    ownAlpha: 0.3,
  },

  /** Hijack skill (right click): a pulse turns nearby enemies against their allies for a while. */
  hijack: {
    /** Screen pixels between a hijacked ship's top edge and its heart marker (ui.hijack-heart). */
    heartGap: 8,
    /** Seconds between pulses. */
    cooldown: 8,
    /** Fleet value it can take over, as a share of your own fleet's value (1/12 = a twelfth; fleet value cards raise it). Always at least one tier-1 ship's worth. */
    fleetShare: 1 / 12,
    /** How far the pulse reaches (tier 1; grows with ship size). Yours spreads from the cursor; elites and allies cast it at their target (castRange). Halved from 400 (2026-11-16), then from 200 (2026-11-27). */
    radius: 100,
    /** Elites and allies (no cursor) cast it at their target, at most this far from themselves (tier 1; grows with ship size). */
    castRange: 250,
    /** Seconds the pulse takes to reach its edge. */
    pulseTime: 0.4,
    /** Seconds hijacked ships fight on your side. */
    duration: 5,
  },
  /** Point Defense Cannons (passive skill, fires by itself): shoot down incoming missiles. */
  pdc: {
    /** How far from your flagship the cannons lock onto missiles and fire (lock range cards add more). */
    range: 300,
    /** The cannons start turning toward a missile this many times further out than the lock range, so they're ready when it arrives (missiles are fast). */
    trackRange: 2,
    /** Turn speed of each cannon, in degrees per second. */
    turnRate: 90,
    /** A cannon only fires when its target is within this many degrees of where it points (a 20° arc = 10 either way). */
    fireArc: 20,
    /** Shots per second from each cannon. */
    shotsPerSecond: 25,
    /** Shot speed (plus the flagship's own movement). */
    shotSpeed: 900,
    /** How long a shot lasts (seconds). */
    shotLife: 0.5,
    /** Hit size of a shot against a missile. */
    shotRadius: 5,
    /** Random aim error, either way, at the edge of the lock range (degrees). It shrinks as the missile comes closer. */
    spreadFar: 9,
    /** Random aim error, either way, right next to the flagship (degrees). */
    spreadNear: 1.5,
    /** Seconds of firing a full ammo store lasts (ammo cards add more). */
    ammoTime: 8,
    /** Seconds to reload from empty to full (reload speed cards make it quicker). */
    reloadTime: 16,
    /** After running dry, the cannons wait until this share of the ammo is back (0.25 = 25%). */
    restartAt: 0.25,
    /** The cannons sit this far out on either side of the flagship, as a share of its hit size. */
    sideOffset: 0.8,
  },

  /** Cannibalize (right click): break down one of your tier-1 ships to repair the flagship. */
  cannibalize: {
    /** Seconds between uses. */
    cooldown: 8,
    /** Health repaired, as a share of the flagship's maximum health (repair cards add more). */
    repair: 0.3,
  },

  /** Time Dilation (right click): everything except your fleet slows down. */
  timeDilation: {
    /** Seconds between uses. */
    cooldown: 25,
    /** Seconds it lasts (duration cards add more). */
    duration: 4,
    /** Speed of everything else meanwhile (0.5 = half speed). */
    slowTo: 0.5,
    /** Red shift: colour multiplied into the starfield meanwhile (instead of a glow at the screen's edges). */
    redShift: "#ff8a7a",
    /** Haze laid over the background meanwhile: colour and opacity (0–1). */
    redHaze: "#3a0808",
    redHazeAlpha: 0.35,
    /** Stars smear like a long exposure meanwhile: copies drawn behind them along your movement... */
    smearCopies: 6,
    /** ...reaching back this many seconds of your movement. */
    smearSeconds: 0.12,
  },

  /** Force Dash (passive): enemies your fleet dashes through take damage. */
  forceDash: {
    /** Damage to each enemy a ship of yours dashes through (tier 1; grows with tier like skills). Once per enemy per dash. */
    damage: 6,
    /** Extra reach around each of your ships, as a share of its hit size (impact size cards add more). */
    reach: 1.3,
  },

  /** Crisis Jump (passive): below a share of health, the fleet warps ahead to a safer spot. */
  crisisJump: {
    /** Health share of the flagship that sets it off (0.2 = 1/5). */
    healthBelow: 0.2,
    /** Seconds before it can happen again. */
    cooldown: 30,
    /** How far it jumps (tier 1, × the flagship's size). */
    distance: 450,
    /** Spots tried, spread this many degrees either side of straight ahead; the one with the fewest enemies nearby wins. */
    spreadDegrees: 60,
    /** Radius around each spot where enemies and their shots are counted. */
    dangerRadius: 300,
  },

  /** Long-Range Radar (passive): minimap above the XP bar. */
  radar: {
    /** Width and height of the minimap, in screen pixels. */
    width: 220,
    height: 110,
    /** How far it sees, in screen widths of the current view (radar range cards add more). */
    rangeViews: 3,
    /** Dot colours. */
    colors: {
      flagship: "#ffffff",
      fleet: "#41a6d9",
      enemy: "#e0484a",
      elite: "#ff9a3a",
      leviathan: "#b46cff",
      wreck: "#9aa3bd",
      mergeModule: "#f4f8ff",
    },
  },

  /**
   * The ship you fly being destroyed: its own big explosion (vfx.flagship-explosion, sfx.flagship-explosion),
   * a screen shake, and spinning hull debris (vfx.debris) that carries on with the ship's movement.
   */
  death: {
    /** Seconds the world keeps going after your last ship is destroyed, before the end-of-run screen. */
    screenDelay: 1,
    /** The blow that destroys your last ship: time slows to this speed (0.08 = 8%) for a moment before it explodes. */
    slowmoScale: 0.08,
    /** How long that moment lasts, in real seconds (0 = no slow-motion). */
    slowmoTime: 0.8,
    /** Meanwhile the camera zooms in on it this much (1.4 = 40% closer), then back out as it explodes. */
    slowmoZoom: 1.0,
    /** Debris pieces from a tier-1 ship, and how many more per tier up. */
    debrisCount: 10,
    debrisPerTier: 4,
    /** Speed each piece flies out from the middle, in pixels per second (random between these, × the ship's size). */
    debrisBurstMin: 15,
    debrisBurstMax: 70,
    /** Share of the ship's own movement each piece keeps (1 = all of it). */
    debrisMomentum: 1,
    /** Fastest spin of a piece (radians per second, either way). */
    debrisSpin: 3,
    /** Seconds a piece lasts (random between these); it fades out over the last 40%. */
    debrisLifeMin: 3,
    debrisLifeMax: 5,
    /** How quickly pieces slow down (0 = never, like in space). */
    debrisDrag: 0.08,
    /** Screen shake: strongest offset in screen pixels, and how long it lasts (seconds). */
    shake: 6,
    shakeTime: 0.6,
  },

  /** Resuming an interrupted run (browser crash, closed tab): its progress is saved while you play. */
  runSave: {
    /** Seconds between saves (also saved at each new wave and when the page is hidden or closed). */
    every: 5,
  },

  /** A short white flash over any ship that takes damage (its hull's silhouette; not the Leviathan, which has its own purple flash). */
  /**
   * Distress beacons and rescues (docs/RESCUES.md, the user's design 2026-11-22): now and then a
   * wave also brings a beacon: a rescue's ship or fleet (made in ShipArt → Rescues) fighting off
   * attackers just off-screen ahead of you. Keep it from taking damage for a moment and its warp
   * drive charges; once charged it escapes: it joins your ally pool and drops an item.
   */
  rescue: {
    /** false = no beacons. */
    enabled: true,
    /** Beacons from this wave on... */
    fromWave: 8,
    /** ...with this chance each wave (not on Leviathan waves; one at a time; never two waves in a row). */
    chance: 0.15,
    /**
     * Which allies a beacon can lead to: a fight ally's power (fleet value of its ships, Power × counted as
     * Power×^powerExponent, + perSkill per skill) must be between minShare and maxShare × the wave's enemy
     * fleet value; repair and supply allies use waves set in ShipArt. None fits = the nearest one.
     */
    power: {
      /** Power × counts as Power×^this (1.2: ×2 counts as ×2.3, ×20 as ×36). */
      powerExponent: 1.2,
      /** Each skill on a ship adds this share of that ship's power. */
      perSkill: 0.15,
      /** Fits a wave from this share of its enemy fleet value... */
      minShare: 0.5,
      /** ...up to this share. */
      maxShare: 2,
    },
    /** Seconds after the wave starts that it arrives (at random between), once the fighting is on; it comes even if the wave is already cleared. */
    delay: [3, 6] as [number, number],
    /** How far away it appears, in any direction: this × the spawn distance (1 = just off-screen); you have to go there on purpose. */
    distance: 2.5,
    /** A beacon nobody comes to see fades away quietly after this many seconds (its attackers too). */
    beaconTime: 90,
    /** Its attackers: this share of the wave's enemy fleet value (at least one tier-1 ship), starting this far from it (game pixels). */
    attackersValue: 0.6,
    attackersDistance: 260,
    /** Rescue ships' health: an enemy of their tier this wave × this (they have to last until you get there and clear the attackers). */
    health: 1.5,
    /** Their guns' damage, × an ordinary ship's (they shoot back, a token amount: they're big and their attackers are for you to clear; 0.3 cleared them alone). */
    gunDamage: 0.03,
    /** How far from its spot the rescue drifts while it holds there (game pixels). */
    holdRadius: 60,
    /** Seen within this distance of your flagship when there's no camera view (bot runs). */
    seenDistance: 600,
    /** Out of combat: this many seconds without damage, then its warp drive charges... */
    calmTime: 4,
    /** ...over this many seconds... */
    warpTime: 16,
    /** ...and each hit while charging adds this many seconds back. */
    hitDelay: 1.4,
    /**
     * Raids: from when the rescue is seen until it warps out (or is lost), more enemies keep coming
     * for it (not for you), from its far side. Raiders give nothing when destroyed (no XP, item,
     * wreck or kill stats), so the endless supply can't be farmed; they warp away when it ends.
     */
    raids: {
      /** A new raiding group every this many seconds (at random between); the first this long after it's seen. */
      every: [5, 7] as [number, number],
      /** After every this many groups... */
      respiteAfter: 3,
      /** ...a respite: this many seconds before the next group. */
      respite: 10,
      /** Each group's worth: this share of the wave's enemy fleet value (at least one tier-1 ship). */
      value: 0.3,
      /** No new group while the raiders alive are worth more than this share of the wave's enemy fleet value. */
      maxAlive: 0.9,
      /** They arrive this far from the rescue (game pixels), from its side away from you (give or take `spread` degrees). */
      distance: 520,
      spread: 70,
    },
    /** Seconds the card stays after a rescue succeeds or is lost. */
    endTime: 5,
    /** The commander's "help" lines: every this many seconds (at random between). */
    helpEvery: [6, 12] as [number, number],
    /** Critical lines below this share of its health (the first time at once, then with the help lines). */
    criticalBelow: 0.25,
    /** Seconds a speech bubble stays. */
    speechTime: 3.2,
    /** Blinks per second of a beacon's edge arrow, its ring and the card's SOS label (all in step, counted from when the beacon appears). */
    blinkRate: 3,
    /** Quick beeps (sfx.rescue-beep) when a beacon appears, one at the start of each of its first blinks. */
    beeps: 5,
    /** Seconds after the card appears before the intro line. */
    introDelay: 0.8,
    /** The card glitches when the rescue is hit, at most once per this many seconds. */
    glitchEvery: 1.5,
    /** Seconds a glitch lasts. */
    glitchTime: 0.12,
  },

  /**
   * Allies (docs/RESCUES.md): ships and fleets you rescued, called with keys 1, 2… from the slots
   * you equip in the pause screen's Allies tab. What each does (fight, repair, supply), how long
   * and its cooldown are set per rescue in ShipArt.
   */
  allies: {
    /** Ally slots (keys 1, 2…). */
    slots: 2,
    /** Allies' health: an enemy of their tier this wave × this. */
    health: 3,
    /** Their guns' damage × an ordinary ship's (your equipment doesn't apply to them). */
    gunDamage: 1,
    /** They warp in behind you and to a side, just clear of your whole fleet: this many game pixels past its edge (its size grows with ship count and tier)... */
    arriveGap: 40,
    /** ...but never closer than this to the edge of the screen (screen pixels), so you see them arrive; with no room behind, another direction is tried. */
    arriveEdge: 60,
    /** Colour of the seconds left shown above a called ally's flagship. */
    timerColor: '#9fd3ff',
    /** Repair and supply allies stay this many seconds (unharmed) before warping out. */
    supportStay: 3,
    /** A fighting ally escorts you: it shoots at the enemy nearest where you aim within this distance of your flagship (game pixels; none there = the one nearest you)... */
    engageRange: 700,
    /** ...from a spot beside your fleet (the way it was from you when it arrived; it keeps it as you turn), this many game pixels past both fleets' edges... */
    escortGap: 30,
    /** ...but never further than this share of the screen's shorter side from your flagship (so it stays in view)... */
    escortScreenShare: 0.3,
    /** ...pulled toward that spot this strongly (per second, × how far off it is). */
    escortStiffness: 2.5,
    /** Catching up, it speeds up this many times faster than it normally would (it keeps up with boosts and dashes). */
    catchUpAccel: 4,
    /** How firmly a called ally's ships hold their places around its flagship (your wingmen: followStiffness 2.2, with a delay; allies have none). */
    formationStiffness: 6,
    /** How fast (degrees per second) a called ally's formation turns on the spot, around its flagship, to face where you aim. */
    formationTurnRate: 90,
    /** Left further behind than this (a dash), its fleet warps back beside you. */
    warpBackDistance: 1300,
  },

  /**
   * Ship rotation "Auto" (Settings → Performance; phones' default, the user's request 2026-11-22):
   * RotSprite while the game runs smoothly, Grid while it doesn't. Only counts time actually
   * playing (paused, cards and menus run at 30 fps on purpose).
   */
  autoRotation: {
    /** Below this many frames per second... */
    slowFps: 40,
    /** ...for this many seconds of play, it switches to Grid. */
    slowFor: 3,
    /** Above this many frames per second... */
    fastFps: 55,
    /** ...for this many seconds of play, it switches back to RotSprite. */
    fastFor: 15,
  },

  hitFlash: {
    /** Seconds it lasts (fading out). */
    time: 0.1,
    /** How strong it is at its start (0–1). */
    strength: 0.85,
    /** Seconds after a flash before the next can start: under steady fire a ship blinks instead of staying white. */
    gap: 0.2,
  },

  /** Markers at the screen edge for things you can't see (arrows for ships and wrecks, dots for loot). */
  edgeMarkers: {
    /** Screen pixels from the screen edge to the middle of the arrows. */
    arrowInset: 10,
    /** Elite and Leviathan arrows are drawn this much bigger (the user, 2026-11-22: +50%). */
    bigArrowScale: 1.5,
    /** ...and this many screen pixels further in from the edge than the others. */
    bigArrowExtraInset: 40,
    /** Screen pixels of empty margin between the arrows' inner edge and the loot dots, so they never overlap. */
    lootDotGap: 10,
  },

  /**
   * Particles (thrusters, missile trails...). Every emitter's settings, and the
   * defaults per kind of mount, are edited in ShipArt and saved in art.json.
   */
  particles: {
    /** Most particles on screen at once (keeps big fleets fast). */
    max: 2500,
  },

  /** Space dash: the whole fleet gets a burst of speed that fades out. */
  dash: {
    /** Speed at the start of a dash, compared to normal speed (at the starting zoom). */
    speedMultiplier: 8,
    /** true = the dash gets stronger as the camera zooms out, so it covers the same share of the screen. */
    scaleWithZoom: true,
    /** Seconds for the dash to fade back to normal speed. */
    duration: 0.5,
    /** Seconds before you can dash again. */
    cooldown: 18,
  },

  // == Formation: how your wingmen follow ==
  /** Distance between rings in a formation. */
  formationSpacing: 40,
  /** How ships fill the rings around their leader. "original" = one tier per ring; "fill" = smaller ships fill leftover room in a bigger ship's ring (tighter mixed-tier fleets). Test key F switches it. */
  formationMode: "fill" as FormationMode,
  /** false = your ships fly over/under each other freely; true = they push apart (enemies always do). */
  playerShipsCollide: false,
  /** Seconds before the first ring of followers reacts to the leader. */
  followDelay: 0.12,
  /** Extra reaction delay for each ring further out, so turns ripple outward. */
  followDelayPerRing: 0.1,
  /** Up to this much random extra delay per ship. */
  followDelayRandom: 0.08,
  /** Seconds of the leader's path to remember (must cover the slowest follower). */
  followDelayMaxTotal: 1.5,
  /** How firmly followers pull toward their spot (higher = snappier, lower = floatier). */
  followStiffness: 2.2,
  /** How far each ship drifts around its spot. */
  driftAmount: 5,
  /** Slowest drift loop, in loops per second (each ship picks its own speed). */
  driftSpeedMin: 0.15,
  /** Fastest drift loop, in loops per second. */
  driftSpeedMax: 0.4,
  /** How much (radians) ships sway their nose when not shooting. */
  idleSway: 0.08,

  // == Combat AI ==
  /** Your wingmen fire this many times slower than you do. */
  allyFireCooldownMultiplier: 1.4,
  /** Enemies fire this many times slower than you, so you have a chance. */
  enemyFireCooldownMultiplier: 6,
  /** Your ships get this much health compared to the same ship flown by enemies. */
  playerHpMultiplier: 1.5,
  /** Enemies only: each wave, newly arriving enemies have this many times the health of the wave before (1.05 = +5% per wave, compounding; elites too). Your ships never get it. */
  enemyHealthPerWave: 1.05,
  /** Enemy speed compared to yours. */
  enemySpeedMultiplier: 0.8,
  /** Fleet ships only aim and fire within this many degrees either side of their leader's facing. */
  allyFireArc: 15,
  /** The same for ships following an enemy fleet's leader. */
  enemyFireArc: 15,
  /** Your wingmen's random aim error, in radians. */
  allyAimSpread: 0.08,
  /** Enemies' random aim error, in radians. */
  enemyAimSpread: 0.2,
  /** Your wingmen aim ahead of moving targets. */
  allyLeadsTargets: true,
  /** Enemies aim ahead too (false = straight at you, so moving sideways dodges). */
  enemyLeadsTargets: false,
  /** Elites (and enemies with no plan of their own) try to stay about this far from their target, circling. */
  enemyPreferredDistance: 160,

  /**
   * How enemies fight by their guns (2026-11-20, the user's request): gun ships make fly-by
   * attacks past your fleet, energy ships hold off at their range fanned out around you, missile
   * ships fire, then back off while they reload. Fleets move as their leader does. Swarms and elites
   * keep their own ways. "Reach" = the ship's gun range (missile ships: their longer missile range).
   */
  enemyTactics: {
    /** Fly-by (gun ships): they pass beside your fleet this far out (share of their reach), never closer than both fleets' edges plus `margin`. */
    passDistance: 0.45,
    /** How far past you a fly-by goes before it turns for the next pass (share of their reach). */
    overshoot: 0.9,
    /** Energy ships hold this far off (share of their reach). */
    standoff: 0.85,
    /** Energy ships fan out: they keep at least this many degrees apart around you. */
    fanAngle: 25,
    /** Missile ships close in to this share of their reach to fire, */
    fireDistance: 0.85,
    /** and back off to this share while their missiles reload. */
    reloadDistance: 1.4,
    /** Space kept between the edges of the two fleets (game pixels). */
    margin: 50,
    /** How firmly they move onto their spot (energy and missile ships): per second. */
    stiffness: 1.5,
  },

  // == Wrecks ==
  /** true = the first enemy you destroy in a run always leaves a wreck. */
  firstKillWreck: true,
  /** Chance a destroyed tier-1 enemy leaves a wreck you can recruit. */
  wreckChance: 0.75,
  /** Seconds before a wreck disappears. */
  wreckLifetime: 40,
  /** The yellow marker brackets around wrecks show only before this wave (later, you know what wrecks are). 0 = never shown. */
  wreckMarkerUntilWave: 10,
  /** Wrecks blink during their last this-many seconds. */
  wreckBlinkTime: 5,
  /** Wrecks drift toward your ships when one is this close. */
  wreckMagnetRange: 70,
  /** How strongly wrecks are pulled toward your ships. */
  wreckMagnetAccel: 400,

  // == Waves ==
  /** Seconds before the first wave. */
  firstWaveDelay: 2,
  /** Seconds between waves at the start. */
  waveInterval: 12,
  /** Each gap between waves is this times the last (0.995 = 0.5% shorter each time). */
  waveIntervalShrink: 0.995,
  /** Random change to each gap, either way (0.2 = up to 20% shorter or longer). */
  waveIntervalRandom: 0.2,
  /** Shortest possible gap between waves. */
  waveIntervalMin: 4,
  /** Lone enemies per wave = 1 + wave number × this. */
  loneEnemiesPerWave: 0.25,
  /** Most lone enemies in one wave. */
  maxLoneEnemiesPerWave: 12,
  /** Extra lone enemies in the first waves (2 = 200% more, i.e. three times as many, rounded to whole ships), up to earlyWavesUntil. */
  earlyWaveExtraEnemies: 2,
  /** Last wave that gets earlyWaveExtraEnemies. */
  earlyWavesUntil: 10,
  /** Most enemies alive at once. */
  maxEnemies: 500,
  /** How far outside the visible area enemies appear. */
  spawnMargin: 150,
  /** First wave that brings an enemy fleet. */
  enemyFleetsFromWave: 6,
  /** After that, an enemy fleet comes every this-many waves. */
  enemyFleetEveryNthWave: 3,
  /** Enemy fleet value = start + perWave × wave^curve. This is the value at wave 0. */
  enemyFleetValueStart: 3,
  /** How much enemy fleet value is added per wave (see enemyFleetValueCurve). */
  enemyFleetValuePerWave: 0.6,
  /** 1 = enemy fleets grow steadily; higher = they grow faster and faster in later waves. */
  enemyFleetValueCurve: 1.3,
  /** From this wave on, waves get harder faster (see lateWaveGrowth and lateFleetGrowth). */
  lateWavesFrom: 30,
  /** Late waves: lone enemies (and their cap) × (1 + this × waves past lateWavesFrom). 0.04 = 2× at wave 55, 3× at wave 80. */
  lateWaveGrowth: 0.04,
  /**
   * Late waves: enemy fleet value (and so elites' tier and health) grows this much more every wave past
   * lateWavesFrom, compounding (0.05 = ×1.05 per wave: doubles about every 14 waves). A player twice as strong
   * as last run then lasts about 14 waves longer, not hundreds.
   */
  lateFleetGrowth: 0.05,

  /**
   * Swarm waves: sometimes, when an elite would come, a swarm of many small
   * enemies comes instead. They arrive in chevrons spread over a wide arc and
   * all curve in toward you, turning the same way.
   */
  swarm: {
    /** true = swarms can replace elites; false = never. */
    enabled: true,
    /** Chance that a swarm comes instead of an elite (0.25 = 1 in 4). Works even when elites are off. */
    chance: 0.25,
    /** Ships in a swarm = count + countPerWave × wave, up to maxCount (and the enemy limit). */
    count: 30,
    /** Extra swarm ships per wave number. */
    countPerWave: 0.25,
    /** Most ships in one swarm. */
    maxCount: 60,
    /** Swarm ships are at least this many tiers below your biggest ship this run (never below tier 1). */
    tiersBelow: 3,
    /** Share of the swarm one tier smaller still (when there is a smaller tier), for a mix of sizes. */
    smallerShare: 0.4,
    /** About this many ships per chevron (the swarm splits into several). */
    shipsPerChevron: 10,
    /** Width of the arc the chevrons arrive across (degrees). */
    arc: 120,
    /** Fewest rows (nested V shapes) in one chevron. */
    minRows: 2,
    /** Most rows in one chevron. */
    maxRows: 3,
    /** Space between ships in a chevron, compared to the normal formation spacing. */
    spacing: 0.9,
    /** How far off a straight line to you they fly when far away (degrees). Bigger = wider curve. */
    curveFar: 55,
    /** How far off a straight line to you they fly up close (degrees), so they swirl past and around you. */
    curveNear: 20,
    /** Seconds the "Swarm incoming" message shows. */
    alertSeconds: 3,
  },

  /**
   * Elite enemies: one strong ship every few waves that uses skills and always
   * drops a wreck, an item, or both (items of better rarity). Set `enabled` to
   * false to turn elites off completely.
   */
  elite: {
    /** true = elites appear; false = no elites at all. (Test key O switches them for your browser only.) */
    enabled: true,
    /** Seconds the "Elite incoming!" warning stays on screen. */
    alertTime: 3,
    /** Seconds it stays with Tech Scanner (it also lists the elites' skills, which takes longer to read). */
    alertTimeScanner: 7,
    /** An elite comes every this-many waves (5 = waves 10, 15, 20... from firstWave). If that wave brings an enemy fleet, the elite waits one wave. */
    everyNthWave: 5,
    /** No elite before this wave (10 = the wave-5 one is skipped). */
    firstWave: 10,
    /** Elite tier = biggest tier in an enemy fleet of that wave, plus this. */
    extraTiers: 1,
    /** Elite health = this × that wave's enemy fleet value × a tier-1 enemy's health, so it grows smoothly with the waves (not in big jumps with its tier). */
    healthPerFleetValue: 8,
    /** Random change to each elite's health, either way (0.2 = up to 20% weaker or tougher). */
    healthRandom: 0.2,
    /** XP for destroying an elite, compared to a normal enemy of its tier (before the cap below). */
    xpMultiplier: 3,
    /** An elite never gives more XP than this many times what your current level needs (1.5 = at most 2 level-ups). */
    xpMaxLevels: 1.5,
    /** Elites before this wave have no skills (time to power up first). */
    skillsFromWave: 25,
    /** Skills the first elite from skillsFromWave has; each later elite has one more, up to maxSkills. */
    firstSkills: 1,
    /** Most skills an elite can have. */
    maxSkills: 3,
    /** From this skilled elite on (4 = the 4th from skillsFromWave), each new elite's skills are one rank higher (up to rank 5). */
    rankUpFrom: 4,
    /** Each rank above 1 improves one random stat of the skill by this (0.15 = +15%). */
    rankBonus: 0.15,
    /** An elite's skill damage compared to yours (0.25 = a quarter; full strength would destroy a ship of its tier in one hit). */
    skillDamage: 0.25,
    /** An elite's skill cooldowns compared to yours (1.5 = 50% longer). */
    cooldownMultiplier: 1.5,
    /** Seconds an elite's laser shows a warning line before it fires. */
    laserWarning: 0.6,
    /** Fairness: an elite's Crescent Strike stops after hitting this many ships. */
    crescentMaxHits: 3,
    /** Fairness: bounces an elite's Arc Impulse can make (yours: CONFIG.arcImpulse.bounces and up). */
    arcBounces: 1,
    /** Fairness: seconds an elite's Plasma Lance flickers as a warning before it starts cutting. */
    lanceWarning: 0.6,
    /** Fairness: an elite's Plasma Lance damage compared to its other skills (0.5 = half). */
    lanceDamage: 0.5,
    /** Fairness: an elite's Plasma Lance cuts each of your ships at most this many times per use. */
    lanceHitsPerShip: 2,
    /** Fairness: most times an elite's Splitting Beam can split. */
    splitBeamSplits: 2,
    /** Fairness: an elite's Gravity Well pulls your ships this hard compared to yours (the ship you fly is never pulled). */
    wellPull: 0.5,
    /** Fairness: an elite's Scramble lasts this long compared to yours (the ship you fly is never scrambled). */
    scrambleDuration: 0.5,
    /** Fairness: elites never use wrecks (they're your recruits). An elite's Wrecksplosion is a scrap charge at your ship, with a warning ring for this many seconds first. */
    scrapWarning: 0.8,
    /** Fairness: an elite's scrap (Wrecksplosion charge, Tractor Beam lump) does this share of the wreck skills' damage (they hit double to make up for using wrecks; elites use none). */
    scrapDamage: 0.5,
    /** Fairness: an elite's scrap charge blast radius compared to a wreck's. */
    scrapRadius: 0.6,
    /** Fairness: an elite's Force Wall lasts this long compared to yours, and is this much shorter. */
    wallScale: 0.6,
    /** Fairness: an elite's Cloaking lasts this long compared to yours, and you still see it faintly (its arrow stays). */
    cloakDuration: 0.6,
    /** Fairness: how visible a cloaked elite stays to you. */
    cloakAlpha: 0.35,
    /** Fairness: an elite's Hijack takes over this share of the fleet value yours would (never the ship you fly). */
    hijackValue: 0.25,
    /** Fairness: most of your ships an elite's Hijack takes over at once. */
    hijackMaxShips: 3,
    /** Fairness: your hijacked ships return to you after this share of the normal time. */
    hijackDuration: 0.6,
    /** Drop odds: weight for "a wreck only". */
    dropWreckWeight: 40,
    /** Drop odds: weight for "an item only". */
    dropItemWeight: 40,
    /** Drop odds: weight for "a wreck and an item". */
    dropBothWeight: 20,
    /** An elite's wreck is never more than this many tiers above your biggest ship this run (0 = never bigger). */
    wreckMaxTiersAbove: 1,
    /** Item rarity odds for elite drops (normal drops use the rarity weights above): Common. */
    commonWeight: 20,
    /** Elite item odds: Uncommon. */
    uncommonWeight: 35,
    /** Elite item odds: Superior. */
    superiorWeight: 30,
    /** Elite item odds: Rare. */
    rareWeight: 15,
    /** Elite item odds: Epic. */
    epicWeight: 5,
    /** Elite item odds: Legendary. */
    legendaryWeight: 1.5,
    /** Elite item odds: Mythic. */
    mythicWeight: 0.3,
  },

  /** Sound settings. Each sound's own volume is in public/assets/manifest.json. */
  audio: {
    /** Overall volume, 0–1. */
    masterVolume: 0.6,
    /** Your wingmen's shots, compared to the ship you fly (0 = silent). */
    allyShotVolume: 0.4,
    /** A bigger tier with no sound of its own plays the smaller tier's sound at this pitch per tier. */
    pitchPerTier: 0.85,
    /** Left/right panning strength for sounds at the screen edge (0 = none, 1 = full). */
    panAmount: 0.7,
    /** Off-screen sounds fade to silence this many half-screens from the centre. */
    silentAt: 2,
    /** The ship you fly: engine hum while moving (sfx.engine-move loop), 0 = silent. Its loudness is also set in the manifest. */
    engineMoveLevel: 1,
    /** The ship you fly: engine sound while boosting (sfx.engine-boost loop, playing instead of the hum), 0 = silent. */
    engineBoostLevel: 1,
    /** Energy beams burning something on screen: the sear loop's loudness (sfx.laser-sear) per beam, up to full. */
    searLevelPerBeam: 0.35,
  },

  /**
   * Camera zoom steps. Every step you've reached (biggest fleet value, or biggest
   * tier) counts, and the most zoomed-out one wins. Never below 1× (detail steps
   * take over for very big ships, see `detail`).
   */
  zoomSteps: [
    { minFleet: 1, zoom: 3 },
    { minFleet: 8, zoom: 2 },
    { minTier: 2, zoom: 2 },
    { minTier: 3, zoom: 1 },
  ] as { minFleet?: number; minTier?: number; zoom: number }[],

  /**
   * Detail steps (docs/DETAIL-STEPS.md): the camera never zooms out below 1×, so once
   * your biggest ship this run is bigger than fullSizeUpTo, everything is drawn one tier
   * smaller per tier beyond it, with crisp smaller art (the view widens 1.5× per step).
   * Drawing only: hit sizes, ranges and speeds don't change. Ships that would be drawn
   * smaller than a tier-1 ship become symbols (see `commander`).
   */
  detail: {
    /** Biggest tier drawn at full size (each tier past it adds one detail step). */
    fullSizeUpTo: 6,
  },

  /**
   * CRT screen effect (src/engine/crt.ts): an old tube screen look over the game: glow,
   * colour fringes, curved glass, colour stripes, dark corners, tint, grain and flicker.
   * These are the defaults; players change them in Settings → Screen effect (remembered in
   * their browser). Sizes are in pixels of a 1080-pixel-tall screen (bigger screens scale them).
   */
  crt: {
    /** Effect on (players can switch it off in Settings). */
    enabled: true,
    /** Also over the HUD and menus (colour stripes, dark corners and a glow on text); off = the game view only. */
    hud: true,
    /** Curved glass: how much the picture bulges (0 = flat). */
    curvature: 0.04,
    /** Colour fringes: how far red and blue drift apart at the screen's edges (pixels). */
    aberration: 2,
    /** Glow around bright things (0 = none). */
    bloom: 0.9,
    /** How far the glow spreads (pixels). */
    bloomRadius: 12,
    /** Only colours brighter than this glow (0–1). */
    bloomThreshold: 0.45,
    /** How much the glow takes on bloomColor (0 = its own colours). */
    bloomTint: 0.35,
    /** Colour the glow is tinted toward. */
    bloomColor: '#b46cff',
    /** Colour stripes (the tube's red/green/blue grille, image ui.crt-mask): strength (0–1). */
    mask: 0.4,
    /** Width of one image pixel of the stripes (pixels). */
    maskSize: 1.5,
    /** Horizontal scanlines: strength (0–1). */
    scanlines: 0,
    /** Dark corners (0–1). */
    vignette: 0.5,
    /** Dark areas lifted toward liftColor, for a washed-out retro look (0–1). */
    blackLift: 0.35,
    /** Colour the dark areas are lifted toward. */
    liftColor: '#2a0c4a',
    /** Softness: blurs the picture slightly (0–1). */
    softness: 0.3,
    /** Film grain (0–1). */
    noise: 0.04,
    /** Brightness flicker (0–1). */
    flicker: 0.02,
    /** A faint bright band rolling slowly down the screen (0–1). */
    rollBand: 0.05,
  },

  /**
   * Commander view (docs/COMMANDER-VIEW.md): once your biggest ship (right now, not best this run)
   * is tier `fromTier` or more, only the top `realTiers` tiers are drawn as ships; smaller ships (both
   * sides) become HUD symbols by tier (ui.hud.<side>.t<tier>), their shots become HUD shots
   * (projectile.hud) and their beams thin lines, and the background turns dim and blue-shifted.
   * Elites always stay ships. Drawing only.
   */
  commander: {
    /** It starts once your biggest ship is this tier or bigger. */
    fromTier: 4,
    /** Tiers drawn as ships, counting down from your biggest; smaller ones are symbols. */
    realTiers: 3,
    /** Symbol ships show a line toward what they're aiming at (Settings can turn it off). */
    targetLines: true,
    /** Opacity of a targeting line at the symbol (0–1); it fades out toward the target. */
    targetLineAlpha: 0.4,
    /** Colours of targeting lines and symbol beams: yours, then enemies'. */
    lineColorPlayer: "#5fc4ff",
    lineColorEnemy: "#ff7a4a",
    /** Draw symbol ships' shots, as projectile.hud (Settings can turn it off). */
    drawShots: true,
    /** Stars' brightness while it's on, or during Time Dilation (1 = normal). */
    starDim: 0.4,
    /** Blue shift: colour multiplied into the starfield while it's on. */
    blueShift: "#7fa8ff",
    /** Haze laid over the background while it's on: colour and opacity (0–1). */
    blueHaze: "#04102c",
    blueHazeAlpha: 0.35,
    /** Seconds the background takes to shift in or out. */
    fadeTime: 1,
  },
};
