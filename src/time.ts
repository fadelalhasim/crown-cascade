/**
 * The one time service every timed feature uses (lives, daily rewards,
 * unlimited lives). It answers three questions safely:
 *
 *  - now():          the wall clock (injectable for tests; the debug menu can
 *                    shift it to simulate days).
 *  - trustedNow(d):  never earlier than a time already seen. Moving the device
 *                    clock back pauses everything: nothing is granted, nothing
 *                    is taken. A saved time more than two days ahead is treated
 *                    as corrupted and dropped, so nothing can freeze forever.
 *  - dayNumber(ms):  the local calendar day (local midnight boundaries), using
 *                    the device's current timezone rules. Daily rewards compare
 *                    two moments with the same rules, so a timezone change
 *                    moves midnight but never creates an extra day.
 *
 * Forward jumps: features are built so a jump can't multiply rewards (the
 * calendar advances one step per claim, lives are capped, timers only count
 * down and their grants are capped).
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** A saved "latest time" further ahead than this is considered corrupted. */
export const MAX_REWIND = 2 * DAY;

export interface WallClock {
  now(): number;
  /** Minutes to add to local time to get UTC at that moment (Date#getTimezoneOffset). */
  tzOffsetMin(ms: number): number;
}

const SYSTEM: WallClock = {
  now: () => Date.now(),
  tzOffsetMin: (ms) => new Date(ms).getTimezoneOffset(),
};

let clock: WallClock = SYSTEM;
/** Debug only: added to the wall clock (simulate later days). Never saved. */
let shift = 0;

/** Tests: use a fake clock. */
export function setClock(c: WallClock): void {
  clock = c;
}

export function resetClock(): void {
  clock = SYSTEM;
  shift = 0;
}

/** Debug menu: move time forward (e.g. one day) without touching the device clock. */
export function shiftClock(ms: number): void {
  shift += ms;
}

export const now = (): number => clock.now() + shift;

/** What the save remembers: the latest time already seen. */
export interface SeenTime {
  lastSeenMs: number | null;
}

/** Now, but never earlier than a time already seen (see the header). Updates the record. */
export function trustedNow(d: SeenTime, at = now()): number {
  const seen = d.lastSeenMs;
  if (seen === null || at >= seen || seen - at > MAX_REWIND) {
    d.lastSeenMs = at;
    return at;
  }
  return seen;
}

/** The local calendar day of a moment (days since 1970 at local midnight). */
export function dayNumber(ms: number): number {
  return Math.floor((ms - clock.tzOffsetMin(ms) * MINUTE) / DAY);
}

/** Milliseconds from [ms] to the next local midnight. */
export function untilMidnight(ms: number): number {
  const local = ms - clock.tzOffsetMin(ms) * MINUTE;
  return DAY - (((local % DAY) + DAY) % DAY);
}
