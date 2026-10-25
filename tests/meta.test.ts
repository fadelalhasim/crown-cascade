import { afterEach, describe, expect, it } from 'vitest';
import { claimDaily, dailyReady, nextTask, refillCost, rewardAreas, streakGifts, streakLose, streakWin, touchPlayDay } from '../src/meta';
import { decode, defaults, store } from '../src/save';
import { DAY, HOUR, MINUTE, resetClock, setClock } from '../src/time';
import { META, ECONOMY } from '../src/economy';
import { AREAS } from '../src/castle';
import { unlimitedLeft } from '../src/lives';

const T0 = Date.UTC(2026, 9, 25, 9, 0, 0); // 12:00 in UTC+3
const tz = (tzOffsetMin = -180) => setClock({ now: () => T0, tzOffsetMin: () => tzOffsetMin });
afterEach(() => resetClock());

const player = (level = 4) => {
  const d = defaults();
  d.level = level;
  return d;
};

describe('daily reward calendar', () => {
  it('locked before the unlock level', () => {
    tz();
    expect(dailyReady(player(META.dailyUnlockLevel - 1), T0)).toBe(false);
    expect(dailyReady(player(), T0)).toBe(true);
  });

  it('one claim per local day: the reward is applied once, the calendar steps once', () => {
    tz();
    const d = player();
    const coins = d.coins;
    const r = claimDaily(d, T0)!;
    expect(r.day).toBe(0);
    expect(d.coins).toBe(coins + (META.daily[0].coins ?? 0));
    expect(claimDaily(d, T0 + HOUR)).toBeNull(); // same day: nothing
    expect(claimDaily(d, T0 + 11 * HOUR + 59 * MINUTE)).toBeNull(); // 23:59 local
    expect(claimDaily(d, T0 + 12 * HOUR)!.day).toBe(1); // 00:00 local, next day
  });

  it('missed days never reset the calendar; after day 7 a new week starts', () => {
    tz();
    const d = player();
    claimDaily(d, T0);
    expect(claimDaily(d, T0 + 5 * DAY)!.day).toBe(1); // came back after 5 days: day 2, not day 1
    let t = T0 + 5 * DAY;
    for (let k = 2; k < 7; k++) {
      t += DAY;
      expect(claimDaily(d, t)!.day).toBe(k);
    }
    expect(d.daily.weeks).toBe(1);
    t += DAY;
    expect(claimDaily(d, t)!.day).toBe(0);
  });

  it('day 7 gives the chest (coins, boosters and unlimited lives)', () => {
    tz();
    const d = player();
    d.daily.next = 6;
    const before = { coins: d.coins, light: d.boosters.light, shuffle: d.boosters.shuffle };
    claimDaily(d, T0);
    const chest = META.daily[6];
    expect(d.coins).toBe(before.coins + chest.coins!);
    expect(d.boosters.light).toBe(before.light + chest.boosters!.light!);
    expect(d.boosters.shuffle).toBe(before.shuffle + chest.boosters!.shuffle!);
    expect(unlimitedLeft(d, T0)).toBe(chest.unlimitedMinutes! * MINUTE);
  });

  it('moving the clock back or changing timezone grants no extra claim', () => {
    tz(0);
    const d = player();
    claimDaily(d, T0);
    expect(claimDaily(d, T0 - 2 * DAY)).toBeNull(); // clock back: trusted time stays
    tz(-14 * 60); // the phone jumps to UTC+14 a few minutes later
    expect(claimDaily(d, T0 + 5 * MINUTE)).toBeNull();
    tz(12 * 60); // or to UTC-12
    expect(claimDaily(d, T0 + 5 * MINUTE)).toBeNull();
  });

  it('a claim is complete in one step: saved before any animation, closing the app neither loses nor repeats it', () => {
    tz();
    const disk = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: (k: string, v: string) => void disk.set(k, v),
      removeItem: () => {},
      clear: () => disk.clear(),
      key: () => null,
      length: 0,
    };
    const d = player();
    claimDaily(d, T0);
    store(d); // what the game does right after claiming, before the animation
    // The app is killed here; on the next launch the save is read back.
    const back = decode(disk.get('crown-cascade-save-v1')!);
    expect(back.coins).toBe(d.coins);
    expect(back.daily.next).toBe(1);
    expect(claimDaily(back, T0 + HOUR)).toBeNull();
  });
});

describe('win streak', () => {
  it('fills to 3 with wins, resets on a loss, and gives 1, 2, then 3 different boosters', () => {
    const d = player(5);
    expect(streakGifts(d)).toEqual([]);
    streakWin(d);
    expect(streakGifts(d)).toEqual(['rocket']);
    streakWin(d);
    streakWin(d);
    streakWin(d);
    expect(d.streak).toBe(3);
    expect(new Set(streakGifts(d)).size).toBe(3);
    streakLose(d);
    expect(d.streak).toBe(0);
    expect(streakGifts(d)).toEqual([]);
  });

  it('does nothing before it unlocks', () => {
    const d = player(META.streakUnlockLevel - 1);
    streakWin(d);
    expect(d.streak).toBe(0);
    expect(streakGifts({ ...d, streak: 3 })).toEqual([]);
  });
});

describe('castle areas and lives', () => {
  it('a restored area is rewarded once', () => {
    const d = player(30);
    d.tasks = AREAS[0].tasks.map((t) => t.id);
    const coins = d.coins;
    expect(rewardAreas(d, T0)).toEqual([AREAS[0].id]);
    expect(d.coins).toBe(coins + (META.areaReward.coins ?? 0));
    expect(rewardAreas(d, T0)).toEqual([]);
    expect(d.coins).toBe(coins + (META.areaReward.coins ?? 0));
  });

  it('the next task is the cheapest open one in the current area', () => {
    const d = player();
    d.tasks = ['ground', 'walls', 'gate', 'towerL'];
    expect(nextTask(d)).toEqual(expect.objectContaining({ cost: 2 })); // flags (2) is the cheapest left
  });

  it('refill cost says how many coins are missing', () => {
    const d = player();
    d.coins = 40;
    expect(refillCost(d)).toEqual({ price: ECONOMY.refillLivesPrice, missing: ECONOMY.refillLivesPrice - 40 });
    d.coins = 1000;
    expect(refillCost(d).missing).toBe(0);
  });

  it('days played are counted once per local day', () => {
    tz();
    const d = player();
    touchPlayDay(d, T0);
    touchPlayDay(d, T0 + HOUR);
    touchPlayDay(d, T0 + DAY);
    expect(d.stats.daysPlayed).toBe(2);
  });
});
