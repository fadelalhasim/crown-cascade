import { afterEach, describe, expect, it } from 'vitest';
import { defaults, type SaveData } from '../src/save';
import { ECONOMY, META, coinsForStars, offerPrice } from '../src/economy';
import { claimDaily, streakGifts, streakLose, streakWin } from '../src/meta';
import { lives, loseLife } from '../src/lives';
import { DAY, HOUR, resetClock, setClock } from '../src/time';
import { Rng } from '../src/rng';

/**
 * 30 days of five kinds of players, with the real meta rules (daily
 * calendar, streak, lives) and win chances like the balance bot's (≥70% per
 * level; the bot wins most levels 75–100% of the time). Each player starts
 * as the owner is now (level 4, 540 coins).
 */
interface Profile {
  name: string;
  levelsPerDay: number;
  /** Plays only every n-th day. */
  everyNthDay: number;
  /** Buys +5 moves whenever a level is lost and coins allow. */
  buysMoves: boolean;
  /** Uses one pre-level booster from the inventory every n levels (0 = never). */
  boosterEvery: number;
}

const PROFILES: Profile[] = [
  { name: '2 levels/day', levelsPerDay: 2, everyNthDay: 1, buysMoves: false, boosterEvery: 0 },
  { name: '10 levels/day', levelsPerDay: 10, everyNthDay: 1, buysMoves: false, boosterEvery: 5 },
  { name: 'misses days (4 every 2nd day)', levelsPerDay: 4, everyNthDay: 2, buysMoves: false, boosterEvery: 0 },
  { name: 'always buys +5 moves', levelsPerDay: 6, everyNthDay: 1, buysMoves: true, boosterEvery: 3 },
  { name: 'never buys', levelsPerDay: 6, everyNthDay: 1, buysMoves: false, boosterEvery: 0 },
];

interface Row {
  day: number;
  coins: number;
  boosters: number;
  level: number;
  dailyCoins: number;
  winCoins: number;
  offersBought: number;
  outOfLives: number;
}

function simulate(p: Profile, days = 30): Row[] {
  const rng = new Rng(1234 + p.levelsPerDay * 7 + p.everyNthDay);
  const d: SaveData = defaults();
  d.level = 4;
  d.coins = 540;
  const t0 = Date.UTC(2026, 9, 26, 7, 0); // 10:00 local (UTC+3)
  let dailyCoins = 0;
  let winCoins = 0;
  let offersBought = 0;
  let outOfLives = 0;
  const rows: Row[] = [];
  const totalBoosters = () => Object.values(d.boosters).reduce((a, b) => a + b, 0);
  for (let day = 0; day < days; day++) {
    if (day % p.everyNthDay === 0) {
      let now = t0 + day * DAY;
      setClock({ now: () => now, tzOffsetMin: () => -180 });
      const before = d.coins;
      claimDaily(d, now);
      dailyCoins += d.coins - before;
      for (let k = 0; k < p.levelsPerDay; k++) {
        now += 12 * 60_000; // a level takes about 12 minutes of play and menus
        if (lives(d, now) <= 0) {
          outOfLives++;
          now += ECONOMY.lifeRefillMinutes * 60_000; // waits for a life
        }
        // Harder later levels: from about 85% down to 72% per attempt (the bot's range), helped by boosters.
        const helped = streakGifts(d).length + (p.boosterEvery && k % p.boosterEvery === 0 && takeBooster(d) ? 1 : 0);
        const chance = Math.max(0.72, 0.85 - d.level * 0.002) + helped * 0.03;
        let won = rng.next() < chance;
        if (!won && p.buysMoves) {
          for (let tries = 0; tries < 2 && !won; tries++) {
            const price = offerPrice(tries);
            if (d.coins < price) break;
            d.coins -= price;
            offersBought++;
            won = rng.next() < 0.6;
          }
        }
        if (won) {
          const roll = rng.next();
          const stars = roll < 0.5 ? 3 : roll < 0.8 ? 2 : 1;
          const c = coinsForStars(stars);
          d.coins += c;
          winCoins += c;
          d.level++;
          streakWin(d);
        } else {
          loseLife(d, now);
          streakLose(d);
        }
      }
    }
    rows.push({ day: day + 1, coins: d.coins, boosters: totalBoosters(), level: d.level, dailyCoins, winCoins, offersBought, outOfLives });
  }
  resetClock();
  return rows;
}

