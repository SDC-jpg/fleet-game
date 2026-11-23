// Experience, levels and level-up cards. Kills give XP; each level-up pauses
// the game and offers a few cards (new skills or fleet bonuses).
// Like world.ts, nothing is drawn here.

import { CONFIG, SKILLS, SKILL_TAGS, SKILL_TAG_INFO, enabledSkills, type SkillId } from './config';

/** A skill's tags as shown on its cards. */
export const tagsOf = (skill: SkillId) => (SKILL_TAGS[skill] ?? []).map((t) => SKILL_TAG_INFO[t]);
import { xpToNextLevel } from './curves';
import { addSound, type Card, type GameState, type OwnedSkill } from './world';
import { updateBonuses } from './equipment';
import { RARITY_ORDER, rarityInfo, rollRarity } from './rarity';
import { UPGRADE_GROUPS, addMod, groupInfo, groupText, groupsOf, newGroupMods, newMods, rankAmount, skillStats, uniqueStats, upgradeText } from './upgrades';

/** Add XP. Every level reached waits for a card pick (cards appear shortly after; the game pauses while they're shown). */
export function gainXp(state: GameState, amount: number) {
  state.xp += amount;
  while (state.xp >= xpToNextLevel(state.level)) {
    state.xp -= xpToNextLevel(state.level);
    state.level++;
    state.pendingLevels++;
    addSound(state, 'sfx.levelup', { x: 0, y: 0 }, 1, 1, true);
  }
}

/** Is there room for another skill on this side (weapon, defence or passive)? */
function hasRoom(state: GameState, side: string) {
  const C = CONFIG.cards;
  const max = side === 'left' ? C.maxWeapons : side === 'right' ? C.maxDefences : C.maxPassives;
  return state.skills.filter((k) => SKILLS[k.id].side === side).length < max;
}

/**
 * The skill of yours a new-skill card would replace (its side is full), or null if
 * there's room. Weapons replace the selected weapon; defences the oldest one.
 * Passives are never replaced (a full passive side gets no new passive cards).
 */
export function replacedBy(state: GameState, card: Card): OwnedSkill | null {
  if (card.kind !== 'skill' || state.skills.some((k) => k.id === card.skill)) return null;
  const side = SKILLS[card.skill].side;
  if (side === 'passive' || hasRoom(state, side)) return null;
  const mine = state.skills.filter((k) => SKILLS[k.id].side === side);
  return (side === 'left' ? mine[state.activeWeapon] : undefined) ?? mine[0] ?? null;
}

/** A skill as you get it: new, at rank 1 (since 2026-11-22 a replaced skill is destroyed, not set aside). */
function takeSkill(_state: GameState, id: SkillId): OwnedSkill {
  return { id, rank: 1, timer: 0, mods: newMods() };
}

/** A skill you set aside (replaced earlier), or undefined. */
export function setAsideSkill(state: GameState, id: SkillId) {
  return state.setAside?.find((k) => k.id === id);
}

/** Skills you don't have yet that a card can offer: with room on their side, or (weapons and defences) replacing one of yours. */
function newSkillOptions(state: GameState): SkillId[] {
  const owned = state.skills.map((s) => s.id);
  return enabledSkills().filter((id) => !owned.includes(id) && (SKILLS[id].side !== 'passive' || hasRoom(state, 'passive')));
}

/**
 * A card's identity (for Banish, and to keep the cards on one screen different): a skill, one
 * shared upgrade group, one unique upgrade (skill and stat, any rarity), or a fleet bonus.
 */
export function cardKey(card: Card): string {
  if (card.kind === 'skill') return `skill:${card.skill}`;
  if (card.kind === 'rank') return `rank:${card.skill}:${card.stat}`;
  if (card.kind === 'group') return `group:${card.group}`;
  return card.kind;
}

