// Connects everything: input -> game rules -> drawing, plus info for the on-screen HUD.

import { allyReady, callAlly, setAllySlots } from './allyRun';
import { loadAllyPool, loadAllySlots, saveAllySlots } from './allies';
import { allyDescription, ALLY_ROLE_LABELS, type AllyRole } from './rescues';
import { rescueDef } from './rescueRun';
import { drawRescueCard } from './rescueCard';
import { setRescueDefs, startRescue } from './rescueRun';
import { loadRescues } from './rescues';
import { glitchCanvas } from './glitchDraw';
import { emitDamageParticles, emitPieceParticles } from './shipDamage';
import { ASSET_ROOT, spriteDuration, type Assets } from '../engine/assets';
import { CrtFilter } from '../engine/crt';
import { screenEffect } from './screenEffect';
import { Input } from '../engine/input';
import { IS_TOUCH_DEVICE, newTouchState } from '../engine/touch';
import { loopStats, startLoop } from '../engine/loop';
import { PixelRenderer, ROTATION_MODES, type RotationMode } from '../engine/renderer';
import { ROTATION_SETTING, loadSetting, saveSetting } from '../engine/settings';
import type { Sounds } from '../engine/sound';
import { clamp, wrapAngle } from '../engine/math';
import { effectSpot, renderGame, setDetailSteps, shipVolume, tierArt, tierSprite, type ViewOptions } from './render';
import { emittersOf, parentOf } from './effectParticles';
import { tiltBudget } from '../engine/tilt';
import { setGunLayouts, shipArtBase } from './guns';
import { setHitLayouts } from './hitShape';
import { beamOrigin, setLeviathanLayout } from './leviathan';
import { startBossIntro, updateBossIntro } from './leviathanIntro';
import { CONFIG, ITEM_STATS, RARITIES, SHIP_TYPES, SKILLS, skillEnabled, type FormationMode, type ItemStat, type Rarity, type SkillId } from './config';
import { xpToNextLevel } from './curves';
import { applyCard, banishCard, canRestore, canTake, describeCard, describeHeld, gainXp, heldCapacity, isEnhancement, ownedCards, rerollCards, restoreDiscard, skipCards, stageDiscard, takeCard, testGiveAllSkills, type CardFamily, type CardInfo } from './progress';
import { clearEquipment, loadEquipment, saveEquipment } from './save';
import { recordRun, swapLastGraph, type RunRecord } from './runLog';
import { addRunToLifetime, clearLifetime } from './lifetime';
import { clearRun, loadRun, restoreRun, saveRun, type RunSnapshot } from './runSave';
import { MAX_MERGE_LEVEL, MERGE_LEVELS, autoMerge, describeItem, equip, gearscore, mergeItems, rollItem, slotOf, slotTier, slotUnlocked, unequip, updateBonuses, type Item, type MergeOrder } from './equipment';
import { rarityTier, rollRarity } from './rarity';
import { skillBonusLines, activeWeaponSkill, cooldownOf, selectWeapon } from './skills';
import { ownedSkill, radarRange } from './newSkills';
import { Particles } from './particles';
import type { ArtLayoutsFile } from './artLayout';
import {
  controlledShip,
  wavePlan,
  eliteAlertTime,
  createGame,
  fleetValue,
  testAddNextTier,
  testAddShips,
  testDestroyFleet,
  testKillEnemies,
  testDamageShips,
  testSpawnElite,
  testSpawnLeviathan,
  testJumpToLeviathan,
  damageShip,
  testSpawnSwarm,
  testSpawnVariants,
  sendReinforcements,
  testRemoveShip,
  updateGame,
  detailFactor,
  detailSteps,
  drawnAsSymbol,
  symbolTierMax,
  type Card,
  type Controls,
  type GameState,
  type HistoryPoint,
  type RunStats,
  type Ship,
  type SoundEvent,
} from './world';

/**
 * Test keys work on the dev server (`npm run dev`), and in a build made with
 * VITE_TEST_KEYS=true (the online GitHub Pages version sets this).
 */
export const TEST_KEYS_ENABLED = import.meta.env.DEV || import.meta.env.VITE_TEST_KEYS === 'true';
/**
 * The Leviathan's test keys (B, N, C, P, Z) and page options (?intro, ?boss): only on the dev copy,
 * not on the live site, so the teammate meets it by surprise like a player (the user, 2026-11-20).
 * Also hidden on the live site: its ShipArt entries and its tuning-page section.
 */

/** Browser storage key for the elite test switch. */
const ELITES_SETTING = 'fleet-game.elites';
const FORMATION_SETTING = 'fleet-game.formation';
/** Cursor lock (Settings): keep the mouse inside the game, for several monitors. Remembered in this browser. */
const CURSOR_LOCK_SETTING = 'fleet-game.cursor-lock';
/** Touch screens: on-screen controls mirrored (thumbstick on the right). */
const LEFT_HANDED_SETTING = 'fleet-game.touch-left-handed';
/** A remembered on/off setting, or `fallback` if it was never set. */
const loadToggle = (key: string, fallback: boolean) => {
  const v = loadSetting(key);
  return v === 'on' ? true : v === 'off' ? false : fallback;
};
/** Commander view: symbol ships' targeting lines, and their shots, drawn or not. */
const COMMANDER_LINES_SETTING = 'fleet-game.commander-lines';
/** Ships as 3D hulls (Settings → General). */
const VOLUME_SETTING = 'fleet-game.volume';
const COMMANDER_SHOTS_SETTING = 'fleet-game.commander-shots';
/** Performance settings (Settings → General; 2026-11-22, the user's phone performance pass). Phones start lighter. */
const GLOW_SETTING = 'fleet-game.glow';
const RENDER_RES_SETTING = 'fleet-game.render-resolution';
const CRT_RES_SETTING = 'fleet-game.crt-resolution';
const FRAME_TIMES_SETTING = 'fleet-game.frame-times';
/** Test builds: show the test keys line at the top (Settings → Debug, or the ` key). */
const DEBUG_BAR_SETTING = 'fleet-game.debug-bar';
/** Test builds: the test key shortcuts work (Settings → Debug). */
const DEBUG_KEYS_SETTING = 'fleet-game.debug-keys';
/** Ship rotation "Auto" on or off (on by default on phones until a mode is picked). */
const ROTATION_AUTO_SETTING = 'fleet-game.rotation-auto';
/** Render resolution levels: most canvas pixels per CSS pixel (Infinity = the screen's own). */
export const RENDER_RESOLUTIONS = { full: Infinity, high: 2, medium: 1.5, low: 1 } as const;
export type RenderResolution = keyof typeof RENDER_RESOLUTIONS;
/** Screen effect resolution levels: share of the game canvas's. */
export const CRT_RESOLUTIONS = { full: 1, half: 0.5 } as const;
export type CrtResolution = keyof typeof CRT_RESOLUTIONS;
const pickSetting = <T extends string>(key: string, options: readonly T[], fallback: T): T => {
  const v = loadSetting(key) as T | null;
  return v && options.includes(v) ? v : fallback;
};