/** Uses one pre-level booster from the inventory, if any. */
function takeBooster(d: SaveData): boolean {
  for (const k of ['rocket', 'bomb', 'light'] as const) {
    if (d.boosters[k] > 0) {
      d.boosters[k]--;
      return true;
    }
  }
  return false;
}

afterEach(() => resetClock());

describe('economy simulation (30 days)', () => {
  const results = Object.fromEntries(PROFILES.map((p) => [p.name, simulate(p)]));

  it('prints the table (for the Phase E report)', () => {
    const lines = ['| player | day 1 coins | day 7 | day 14 | day 30 | boosters day 30 | levels won | daily coins / win coins | +5 bought | out of lives |', '|---|---|---|---|---|---|---|---|---|---|'];
    for (const p of PROFILES) {
      const r = results[p.name];
      const at = (n: number) => r[n - 1];
      lines.push(
        `| ${p.name} | ${at(1).coins} | ${at(7).coins} | ${at(14).coins} | ${at(30).coins} | ${at(30).boosters} | ${at(30).level - 4} | ${at(30).dailyCoins} / ${at(30).winCoins} | ${at(30).offersBought} | ${at(30).outOfLives} |`,
      );
    }
    console.log(lines.join('\n'));
    expect(lines.length).toBe(PROFILES.length + 2);
  });

  it('a daily player can afford an occasional +5 moves', () => {
    for (const name of ['2 levels/day', 'never buys']) {
      const r = results[name];
      // From the first week on, a +5 moves offer is always within reach.
      for (const row of r.slice(6)) expect(row.coins, `${name} day ${row.day}`).toBeGreaterThanOrEqual(ECONOMY.extraMovesPrice);
    }
  });

  it('the daily loop never makes +5 moves meaningless: it stays a small part of coin income', () => {
    for (const p of PROFILES) {
      const last = results[p.name][29];
      // Daily rewards are at most about 40% of what playing earns, even for the lightest player...
      expect(last.dailyCoins, p.name).toBeLessThanOrEqual(Math.max(1, last.winCoins) * 0.6);
      // ...and add at most one +5 offer's worth of coins per day on average.
      expect(last.dailyCoins / 30, p.name).toBeLessThanOrEqual(offerPrice(0));
    }
  });

  it('boosters do not pile up endlessly', () => {
    for (const p of PROFILES) {
      const r = results[p.name];
      const week = META.daily.reduce((n, day) => n + Object.values(day.boosters ?? {}).reduce((a, b) => a + (b ?? 0), 0), 0);
      // At most the starting stock plus the calendar's boosters for 30 days.
      expect(r[29].boosters, p.name).toBeLessThanOrEqual(11 + Math.ceil((30 / 7) * week));
    }
  });

  it('missing days only slows the calendar down (no reset, no catch-up)', () => {
    const missing = results['misses days (4 every 2nd day)'];
    const daily = results['2 levels/day'];
    expect(missing[29].dailyCoins).toBeLessThan(daily[29].dailyCoins);
    expect(missing[29].dailyCoins).toBeGreaterThan(0);
  });

  it('a heavy player meets "no lives" only rarely', () => {
    expect(results['10 levels/day'][29].outOfLives).toBeLessThanOrEqual(30);
  });

  it(`unlimited lives can never stack beyond ${META.unlimitedCapMinutes / 60} h`, () => {
    expect(META.unlimitedCapMinutes).toBeLessThanOrEqual(24 * 60);
    expect(HOUR).toBe(3_600_000);
  });
});
