import { BOOSTERS, ECONOMY, type BoosterKind } from './economy';
import { getLevel } from './levels';
import { seenBefore } from './tutorial';
import { platform } from './platform';

export { BOOSTERS, type BoosterKind } from './economy';

/** Everything saved about the player, as one versioned JSON document. */
export interface SaveData {
  version: number;
  /** Highest unlocked level (1-based). */
  level: number;
  /** Best stars per level id. */
  levelStars: Record<number, number>;
  /** Stars already spent on the castle. */
  starsSpent: number;
  coins: number;
  /** Ids of finished castle tasks. */
  tasks: string[];
  boosters: Record<BoosterKind, number>;
  /** Boosters whose first-time explanation was shown. */
  seenTips: BoosterKind[];
  /** Obstacles (layout chars) whose first-time explanation was shown (v2; superseded by [tutorials]). */
  seenObstacles: string[];
  /** Tutorials already seen or skipped: 'level:N', 'obs:<char>', 'combo', 'booster:<kind>' (v3). */
  tutorials: string[];
  muted: boolean;
  /** Lives as of [refillStartMs]; refills are added on read (see lives.ts). */
  lives: number;
  /** When the current life countdown started (ms), or null when full. */
  refillStartMs: number | null;
  /** The latest time seen, so moving the clock back grants nothing. */
  lastSeenMs: number | null;
  /** The level being played; if the app reopens with this set, it was abandoned. */
  activeLevel: number | null;
}

export const SAVE_VERSION = 3;
const KEY = 'crown-cascade-save-v1';

export function defaults(): SaveData {
  return {
    version: SAVE_VERSION,
    level: 1,
    levelStars: {},
    starsSpent: 0,
    coins: ECONOMY.startingCoins,
    tasks: [],
    boosters: Object.fromEntries(BOOSTERS.map((b) => [b, ECONOMY.boosters[b].starting])) as Record<BoosterKind, number>,
    seenTips: [],
    seenObstacles: [],
    tutorials: [],
    muted: false,
    lives: ECONOMY.maxLives,
    refillStartMs: null,
    lastSeenMs: null,
    activeLevel: null,
  };
}

/** Stars the player can still spend on the castle. */
export const starsAvailable = (d: SaveData): number =>
  Object.values(d.levelStars).reduce((a, b) => a + b, 0) - d.starsSpent;

/**
 * Upgrades a document from version `v` to `v + 1`. Version 1 (the first
 * release) had no version field, one star per win spent directly, and only
 * in-level boosters.
 */
const MIGRATIONS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {
  1: (old) => {
    const level = typeof old.level === 'number' ? old.level : 1;
    const spendable = typeof old.stars === 'number' ? old.stars : 0;
    const levelStars: Record<number, number> = {};
    for (let id = 1; id < level; id++) levelStars[id] = 1;
    return { ...old, levelStars, starsSpent: Math.max(0, level - 1 - spendable) };
  },
  // v3 adds tutorials. A player already past a lesson never sees it again:
  // every level script and obstacle intro below their level counts as seen,
  // and so do the obstacle and booster explanations v2 already showed.
  2: (old) => {
    const level = Number.isInteger(old.level) && (old.level as number) >= 1 ? (old.level as number) : 1;
    const ids = new Set(seenBefore(level, (id) => getLevel(id).layout));
    if (Array.isArray(old.seenObstacles)) for (const ch of old.seenObstacles) if (typeof ch === 'string') ids.add(`obs:${ch}`);
    if (Array.isArray(old.seenTips)) for (const b of old.seenTips) if (typeof b === 'string') ids.add(`booster:${b}`);
    return { ...old, tutorials: [...ids] };
  },
};

/**
 * Reads a saved document. Never throws: missing or unreadable data gives a
 * fresh player, and each bad field falls back on its own.
 */
export function decode(raw: string | null): SaveData {
  const d = defaults();
  if (!raw) return d;
  let json: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return d;
    json = parsed as Record<string, unknown>;
  } catch {
    return d;
  }
  let version = typeof json.version === 'number' ? json.version : 1;
  if (version > SAVE_VERSION) return d;
  for (; version < SAVE_VERSION; version++) json = MIGRATIONS[version](json);

  const int = (v: unknown, fallback: number, min = 0) => (Number.isInteger(v) && (v as number) >= min ? (v as number) : fallback);
  const time = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);
  const boosters = { ...d.boosters };
  if (json.boosters && typeof json.boosters === 'object') {
    for (const [k, v] of Object.entries(json.boosters)) {
      if ((BOOSTERS as readonly string[]).includes(k)) boosters[k as BoosterKind] = int(v, boosters[k as BoosterKind]);
    }
  }
  const levelStars: Record<number, number> = {};
  if (json.levelStars && typeof json.levelStars === 'object') {
    for (const [k, v] of Object.entries(json.levelStars)) {
      const id = Number(k);
      if (Number.isInteger(id) && id > 0 && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 3) levelStars[id] = v as number;
    }
  }
  return {
    version: SAVE_VERSION,
    level: int(json.level, 1, 1),
    levelStars,
    starsSpent: int(json.starsSpent, 0),
    coins: int(json.coins, d.coins),
    tasks: Array.isArray(json.tasks) ? json.tasks.filter((t): t is string => typeof t === 'string') : [],
    boosters,
    seenTips: Array.isArray(json.seenTips)
      ? json.seenTips.filter((b): b is BoosterKind => (BOOSTERS as readonly unknown[]).includes(b))
      : [],
    seenObstacles: Array.isArray(json.seenObstacles) ? json.seenObstacles.filter((t): t is string => typeof t === 'string') : [],
    tutorials: Array.isArray(json.tutorials) ? [...new Set(json.tutorials.filter((t): t is string => typeof t === 'string'))] : [],
    muted: json.muted === true,
    lives: Math.min(int(json.lives, d.lives), ECONOMY.maxLives),
    refillStartMs: time(json.refillStartMs),
    lastSeenMs: time(json.lastSeenMs),
    activeLevel: Number.isInteger(json.activeLevel) ? (json.activeLevel as number) : null,
  };
}

export function load(): SaveData {
  try {
    return decode(platform.getItem(KEY));
  } catch {
    return defaults();
  }
}

export function store(data: SaveData): void {
  try {
    platform.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage can be unavailable (private mode); progress just won't persist.
  }
}