/** The shared upgrade groups your skills read (upgrades.ts), in UPGRADE_GROUPS order. */
export function activeGroups(state: GameState): string[] {
  const used = new Set(state.skills.flatMap((sk) => skillStats(sk.id).flatMap((stat) => groupsOf(sk.id, stat))));
  return UPGRADE_GROUPS.map((g) => g.key).filter((k) => used.has(k));
}

/** A shared upgrade card: a rarity-sized bonus for the group's stat (whole numbers for the Multiplier). */
export function groupCard(group: string, rarity = rollRarity()): Card {
  return { kind: 'group', group, rarity, amount: rankAmount(groupInfo(group)!.stat, rarity) };
}

/** A rank-up card for one of your skills: one of its stats, with a rarity-based bonus. */
export function rankCard(skill: SkillId, rarity = rollRarity(), stats = skillStats(skill)): Card {
  const stat = stats[Math.floor(Math.random() * stats.length)];
  return { kind: 'rank', skill, stat, rarity, amount: rankAmount(stat, rarity) };
}

/**
 * Pick the cards to offer: different from each other. New skills and rank-ups
 * for skills you have are more likely than fleet bonuses.
 */
export function drawCards(state: GameState, count = CONFIG.cards.choices, keep: Card[] = []): Card[] {
  const C = CONFIG.cards;
  // Upgrades: each shared group your skills read (below its top rank), and each skill's own unique stats.
  const upgrades: Card[] = [
    ...activeGroups(state)
      .filter((g) => (state.groupMods.ranks[g] ?? 0) < C.maxRank)
      .map((g) => groupCard(g)),
    ...state.skills.filter((sk) => sk.rank < C.maxRank).flatMap((sk) => uniqueStats(sk.id).map((stat) => rankCard(sk.id, undefined, [stat]))),
  ].filter((c) => !state.banished.includes(cardKey(c)));
  // Together they weigh what one rank-up per upgradable skill used to, so upgrades don't crowd out new skills.
  const upgradable = state.skills.filter((sk) => skillStats(sk.id).length > 0).length;
  const each = upgrades.length ? (C.rankUpWeight * upgradable) / upgrades.length : 0;
  const pool: { card: Card; weight: number }[] = [
    ...newSkillOptions(state).map((skill) => {
      const card: Card = { kind: 'skill', skill };
      return { card, weight: replacedBy(state, card) ? C.replaceSkillWeight : C.newSkillWeight };
    }),
    ...upgrades.map((card) => ({ card, weight: each })),
    { card: { kind: 'damage' } as Card, weight: 1 },
    { card: { kind: 'fireRate' } as Card, weight: 1 },
    { card: { kind: 'repair' } as Card, weight: 1 },
  ].filter((p) => !state.banished.includes(cardKey(p.card)) && !keep.some((k) => cardKey(k) === cardKey(p.card)));
  const picked: Card[] = [];
  while (picked.length < count && pool.length) {
    const total = pool.reduce((sum, p) => sum + p.weight, 0);
    let roll = Math.random() * total;
    const i = pool.findIndex((p) => (roll -= p.weight) < 0);
    picked.push(pool.splice(i < 0 ? pool.length - 1 : i, 1)[0].card);
  }
  return picked;
}

/**
 * A card's effect: a new skill (a new weapon gets selected), a rank-up, or a
 * fleet bonus. `force` (dev card index): an upgrade for a skill you don't have
 * gives you the skill first, and having a skill already doesn't stop it.
 */
