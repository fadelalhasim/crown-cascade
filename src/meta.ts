import { AREAS, areaDone } from './castle';
import { ECONOMY, META, type Reward, type StreakGift } from './economy';
import { grantUnlimited } from './lives';
import type { SaveData } from './save';
import { dayNumber, trustedNow } from './time';

/**
 * The daily meta loop as pure rules on the save (no DOM): the daily reward
 * calendar, the win streak, castle area rewards and play-day stats. Every
 * change happens in one call, so the caller saves once, before any animation:
 * closing the app mid-animation can neither lose nor repeat a reward.
 */

// ---------------------------------------------------------------- rewards

/** Adds a reward to the save (coins, boosters, unlimited lives). */
export function applyReward(d: SaveData, r: Reward, now: number): void {
  if (r.coins) d.coins += r.coins;
  for (const [k, n] of Object.entries(r.boosters ?? {})) d.boosters[k as keyof SaveData['boosters']] += n ?? 0;
  if (r.unlimitedMinutes) grantUnlimited(d, now, r.unlimitedMinutes);
}

// ---------------------------------------------------------------- daily calendar

export const dailyUnlocked = (d: SaveData): boolean => d.level >= META.dailyUnlockLevel;

/** Is today's reward waiting? (one per local calendar day; the clock moving back grants nothing) */
export function dailyReady(d: SaveData, now: number): boolean {
  if (!dailyUnlocked(d)) return false;
  const last = d.daily.lastClaimMs;
  if (last === null) return true;
  return dayNumber(trustedNow(d, now)) > dayNumber(last);
}

/**
 * Claims today's reward: applies it, moves the calendar one step (missed days
 * never reset it; after day 7 a new week starts) and records the claim.
 * Returns the day claimed (0-6) and its reward, or null if nothing is waiting.
 */
export function claimDaily(d: SaveData, now: number): { day: number; reward: Reward } | null {
  if (!dailyReady(d, now)) return null;
  const t = trustedNow(d, now);
  const day = d.daily.next;
  const reward = META.daily[day];
  applyReward(d, reward, t);
  d.daily.next = (day + 1) % META.daily.length;
  if (d.daily.next === 0) d.daily.weeks++;
  d.daily.lastClaimMs = t;
  return { day, reward };
}

// ---------------------------------------------------------------- win streak

export const streakUnlocked = (d: SaveData): boolean => d.level >= META.streakUnlockLevel;

/** The free boosters the current streak gives at the next level start. */
export function streakGifts(d: SaveData): StreakGift[] {
  if (!streakUnlocked(d)) return [];
  return [...META.streakGifts[Math.min(d.streak, META.streakMax)]];
}

/** A win: one more step (up to the top). */
export function streakWin(d: SaveData): void {
  if (streakUnlocked(d)) d.streak = Math.min(META.streakMax, d.streak + 1);
}

/** A loss or a quit: the streak starts again. */
export function streakLose(d: SaveData): void {
  d.streak = 0;
}

// ---------------------------------------------------------------- castle areas

/** Gives the reward of every fully restored area not rewarded yet; returns their ids. */
export function rewardAreas(d: SaveData, now: number): string[] {
  const done = new Set(d.tasks);
  const out: string[] = [];
  for (const a of AREAS) {
    if (!areaDone(a, done) || d.castleRewarded.includes(a.id)) continue;
    applyReward(d, META.areaReward, now);
    d.castleRewarded.push(a.id);
    out.push(a.id);
  }
  return out;
}

/** The cheapest task still open in the current area, or null. */
export function nextTask(d: SaveData): { id: string; cost: number } | null {
  const done = new Set(d.tasks);
  const area = AREAS.find((a) => !areaDone(a, done));
  if (!area) return null;
  const open = area.tasks.filter((t) => !done.has(t.id));
  return open.length ? open.reduce((a, b) => (b.cost < a.cost ? b : a)) : null;
}

// ---------------------------------------------------------------- stats

/** Counts days played (once per local day). */
export function touchPlayDay(d: SaveData, now: number): void {
  const t = trustedNow(d, now);
  if (d.stats.firstPlayMs === null) d.stats.firstPlayMs = t;
  const day = dayNumber(t);
  if (d.stats.lastPlayDay !== day) {
    d.stats.lastPlayDay = day;
    d.stats.daysPlayed++;
  }
}

/** Coins needed to refill all lives, and how many the player is missing. */
export function refillCost(d: SaveData): { price: number; missing: number } {
  const price = ECONOMY.refillLivesPrice;
  return { price, missing: Math.max(0, price - d.coins) };
}
