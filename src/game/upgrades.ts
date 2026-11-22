// Skill upgrades: what a skill's rank-up cards can improve, how much one card
// adds, and how upgrades add up. Used by level-up cards, by skills, and by
// Mythic items that carry a card's bonus. Like world.ts, nothing is drawn here.

import { CONFIG, SKILLS, SKILL_TAGS, SKILL_TAG_INFO, type SkillId, type SkillStat, type SkillTag } from './config';
import { rarityBonus, rarityCount, rollSpread, roundBonus, type Rarity } from './rarity';

export type SkillMods = Record<SkillStat, number>;

/** Upgrades before any card: no change (count = extra missiles or mines, 0 = none). */
export const newMods = (): SkillMods => ({ power: 1, rate: 1, size: 1, count: 0, reach: 1 });

/**
 * Apply one upgrade: most stats add their bonus (0.15 = +15%); count adds
 * whole missiles or mines; reach multiplies (×1.2 for a range card).
 */
export function addMod(mods: SkillMods | Partial<SkillMods>, stat: SkillStat, amount: number) {
  const neutral = newMods()[stat];
  const now = mods[stat] ?? neutral;
  mods[stat] = stat === 'reach' ? now * (1 + amount) : now + amount;
}

/** The stats a skill's rank-up cards can improve (e.g. Missiles: damage, fire rate, more missiles). */
export const skillStats = (skill: SkillId) => Object.keys(SKILLS[skill].stats) as SkillStat[];

/** What a skill's stat is called on cards ("damage", "missile"...). */
export const statName = (skill: SkillId, stat: SkillStat) => (SKILLS[skill].stats as Partial<Record<SkillStat, string>>)[stat] ?? stat;

/**
 * How much a rank-up card of this rarity improves a stat: quantity cards add
 * whole missiles or mines; range cards are always ×1.2 (CONFIG.freeze.reachPerCard);
 * the rest are a rarity-sized bonus (0.15 = +15%), rolled within the spread
 * unless `roll` is false (the card index shows the middle value).
 */
export function rankAmount(stat: SkillStat, rarity: Rarity, roll = true) {
  if (stat === 'count') return rarityCount(rarity);
  if (stat === 'reach') return roundBonus(CONFIG.freeze.reachPerCard - 1);
  return roundBonus(rarityBonus(rarity) * (roll ? rollSpread() : 1));
}

/** What an upgrade does, in words: "+15% damage", "+2 missiles", "+20% range". */
export function upgradeText(skill: SkillId, stat: SkillStat, amount: number) {
  const name = statName(skill, stat);
  if (stat === 'count') return `+${amount} ${name}${amount === 1 ? '' : 's'}`;
  return `+${Math.round(amount * 100)}% ${name}`;
}

// ---------- Shared upgrade groups (card consolidation, the user's design, 2026-11-22) ----------
//
// Most upgrade cards no longer belong to one skill: weapons share theirs by tag (Explosive /
// Energy / Ballistic: damage, fire rate, size), every weapon shares the Multiplier (whole extra
// missiles, mines, bolts...), and defences share Recharge, Duration, Strength (strength, force,
// pull) and Area. So a new weapon keeps the upgrades you already had. What's unique to one skill
// (Force Wall's drawing time, Hijack's fleet value, Cannibalize's repair, Freeze's range, every
// passive skill's) stays with that skill. Each group has its own rank, up to CONFIG.cards.maxRank.
// Elites keep upgrades per skill (their OwnedSkill.mods), as before.

/** An upgrade group: which stat it improves in the skills that read it, and its card's words. */
export interface UpgradeGroup {
  key: string;
  stat: SkillStat;
  /** On its card: the title ("Energy weapons"), what it improves ("damage"), and its icon. */
  title: string;
  word: string;
  icon: string;
  /** Weapon groups: their tag (shown as a badge). */
  tag?: SkillTag;
}