export function applyCard(state: GameState, card: Card, force = false, at?: number) {
  const C = CONFIG.cards;
  const has = (id: SkillId) => state.skills.some((k) => k.id === id);
  const addSkill = (id: SkillId) => {
    state.skills.push(takeSkill(state, id));
    if (SKILLS[id].side === 'left') state.activeWeapon = state.skills.filter((k) => SKILLS[k.id].side === 'left').length - 1;
  };
  if (card.kind === 'skill') {
    // (takeCard has already destroyed the skill it replaces, if its side was full.)
    if (!has(card.skill)) addSkill(card.skill);
  } else if (card.kind === 'rank') {
    if (force && !has(card.skill)) addSkill(card.skill);
    const sk = state.skills.find((k) => k.id === card.skill);
    if (sk) {
      sk.rank++;
      addMod(sk.mods, card.stat, card.amount);
    }
  } else if (card.kind === 'group') {
    const g = (state.groupMods ??= newGroupMods());
    g.cards[card.group] = (g.cards[card.group] ?? 0) + card.amount;
    g.ranks[card.group] = (g.ranks[card.group] ?? 0) + 1;
  } else if (card.kind === 'damage') state.cardBonus.damage += C.damageBonus;
  else if (card.kind === 'fireRate') state.cardBonus.fireRate += C.fireRateBonus;
  else for (const s of state.playerFleet.members) s.hp = s.stats.maxHp;
  // Held (Repairs works at once and isn't kept): at `at` if given, else at the end.
  if (card.kind !== 'repair') {
    const held = (state.cardsTaken ??= []);
    held.splice(at === undefined ? held.length : Math.min(at, held.length), 0, { ...card });
  }
  updateBonuses(state);
  addSound(state, 'sfx.card', { x: 0, y: 0 }, 1, 1, true);
}

/**
 * Held cards (the level-up screen, the user's design 2026-11-22): skills sit in their own reserved
 * places (CONFIG.cards.maxWeapons / maxDefences / maxPassives); enhancements (upgrades and fleet
 * bonuses) have CONFIG.cards.capacity places of their own. Repairs works at once and isn't held.
 */
export const isEnhancement = (card: Card) => card.kind !== 'skill' && card.kind !== 'repair';
/** Most enhancement cards you can hold (CONFIG.cards.capacity); the test keys may go past it. */
export const heldCapacity = () => CONFIG.cards.capacity;
const enhancementsHeld = (state: GameState) => state.cardsTaken.filter(isEnhancement).length;

/** Take a held card's effect away (it's being destroyed). */
function unapplyCard(state: GameState, card: Card) {
  const C = CONFIG.cards;
  if (card.kind === 'skill') {
    const i = state.skills.findIndex((k) => k.id === card.skill);
    if (i >= 0) state.skills.splice(i, 1);
    const weapons = state.skills.filter((k) => SKILLS[k.id].side === 'left').length;
    state.activeWeapon = Math.max(0, Math.min(state.activeWeapon, weapons - 1));
  } else if (card.kind === 'rank') {
    const sk = state.skills.find((k) => k.id === card.skill);
    if (sk) {
      sk.rank = Math.max(1, sk.rank - 1);
      if (card.stat === 'reach') sk.mods.reach /= 1 + card.amount;
      else sk.mods[card.stat] -= card.amount;
    }
  } else if (card.kind === 'group') {
    const g = state.groupMods;
    g.cards[card.group] = (g.cards[card.group] ?? 0) - card.amount;
    g.ranks[card.group] = Math.max(0, (g.ranks[card.group] ?? 0) - 1);
  } else if (card.kind === 'damage') state.cardBonus.damage -= C.damageBonus;
  else if (card.kind === 'fireRate') state.cardBonus.fireRate -= C.fireRateBonus;
}

/** The held cards a card would push out: the skill it replaces on a full side (with its own upgrades). */
function displacedBy(state: GameState, card: Card): number[] {
  const old = replacedBy(state, card);
  if (!old) return [];
  return state.cardsTaken.flatMap((c, i) => ((c.kind === 'skill' && c.skill === old.id) || (c.kind === 'rank' && c.skill === old.id) ? [i] : []));
}

/**
 * Can offered card `index` be taken now? Skills always can (they have their own places; a full
 * weapon or defence place swaps). Enhancements need a free enhancement place, or `slot` (a held
 * enhancement's index in state.cardsTaken) to swap with.
 */
export function canTake(state: GameState, index: number, slot?: number) {
  const card = state.cards?.[index];
  if (!card) return false;
  if (!isEnhancement(card)) return true;
  const target = slot !== undefined ? state.cardsTaken[slot] : undefined;
  return enhancementsHeld(state) - (target && isEnhancement(target) ? 1 : 0) < heldCapacity();
}