/** Numbers shown on screen by React. */
export interface HudInfo {
  /** Fleet value: what all your ships are worth in tier-1 ships. */
  fleetSize: number;
  /** How many ships of each tier, biggest first, e.g. "1×T3 2×T2 12×T1". */
  fleetMix: string;
  maxFleetSize: number;
  wave: number;
  /** Seconds survived (stops at game over). */
  time: number;
  gameOver: boolean;
  paused: boolean;
  /** Seconds until the dash is ready (0 = ready). */
  dashCooldown: number;
  level: number;
  /** XP toward the next level, and how much it needs. */
  xp: number;
  xpNext: number;
  /** Your ally slots (keys 1, 2…): who's in each (null = empty), its cooldown, and seconds left if it's here now. */
  allySlots: ({ key: number; ready: boolean; cooldown: number; cooldownTotal: number; here: number; hereTotal: number } & ({ id: null } | AllyInfo))[];
  /** Your ally pool (only while paused, for the Allies tab): every rescue you've saved, with its slot (-1 = none). */
  allyPool: (AllyInfo & { rescued: number; slot: number })[] | null;
  /** Your skills and seconds until each is ready. */
  skills: {
    id: SkillId;
    name: string;
    side: 'left' | 'right' | 'passive';
    icon: string;
    rank: number;
    cooldown: number;
    total: number;
    /** Weapons: the selected one (the only one that fires). */
    active: boolean;
    /** Weapons: their place (0 = first), for keys 1, 2, 3... */
    slot: number;
    /** Its upgrades in words (its tooltip): from upgrade cards and from Mythic equipment. */
    bonuses: { cards: string[]; items: string[] };
  }[];
  /** Level-up cards on offer (the game is paused meanwhile), or null. */
  cards: CardInfo[] | null;
  /** Asking before a card replaces one of your skills: which card, the new skill, the one it replaces and its rank. */
  /**
   * Level-up screen: your held cards (each with its index in the held list): skills in their
   * reserved places (by side), enhancements in their `capacity` places; the discard pile (and
   * whether each can go back); whether each offered card fits without choosing one to swap.
   */
  heldSkills: (CardInfo & { index: number; side: 'left' | 'right' | 'passive' })[];
  heldEnhancements: (CardInfo & { index: number })[];
  pile: (CardInfo & { restorable: boolean })[];
  capacity: number;
  slotLimits: { left: number; right: number; passive: number };
  canTake: boolean[];
  /** Whether each offered card is an enhancement (it needs one of the `capacity` places). */
  offerIsEnhancement: boolean[];
  /** Your equipment (only sent while paused, for the equipment screen). */
  equipment: EquipmentInfo | null;
  /** Your cards this run, grouped (only sent while paused, for the Cards tab). */
  ownedCards: { section: string; families: CardFamily[] }[] | null;
  /** Rerolls and banishes left this run (level-up screen). */
  rerolls: number;
  banishes: number;
  /** The item you just picked up (shown for a few seconds), or null. */
  found: ItemInfo | null;
  /** True for a few seconds after an elite arrives. */
  eliteAlert: boolean;
  /** Tech Scanner: the skill names of each elite in the current warning (empty without the scanner). */
  eliteSkills: string[][];
  /** Time Dilation is running (everything but your fleet is slow). */
  timeDilation: boolean;
  /** How far along the wait for the next wave is (0–1), and what that wave brings besides lone fighters. */
  waveProgress: number;
  nextWave: { fleet: boolean; elite: boolean; swarm: boolean };
  /** Long-Range Radar: you have it (the bottom HUD shows its minimap canvas). */
  radar: boolean;
  /** A rescue's card is up (seen, until it ends): BottomHud shows its canvas. */
  rescueCard: boolean;
  /** A swarm wave just arrived (shows "Swarm incoming"). */
  swarmAlert: boolean;
  /** Fleet HQ's reinforcements are coming (CONFIG.reinforcements). */
  reinforcementAlert: boolean;
  /** A Leviathan (boss) is alive: its health (0–1). null = none. */
  /** A boss's health (the Leviathan) and one layer of its bar: its health split into as many equal layers as your fleet's health fitted in it when it appeared ("×7" = about 7 times your fleet). Null = no boss. */
  boss: { hp: number; maxHp: number; layerHp: number } | null;
  stats: RunStats;
  /** Fleet value at each wave start, for the end-of-run graph. */
  history: HistoryPoint[];
  invincible: boolean;
  /** Whether elites come this run (test key O). */
  elitesEnabled: boolean;
  formationMode: FormationMode;
  /** How rotated ships are drawn (test key U). */
  rotation: RotationMode;
  /** Monitor size, display scaling and pixel zoom, for checking the zoom (test bar). */
  display: string;
  /** Every logged run (shown on the game-over screen), oldest first, or null during a run. */
  runs: RunRecord[] | null;
  /** The run before this one's fleet value graph (end-of-run screen: drawn faintly behind), or null. */
  previousHistory: HistoryPoint[] | null;
  soundOn: boolean;
  /** Auto-fire (Q) is on. */
  autoFire: boolean;
  /** Settings: the mouse is kept inside the game. */
  cursorLock: boolean;
  /** Settings (touch screens): controls mirrored, thumbstick on the right. */
  leftHanded: boolean;
  /** Settings: commander view targeting lines / symbol ships' shots drawn. */
  commanderLines: boolean;
  /** Ships drawn as 3D hulls, banking and pitching (Settings → General). */
  volume3d: boolean;
  /** Performance settings (Settings → General) and the frame-times readout (null = hidden): drawing ms per frame, rules ms per step. */
  glow: boolean;
  renderResolution: RenderResolution;
  crtResolution: CrtResolution;
  /** Ship rotation on Auto (RotSprite, Grid while slow). */
  rotationAuto: boolean;
  frameTimes: { draw: number; rules: number } | null;
  /** Test builds: the test keys line is shown, and the test key shortcuts work (Settings → Debug). */
  debugBar: boolean;
  debugKeys: boolean;
  commanderShots: boolean;
  /** Frames drawn per second (averaged over half a second). */
  fps: number;
  /** An interrupted run that can be resumed (asked when the game opens), or null. */
  resumeOffer: { wave: number; fleetValue: number; level: number; savedAt: number } | null;
  assetProblems: string[];
}

/** One item, as shown on screen. */
export interface ItemInfo {
  id: number;
  name: string;
  bonus: string;
  /** Substats and card bonus, one line each. */
  extra: string[];
  icon: string;
  color: string;
  /** Mythic: its colour cycles (holographic). */
  holo: boolean;
  equipped: boolean;
  rarity: Rarity;
  /** 1 = Common ... 7 = Mythic, for sorting. */
  rarityRank: number;
  /** Merge rank ("+N"), 0 for none. */
  plus: number;
  stat: ItemStat;
  /** Its bonus (0.08 = +8%), for sorting. */
  amount: number;
}

/** One equipment slot, as shown on screen. */
export interface SlotInfo {
  item: ItemInfo | null;
  /** The tier that unlocks it. */
  tier: number;
  locked: boolean;
}

/** What the equipment screen shows. */
export interface EquipmentInfo {
  /** Every slot, 3 per tier from tier 1 up. */
  slots: SlotInfo[];
  /** Items not equipped (the screen sorts and filters them). */
  inventory: ItemInfo[];
  /** Your fleet's total bonuses from cards and equipment, every bonus type (0 = none yet): its name, icon and percent. */
  totals: { key: ItemStat; label: string; icon: string; percent: number }[];
  /** Rarity tiers of all equipped items added up (Common 1 … Mythic 7). */
  gearscore: number;
  /** You have the Merge Module (its button and drawer show). */
  mergeModule: boolean;
  /** Its level: 1 = Merge Module, 2 = Mk. II (Load), 3 = Mk. III (QuickMerge), 4 = Mk. IV (AutoMerge). */
  mergeLevel: number;
  /** What it's called ("Merge Mk. II"). */
  mergeName: string;
  /** Rarities QuickMerge and AutoMerge may use. */
  mergeAllow: Rarity[];
  /** Least rare first ('low') or rarest first ('high'). */
  mergeOrder: MergeOrder;
  /** AutoMerge is on, and how far along the next one is (0–1). */
  autoMerge: boolean;
  autoProgress: number;
  /** The item the last AutoMerge made, if any. */
  autoMade: ItemInfo | null;
  /** Goes up when the merge drawer should open by itself (just after picking up the Merge Module). */
  openMerge: number;
  /** Goes up when the Run log tab should open (Tab key). */
  openLog: number;
}

/** "Monitor 1920×1080 · scaling 125% · 3 px per art pixel". */
function displayText(d: { monitor: string; scaling: number; pixelsPerArtPixel: number }) {
  return `Monitor ${d.monitor} · scaling ${d.scaling}% · ${d.pixelsPerArtPixel} px per art pixel`;
}

export class Game {
  private state: GameState;
  private renderer: PixelRenderer;
  private input: Input;
  private assets: Assets;
  private sounds: Sounds;
  private onHud: (hud: HudInfo) => void;
  private stopLoop: (() => void) | null = null;
  private hudTimer = 0;
  /** AutoMerge: seconds into the current countdown, and the item the last one made. */
  private autoMergeState: { time: number; made: Item | null } = { time: 0, made: null };
  /** The merge drawer's settings are open: AutoMerge waits (its progress is kept). */
  private mergeSettingsOpen = false;
  private fps = 0;
  private fpsFrames = 0;
  private fpsStart = performance.now();
  private paused = false;
  /** Bumped to make the equipment screen open its merge drawer (after picking up the Merge Module). */
  private openMerge = 0;
  /** Counts Tab presses that open the run log (the pause screen switches to its tab). */
  private openLog = 0;
  /** Auto-fire (Q): fires as if left click were held. */
  private autoFire = false;
  /** On-screen controls (touch screens; see TouchControls.tsx), and the direction the ship last aimed with the stick. */
  readonly touch = newTouchState();
  private touchAim = -Math.PI / 2;
  /** Real seconds left of the slow-motion moment when your last ship is hit (CONFIG.death), or 0. */
  private slowmo = 0;
  /** Real seconds left of a Leviathan's final-blow slow motion. */
  private bossSlowmo = 0;
  /** The run log, filled in when a run ends (null until then). */
  private runs: RunRecord[] | null = null;
  /** Each boss's number of health bar layers, fixed when it first appears (sendHud). */
  private bossLayers = new WeakMap<Ship, number>();
  /** The run before the one that just ended: its fleet value graph (see swapLastGraph). */
  private previousGraph: HistoryPoint[] | null = null;
  /** An interrupted run found when the game opened: the game waits until you resume it or start anew. */
  private resumeOffer: RunSnapshot | null = null;
  /** Seconds until the run's progress is saved again (runSave.ts), and the wave it was last saved in. */
  private runSaveTimer = 0;
  private runSavedWave = 0;
  /** Art layouts from art.json (thrusters, flames, emitters, points; made with the ShipArt tool). */
  private layouts: ArtLayoutsFile;
  /** Thruster particles (visual only). */
  private particles = new Particles();
  /** Particles drawn over the ships (the Leviathan's charge sparks). */
  private topParticles = new Particles();
  /** Where each ship and shot was one step ago, for drawing them smoothly between steps. */
  private previous = new Map<object, { x: number; y: number; angle: number }>();
  /** While paused the picture doesn't change, so it's only drawn again when needed. */
  private needsDraw = true;
  /** Long-Range Radar's minimap canvas (in the bottom HUD), drawn every frame. */
  private radarCanvas: HTMLCanvasElement | null = null;

  /** The bottom HUD hands over (or takes back) the radar's canvas. */
  setRadarCanvas(canvas: HTMLCanvasElement | null) {
    this.radarCanvas = canvas;
  }
  /** The rescue card's canvas (BottomHud), drawn every frame while a rescue is on (rescueCard.ts). */
  private rescueCanvas: HTMLCanvasElement | null = null;
  setRescueCanvas(canvas: HTMLCanvasElement | null) {
    this.rescueCanvas = canvas;
    this.needsDraw = true;
  }

