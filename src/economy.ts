/**
 * Every tunable number of the meta game in one place: lives, coins, prices
 * and when each booster unlocks. Change values here; nothing else needs to.
 */

export const BOOSTERS = ['rocket', 'bomb', 'light', 'hammer', 'arrow', 'cannon', 'shuffle'] as const;
export type BoosterKind = (typeof BOOSTERS)[number];

/** Chosen before a level and placed on the board at the start. */
export const PRE_LEVEL: readonly BoosterKind[] = ['rocket', 'bomb', 'light'];

/** Used during a level; none of them costs a move. */
export const IN_LEVEL: readonly BoosterKind[] = ['hammer', 'arrow', 'cannon', 'shuffle'];

export interface BoosterConfig {
  /** Coins for one pack. */
  price: number;
  /** Boosters in one pack. */
  pack: number;
  /** Available once this level is reached. */
  unlockLevel: number;
  /** How many a new player starts with. */
  starting: number;
}

export const ECONOMY = {
  maxLives: 5,
  lifeRefillMinutes: 30,
  startingCoins: 300,
  /** Coins for winning with 1, 2 and 3 stars. */
  winCoins: [30, 50, 80],
  extraMoves: 5,
  /** The first +moves offer in a level costs this (kept for older code paths). */
  extraMovesPrice: 100,
  /** Each further offer in the same level costs the next price (the last one repeats). */
  extraMovesPrices: [100, 150, 250],
  refillLivesPrice: 150,
  boosters: {
    hammer: { price: 120, pack: 3, unlockLevel: 2, starting: 2 },
    rocket: { price: 120, pack: 3, unlockLevel: 3, starting: 2 },
    arrow: { price: 150, pack: 3, unlockLevel: 4, starting: 2 },
    bomb: { price: 150, pack: 3, unlockLevel: 6, starting: 2 },
    cannon: { price: 150, pack: 3, unlockLevel: 7, starting: 2 },
    shuffle: { price: 100, pack: 3, unlockLevel: 9, starting: 1 },
    light: { price: 220, pack: 2, unlockLevel: 11, starting: 1 },
  } satisfies Record<BoosterKind, BoosterConfig>,
} as const;

/** Price of the +moves offer after [used] earlier continues in the same level. */
export const offerPrice = (used: number): number => {
  const p = ECONOMY.extraMovesPrices;
  return p[Math.min(Math.max(0, used), p.length - 1)];
};

export const coinsForStars = (stars: number): number =>
  stars <= 0 ? 0 : ECONOMY.winCoins[Math.min(stars, ECONOMY.winCoins.length) - 1];

// ---------------------------------------------------------------- the daily meta loop (Phase E)

/** What a reward can hold (daily calendar days, the area-complete reward). */
export interface Reward {
  coins?: number;
  boosters?: Partial<Record<BoosterKind, number>>;
  /** Minutes of unlimited lives (added to any time left, up to the cap). */
  unlimitedMinutes?: number;
}

/** Pre-level boosters a win streak hands out (same names as the pre-level boosters). */
export type StreakGift = 'rocket' | 'bomb' | 'light';

/** Every number of the daily loop; tuned by tests/economy.test.ts. */
export const META = {
  /** The daily calendar opens once the player has reached this level (after the first lessons). */
  dailyUnlockLevel: 4,
  /** A 7-day calendar; day 7 is the chest. Missed days don't reset it. */
  daily: [
    // Coins tuned by tests/economy.test.ts: ~40 a day, well under one +5 moves offer (100).
    { coins: 30 },
    { boosters: { hammer: 1 } },
    { unlimitedMinutes: 30 },
    { coins: 50 },
    { boosters: { rocket: 1, bomb: 1 } },
    { coins: 80 },
    { coins: 120, boosters: { light: 1, shuffle: 1 }, unlimitedMinutes: 60 },
  ] as Reward[],
  /** Win streak: unlocks with the first pre-level booster (the rocket). */
  streakUnlockLevel: 3,
  /** Free boosters at the next level start for streak step 0..3. */
  streakGifts: [[], ['rocket'], ['rocket', 'bomb'], ['rocket', 'bomb', 'light']] as StreakGift[][],
  streakMax: 3,
  /** Unlimited lives never stack beyond this many minutes ahead. */
  unlimitedCapMinutes: 24 * 60,
  /** Restoring a whole castle area. */
  areaReward: { coins: 150, boosters: { hammer: 1 } } as Reward,
} as const;