/**
 * Move held card `index` to the discard pile (state.discardPile). It isn't destroyed yet: it can
 * be taken back until a card is taken or skipped (then the whole pile is destroyed).
 */
export function stageDiscard(state: GameState, index: number) {
  const card = state.cardsTaken[index];
  if (!card) return;
  state.cardsTaken.splice(index, 1);
  (state.discardPile ??= []).push(card);
}

/** Can card `pileIndex` of the discard pile go back to your cards (is its place free)? */
export function canRestore(state: GameState, pileIndex: number) {
  const card = state.discardPile?.[pileIndex];
  if (!card) return false;
  if (isEnhancement(card)) return enhancementsHeld(state) < heldCapacity();
  if (card.kind !== 'skill') return false;
  const side = SKILLS[card.skill].side;
  const C = CONFIG.cards;
  const max = side === 'left' ? C.maxWeapons : side === 'right' ? C.maxDefences : C.maxPassives;
  return state.cardsTaken.filter((c) => c.kind === 'skill' && SKILLS[c.skill].side === side).length < max;
}

/** Take card `pileIndex` back from the discard pile (if its place is free). */
export function restoreDiscard(state: GameState, pileIndex: number) {
  if (!canRestore(state, pileIndex)) return false;
  const [card] = state.discardPile.splice(pileIndex, 1);
  state.cardsTaken.push(card);
  return true;
}

/** The level-up choice is done: destroy everything in the discard pile (their effects go). */
function destroyPile(state: GameState) {
  const pile = state.discardPile ?? [];
  state.discardPile = [];
  for (const card of pile) {
    unapplyCard(state, card);
    // A skill's own (unique) upgrade cards go with it.
    if (card.kind === 'skill')
      for (let j = state.cardsTaken.length - 1; j >= 0; j--) {
        const c = state.cardsTaken[j];
        if (c.kind === 'rank' && c.skill === card.skill) state.cardsTaken.splice(j, 1);
      }
  }
  if (pile.length) updateBonuses(state);
}

/**
 * Take offered card `index` (one per level-up). An enhancement goes into a free place, or swaps
 * with held enhancement `slot` (its index in state.cardsTaken; that card goes to the discard
 * pile). A new weapon or defence on a full side sends the one it replaces to the pile. Then the
 * pile is destroyed and the next level-up's cards come. False if there's no room.
 */
export function takeCard(state: GameState, index: number, slot?: number): boolean {
  const card = state.cards?.[index];
  if (!card || !canTake(state, index, slot)) return false;
  const target = slot !== undefined && isEnhancement(card) ? state.cardsTaken[slot] : undefined;
  const swap = target && isEnhancement(target) ? target : undefined;
  const at = swap ? state.cardsTaken.indexOf(swap) : undefined;
  if (swap) stageDiscard(state, state.cardsTaken.indexOf(swap));
  for (const c of displacedBy(state, card).map((i) => state.cardsTaken[i])) stageDiscard(state, state.cardsTaken.indexOf(c));
  // A skill replaced that had no card (older runs, test keys): destroy it all the same.
  const old = replacedBy(state, card);
  if (old) unapplyCard(state, { kind: 'skill', skill: old.id });
  applyCard(state, card, false, at);
  nextCards(state);
  return true;
}

/** Skip: take nothing this level-up (the discard pile is destroyed all the same). */
export function skipCards(state: GameState) {
  if (!state.cards) return;
  nextCards(state);
}

/** This level-up is done: the discard pile is destroyed, and the next level-up's cards come, if any. */
function nextCards(state: GameState) {
  destroyPile(state);
  state.confirmCard = null;
  state.pendingLevels--;
  state.cards = state.pendingLevels > 0 ? drawCards(state) : null;
}

