// Rescues (docs/RESCUES.md): the ships or fleets a distress beacon can lead to. Each is made in
// ShipArt (Rescues section) and saved in public/assets/rescues.json: its commander (name and a
// 32×32 portrait), the ship or fleet's name and category, what the commander says (intro, help,
// critical, thanks; plus the shared default lines unless switched off) and its ships. Each ship
// has its own design: a manifest sprite "ship.rescue-<rescue>-<n>" (its image) with its layout in
// art.json, edited like any ship; and a tier (its strength) and a place in the formation.

import { ASSET_ROOT } from '../engine/assets';
import { CONFIG, type SkillId } from './config';
import { waveFleetValue } from './curves';

/** The kinds of lines a commander says. */
export type LineKind = 'sos' | 'intro' | 'help' | 'critical' | 'thanks';
export const LINE_KINDS: LineKind[] = ['sos', 'intro', 'help', 'critical', 'thanks'];
export const LINE_KIND_LABELS: Record<LineKind, string> = {
  sos: 'SOS (beacon appears, once)',
  intro: 'Intro (first seen)',
  help: 'Help (now and then)',
  critical: 'Critical (below 25%)',
  thanks: 'Thanks (rescued)',
};

/** What a rescued ship or fleet does as an ally, when you call it (docs/RESCUES.md, Allies). */
export type AllyRole = 'fight' | 'repair' | 'supply';
export const ALLY_ROLES: AllyRole[] = ['fight', 'repair', 'supply'];
export const ALLY_ROLE_LABELS: Record<AllyRole, string> = { fight: 'Combat Assist', repair: 'Repair', supply: 'Supply' };

export interface AllySettings {
  role: AllyRole;
  /** Fight: seconds it fights beside you before warping out. */
  duration: number;
  /** Repair: share of every ship's health it repairs (0.3 = 30%). */
  repair: number;
  /** Seconds before it can be called again. */
  cooldown: number;
  /** Optional words for the Allies panel (what it does, in its own voice); empty = made from its role. */
  text: string;
  /** Repair and supply allies: the waves its distress beacons come in, set by hand (missing = no limit). Fight allies: from their power. */
  fromWave?: number;
  toWave?: number;
}
export const defaultAlly = (): AllySettings => ({ role: 'fight', duration: 30, repair: 0.3, cooldown: 100, text: '' });

/** One ship of a rescue: its design (a manifest sprite), tier, and place in the formation (game pixels from the middle; x forward). */
export interface RescueShip {
  design: string;
  tier: number;
  x: number;
  y: number;
  /** Hue shift of its hull, 0–100 (share of the colour wheel; 0 or missing = its own colours). */
  hue?: number;
  /** Power multiplier: × its health and its guns' and skills' damage (1 or missing = an ordinary ship of its tier). */
  power?: number;
  /** Its skills (used like an elite's); `player`: it also helps your fleet (Shield, Cloaking). */
  skills?: AllyShipSkill[];
}

/** A skill given to an ally ship (ShipArt → Allies → Skills). */
export interface AllyShipSkill {
  id: SkillId;
  /** Apply to player fleet: friendly effects (Shield's bubble, Cloaking) cover your fleet too. */
  player?: boolean;
}

export interface Rescue {
  /** Short id, also in its ships' design names ("keel" → "ship.rescue-keel-1"). */
  id: string;
  /** Available in game: false keeps it out of distress beacons (missing = available). */
  available?: boolean;
  commander: string;
  /** The commander's portrait: an image file in the art folder (32×32). */
  portrait: string;
  /** The ship or fleet's name ("The Lady of the Stars"). */
  name: string;
  /** Its category ("Merchant freighter"), from RescuesFile.categories. */
  category: string;
  /** Its own lines per kind; the shared default lines are used too unless this is false. */
  lines: Record<LineKind, string[]>;
  useDefaultLines: boolean;
  ships: RescueShip[];
  /** Ships placed by hand (ShipArt: "Use default fleet formation" unticked); missing = the default formation (layoutDefaultFormation in world.ts). */
  manualFormation?: boolean;
  /** What it does as an ally once rescued. */
  ally: AllySettings;
}