const WEAPON_TAGS: SkillTag[] = ['explosive', 'energy', 'ballistic'];
const WEAPON_STATS: [SkillStat, string][] = [
  ['power', 'damage'],
  ['rate', 'fire rate'],
  ['size', 'size'],
];

/** Every shared group. */
export const UPGRADE_GROUPS: UpgradeGroup[] = [
  ...WEAPON_TAGS.flatMap((tag) =>
    WEAPON_STATS.map(([stat, word]) => ({ key: `${tag}:${stat}`, stat, title: `${SKILL_TAG_INFO[tag].name} weapons`, word, icon: `ui.card.group-${tag}`, tag })),
  ),
  { key: 'multiplier', stat: 'count', title: 'Multiplier', word: 'to every weapon count', icon: 'ui.card.group-multiplier' },
  { key: 'defence:rate', stat: 'rate', title: 'Defences', word: 'recharge', icon: 'ui.card.group-defence' },
  { key: 'defence:duration', stat: 'power', title: 'Defences', word: 'duration', icon: 'ui.card.group-defence' },
  { key: 'defence:strength', stat: 'power', title: 'Defences', word: 'strength', icon: 'ui.card.group-defence' },
  { key: 'defence:area', stat: 'size', title: 'Defences', word: 'area', icon: 'ui.card.group-defence' },
];
export const groupInfo = (key: string) => UPGRADE_GROUPS.find((g) => g.key === key);

/** Defensive skills' "power": which shared group it falls in (by what it's called), or none (unique). */
function defencePowerGroup(skill: SkillId): string | null {
  const name = statName(skill, 'power');
  if (name === 'duration') return 'defence:duration';
  if (name === 'strength' || name === 'force' || name === 'pull') return 'defence:strength';
  return null;
}

/**
 * The shared groups a skill's stat reads (a two-tag weapon reads both, added up: the user's choice);
 * empty = the stat is unique to the skill (its own rank-up cards).
 */
export function groupsOf(skill: SkillId, stat: SkillStat): string[] {
  const side = SKILLS[skill].side;
  if (side === 'left') {
    if (stat === 'count') return ['multiplier'];
    if (stat === 'power' || stat === 'rate' || stat === 'size') return SKILL_TAGS[skill].filter((t) => WEAPON_TAGS.includes(t)).map((t) => `${t}:${stat}`);
    return [];
  }
  if (side === 'right') {
    if (stat === 'rate') return ['defence:rate'];
    if (stat === 'size') return ['defence:area'];
    if (stat === 'power') {
      const g = defencePowerGroup(skill);
      return g ? [g] : [];
    }
  }
  return [];
}

/** A skill's stats that are its own (not shared): its unique rank-up cards. */
export const uniqueStats = (skill: SkillId) => skillStats(skill).filter((stat) => groupsOf(skill, stat).length === 0);

/** Shared upgrades and their sources: from cards (with ranks) and from Mythic equipment. */
export interface GroupMods {
  /** Bonus per group from cards (0.15 = +15%; the Multiplier in whole numbers). */
  cards: Record<string, number>;
  /** Cards taken per group (its rank). */
  ranks: Record<string, number>;
  /** Bonus per group from Mythic equipment. */
  items: Record<string, number>;
}
export const newGroupMods = (): GroupMods => ({ cards: {}, ranks: {}, items: {} });

/** A shared group's whole bonus (cards and equipment). */
export const groupBonus = (g: GroupMods, key: string) => (g.cards[key] ?? 0) + (g.items[key] ?? 0);

/** How a shared group's bonus reads: "+32% damage", "+2". */
export function groupText(key: string, amount: number) {
  const g = groupInfo(key);
  if (!g) return '';
  if (g.stat === 'count') return `+${amount} ${g.word}`;
  return `+${Math.round(amount * 100)}% ${g.word}`;
}

/** A shared group's short name in a skill's tooltip: "Energy", "Multiplier", "Defences". */
export function groupShortName(key: string) {
  const g = groupInfo(key);
  if (!g) return key;
  return g.tag ? SKILL_TAG_INFO[g.tag].name : g.title;
}