  /**
   * Long-Range Radar: a minimap centred on your flagship, a 1 px frame over a
   * see-through background, with dots: wrecks, loot (rarity colour), enemies,
   * elites (bigger), your fleet and your flagship (CONFIG.radar). A faint box
   * shows what's on screen now.
   */
  private drawRadar() {
    const c = this.radarCanvas;
    if (!c) return;
    const R = CONFIG.radar;
    const st = this.state;
    const dpr = window.devicePixelRatio || 1;
    const w = R.width;
    const h = R.height;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(159, 211, 255, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    const r = this.renderer;
    const range = radarRange(st, r.viewWidth);
    if (!range) return;
    const cx = r.camX;
    const cy = r.camY;
    const k = (w / 2 - 2) / range;
    const dot = (x: number, y: number, color: string, size: number) => {
      const px = w / 2 + (x - cx) * k;
      const py = h / 2 + (y - cy) * k;
      if (px < 1 || py < 1 || px > w - 1 || py > h - 1) return;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
    };
    // What's on screen right now.
    ctx.strokeStyle = 'rgba(159, 211, 255, 0.2)';
    ctx.strokeRect(Math.round(w / 2 - (r.viewWidth / 2) * k) + 0.5, Math.round(h / 2 - (r.viewHeight / 2) * k) + 0.5, Math.round(r.viewWidth * k), Math.round(r.viewHeight * k));
    const col = R.colors;
    for (const wr of st.wrecks) dot(wr.x, wr.y, col.wreck, 2);
    for (const l of st.loot) dot(l.x, l.y, l.item ? RARITIES[l.item.rarity].color : col.mergeModule, 2);
    for (const s of st.ships) if (s.team === 'enemy' && !s.elite && !s.leviathan) dot(s.x, s.y, col.enemy, 2);
    for (const s of st.ships) if (s.team === 'enemy' && s.elite) dot(s.x, s.y, col.elite, 4);
    // The Leviathan (its head): unless the sensor glitch lost it for a moment; and its false readings, just like it.
    const sensor = st.sensor;
    for (const s of st.ships) if (s.leviathan && !s.dead && !(sensor && sensor.hideRadar > 0)) dot(s.x, s.y, col.leviathan, 5);
    for (const d of sensor?.decoys ?? []) dot(d.x, d.y, col.leviathan, 5);
    const flagship = controlledShip(st);
    for (const s of st.ships) if (s.team === 'player' && s !== flagship) dot(s.x, s.y, col.fleet, 2);
    if (flagship) dot(flagship.x, flagship.y, col.flagship, 3);
    // A sensor glitch on the whole radar: bands of rows jump sideways, colours split.
    if (sensor && sensor.radarGlitch > 0) glitchCanvas(c, sensor.radarSeed);
  }
  private onResize = () => {
    this.renderer.resize();
    this.needsDraw = true;
  };
  /** Pause by itself when you click another window or switch tabs. */
  private onBlur = () => this.setPaused(true);
  private onVisibility = () => {
    if (!document.hidden) return;
    this.setPaused(true);
    this.onPageHide();
  };

  constructor(canvas: HTMLCanvasElement, assets: Assets, sounds: Sounds, layouts: ArtLayoutsFile, onHud: (hud: HudInfo) => void) {
    this.assets = assets;
    this.layouts = layouts;
    setGunLayouts(layouts);
    // The rescues distress beacons can lead to (ShipArt → Rescues).
    loadRescues().then(setRescueDefs);
    // Dev copy only: a handle for performance tests (tools/perf.mjs) to switch settings and read timings.
    if (import.meta.env.DEV) (window as unknown as { __fleet: unknown }).__fleet = { game: this, CONFIG, screenEffect, loopStats };
    setHitLayouts(layouts);
    setLeviathanLayout(layouts);
    this.sounds = sounds;
    this.onHud = onHud;
    this.renderer = new PixelRenderer(canvas);
    // The CRT screen effect, laid over the game canvas (Settings → Screen effect).
    const mask = assets.get('ui.crt-mask').frames[0].image as HTMLImageElement;
    this.crtFilter = new CrtFilter(canvas, mask);
    this.renderer.crt = { filter: this.crtFilter, params: screenEffect.params };
    // Performance settings (phones start lighter: see the settings' defaults).
    this.renderer.glow.enabled = this.glowOn;
    this.crtFilter.resolution = CRT_RESOLUTIONS[this.crtResolution];
    this.renderer.maxCanvasDpr = RENDER_RESOLUTIONS[this.renderResolution];
    this.renderer.resize();
    screenEffect.setDrawInfo(this.crtFilter.supported, { url: ASSET_ROOT + (assets.fileOf('ui.crt-mask') ?? ''), width: this.crtFilter.stripeWidth });
    // Settings changed (here or in another tab of this page): draw with them, also while paused.
    this.unwatchCrt = screenEffect.subscribe(() => {
      this.renderer.crt!.params = screenEffect.params;
      this.needsDraw = true;
    });
    // How rotated ships are drawn (test key U, or ShipArt's Rotation buttons), remembered in this browser.
    const rotation = loadSetting(ROTATION_SETTING) as RotationMode | null;
    if (rotation && ROTATION_MODES.includes(rotation)) this.renderer.rotation = rotation;
    // Phones default to RotSprite (the user, 2026-11-22: cheaper there, see tools/perf.mjs), on Auto.
    else if (IS_TOUCH_DEVICE) this.renderer.rotation = 'rotsprite';
    if (this.rotationAuto) this.renderer.rotation = 'rotsprite';
    this.input = new Input(canvas);
    this.input.cursorLock = loadSetting(CURSOR_LOCK_SETTING) === 'on';
    // The mouse is only kept in the game while you're playing: not on menus, cards or the end-of-run screen.
    this.input.canLock = () => !this.isFrozen() && !this.state.gameOver;
    // Esc (or switching windows) ended the cursor lock: pause, like Esc normally does.
    // But not just after resuming: that's the browser dropping a lock it had only just given back.
    this.input.onLockLost = () => {
      if (performance.now() - this.resumedAt > 500) this.setPaused(true);
    };
    this.state = this.newState();
    this.resumeOffer = loadRun();
  }

  /** Resume the interrupted run: the field is cleared and its saved wave starts again. */
  resumeRun() {
    if (!this.resumeOffer) return;
    restoreRun(this.state, this.resumeOffer);
    this.renderer.setZoom(this.state.zoom, true);
    this.renderer.setDetail(detailFactor(this.state), true);
    this.resumeOffer = null;
    this.runSavedWave = this.state.wave;
    this.needsDraw = true;
    this.sendHud();
  }

  /** Don't resume: forget the interrupted run and play a new one. */
  discardRun() {
    clearRun();
    this.resumeOffer = null;
    this.needsDraw = true;
    this.sendHud();
  }

  /** Keep the run's progress saved (every few seconds and at each new wave) so it can be resumed. */
  private tickRunSave(dt: number) {
    this.runSaveTimer -= dt;
    if (this.runSaveTimer > 0 && this.state.wave === this.runSavedWave) return;
    this.runSaveTimer = CONFIG.runSave.every;
    this.runSavedWave = this.state.wave;
    saveRun(this.state);
  }

  /** The page is being hidden or closed: save the run's progress now. */
  private onPageHide = () => {
    if (!this.resumeOffer) saveRun(this.state);
  };

  private newState() {
    const state = createGame((name, tier) => spriteDuration(this.assets.get(tierSprite(this.assets, name, tier))));
    // The elite test switch (key O) is remembered in this browser between runs and visits.
    const stored = TEST_KEYS_ENABLED ? loadSetting(ELITES_SETTING) : null;
    if (stored !== null) state.elitesEnabled = stored === 'on';
    // The formation test switch (key F) too.
    const formation = TEST_KEYS_ENABLED ? loadSetting(FORMATION_SETTING) : null;
    if (formation === 'original' || formation === 'fill') state.formationMode = formation;
    loadEquipment(state);
    // Your equipped allies (pause screen → Allies; saved in this browser).
    setAllySlots(state, loadAllySlots(CONFIG.allies.slots));
    // Test builds, for screenshots: "?intro=7" starts the Leviathan's entrance already 7 s in;
    // "?boss=dying" brings one in next to you and destroys it at once (its death plays).
    if (TEST_KEYS_ENABLED) {
      const q = new URLSearchParams(location.search);
      const intro = q.get('intro');
      if (intro !== null) {
        startBossIntro(state);
        for (let t = 0; t < Number(intro) && state.bossIntro; t += 1 / 60) updateBossIntro(state, 1 / 60, 800);
        state.sounds.length = 0;
      }
      if (q.get('boss') === 'dying') {
        testSpawnLeviathan(state, 120);
        const l = state.ships.find((x) => x.leviathan);
        if (l) damageShip(state, l, l.hp + 1, 'test', l.leviathan!.pieces[6]);
      }
    }
    this.renderer.setZoom(state.zoom, true);
    this.renderer.setDetail(detailFactor(state), true);
    this.renderer.detailStep = CONFIG.tiers.sizePerTier;
    return state;
  }

  start() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    this.stopLoop = startLoop(
      (dt) => this.update(dt),
      (frameDt, alpha) => this.render(frameDt, alpha),
      // While the game is stopped (pause, equipment or level-up screen), 30 frames per second is plenty.
      () => (this.isFrozen() ? 1 / 30 : 0),
    );
  }