/** The whole rescues.json file. */
export interface RescuesFile {
  _readme?: string;
  /** Categories to choose from (extendable). */
  categories: string[];
  /** The shared default lines per kind (extendable). */
  defaultLines: Record<LineKind, string[]>;
  rescues: Rescue[];
}

/** The portrait a new rescue starts with (placeholder). */
export const DEFAULT_PORTRAIT = 'rescues/portrait-default.png';
/** The image a new rescue ship starts with (placeholder). */
export const DEFAULT_RESCUE_SHIP_IMAGE = 'ships/rescue-freighter.png';

export const emptyLines = (): Record<LineKind, string[]> => ({ sos: [], intro: [], help: [], critical: [], thanks: [] });

/** A rescue ship design's sprite name: "ship.rescue-<rescue>-<n>". */
export const rescueDesign = (rescueId: string, n: number) => `ship.rescue-${rescueId}-${n}`;
/** Is this sprite a rescue ship's design? */
export const isRescueDesign = (sprite: string) => sprite.startsWith('ship.rescue-');

/** A file with nothing in it yet. */
export const emptyRescues = (): RescuesFile => ({
  categories: ['Merchant freighter', 'Mercenary fleet', 'Diplomatic ship'],
  defaultLines: { sos: ['Mayday, mayday! We are under attack! Requesting assistance!'], intro: ['This is a distress call! Anyone out there?'], help: ['Help!'], critical: ["We can't hold much longer!"], thanks: ['Thank you, we owe you one!'] },
  rescues: [],
});

/** Fill in anything missing (older or hand-edited files). */
export function cleanRescues(json: Partial<RescuesFile> | null | undefined): RescuesFile {
  const base = emptyRescues();
  const lines = (l: Partial<Record<LineKind, unknown>> | undefined, fallback: Record<LineKind, string[]>) =>
    Object.fromEntries(LINE_KINDS.map((k) => [k, Array.isArray(l?.[k]) ? (l![k] as unknown[]).filter((x) => typeof x === 'string') : fallback[k]])) as Record<LineKind, string[]>;
  return {
    _readme: json?._readme,
    categories: Array.isArray(json?.categories) && json!.categories.length ? json!.categories : base.categories,
    defaultLines: lines(json?.defaultLines, base.defaultLines),
    rescues: (json?.rescues ?? [])
      .filter((r) => r && typeof r.id === 'string')
      .map((r) => ({
        id: r.id,
        ...(r.available === false ? { available: false } : {}),
        commander: r.commander ?? 'Commander',
        portrait: r.portrait ?? DEFAULT_PORTRAIT,
        name: r.name ?? 'Unnamed ship',
        category: r.category ?? base.categories[0],
        lines: lines(r.lines, emptyLines()),
        useDefaultLines: r.useDefaultLines !== false,
        ...(r.manualFormation ? { manualFormation: true } : {}),
        ships: (r.ships ?? [])
          .filter((s) => s && typeof s.design === 'string')
          .map((s) => ({
            design: s.design,
            tier: Math.max(1, Math.round(s.tier ?? 1)),
            x: s.x ?? 0,
            y: s.y ?? 0,
            // Optional settings: kept only when set (missing = default).
            ...(typeof s.hue === 'number' && s.hue ? { hue: s.hue } : {}),
            ...(typeof s.power === 'number' && s.power > 0 && s.power !== 1 ? { power: s.power } : {}),
            ...(Array.isArray(s.skills) && s.skills.length ? { skills: s.skills.filter((k) => k && typeof k.id === 'string').map((k) => ({ id: k.id, ...(k.player ? { player: true } : {}) })) } : {}),
          })),
        ally: { ...defaultAlly(), ...(r.ally ?? {}), ...waveLimits(r.ally), role: ALLY_ROLES.includes(r.ally?.role as AllyRole) ? (r.ally!.role as AllyRole) : 'fight' },
      })),
  };
}

