import { ECONOMY } from './economy';
import type { SaveData } from './save';

/**
 * Lives are never counted by timers. The save keeps the count and when the
 * current countdown started; every read works out the refills since then,
 * so they are right after the page was closed or in the background.
 *
 * "Now" is never earlier than a time already seen: moving the device clock
 * back pauses refills instead of granting lives, and setting it right again
 * returns exactly to the honest state. A saved time more than two days ahead
 * (corrupted) is ignored so refills can't freeze forever.
 */

const PERIOD = () => ECONOMY.lifeRefillMinutes * 60_000;
const MAX_REWIND = 2 * 24 * 3600_000;

function trustedNow(d: SaveData, now: number): number {
  const seen = d.lastSeenMs;
  if (seen === null || now >= seen || seen - now > MAX_REWIND) {
    d.lastSeenMs = now;
    return now;
  }
  return seen;
}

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
  return d.lives;
}

/** Milliseconds until the next life, or null when full. */
export function nextLifeIn(d: SaveData, now: number): number | null {
  refill(d, now);
  if (d.refillStartMs === null) return null;
  return Math.max(0, d.refillStartMs + PERIOD() - trustedNow(d, now));
}

export function loseLife(d: SaveData, now: number): void {
  refill(d, now);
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