/** Level-up screen: deal new cards instead of these (once per run, CONFIG.cards.rerollsPerRun). */
export function rerollCards(state: GameState) {
  if (!state.cards || state.rerolls <= 0) return;
  state.rerolls--;
  state.confirmCard = null;
  state.cards = drawCards(state);
}

/** Level-up screen: take card `index` away for the rest of the run; a new card takes its place (CONFIG.cards.banishesPerRun). */
export function banishCard(state: GameState, index: number) {
  const card = state.cards?.[index];
  if (!card || state.banishes <= 0) return;
  state.banishes--;
  state.confirmCard = null;
  state.banished.push(cardKey(card));
  const others = state.cards!.filter((_, i) => i !== index);
  const [next] = drawCards(state, 1, others);
  state.cards = next ? state.cards!.map((c, i) => (i === index ? next : c)) : others;
}

/** Take one of the offered cards anywhere free (see takeCard). */
export function pickCard(state: GameState, index: number) {
  return takeCard(state, index);
}


/** Test helper: get every skill you don't have yet (ignores the weapon/defence limits). */
export function testGiveAllSkills(state: GameState) {
  for (const id of enabledSkills())
    if (!state.skills.some((sk) => sk.id === id)) {
      state.skills.push({ id, rank: 1, timer: 0, mods: newMods() });
      // Held as a card too (past the capacity: test key), so it can be discarded.
      (state.cardsTaken ??= []).push({ kind: 'skill', skill: id });
    }
}

/** What a card shows. `rarity` is set for rank-up cards (its name and colour). */
export interface CardInfo {
  /** The skill's tags (SKILL_TAGS), shown as small badges; none for fleet bonuses. */
  tags?: { name: string; color: string }[];
  title: string;
  text: string;
  icon: string;
  label: string;
  rarity: { name: string; color: string; holo?: boolean } | null;
}

/** What a card shows: title, text, an icon from the manifest, a small label, and its rarity if it has one. */
export function describeCard(card: Card, state: GameState): CardInfo {
  const C = CONFIG.cards;
  if (card.kind === 'skill') {
    const s = SKILLS[card.skill];
    const old = replacedBy(state, card);
    const label = old
      ? `${s.side === 'left' ? 'New weapon' : 'New defence'} · replaces ${SKILLS[old.id].name}`
      : s.side === 'left' ? 'New weapon · left click' : s.side === 'right' ? 'New defence · right click' : 'Passive skill · always on';
    const back = setAsideSkill(state, card.skill);
    return { title: back ? `${s.name} (back at rank ${back.rank})` : s.name, text: s.text, icon: s.icon, label, rarity: null, tags: tagsOf(card.skill) };
  }
  if (card.kind === 'rank') {
    const s = SKILLS[card.skill];
    const rank = (state.skills.find((k) => k.id === card.skill)?.rank ?? 0) + 1;
    return {
      title: `${s.name} rank ${rank}`,
      text: upgradeText(card.skill, card.stat, card.amount),
      icon: s.icon,
      label: `Upgrade · rank ${rank} of ${C.maxRank}`,
      rarity: rarityInfo(card.rarity),
      tags: tagsOf(card.skill),
    };
  }
  if (card.kind === 'group') {
    const g = groupInfo(card.group)!;
    const rank = (state.groupMods?.ranks[card.group] ?? 0) + 1;
    const text =
      g.stat === 'count'
        ? `+${card.amount} to every weapon's count: missiles, mines, bolts, pods, balls, splits, bounces.`
        : g.tag
          ? `${groupText(card.group, card.amount)} for every ${SKILL_TAG_INFO[g.tag].name.toLowerCase()} weapon.`
          : `${groupText(card.group, card.amount)} for every defence that has it.`;
    return { title: g.title, text, icon: g.icon, label: `Upgrade · rank ${rank} of ${C.maxRank}`, rarity: rarityInfo(card.rarity), tags: g.tag ? [SKILL_TAG_INFO[g.tag]] : undefined };
  }
  if (card.kind === 'damage')
    return { title: 'Firepower', text: `Your whole fleet does +${Math.round(C.damageBonus * 100)}% damage.`, icon: 'ui.card.damage', label: 'Fleet bonus', rarity: null };
  if (card.kind === 'fireRate')
    return { title: 'Rapid fire', text: `Your whole fleet fires ${Math.round(C.fireRateBonus * 100)}% faster.`, icon: 'ui.card.fire-rate', label: 'Fleet bonus', rarity: null };
  return { title: 'Repairs', text: 'Every ship in your fleet is repaired to full health.', icon: 'ui.card.repair', label: 'Fleet bonus', rarity: null };
}