/** Load public/assets/rescues.json (none = an empty one). */
export async function loadRescues(): Promise<RescuesFile> {
  try {
    const res = await fetch(ASSET_ROOT + 'rescues.json', { cache: 'no-store' });
    if (res.ok) return cleanRescues(await res.json());
  } catch {
    // No file yet.
  }
  return emptyRescues();
}

/** What an ally does, in words, for the Allies panel (its own text if it has one). */
export function allyDescription(a: AllySettings) {
  if (a.text.trim()) return a.text.trim();
  if (a.role === 'repair') return `Warps in and repairs every ship in your fleet by ${Math.round(a.repair * 100)}% of its health.`;
  if (a.role === 'supply') return 'Warps in and drops a piece of equipment for you.';
  return `Warps in beside you and fights for ${a.duration} seconds.`;
}

/** The lines a rescue's commander can say of a kind: its own, plus the defaults unless switched off. */
export function linesOf(file: RescuesFile, rescue: Rescue, kind: LineKind): string[] {
  const own = rescue.lines[kind] ?? [];
  return rescue.useDefaultLines ? [...own, ...(file.defaultLines[kind] ?? [])] : own;
}

/** Keep only sensible hand-set wave limits. */
function waveLimits(a: Partial<AllySettings> | undefined) {
  const ok = (w: unknown) => typeof w === 'number' && w >= 1;
  return { fromWave: ok(a?.fromWave) ? Math.round(a!.fromWave!) : undefined, toWave: ok(a?.toWave) ? Math.round(a!.toWave!) : undefined };
}

/**
 * A fight ally's power, in fleet value (a T1 ship = 1, like a wave's enemy fleet): each ship's tier
 * value × its Power ×^`powerExponent`, + `perSkill` of that per skill (CONFIG.rescue.power).
 */
export function allyPower(rescue: Rescue) {
  const P = CONFIG.rescue.power;
  return rescue.ships.reduce((sum, s) => sum + CONFIG.tiers.shipsPerMerge ** (s.tier - 1) * (s.power ?? 1) ** P.powerExponent * (1 + P.perSkill * (s.skills?.length ?? 0)), 0);
}

/** The highest wave looked at when working out wave ranges. */
const LAST_WAVE = 400;

/**
 * The waves a rescue's distress beacons fit: fight allies where their power is between `minShare`
 * and `maxShare` of the wave's enemy fleet value; repair and supply allies their hand-set waves.
 * `to` may be Infinity; null = no wave fits (it only comes as a fallback).
 */
export function beaconWaves(rescue: Rescue): { from: number; to: number } | null {
  const a = rescue.ally;
  if (a.role !== 'fight') {
    const from = a.fromWave ?? 1;
    const to = a.toWave ?? Infinity;
    return to >= from ? { from, to } : null;
  }
  const P = CONFIG.rescue.power;
  const power = allyPower(rescue);
  let from = 0;
  let to = 0;
  for (let w = 1; w <= LAST_WAVE; w++) {
    const v = waveFleetValue(w);
    if (power >= P.minShare * v && power <= P.maxShare * v) {
      if (!from) from = w;
      to = w;
    }
  }
  return from ? { from, to } : null;
}

/** How many waves `wave` is from a rescue's range (0 = fits); the fallback picks the nearest. */
export function wavesAway(rescue: Rescue, wave: number) {
  const r = beaconWaves(rescue);
  if (r) return wave < r.from ? r.from - wave : wave > r.to ? wave - r.to : 0;
  // Fits no wave: how far its power is from this wave's, in waves' worth (a rough measure).
  const P = CONFIG.rescue.power;
  const ratio = allyPower(rescue) / waveFleetValue(wave);
  const share = ratio < P.minShare ? P.minShare / ratio : ratio / P.maxShare;
  return 1000 + share;
}