  stop() {
    this.stopLoop?.();
    this.unwatchCrt();
    this.crtFilter.destroy();
    this.input.destroy();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onPageHide);
  }

  restart() {
    this.particles.clear();
    this.topParticles.clear();
    this.slowmo = 0;
    this.runs = null;
    this.state = this.newState();
    this.paused = false;
  }

  /** When the game was last resumed (performance.now()). */
  private resumedAt = -Infinity;

  /**
   * Pause or resume (Esc, the Resume button, or automatically when the window
   * loses focus). `byClick`: resumed with a click (the Resume button), which
   * may lock the cursor straight away. Resuming with Esc doesn't: the browser
   * would take that same Esc as "release the mouse" and the game would pause
   * again. The next click on the game locks it then.
   */
  setPaused(paused: boolean, byClick = false) {
    // Level-up cards already stop the game.
    if (this.state.gameOver || this.state.cards) paused = false;
    if (this.paused && !paused) this.resumedAt = performance.now();
    this.paused = paused;
    this.needsDraw = true;
    if (!paused && byClick) this.input.lock();
  }

  /** Settings (touch screens): mirror the on-screen controls (remembered in this browser). */
  leftHanded = loadSetting(LEFT_HANDED_SETTING) === 'on';
  setLeftHanded(on: boolean) {
    this.leftHanded = on;
    saveSetting(LEFT_HANDED_SETTING, on ? 'on' : 'off');
    this.sendHud();
  }

  /** Settings: keep the mouse inside the game window (remembered in this browser). */
  setCursorLock(on: boolean) {
    this.input.cursorLock = on;
    saveSetting(CURSOR_LOCK_SETTING, on ? 'on' : 'off');
    if (!on) this.input.unlock();
    this.sendHud();
  }

  /** Settings → General: wipe saved equipment (items, slots, loot count, Merge Module). */
  clearProgress() {
    clearEquipment(this.state);
    clearLifetime();
    this.saveIfChanged();
    this.sendHud();
  }

  /** Draw one sprite from the manifest (first frame) into a small HUD canvas, enlarged crisply. */
  drawIcon(canvas: HTMLCanvasElement, name: string) {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!this.assets.has(name)) return;
    const f = this.assets.get(name).frames[0];
    const scale = Math.max(1, Math.floor(Math.min(canvas.width / f.w, canvas.height / f.h)));
    const w = f.w * scale;
    const h = f.h * scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(f.image, f.sx, f.sy, f.w, f.h, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }

  /** Save equipment if it changed (items found, moved, or slots unlocked). */
  private saveIfChanged() {
    if (!this.state.equipmentChanged) return;
    this.state.equipmentChanged = false;
    saveEquipment(this.state);
  }

  /** Equipment screen: put an item into a slot (moving or swapping), or the first free slot if none is given. */
  equipItem(id: number, slot?: number) {
    equip(this.state, id, slot);
    this.saveIfChanged();
    this.sendHud();
  }

  /** Merge drawer: merge three items into one. Returns the new item, or null if the merge wasn't allowed. */
  mergeItems(ids: number[]): ItemInfo | null {
    const item = mergeItems(this.state, ids);
    if (item) updateBonuses(this.state);
    this.playQueuedSounds();
    this.saveIfChanged();
    this.sendHud();
    return item ? itemInfo(this.state, item) : null;
  }

  /** Merge Mk. III settings: which rarities QuickMerge and AutoMerge may use, and in which order. */
  setMergeAllow(rarities: Rarity[], order: MergeOrder) {
    this.state.mergeAllow = rarities;
    this.state.mergeOrder = order;
    this.state.equipmentChanged = true;
    this.saveIfChanged();
    this.sendHud();
  }

  /** Merge Mk. IV: switch AutoMerge on or off (it starts a fresh countdown). */
  /** Merge drawer: its settings opened or closed (AutoMerge pauses while they're open). */
  setMergeSettingsOpen(open: boolean) {
    this.mergeSettingsOpen = open;
  }

  setAutoMerge(on: boolean) {
    this.state.autoMerge = on;
    this.autoMergeState.time = 0;
    this.state.equipmentChanged = true;
    this.saveIfChanged();
    this.sendHud();
  }

  /**
   * AutoMerge (Mk. IV): while on, a countdown runs (in real time, also while
   * paused); each time it fills up, the lowest-rarity allowed set is merged.
   */
  private tickAutoMerge(dt: number) {
    const s = this.state;
    const a = this.autoMergeState;
    if (!s.autoMerge || s.mergeLevel < MAX_MERGE_LEVEL) {
      a.time = 0;
      return;
    }
    if (this.mergeSettingsOpen) return;
    a.time += dt;
    if (a.time < CONFIG.items.autoMergeEvery) return;
    a.time = 0;
    const made = autoMerge(s);
    if (!made) return;
    a.made = made;
    updateBonuses(s);
    this.playQueuedSounds();
    this.saveIfChanged();
    this.sendHud();
  }

  /** Equipment screen: take an item out of its slot. */
  unequipItem(id: number) {
    unequip(this.state, id);
    this.saveIfChanged();
    this.sendHud();
  }

  /** Take level-up card number `index` (click, or keys 1–3). */
  /** Skill bar: select a weapon skill by its place (clicked or tapped). */
  /** Call the ally in slot `i` (key 1, 2…, or tapping its slot). */
  callAlly(i: number) {
    if (this.isFrozen() || this.state.gameOver) return;
    callAlly(this.state, i);
    this.playQueuedSounds();
    this.sendHud();
  }

  /** Allies tab: put rescue `id` in slot `i` (null = empty it), saved in this browser; it takes effect at once (no cooldown). */
  setAllySlot(i: number, id: string | null) {
    const slots = [...this.state.allies.slots];
    // (An ally sits in one slot at a time: moving it empties its old one.)
    const was = id === null ? -1 : slots.indexOf(id);
    if (was >= 0) slots[was] = slots[i] ?? null;
    slots[i] = id;
    setAllySlots(this.state, slots);
    saveAllySlots(slots);
    this.sendHud();
  }

  selectWeapon(slot: number) {
    selectWeapon(this.state, slot);
    this.sendHud();
  }

  /** Card index, dev only: get this card's effect now (a skill, an upgrade, a fleet bonus). */
  debugGiveCard(card: Card) {
    if (!TEST_KEYS_ENABLED) return;
    applyCard(this.state, card, true);
    this.playQueuedSounds();
    this.sendHud();
  }

  /** Take level-up card `index`: into held slot `slot` (replacing the card there) or anywhere free. False if there's no room. */
  takeCard(index: number, slot?: number) {
    const ok = takeCard(this.state, index, slot);
    this.playQueuedSounds();
    this.needsDraw = true;
    this.sendHud();
    return ok;
  }

  /** Level-up screen: take nothing this time. */
  skipCards() {
    skipCards(this.state);
    this.needsDraw = true;
    this.sendHud();
  }

  /** Level-up screen: move held card `index` (in state.cardsTaken) to the discard pile (destroyed once the choice is made). */
  stageDiscard(index: number) {
    stageDiscard(this.state, index);
    this.needsDraw = true;
    this.sendHud();
  }

  /** Level-up screen: take card `pileIndex` back from the discard pile, if its place is free. */
  restoreDiscard(pileIndex: number) {
    const ok = restoreDiscard(this.state, pileIndex);
    this.needsDraw = true;
    this.sendHud();
    return ok;
  }

  /** Level-up screen: deal new cards (once per run). */
  rerollCards() {
    rerollCards(this.state);
    this.needsDraw = true;
    this.sendHud();
  }

  /** Level-up screen: banish card `index` for the rest of the run (once per run). */
  banishCard(index: number) {
    banishCard(this.state, index);
    this.needsDraw = true;
    this.sendHud();
  }

  /** Switch sound on/off (M key or the speaker button). */
  toggleSound() {
    this.sounds.toggle();
  }

  private readControls(): Controls {
    if (IS_TOUCH_DEVICE) return this.readTouchControls();
    const i = this.input;
    const aim = this.renderer.screenToWorld(i.mouseX, i.mouseY);
    return {
      moveX: (i.isDown('KeyD', 'ArrowRight') ? 1 : 0) - (i.isDown('KeyA', 'ArrowLeft') ? 1 : 0),
      moveY: (i.isDown('KeyS', 'ArrowDown') ? 1 : 0) - (i.isDown('KeyW', 'ArrowUp') ? 1 : 0),
      aimX: aim.x,
      aimY: aim.y,
      fire: i.mouseDown || this.autoFire,
      boost: i.isDown('ShiftLeft', 'ShiftRight'),
      dash: i.wasPressed('Space'),
      defend: i.wasPressed('MouseRight'),
      defendHeld: i.rightDown,
    };
  }

  /**
   * Touch screens: the Move field moves the ship, and it faces where you push (there's
   * no mouse to aim with; it keeps its last direction when you let go). Holding the
   * Attack field fires (like holding left click) and the ship faces the way it's
   * dragged instead, so it can fly backwards while shooting. Defend is like right click.
   */
  private readTouchControls(): Controls {
    const t = this.touch;
    const ship = controlledShip(this.state);
    if (t.attack) {
      // Aiming: only a firm drag changes it (a finger just held down keeps the last aim).
      if (Math.hypot(t.aimX, t.aimY) > 0.2) this.touchAim = Math.atan2(t.aimY, t.aimX);
    } else if (Math.hypot(t.stickX, t.stickY) > 0.25) this.touchAim = Math.atan2(t.stickY, t.stickX);
    const reach = 300;
    const dash = t.dashPresses > 0;
    const defend = t.defendPresses > 0;
    t.dashPresses = 0;
    t.defendPresses = 0;
    return {
      moveX: Math.abs(t.stickX) > 0.15 ? t.stickX : 0,
      moveY: Math.abs(t.stickY) > 0.15 ? t.stickY : 0,
      aimX: (ship?.x ?? 0) + Math.cos(this.touchAim) * reach,
      aimY: (ship?.y ?? 0) + Math.sin(this.touchAim) * reach,
      fire: t.attack || this.autoFire,
      boost: t.boost,
      dash,
      defend,
      defendHeld: t.defend,
    };
  }

  /**
   * Engine sounds of the ship you fly: a faint hum while it moves, and a
   * slightly louder version instead while it boosts (loops that fade in and out; the
   * short boost sound still plays when boost starts). Bigger tiers sound
   * deeper. Silent while the game is stopped or over.
   */
  private updateEngineSound() {
    const ship = controlledShip(this.state);
    const playing = !!ship && !ship.dead && !this.isFrozen() && !this.state.gameOver;
    const thrust = playing ? ship!.thrust : 'idle';
    const pitch = playing ? CONFIG.audio.pitchPerTier ** (ship!.tier - 1) * this.timeScale ** 0.5 : 1;
    // While boosting, the boost loop takes over from the hum (it's the same sound, a little louder).
    this.sounds.setLoop('sfx.engine-move', thrust === 'move' ? CONFIG.audio.engineMoveLevel : 0, pitch);
    this.sounds.setLoop('sfx.engine-boost', thrust === 'boost' ? CONFIG.audio.engineBoostLevel : 0, pitch);
    // Energy beams burning something on screen: a searing hiss, louder with more of them.
    const v = this.renderer.view;
    const searing = playing
      ? this.state.energyBeams.filter((b) => b.hit && b.hit.x > v.x && b.hit.x < v.x + v.w && b.hit.y > v.y && b.hit.y < v.y + v.h).length
      : 0;
    this.sounds.setLoop('sfx.laser-sear', Math.min(1, searing * CONFIG.audio.searLevelPerBeam), 1);
    // The Leviathan's beam roars while it fires.
    const beam = playing && this.state.ships.some((s) => !s.dead && s.leviathan?.attack?.phase === 'fire');
    this.sounds.setLoop('sfx.leviathan-beam', beam ? 1 : 0, 1);
  }

  private update(dt: number) {
    const i = this.input;
    this.updateEngineSound();
    this.tickAutoMerge(dt);
    // An interrupted run was found: nothing moves until you choose (the screen asks).
    if (this.resumeOffer) {
      i.unlock();
      i.wasPressed('Space');
      i.wasPressed('MouseRight');
      i.wasPressed('Escape');
      return;
    }
    // The run is over: free the mouse for the end-of-run screen.
    if (this.state.gameOver) i.unlock();
    if (this.endShown && i.isDown('KeyR')) this.restart();
    if (i.wasPressed('KeyM')) this.toggleSound();
    // Test builds: ` shows or hides the test keys line (works even with the test shortcuts off).
    if (TEST_KEYS_ENABLED && i.wasPressed('Backquote')) this.setDebugBar(!this.debugBarOn);
    if (i.wasPressed('KeyQ')) this.autoFire = !this.autoFire;
    // (Not the Esc that just ended a cursor lock: that one already paused.)
    if (i.wasPressed('Escape') && performance.now() - i.lockLostAt > 300) this.setPaused(!this.paused);
    // Tab: open the pause screen on the Run log tab, or close it again.
    if (i.wasPressed('Tab') && !this.state.gameOver) {
      if (!this.paused) this.openLog++;
      this.setPaused(!this.paused);
      this.sendHud();
    }
    // (Level-up cards' keys, 1–3, 1–0, D and Enter, are handled by the level-up screen, CardScreen.tsx.)
    if (!this.state.cards && !this.paused && !this.state.gameOver) {
      // Keys 1, 2… call your allies (allyRun.ts); the mouse wheel steps through weapon skills.
      for (let k = 0; k < CONFIG.allies.slots; k++) if (i.wasPressed(`Digit${k + 1}`)) this.callAlly(k);
      const steps = (i.wasPressed('WheelDown') ? 1 : 0) - (i.wasPressed('WheelUp') ? 1 : 0);
      if (steps) selectWeapon(this.state, steps, true);
    }
    if (this.paused || this.state.cards) {
      // Menus and cards need the real cursor.
      i.unlock();
      // Ignore one-off presses made while the game is stopped.
      i.wasPressed('Space');
      i.wasPressed('MouseRight');
      this.touch.dashPresses = 0;
      this.touch.defendPresses = 0;
      this.touch.attack = this.touch.defend = this.touch.boost = false;
      this.touch.stickX = this.touch.stickY = 0;
      this.touch.aimX = this.touch.aimY = 0;
      return;
    }
    if (TEST_KEYS_ENABLED && this.debugKeysOn) this.handleTestKeys();
    this.rememberPositions();
    // Spawn enemies a bit outside the visible area.
    // The blow that destroys your last ship: time slows right down for a moment, then it explodes.
    const fb = this.state.finalBlow;
    if (fb && !fb.ready) {
      if (this.slowmo <= 0) this.slowmo = CONFIG.death.slowmoTime;
      this.slowmo -= dt;
      if (this.slowmo <= 0) fb.ready = true;
    }
    const bf = this.state.bossFinal;
    if (bf && !bf.ready && !fb) {
      if (this.bossSlowmo <= 0) this.bossSlowmo = CONFIG.leviathan.death.slowmoTime;
      this.bossSlowmo -= dt;
      if (this.bossSlowmo <= 0) bf.ready = true;
    }
    // What's on screen (last frame), for rules that place things in view (the Leviathan's rift jump).
    const v = this.renderer.view;
    this.state.view = { x: v.x, y: v.y, w: v.w, h: v.h, scale: this.renderer.scales.screen / (window.devicePixelRatio || 1) };
    updateGame(this.state, this.readControls(), dt * this.timeScale, this.spawnDistance());
    this.playQueuedSounds();
    this.saveIfChanged();
    this.tickRunSave(dt);
    // Just picked up the Merge Module: pause on the equipment screen with its drawer open
    // (after any level-up cards on screen have been picked).
    if (this.state.unlocked === 'merge-module' && !this.state.cards) {
      this.state.unlocked = null;
      this.openMerge++;
      this.setPaused(true);
      this.sendHud();
    }
    // The run just ended: add it to the run log (once).
    if (this.state.gameOver && !this.runs) {
      this.runs = recordRun(this.state);
      this.previousGraph = swapLastGraph(this.state.history);
      addRunToLifetime(this.state);
      clearRun();
      this.sendHud();
    }
    // A level-up stops the game until a card is picked: send the cards to the screen now.
    if (this.state.cards) this.sendHud();
  }

  private playQueuedSounds() {
    for (const e of this.state.sounds) this.playSound(e);
    this.state.sounds.length = 0;
  }

  /**
   * Play a sound the rules announced. Sounds near the middle of the screen
   * are loudest; off-screen ones fade out, and they pan left/right.
   */
  private playSound(e: SoundEvent) {
    const a = CONFIG.audio;
    let volume = e.volume;
    let pan = 0;
    if (!e.global) {
      const r = this.renderer;
      const halfW = r.viewWidth / 2;
      const halfH = r.viewHeight / 2;
      const dx = (e.x - r.camX) / halfW;
      const dy = (e.y - r.camY) / halfH;
      const far = Math.max(Math.abs(dx), Math.abs(dy)); // 1 = screen edge
      if (far > 1) volume *= clamp(1 - (far - 1) / (a.silentAt - 1), 0, 1);
      pan = clamp(dx, -1, 1) * a.panAmount;
    }
    if (volume <= 0) return;
    // Use the tier's own sound if there is one. Otherwise a smaller tier's, played
    // lower (or higher, if the manifest gives that sound its own pitchPerTier).
    for (let t = e.tier; t >= 1; t--) {
      const name = t === 1 ? e.name : `${e.name}.t${t}`;
      if (t > 1 && !this.sounds.has(name)) continue;
      const perTier = this.sounds.pitchPerTier(name) ?? a.pitchPerTier;
      this.sounds.play(name, { volume, pan, pitch: perTier ** (e.tier - t) });
      return;
    }
  }

  /** How far from you enemies appear: just outside the visible area. */
  private spawnDistance() {
    return Math.hypot(this.renderer.viewWidth, this.renderer.viewHeight) / 2 + CONFIG.spawnMargin;
  }

  private handleTestKeys() {
    const i = this.input;
    const s = this.state;
    if (s.gameOver) return;
    if (i.wasPressed('Equal', 'NumpadAdd')) testAddShips(s, 1);
    if (i.wasPressed('BracketRight')) testAddShips(s, 16);
    if (i.wasPressed('KeyT')) testAddNextTier(s);
    if (i.wasPressed('Minus', 'NumpadSubtract')) testRemoveShip(s);
    if (i.wasPressed('KeyG')) s.invincible = !s.invincible;
    if (i.wasPressed('KeyK')) testKillEnemies(s, this.renderer.view);
    if (i.wasPressed('BracketLeft')) testDamageShips(s, this.renderer.view);
    if (i.wasPressed('KeyL')) gainXp(s, xpToNextLevel(s.level) - s.xp);
    if (i.wasPressed('KeyJ')) testGiveAllSkills(s);
    if (i.wasPressed('KeyI')) {
      // Drop 3 items of one random rarity right next to you (enough for a merge).
      const f = controlledShip(s);
      const rarity = rollRarity({ common: 1, uncommon: 1, superior: 1, rare: 1, epic: 1, legendary: 1, mythic: 1 });
      if (f) for (let n = 0; n < 3; n++) s.loot.push({ item: rollItem(s, { rarity }), x: f.x + 60 + n * 25, y: f.y - 40, vx: 0, vy: 0, life: 40 });
    }
    // Drop the next Merge Module upgrade next to you (normally they drop after looting enough items; see CONFIG.items).
    if (i.wasPressed('KeyY')) {
      const f = controlledShip(s);
      const level = s.mergeLevel + 1;
      if (f && level <= MAX_MERGE_LEVEL && !s.loot.some((l) => l.qol))
        s.loot.push({ qol: 'merge-module', level, x: f.x + 120, y: f.y + 60, vx: 0, vy: 0, life: Infinity });
    }
    if (i.wasPressed('KeyE')) testSpawnElite(s, this.spawnDistance());
    if (i.wasPressed('KeyH')) testSpawnSwarm(s, this.spawnDistance());
    if (i.wasPressed('KeyV')) testSpawnVariants(s, this.spawnDistance());
    if (TEST_KEYS_ENABLED) this.handleLeviathanKeys();
    if (i.wasPressed('KeyR')) {
      const flagship = controlledShip(s);
      // Shift+R: a distress beacon's rescue now (rescueRun.ts); R: reinforcements.
      if (i.isDown('ShiftLeft', 'ShiftRight')) startRescue(s, this.spawnDistance(), true);
      else if (flagship) sendReinforcements(s, flagship, this.spawnDistance());
    }
    if (i.wasPressed('KeyO')) {
      s.elitesEnabled = !s.elitesEnabled;
      saveSetting(ELITES_SETTING, s.elitesEnabled ? 'on' : 'off');
    }
    if (i.wasPressed('KeyF')) {
      s.formationMode = s.formationMode === 'fill' ? 'original' : 'fill';
      saveSetting(FORMATION_SETTING, s.formationMode);
    }
    if (i.wasPressed('KeyU')) {
      const modes = ROTATION_MODES;
      this.renderer.rotation = modes[(modes.indexOf(this.renderer.rotation) + 1) % modes.length];
      saveSetting(ROTATION_SETTING, this.renderer.rotation);
      this.rotationAuto = false;
      saveSetting(ROTATION_AUTO_SETTING, 'off');
    }
    if (i.wasPressed('KeyX')) testDestroyFleet(s);
  }

  /** The Leviathan's test keys. */
  private handleLeviathanKeys() {
    const i = this.input;
    const s = this.state;
    // 0: jump to the start of the Leviathan's wave (27) with a fleet like a player's there, and a random weapon, defence and passive.
    if (i.wasPressed('Digit0')) {
      testJumpToLeviathan(s);
      for (const side of ['left', 'right', 'passive'] as const) {
        const ids = (Object.keys(SKILLS) as SkillId[]).filter((id) => SKILLS[id].enabled && SKILLS[id].side === side);
        if (ids.length) applyCard(s, { kind: 'skill', skill: ids[Math.floor(Math.random() * ids.length)] }, true);
      }
      this.renderer.setZoom(s.zoom, true);
    }
    // B: the Leviathan's full entrance, then the fight. Shift+B: straight in.
    if (i.wasPressed('KeyB')) {
      if (i.isDown('ShiftLeft', 'ShiftRight')) testSpawnLeviathan(s, this.spawnDistance());
      else if (!s.bossIntro) startBossIntro(s);
    }
    if (i.wasPressed('KeyN')) for (const l of s.ships) if (l.leviathan && !l.leviathan.attack) l.leviathan.beamIn = 0;
    // C: ram now. P: an energy ball now. Z: a wound now (1/20 of its health, on a piece in its middle, so parasites come out).
    // C: ram now; Shift+C: rift jump now (into your view, whatever the distance).
    if (i.wasPressed('KeyC')) {
      const shift = i.isDown('ShiftLeft', 'ShiftRight');
      for (const l of s.ships)
        if (l.leviathan && shift) l.leviathan.forceRift = true;
        else if (l.leviathan && !l.leviathan.ram) l.leviathan.ramIn = 0;
    }
    if (i.wasPressed('KeyP')) for (const l of s.ships) if (l.leviathan) l.leviathan.orbIn = 0;
    if (i.wasPressed('KeyZ'))
      for (const l of s.ships)
        if (l.leviathan) {
          const p = l.leviathan.pieces[Math.floor(l.leviathan.pieces.length / 2)];
          damageShip(s, l, l.stats.maxHp / CONFIG.leviathan.wounds.count + 1, 'test', p);
        }
  }

  /** How fast game time runs (slow motion while your last ship's final blow lands). */
  private get timeScale() {
    const fb = this.state.finalBlow;
    if (fb && !fb.ready) return CONFIG.death.slowmoScale;
    // A Leviathan's final blow too (CONFIG.leviathan.death).
    const bf = this.state.bossFinal;
    return bf && !bf.ready ? CONFIG.leviathan.death.slowmoScale : 1;
  }

  /** The run is over and its end-of-run screen is showing (CONFIG.death.screenDelay after the end). */
  private get endShown() {
    const s = this.state;
    return s.gameOver && s.time - s.gameOverAt >= CONFIG.death.screenDelay;
  }

  /** True while the game is stopped: paused (equipment screen) or showing level-up cards. */
  private isFrozen() {
    return this.paused || this.state.cards !== null || this.resumeOffer !== null;
  }

  /** Note where every ship and shot is before a step (see drawAtSmoothPositions). */
  private rememberPositions() {
    this.previous.clear();
    for (const s of this.state.ships) this.previous.set(s, { x: s.x, y: s.y, angle: s.angle });
    for (const b of this.state.bullets) this.previous.set(b, { x: b.x, y: b.y, angle: 0 });
  }

  /**
   * The game moves things 60 times a second, but many screens refresh faster
   * (120 Hz, 144 Hz). Drawing ships and shots only where the last step left
   * them makes them stutter against the smoothly moving camera, which looks
   * like a blurry double image at high speed. So for drawing, each one is put
   * `alpha` of the way from where it was one step ago to where it is now,
   * then moved back after.
   */
  private drawAtSmoothPositions(alpha: number, draw: () => void) {
    const moved: { o: { x: number; y: number; angle?: number }; x: number; y: number; angle?: number }[] = [];
    const place = (o: { x: number; y: number; angle?: number }) => {
      const p = this.previous.get(o);
      if (!p) return;
      moved.push({ o, x: o.x, y: o.y, angle: o.angle });
      o.x = p.x + (o.x - p.x) * alpha;
      o.y = p.y + (o.y - p.y) * alpha;
      if (o.angle !== undefined) o.angle = p.angle + wrapAngle(o.angle - p.angle) * alpha;
    };
    for (const s of this.state.ships) place(s);
    for (const b of this.state.bullets) place(b);
    draw();
    for (const m of moved) {
      m.o.x = m.x;
      m.o.y = m.y;
      if (m.angle !== undefined) m.o.angle = m.angle;
    }
  }

  private crtFilter!: CrtFilter;
  private unwatchCrt = () => {};

  /** Commander view settings (Settings → General; remembered in this browser). */
  commanderLines = loadToggle(COMMANDER_LINES_SETTING, CONFIG.commander.targetLines);
  commanderShots = loadToggle(COMMANDER_SHOTS_SETTING, CONFIG.commander.drawShots);
  setCommanderLines(on: boolean) {
    this.commanderLines = on;
    saveSetting(COMMANDER_LINES_SETTING, on ? 'on' : 'off');
    this.sendHud();
  }
  /** Ships as 3D hulls, banking and pitching (Settings → General; remembered in this browser). */
  volume3d = loadToggle(VOLUME_SETTING, CONFIG.volume.enabled);
  setVolume3d(on: boolean) {
    this.volume3d = on;
    saveSetting(VOLUME_SETTING, on ? 'on' : 'off');
    this.sendHud();
  }
  /** Glow behind effects (Settings; off on phones at first). */
  glowOn = loadToggle(GLOW_SETTING, !IS_TOUCH_DEVICE);
  setGlow(on: boolean) {
    this.glowOn = on;
    this.renderer.glow.enabled = on;
    if (!on) this.renderer.glow.hide();
    saveSetting(GLOW_SETTING, on ? 'on' : 'off');
    this.needsDraw = true;
    this.sendHud();
  }
  /** Render resolution (Settings; Medium on phones at first). */
  renderResolution: RenderResolution = pickSetting(RENDER_RES_SETTING, Object.keys(RENDER_RESOLUTIONS) as RenderResolution[], IS_TOUCH_DEVICE ? 'medium' : 'full');
  setRenderResolution(level: RenderResolution) {
    this.renderResolution = level;
    this.renderer.maxCanvasDpr = RENDER_RESOLUTIONS[level];
    this.renderer.resize();
    saveSetting(RENDER_RES_SETTING, level);
    this.needsDraw = true;
    this.sendHud();
  }
  /** Screen effect resolution (Settings; Half on phones at first). */
  crtResolution: CrtResolution = pickSetting(CRT_RES_SETTING, Object.keys(CRT_RESOLUTIONS) as CrtResolution[], IS_TOUCH_DEVICE ? 'half' : 'full');
  setCrtResolution(level: CrtResolution) {
    this.crtResolution = level;
    this.crtFilter.resolution = CRT_RESOLUTIONS[level];
    saveSetting(CRT_RES_SETTING, level);
    this.needsDraw = true;
    this.sendHud();
  }
  /**
   * Ship rotation "Auto" (CONFIG.autoRotation): RotSprite, switching to Grid while the frame rate
   * stays low and back once it's high again. On by default on phones that haven't picked a mode.
   */
  rotationAuto = loadToggle(ROTATION_AUTO_SETTING, IS_TOUCH_DEVICE && loadSetting(ROTATION_SETTING) === null);
  /** Seconds of play below slowFps / above fastFps so far. */
  private autoSlow = 0;
  private autoFast = 0;
  setRotationAuto() {
    this.rotationAuto = true;
    this.renderer.rotation = 'rotsprite';
    this.autoSlow = this.autoFast = 0;
    saveSetting(ROTATION_AUTO_SETTING, 'on');
    this.needsDraw = true;
    this.sendHud();
  }
  /** Ship rotation mode (Settings; the same setting as test key U and ShipArt's Rotation buttons). Picking one turns Auto off. */
  setRotation(mode: RotationMode) {
    this.rotationAuto = false;
    saveSetting(ROTATION_AUTO_SETTING, 'off');
    this.renderer.rotation = mode;
    saveSetting(ROTATION_SETTING, mode);
    this.needsDraw = true;
    this.sendHud();
  }
  /** Show frame times in the corner (Settings), for checking performance on a device. */
  frameTimesOn = loadToggle(FRAME_TIMES_SETTING, false);
  setFrameTimes(on: boolean) {
    this.frameTimesOn = on;
    saveSetting(FRAME_TIMES_SETTING, on ? 'on' : 'off');
    this.sendHud();
  }
  /** Test builds: show or hide the test keys line at the top (Settings → Debug, or the ` key; remembered). */
  debugBarOn = loadToggle(DEBUG_BAR_SETTING, true);
  setDebugBar(on: boolean) {
    this.debugBarOn = on;
    saveSetting(DEBUG_BAR_SETTING, on ? 'on' : 'off');
    this.sendHud();
  }
  /** Test builds: switch the test key shortcuts on or off (Settings → Debug; remembered). */
  debugKeysOn = loadToggle(DEBUG_KEYS_SETTING, true);
  setDebugKeys(on: boolean) {
    this.debugKeysOn = on;
    // Keys pressed while they were off mustn't all fire now.
    if (on) this.input.clearPresses();
    saveSetting(DEBUG_KEYS_SETTING, on ? 'on' : 'off');
    this.sendHud();
  }
  /** Ship rotation Auto: count seconds of play that were slow or fast, and switch when either lasts long enough. */
  private updateAutoRotation(seconds: number) {
    if (!this.rotationAuto) return;
    // Only while actually playing (stopped screens run at 30 fps on purpose; a hidden tab doesn't count).
    if (this.isFrozen() || this.state.gameOver || document.hidden) return;
    const A = CONFIG.autoRotation;
    const r = this.renderer;
    if (r.rotation === 'rotsprite') {
      this.autoSlow = this.fps < A.slowFps ? this.autoSlow + seconds : 0;
      if (this.autoSlow >= A.slowFor) {
        r.rotation = 'grid';
        this.autoSlow = this.autoFast = 0;
        this.sendHud();
      }
    } else {
      this.autoFast = this.fps > A.fastFps ? this.autoFast + seconds : 0;
      if (this.autoFast >= A.fastFor) {
        r.rotation = 'rotsprite';
        this.autoSlow = this.autoFast = 0;
        this.sendHud();
      }
    }
  }

  /** Average drawing and rules time over the last half second (for the frame-times readout). */
  private frameTimes = { draw: 0, rules: 0 };
  private lastLoop = { updateMs: 0, steps: 0, renderMs: 0, frames: 0 };

  setCommanderShots(on: boolean) {
    this.commanderShots = on;
    saveSetting(COMMANDER_SHOTS_SETTING, on ? 'on' : 'off');
    this.sendHud();
  }

  /** Background shifts, fading in and out: blue while the commander view is on, red during Time Dilation. */
  private shift = { blue: 0, red: 0 };
  private viewOptions(dt: number): ViewOptions {
    const st = this.state;
    const step = dt / Math.max(0.01, CONFIG.commander.fadeTime);
    const toward = (v: number, goal: number, k: number) => (v < goal ? Math.min(goal, v + k) : Math.max(goal, v - k));
    this.shift.blue = toward(this.shift.blue, symbolTierMax(st) > 0 ? 1 : 0, step);
    // Time Dilation's red comes and goes 4× faster, so it's felt at once.
    this.shift.red = toward(this.shift.red, st.timeDilation > 0 ? 1 : 0, step * 4);
    // The smear trails behind your movement.
    const f = controlledShip(st);
    const back = CONFIG.timeDilation.smearSeconds;
    return {
      targetLines: this.commanderLines,
      shots: this.commanderShots,
      blue: this.shift.blue,
      red: this.shift.red,
      smearX: f ? -f.vx * back : 0,
      smearY: f ? -f.vy * back : 0,
      volume: this.volume3d,
    };
  }

  /** Move particles, and add new ones from the thrusters of ships on (or near) the screen. */
  private updateParticles(dt: number) {
    this.particles.update(dt);
    this.topParticles.update(dt);
    const v = this.renderer.view;
    const margin = 100;
    const near = (x: number, y: number) => x > v.x - margin && x < v.x + v.w + margin && y > v.y - margin && y < v.y + v.h + margin;
    const symbolMax = symbolTierMax(this.state);
    // Effects with particles of their own (ShipArt → Effects → Particles), from where each is now.
    for (const e of this.state.effects) {
      const name = tierArt(this.assets, e.sprite, e.tier);
      if (!emittersOf(this.assets, name.name).length) continue;
      const at = effectSpot(this.assets, this.layouts, e);
      if (!near(at.x, at.y)) continue;
      this.topParticles.emitEffect(this.assets, name.name, parentOf(e, at.x, at.y, e.angle, e.scale * name.scale), dt, this.particles);
    }
    for (const s of this.state.ships) {
      if (s.dead || s.absorbed || !near(s.x, s.y)) continue;
      if (drawnAsSymbol(this.state, s, symbolMax)) continue; // a HUD symbol: no thrusters
      if (s.leviathan) {
        // A creature: no thrusters. Charging its beam: the charge ball's particles (its effect's emitters,
        // ShipArt → Effects; sparks rushing in), from the ball at its mouth (bound ones follow it).
        const a = s.leviathan.attack;
        if (a?.phase === 'charge') {
          const o = beamOrigin(s.leviathan, s, a.side);
          this.topParticles.emitEffect(this.assets, 'boss.leviathan.charge-ball', parentOf(a, o.x, o.y, 0, 1), dt, this.particles);
        }
        // Blood dripping from its burns and wounds (not while it dies).
        if (!s.leviathan.dying) emitPieceParticles(this.topParticles, s.leviathan.pieces, dt);
        continue;
      }
      const { name: base, scale } = tierArt(this.assets, shipArtBase(s), s.tier, '', false);
      // A banking ship's thrusters move with its tilted hull.
      const spot = shipVolume(this.renderer, this.assets, this.layouts, s, this.volume3d).spot;
      this.particles.emitMounts(this.layouts, this.layouts.ships[base], s.thrust, s.x, s.y, s.angle, dt, s.vx, s.vy, scale, spot);
      // Smoke from strong burns, and sparks and smoke from badly hurt ships (shipDamage.ts).
      emitDamageParticles(this.topParticles, s, dt);
    }
    // Objects with particle emitters (art.json): missiles (Inert until they fire up, then Fired),
    // gun shots, mines, wrecks, laser beams and elite laser warnings.
    const emit = (base: string, tier: number, state: string, x: number, y: number, angle: number, suffix = '', vx = 0, vy = 0) => {
      if (!near(x, y)) return;
      // Wrecks use their own (shrunk) art with detail steps, like ships; other objects the art of a smaller tier.
      const { name, scale } = tierArt(this.assets, base, tier, suffix, suffix !== '.wreck');
      const layout = this.layouts.objects[name];
      if (layout) this.particles.emitMounts(this.layouts, layout, state, x, y, angle, dt, vx, vy, scale);
    };
    for (const b of this.state.bullets) {
      // Symbol ships' shots: the HUD shot's emitters (if shots are drawn at all).
      if (b.tier <= symbolMax) {
        const layout = this.layouts.objects['projectile.hud'];
        if (this.commanderShots && layout && near(b.x, b.y)) this.particles.emitMounts(this.layouts, layout, 'flying', b.x, b.y, Math.atan2(b.vy, b.vx), dt, b.vx, b.vy);
        continue;
      }
      if (b.homing > 0) emit(b.sprite, b.tier, b.lit ? 'fired' : 'inert', b.x, b.y, b.facing ?? Math.atan2(b.vy, b.vx), '', b.vx, b.vy);
      else emit(b.sprite, b.tier, 'flying', b.x, b.y, Math.atan2(b.vy, b.vx), '', b.vx, b.vy);
    }
    for (const m of this.state.mines) emit('projectile.mine', m.tier, 'armed', m.x, m.y, 0);
    for (const w of this.state.wrecks) if (w.tier > symbolMax && w.tier - detailSteps(this.state) >= 1) emit(SHIP_TYPES[w.type].sprites.ship, w.tier, 'drifting', w.x, w.y, w.angle, '.wreck', w.vx, w.vy);
    for (const b of this.state.beams) emit('vfx.laser', b.tier, 'beam', b.x, b.y, b.angle);
    for (const s of this.state.ships)
      if (s.elite && s.elite.laserCharge > 0)
        emit('vfx.laser', s.tier, 'warning', s.x + Math.cos(s.angle) * s.stats.gunOffset, s.y + Math.sin(s.angle) * s.stats.gunOffset, s.angle);
  }

  private render(frameDt: number, alpha: number) {
    const r = this.renderer;
    const frozen = this.isFrozen();
    this.drawAtSmoothPositions(frozen ? 1 : alpha, () => {
      const ship = controlledShip(this.state);
      if (ship) {
        // Camera smoothly follows the ship you're flying.
        const k = Math.min(1, frameDt * 8);
        r.camX += (ship.x - r.camX) * k;
        r.camY += (ship.y - r.camY) * k;
      }
      // Slow motion: zoom in a little on the doomed ship (back out as it explodes).
      const slow = this.timeScale < 1;
      const bossSlow = slow && !this.state.finalBlow;
      r.setZoom(this.state.zoom * (slow ? (bossSlow ? CONFIG.leviathan.death.slowmoZoom : CONFIG.death.slowmoZoom) : 1), false, slow);
      // Detail steps: the whole world drawn smaller, with crisp smaller art (docs/DETAIL-STEPS.md).
      r.setDetail(detailFactor(this.state));
      setDetailSteps(detailSteps(this.state));
      if (!frozen || this.needsDraw) {
        // Screen shake (the flagship's explosion): the view jumps around a little, fading out.
        const sh = this.state.shake;
        const amp = sh.time > 0 && !frozen ? (sh.strength * (sh.time / CONFIG.death.shakeTime)) / r.worldScale : 0;
        const sx = amp * (Math.random() * 2 - 1);
        const sy = amp * (Math.random() * 2 - 1);
        r.camX += sx;
        r.camY += sy;
        r.begin(frozen ? 0 : frameDt);
        if (!frozen) this.updateParticles(frameDt * this.timeScale);
        // New tilted ship pictures (CONFIG.volume) only up to a few milliseconds a frame.
        tiltBudget(CONFIG.volume.budgetMs);
        renderGame(this.state, r, this.assets, { layouts: this.layouts, particles: this.particles, topParticles: this.topParticles, view: this.viewOptions(frozen ? 0 : frameDt) });
        // While the cursor is locked the real one is hidden: draw the game's own.
        if (this.input.locked) {
          const p = r.screenToWorld(this.input.mouseX, this.input.mouseY);
          r.drawSprite(this.assets.get('ui.cursor'), p.x, p.y, 0, 0, 1, true);
        }
        r.end();
        r.camX -= sx;
        r.camY -= sy;
        this.needsDraw = false;
      }
    });

    this.drawRadar();
    // A distress beacon's rescue card (beside the radar's place), once the rescue has been seen.
    if (this.rescueCanvas && this.state.rescue && this.state.rescue.phase !== 'beacon') drawRescueCard(this.rescueCanvas, this.assets, this.state.rescue, performance.now() / 1000);

    // Count frames drawn; work out frames per second every half second (real clock time).
    this.fpsFrames++;
    const now = performance.now();
    if (now - this.fpsStart >= 500) {
      const elapsedFps = (now - this.fpsStart) / 1000;
      this.fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsStart));
      this.fpsFrames = 0;
      this.fpsStart = now;
      // Frame times since last time (engine/loop.ts loopStats).
      const l = this.lastLoop;
      const frames = loopStats.frames - l.frames;
      const steps = loopStats.steps - l.steps;
      this.frameTimes = { draw: frames > 0 ? (loopStats.renderMs - l.renderMs) / frames : 0, rules: steps > 0 ? (loopStats.updateMs - l.updateMs) / steps : 0 };
      this.lastLoop = { ...loopStats };
      this.updateAutoRotation(elapsedFps);
    }

    // Update the HUD about 10 times a second (React doesn't need every frame).
    this.hudTimer -= frameDt;
    if (this.hudTimer <= 0) this.sendHud();
  }

  private sendHud() {
    this.hudTimer = 0.1;
    const st = this.state;
    const activeWeapon = activeWeaponSkill(st);
    this.onHud({
      fleetSize: fleetValue(st.playerFleet),
      fleetMix: fleetMix(st),
      maxFleetSize: st.maxFleetSize,
      wave: st.wave,
      time: st.survived,
      // The end-of-run screen waits a moment, so you see your flagship go up.
      gameOver: this.endShown,
      paused: this.paused,
      dashCooldown: st.dashCooldown,
      level: st.level,
      xp: st.xp,
      xpNext: xpToNextLevel(st.level),
      skills: st.skills.map((sk) => ({
        id: sk.id,
        name: SKILLS[sk.id].name,
        side: SKILLS[sk.id].side,
        icon: SKILLS[sk.id].icon,
        rank: sk.rank,
        // Point Defense Cannons show their ammo instead of a cooldown.
        cooldown: sk.id === 'pdc' ? 1 - st.pdc.ammo : sk.timer,
        total: sk.id === 'pdc' ? 1 : cooldownOf(st, sk),
        active: sk === activeWeapon,
        slot: st.skills.filter((k) => SKILLS[k.id].side === 'left').indexOf(sk),
        bonuses: skillBonusLines(st, sk),
      })),
      cards: st.cards ? st.cards.map((c) => describeCard(c, st)) : null,
      heldSkills: st.cards
        ? st.cardsTaken.flatMap((c, index) => (c.kind === 'skill' ? [{ ...describeHeld(c, st), index, side: SKILLS[c.skill].side }] : []))
        : [],
      heldEnhancements: st.cards ? st.cardsTaken.flatMap((c, index) => (isEnhancement(c) ? [{ ...describeHeld(c, st), index }] : [])) : [],
      pile: st.cards ? (st.discardPile ?? []).map((c, k) => ({ ...describeHeld(c, st), restorable: canRestore(st, k) })) : [],
      capacity: heldCapacity(),
      slotLimits: { left: CONFIG.cards.maxWeapons, right: CONFIG.cards.maxDefences, passive: CONFIG.cards.maxPassives },
      canTake: st.cards ? st.cards.map((_, k) => canTake(st, k)) : [],
      offerIsEnhancement: st.cards ? st.cards.map((c) => isEnhancement(c)) : [],
      equipment: this.paused ? equipmentInfo(st, this.openMerge, this.openLog, this.autoMergeState) : null,
      ownedCards: this.paused ? ownedCards(st) : null,
      rerolls: st.rerolls,
      banishes: st.banishes,
      found: st.found && st.time - st.found.time < 3 ? itemInfo(st, st.found.item) : null,
      eliteAlert: st.time - st.eliteAlertTime < eliteAlertTime(st),
      eliteSkills: ownedSkill(st, 'techScanner') ? st.eliteAlertSkills.map((list) => list.map((id) => SKILLS[id].name)) : [],
      timeDilation: st.timeDilation > 0,
      waveProgress: st.waveLength > 0 ? 1 - st.waveTimer / st.waveLength : 0,
      nextWave: (({ fleet, elite, swarm }) => ({ fleet, elite, swarm }))(wavePlan(st, st.wave + 1)),
      radar: !!ownedSkill(st, 'radar'),
      rescueCard: !!st.rescue && st.rescue.phase !== 'beacon',
      allySlots: st.allies.slots.map((id, i) => {
        const def = id ? rescueDef(id) : undefined;
        const here = st.allies.active.find((x) => x.slot === i);
        const base = { key: i + 1, ready: allyReady(st, i), cooldown: st.allies.cooldowns[i] ?? 0, cooldownTotal: def?.ally.cooldown ?? 1, here: here ? Math.max(0, here.left) : 0, hereTotal: here?.total ?? 1 };
        return def ? { ...base, ...allyInfo(def) } : { ...base, id: null };
      }),
      allyPool: this.paused
        ? Object.entries(loadAllyPool()).flatMap(([id, rescued]) => {
            const def = rescueDef(id);
            return def ? [{ ...allyInfo(def), rescued, slot: st.allies.slots.indexOf(id) }] : [];
          })
        : null,
      swarmAlert: st.time - st.swarmAlertTime < CONFIG.swarm.alertSeconds,
      reinforcementAlert: st.time - st.reinforcementAlertTime < CONFIG.reinforcements.alertSeconds,
      boss: ((b) => {
        if (!b) return null;
        // Its bar's layers: when it first appears, how many times your fleet's whole health (max) fits in its
        // health, rounded; then its health split into that many equal layers for the whole fight (so the first
        // layer starts full and "×N" reads as about "N times your fleet").
        let layers = this.bossLayers.get(b);
        if (layers === undefined) {
          const fleetHp = st.playerFleet.members.reduce((sum, s) => sum + (s.dead ? 0 : s.stats.maxHp), 0);
          layers = fleetHp > 0 ? Math.max(1, Math.round(b.stats.maxHp / fleetHp)) : 1;
          this.bossLayers.set(b, layers);
        }
        return { hp: Math.max(0, b.hp), maxHp: b.stats.maxHp, layerHp: b.stats.maxHp / layers };
      })(st.ships.find((b) => b.leviathan && !b.dead)),
      stats: { ...st.stats },
      history: st.history,
      invincible: st.invincible,
      elitesEnabled: st.elitesEnabled,
      formationMode: st.formationMode,
      rotation: this.renderer.rotation,
      display: displayText(this.renderer.displayInfo),
      runs: this.runs,
      previousHistory: this.runs ? this.previousGraph : null,
      soundOn: this.sounds.enabled,
      autoFire: this.autoFire,
      cursorLock: this.input.cursorLock,
      leftHanded: this.leftHanded,
      commanderLines: this.commanderLines,
      volume3d: this.volume3d,
      commanderShots: this.commanderShots,
      fps: this.fps,
      frameTimes: this.frameTimesOn ? this.frameTimes : null,
      debugBar: this.debugBarOn,
      debugKeys: this.debugKeysOn,
      glow: this.glowOn,
      renderResolution: this.renderResolution,
      crtResolution: this.crtResolution,
      rotationAuto: this.rotationAuto,
      resumeOffer: this.resumeOffer && {
        wave: this.resumeOffer.wave,
        fleetValue: this.resumeOffer.fleetValue,
        level: this.resumeOffer.level,
        savedAt: this.resumeOffer.savedAt,
      },
      assetProblems: [...this.assets.problems, ...this.sounds.problems],
    });
  }
}