/** A card as you hold it (above the level-up cards, and the Cards tab): what it gives, without "rank N of 10" or "replaces". */
export function describeHeld(card: Card, state: GameState): CardInfo {
  if (card.kind === 'skill') {
    const s = SKILLS[card.skill];
    return { title: s.name, text: s.text, icon: s.icon, label: s.side === 'left' ? 'Weapon' : s.side === 'right' ? 'Defence' : 'Passive skill', rarity: null, tags: tagsOf(card.skill) };
  }
  const info = describeCard(card, state);
  if (card.kind === 'rank') return { ...info, title: SKILLS[card.skill].name, label: 'Upgrade' };
  if (card.kind === 'group') return { ...info, label: 'Upgrade' };
  return info;
}

/** A group in the card index: one kind of card, with every rarity it can come in (a single card if it has no rarity). */
export interface CardGroup {
  title: string;
  /** Each card as shown, with the card itself (the dev card index can give it to you). */
  cards: (CardInfo & { card: Card })[];
}

/** One skill (or fleet bonus) in the card index: its own card, then a stack per upgrade. */
export interface CardFamily {
  title: string;
  groups: CardGroup[];
}

/**
 * Every card the game can offer, for the card index: by type (weapons, defensive skills,
 * passive skills, fleet bonuses), each skill with its upgrade stacks (all rarities) beside it.
 */
export function cardIndex(): { section: string; families: CardFamily[] }[] {
  const C = CONFIG.cards;
  // A blank game is enough to describe cards (rank numbers show as rank 2).
  const blank = { skills: [] } as unknown as GameState;
  const card = (c: Card) => ({ ...describeCard(c, blank), card: c });
  const family = (skill: SkillId): CardFamily => ({
    title: SKILLS[skill].name,
    groups: [
      { title: 'New skill', cards: [card({ kind: 'skill', skill })] },
      ...uniqueStats(skill).map((stat) => ({
        title: `Upgrade: ${upgradeText(skill, stat, rankAmount(stat, 'common', false)).replace(/^\+[\d%]+ /, '')}`,
        cards: RARITY_ORDER.map((rarity) => {
          const info = card({ kind: 'rank', skill, stat, rarity, amount: rankAmount(stat, rarity, false) });
          return { ...info, title: SKILLS[skill].name, label: `Upgrade · up to rank ${C.maxRank}` };
        }),
      })),
    ],
  });
  const bySide = (side: string) => enabledSkills().filter((k) => SKILLS[k].side === side).map(family);
  // Shared upgrades (only groups some switched-on skill reads), one family per title, a stack per stat.
  const used = new Set(enabledSkills().flatMap((k) => skillStats(k).flatMap((stat) => groupsOf(k, stat))));
  const shared = (filter: (g: (typeof UPGRADE_GROUPS)[number]) => boolean): CardFamily[] => {
    const families = new Map<string, CardFamily>();
    for (const g of UPGRADE_GROUPS.filter((g) => used.has(g.key) && filter(g))) {
      const f = families.get(g.title) ?? { title: g.title, groups: [] };
      families.set(g.title, f);
      f.groups.push({
        title: `Upgrade: ${g.word}`,
        cards: RARITY_ORDER.map((rarity) => {
          const info = card({ kind: 'group', group: g.key, rarity, amount: rankAmount(g.stat, rarity, false) });
          return { ...info, label: `Upgrade · up to rank ${C.maxRank}` };
        }),
      });
    }
    return [...families.values()];
  };
  return [
    { section: 'Weapons', families: bySide('left') },
    { section: 'Weapon upgrades (shared by tag; Multiplier: every weapon)', families: shared((g) => !!g.tag || g.key === 'multiplier') },
    { section: 'Defensive skills', families: bySide('right') },
    { section: 'Defence upgrades (shared)', families: shared((g) => g.key.startsWith('defence:')) },
    { section: 'Passive skills', families: bySide('passive') },
    {
      section: 'Fleet bonuses',
      families: (['damage', 'fireRate', 'repair'] as const).map((kind) => {
        const info = card({ kind });
        return { title: info.title, groups: [{ title: 'Fleet bonus', cards: [info] }] };
      }),
    },
  ];
}

