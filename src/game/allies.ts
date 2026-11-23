// The ally pool (docs/RESCUES.md): rescues you've saved, kept in this browser across runs, for the
// Allies system to come (summoning them in a run). For now just remembered: each rescue's id and
// how many times you've saved it. Wiped by Settings → Clear saved progress.

import { loadSetting, saveSetting } from '../engine/settings';

const ALLY_POOL_SETTING = 'fleet-game.ally-pool';

/** Rescue id → times rescued. */
export function loadAllyPool(): Record<string, number> {
  try {
    const raw = loadSetting(ALLY_POOL_SETTING);
    const pool = raw ? JSON.parse(raw) : {};
    return pool && typeof pool === 'object' ? pool : {};
  } catch {
    return {};
  }
}

/** A rescue succeeded: add it to the pool (or count it once more). */
export function addAlly(id: string) {
  const pool = loadAllyPool();
  pool[id] = (pool[id] ?? 0) + 1;
  saveSetting(ALLY_POOL_SETTING, JSON.stringify(pool));
}

/** Forget the pool (Clear saved progress). */
export function clearAllyPool() {
  saveSetting(ALLY_POOL_SETTING, '{}');
  saveSetting('fleet-game.ally-slots', '[]');
}

const ALLY_SLOTS_SETTING = 'fleet-game.ally-slots';

/** Your equipped allies (rescue ids, null = empty), `count` slots. */
export function loadAllySlots(count: number): (string | null)[] {
  let saved: unknown = null;
  try {
    const raw = loadSetting(ALLY_SLOTS_SETTING);
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    // Unreadable: empty slots.
  }
  const list = Array.isArray(saved) ? saved : [];
  return Array.from({ length: count }, (_, i) => (typeof list[i] === 'string' ? list[i] : null));
}

export function saveAllySlots(slots: (string | null)[]) {
  saveSetting(ALLY_SLOTS_SETTING, JSON.stringify(slots));
}
