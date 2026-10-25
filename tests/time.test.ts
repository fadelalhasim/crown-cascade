import { afterEach, describe, expect, it } from 'vitest';
import { DAY, HOUR, MINUTE, dayNumber, resetClock, setClock, shiftClock, now, trustedNow, untilMidnight } from '../src/time';
import { grantUnlimited, lives, loseLife, unlimitedLeft } from '../src/lives';
import { decode, defaults, SAVE_VERSION } from '../src/save';
import { encodeProgress, importProgress } from '../src/progressCode';
import { ECONOMY, META } from '../src/economy';
import { AREAS } from '../src/castle';

/** 2026-10-25 09:00 UTC. */
const T0 = Date.UTC(2026, 9, 25, 9, 0, 0);

/** A fake clock in a fixed timezone (offset in minutes as Date#getTimezoneOffset gives it). */
const fake = (ms: number, tzOffsetMin = -180) => setClock({ now: () => ms, tzOffsetMin: () => tzOffsetMin });

afterEach(() => resetClock());

describe('time service', () => {
  it('trusted time never goes back; a far-future record (corrupted) is dropped', () => {
    const d = { lastSeenMs: null as number | null };
    expect(trustedNow(d, T0)).toBe(T0);
    expect(trustedNow(d, T0 - HOUR)).toBe(T0); // clock moved back: time stands still
    expect(trustedNow(d, T0 + MINUTE)).toBe(T0 + MINUTE);
    const corrupt = { lastSeenMs: T0 + 3 * DAY };
    expect(trustedNow(corrupt, T0)).toBe(T0); // more than two days ahead: ignored
  });

  it('local days start at local midnight (UTC+3 here)', () => {
    fake(T0);
    const localMidnight = Date.UTC(2026, 9, 25, 21, 0, 0); // 00:00 on the 26th in UTC+3
    expect(dayNumber(localMidnight - 1)).toBe(dayNumber(T0));
    expect(dayNumber(localMidnight)).toBe(dayNumber(T0) + 1);
    expect(untilMidnight(T0)).toBe(localMidnight - T0);
  });

  it('a timezone change moves midnight but never makes two moments a day apart', () => {
    // Claimed at 23:30 local (UTC+0); minutes later the phone moves to UTC+3 (02:40 local).
    const claim = Date.UTC(2026, 9, 25, 23, 30);
    const later = claim + 10 * MINUTE;
    fake(later, -180);
    expect(dayNumber(later)).toBe(dayNumber(claim)); // same day under the same (new) rules
    fake(later, 600); // or UTC-10
    expect(dayNumber(later)).toBe(dayNumber(claim));
  });

  it('the debug shift moves now() forward without touching the device clock', () => {
    fake(T0);
    shiftClock(DAY);
    expect(now()).toBe(T0 + DAY);
  });
});

describe('unlimited lives', () => {
  it('a full set while active, nothing spent, then back to the real count', () => {
    const d = defaults();
    d.lives = 2;
    d.refillStartMs = T0;
    grantUnlimited(d, T0, 30);
    expect(lives(d, T0)).toBe(ECONOMY.maxLives);
    loseLife(d, T0 + MINUTE);
    expect(d.lives).toBe(2);
    expect(unlimitedLeft(d, T0 + 10 * MINUTE)).toBe(20 * MINUTE);
    // After it ends the normal refill went on in the background (30 min → one life).
    expect(lives(d, T0 + 31 * MINUTE)).toBe(3);
    expect(d.unlimitedLivesUntilMs).toBeNull();
  });

  it('grants add up but never beyond the cap; a clock moved back grants nothing', () => {
    const d = defaults();
    grantUnlimited(d, T0, 60);
    grantUnlimited(d, T0, 60);
    expect(unlimitedLeft(d, T0)).toBe(120 * MINUTE);
    for (let k = 0; k < 40; k++) grantUnlimited(d, T0, 60);
    expect(unlimitedLeft(d, T0)).toBe(META.unlimitedCapMinutes * MINUTE);
    // Moving the clock back doesn't extend it: trusted time stays at the latest seen.
    expect(unlimitedLeft(d, T0 - 5 * HOUR)).toBe(META.unlimitedCapMinutes * MINUTE);
  });
});