/**
 * Your cards this run, for the pause screen's Cards tab: each skill you have (its card with its
 * rank, then the upgrades taken for it), skills set aside, and the fleet bonuses taken. Same
 * shape as the card index.
 */
export function ownedCards(state: GameState): { section: string; families: CardFamily[] }[] {
  const taken = state.cardsTaken ?? [];
  const skillCard = (sk: OwnedSkill, aside = false): CardInfo & { card: Card } => {
    const s = SKILLS[sk.id];
    const side = s.side === 'left' ? 'Weapon' : s.side === 'right' ? 'Defence' : 'Passive skill';
    return { title: s.name, text: s.text, icon: s.icon, label: `${aside ? 'Set aside' : side} · rank ${sk.rank}`, rarity: null, tags: tagsOf(sk.id), card: { kind: 'skill', skill: sk.id } };
  };
  const family = (sk: OwnedSkill, aside = false): CardFamily => {
    const upgrades = taken.filter((c) => c.kind === 'rank' && c.skill === sk.id).map((c) => ({ ...describeCard(c, state), card: c }));
    return {
      title: SKILLS[sk.id].name,
      groups: [
        { title: aside ? 'Set aside (comes back as it was if picked again)' : 'Skill', cards: [skillCard(sk, aside)] },
        ...(upgrades.length ? [{ title: `Upgrades taken (${upgrades.length})`, cards: upgrades }] : []),
      ],
    };
  };
  const bySide = (side: string) => state.skills.filter((sk) => SKILLS[sk.id].side === side).map((sk) => family(sk));
  const fleet = (['damage', 'fireRate', 'repair'] as const)
    .map((kind) => ({ kind, n: taken.filter((c) => c.kind === kind).length }))
    .filter((f) => f.n > 0)
    .map(({ kind, n }): CardFamily => {
      const info = { ...describeCard({ kind }, state), card: { kind } as Card };
      return { title: info.title, groups: [{ title: `Taken ×${n}`, cards: [info] }] };
    });
  // Shared upgrades taken, by group title (each stat its own row of cards).
  const shared = new Map<string, CardFamily>();
  for (const g of UPGRADE_GROUPS) {
    const cards = taken.filter((c) => c.kind === 'group' && c.group === g.key).map((c) => ({ ...describeCard(c, state), card: c }));
    if (!cards.length) continue;
    const f = shared.get(g.title) ?? { title: g.title, groups: [] };
    shared.set(g.title, f);
    f.groups.push({ title: `${g.word} · rank ${state.groupMods.ranks[g.key] ?? cards.length} (${groupText(g.key, state.groupMods.cards[g.key] ?? 0)} in all)`, cards });
  }
  return [
    { section: 'Weapons', families: bySide('left') },
    { section: 'Defensive skills', families: bySide('right') },
    { section: 'Passive skills', families: bySide('passive') },
    { section: 'Shared upgrades (they stay when you change weapon or defence)', families: [...shared.values()] },
    { section: 'Set aside', families: (state.setAside ?? []).map((sk) => family(sk, true)) },
    { section: 'Fleet bonuses', families: fleet },
  ].filter((s) => s.families.length > 0);
}