/** "1×T3 2×T2 12×T1": how many ships of each tier you have, biggest first. */
function fleetMix(state: GameState) {
  const counts = new Map<number, number>();
  for (const s of state.playerFleet.members) counts.set(s.tier, (counts.get(s.tier) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([tier, n]) => `${n}×T${tier}`)
    .join(' ');
}

function itemInfo(state: GameState, it: Item): ItemInfo {
  return {
    id: it.id,
    ...describeItem(it),
    equipped: slotOf(state, it.id) >= 0,
    rarity: it.rarity,
    rarityRank: rarityTier(it.rarity),
    plus: it.plus ?? 0,
    stat: it.stat,
    amount: it.amount,
  };
}

/** Everything the equipment screen needs. */
function equipmentInfo(state: GameState, openMerge: number, openLog: number, auto: { time: number; made: Item | null }): EquipmentInfo {
  const byId = new Map(state.items.map((it) => [it.id, it]));
  const slots = state.slots.map((id, i) => {
    const it = id === null ? undefined : byId.get(id);
    return { item: it ? itemInfo(state, it) : null, tier: slotTier(i), locked: !slotUnlocked(state, i) };
  });
  const inventory = state.items.filter((it) => slotOf(state, it.id) < 0).map((it) => itemInfo(state, it));
  const totals = (Object.keys(ITEM_STATS) as ItemStat[]).map((k) => ({
    key: k,
    label: ITEM_STATS[k].bonus.replace(/^./, (c) => c.toUpperCase()),
    icon: ITEM_STATS[k].icon,
    percent: Math.round((state.bonus[k] - 1) * 100),
  }));
  return {
    slots,
    inventory,
    totals,
    gearscore: gearscore(state),
    mergeModule: state.mergeLevel > 0,
    mergeLevel: state.mergeLevel,
    mergeName: MERGE_LEVELS[state.mergeLevel]?.name ?? '',
    mergeAllow: state.mergeAllow,
    mergeOrder: state.mergeOrder,
    autoMerge: state.autoMerge && state.mergeLevel >= MAX_MERGE_LEVEL,
    autoProgress: auto.time / CONFIG.items.autoMergeEvery,
    autoMade: auto.made ? itemInfo(state, auto.made) : null,
    openMerge,
    openLog,
  };
}


/** An ally as the HUD and the Allies tab show it. */
export interface AllyInfo {
  id: string;
  commander: string;
  name: string;
  category: string;
  portrait: string;
  role: AllyRole;
  roleLabel: string;
  description: string;
  duration: number;
  cooldownSeconds: number;
  /** Its ships' skills (each once, with how many ships have it; `shared` = it covers your fleet too). */
  skills: { id: SkillId; name: string; icon: string; text: string; count: number; shared: boolean }[];
}
function allyInfo(def: NonNullable<ReturnType<typeof rescueDef>>): AllyInfo {
  return {
    id: def.id,
    commander: def.commander,
    name: def.name,
    category: def.category,
    portrait: def.portrait,
    role: def.ally.role,
    roleLabel: ALLY_ROLE_LABELS[def.ally.role],
    description: allyDescription(def.ally),
    duration: def.ally.duration,
    cooldownSeconds: def.ally.cooldown,
    skills: allySkillList(def),
  };
}

/** An ally's skills for the Allies tab: every enabled skill its ships have, once each, in the order first met. */
function allySkillList(def: NonNullable<ReturnType<typeof rescueDef>>): AllyInfo['skills'] {
  const list: AllyInfo['skills'] = [];
  for (const ship of def.ships)
    for (const k of ship.skills ?? []) {
      const info = SKILLS[k.id];
      if (!info || !skillEnabled(k.id)) continue;
      const have = list.find((x) => x.id === k.id);
      if (have) {
        have.count++;
        have.shared ||= !!k.player;
      } else list.push({ id: k.id, name: info.name, icon: info.icon, text: info.text, count: 1, shared: !!k.player });
    }
  return list;
}