describe('save v4', () => {
  it('a fresh player starts with the daily calendar at day 1 and no streak', () => {
    const d = defaults();
    expect(SAVE_VERSION).toBe(4);
    expect(d.daily).toEqual({ next: 0, lastClaimMs: null, weeks: 0 });
    expect(d.streak).toBe(0);
    expect(d.unlimitedLivesUntilMs).toBeNull();
    expect(d.castleRewarded).toEqual([]);
  });

  it("the owner's real v3 progress (level 4, 9 stars, 540 coins, 4 castle tasks) migrates intact", () => {
    const v3 = {
      version: 3,
      level: 4,
      levelStars: { 1: 3, 2: 3, 3: 3 },
      starsSpent: 8,
      coins: 540,
      tasks: ['ground', 'walls', 'gate', 'towerL'],
      boosters: { rocket: 2, bomb: 2, light: 1, hammer: 2, arrow: 2, cannon: 2, shuffle: 1 },
      seenTips: [],
      seenObstacles: [],
      tutorials: ['level:1', 'level:2', 'booster:hammer', 'obs:b', 'booster:rocket'],
      muted: true,
      lives: 5,
      refillStartMs: null,
      lastSeenMs: T0,
      activeLevel: null,
    };
    const d = decode(JSON.stringify(v3));
    expect(d.version).toBe(4);
    for (const k of ['level', 'levelStars', 'starsSpent', 'coins', 'tasks', 'boosters', 'tutorials', 'muted', 'lives'] as const) {
      expect(d[k], k).toEqual(v3[k]);
    }
    expect(d.daily).toEqual({ next: 0, lastClaimMs: null, weeks: 0 });
    expect(d.streak).toBe(0);
    expect(d.castleRewarded).toEqual([]); // the castle isn't finished yet
    expect(d.stats.firstPlayMs).toBe(T0);
  });

  it('areas already restored before v4 count as rewarded (no retroactive or double reward)', () => {
    const tasks = AREAS[0].tasks.map((t) => t.id);
    const d = decode(JSON.stringify({ version: 3, level: 30, tasks, coins: 10 }));
    expect(d.castleRewarded).toEqual([AREAS[0].id]);
  });

  it('progress codes from every version import into v4', () => {
    for (const doc of [
      { level: 6, stars: 2, coins: 77 },
      { version: 2, level: 8, coins: 10 },
      { version: 3, level: 4, coins: 540, tutorials: ['level:1'] },
      { ...defaults(), level: 9, streak: 2, daily: { next: 3, lastClaimMs: T0, weeks: 1 } },
    ]) {
      const r = importProgress(encodeProgress(doc));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.data.version).toBe(4);
    }
    const v4 = importProgress(encodeProgress({ ...defaults(), level: 9, streak: 2, daily: { next: 3, lastClaimMs: T0, weeks: 1 } }));
    expect(v4.ok && v4.data.streak).toBe(2);
    expect(v4.ok && v4.data.daily).toEqual({ next: 3, lastClaimMs: T0, weeks: 1 });
  });

  it('bad v4 fields fall back one by one', () => {
    const d = decode(JSON.stringify({ version: 4, level: 5, streak: 99, daily: { next: 12, lastClaimMs: 'x', weeks: -1 }, castleRewarded: 'no', unlimitedLivesUntilMs: -4 }));
    expect(d.level).toBe(5);
    expect(d.streak).toBe(3);
    expect(d.daily).toEqual({ next: 0, lastClaimMs: null, weeks: 0 });
    expect(d.castleRewarded).toEqual([]);
    expect(d.unlimitedLivesUntilMs).toBeNull();
  });
});
