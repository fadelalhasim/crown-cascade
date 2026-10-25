import { ECONOMY, META } from './economy';
import { MINUTE, trustedNow } from './time';
import type { SaveData } from './save';

/**
 * Lives are never counted by timers. The save keeps the count and when the
 * current countdown started; every read works out the refills since then,
 * so they are right after the page was closed or in the background.
 *
 * Time comes from the shared time service (src/time.ts): "now" is never
 * earlier than a time already seen, so moving the device clock back pauses
 * refills instead of granting lives, and setting it right again returns
 * exactly to the honest state.
 */

const PERIOD = () => ECONOMY.lifeRefillMinutes * 60_000;

/** Adds the lives refilled since the countdown started. */
export function refill(d: SaveData, now: number): void {
  const t = trustedNow(d, now);
  const max = ECONOMY.maxLives;
  if (d.lives >= max) {
    d.lives = max;
    d.refillStartMs = null;
    return;
  }
  let start = d.refillStartMs ?? t;
  if (start > t) start = t;
  const gained = Math.floor((t - start) / PERIOD());
  d.lives = Math.min(max, d.lives + gained);
  d.refillStartMs = d.lives >= max ? null : start + gained * PERIOD();
}

export function lives(d: SaveData, now: number): number {
  refill(d, now);
  // While unlimited lives last, the player always has a full set.
  return unlimitedLeft(d, now) > 0 ? ECONOMY.maxLives : d.lives;
}

/** Milliseconds of unlimited lives left (0 when none). */
export function unlimitedLeft(d: SaveData, now: number): number {
  const until = d.unlimitedLivesUntilMs;
  if (until === null) return 0;
  const left = until - trustedNow(d, now);
  if (left <= 0) {
    d.unlimitedLivesUntilMs = null;
    return 0;
  }
  return left;
}

/** Adds [minutes] of unlimited lives on top of any left, never beyond the cap from now. */
export function grantUnlimited(d: SaveData, now: number, minutes: number): void {
  const t = trustedNow(d, now);
  const from = Math.max(t, d.unlimitedLivesUntilMs ?? t);
  d.unlimitedLivesUntilMs = Math.min(from + minutes * MINUTE, t + META.unlimitedCapMinutes * MINUTE);
}

/** Milliseconds until the next life, or null when full. */
export function nextLifeIn(d: SaveData, now: number): number | null {
  refill(d, now);
  if (d.refillStartMs === null) return null;
  return Math.max(0, d.refillStartMs + PERIOD() - trustedNow(d, now));
}

export function loseLife(d: SaveData, now: number): void {
  refill(d, now);
  if (unlimitedLeft(d, now) > 0) return; // unlimited lives: nothing is spent
  if (d.lives <= 0) return;
  if (d.lives >= ECONOMY.maxLives) d.refillStartMs = trustedNow(d, now);
  d.lives--;
}

export function fillLives(d: SaveData): void {
  d.lives = ECONOMY.maxLives;
  d.refillStartMs = null;
}

/** "12:05" for a countdown. */
export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
