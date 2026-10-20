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
