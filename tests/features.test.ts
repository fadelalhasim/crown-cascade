import { describe, expect, it } from 'vitest';
import { Board, type LevelDef } from '../src/board';
import { ECONOMY } from '../src/economy';
import { starsFor } from '../src/game';
import { fillLives, lives, loseLife, nextLifeIn } from '../src/lives';
import { Rng } from '../src/rng';
import { decode, defaults, SAVE_VERSION, starsAvailable } from '../src/save';

/** A board from a layout with every tile set by hand (digits = colors, '*' egg). */
function board(layout: string[], colors: string[], goals: LevelDef['goals'] = [], itemSpawns = 0): Board {
  const b = new Board({ id: 0, moves: 10, colors: 5, layout, goals, itemSpawns }, new Rng(3));
  let id = 500;
  colors.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const cell = b.cells[r][c];
      if (cell.hole || cell.box) cell.tile = null;
      else if (ch === '*') cell.tile = { id: id++, color: -1, special: 'none', item: true };
      else if (ch === '_') cell.tile = null;
      else if (ch === '.') cell.tile = { id: id++, color: (r + 2 * c) % 5, special: 'none' };
      else cell.tile = { id: id++, color: 5 + Number(ch), special: 'none' };
    }),
  );
  return b;
}

const MIN = 60_000;
const T0 = Date.UTC(2026, 9, 18, 12);

describe('ice', () => {
  it('an iced tile cannot be swapped', () => {
    const b = board(['........', '..i.....'], ['........', '........']);
    expect(b.canSwap([1, 2], [1, 3])).toBe(false);
    expect(b.canSwap([0, 2], [0, 3])).toBe(true);
  });

  it('a match that includes it breaks the ice and keeps the tile', () => {
    const b = board(['......', '..i...', '......'], ['......', '.000..', '......']);
    const id = b.cells[1][2].tile!.id;
    const ev = b.clearPass([])!;
    expect(ev.ice).toEqual([{ r: 1, c: 2, delay: 0, left: 0 }]);
    expect(b.cells[1][2].ice).toBe(0);
    expect(b.cells[1][2].tile!.id).toBe(id);
    expect(ev.cleared.map((t) => t.c).sort()).toEqual([1, 3]);
  });

  it('a rocket breaks ice on its way and keeps going', () => {
    const b = board(['......', '..i...', '......'], ['......', '......', '......']);
    b.cells[1][0].tile = { id: 1, color: -1, special: 'rocketH' };
    const ev = b.clearPass([b.tapAct([1, 0])!])!;
    expect(ev.ice).toHaveLength(1);
    expect(ev.cleared.some((t) => t.c === 5)).toBe(true);
    expect(b.cells[1][2].tile).not.toBeNull();
  });

  it('an iced tile does not fall and blocks tiles above it', () => {
    const b = board(['...', '.i.', '...'], ['...', '...', '._.']);
    const iced = b.cells[1][1].tile!.id;
    const above = b.cells[0][1].tile!.id;
    b.collapse();
    expect(b.cells[1][1].tile!.id).toBe(iced);
    expect(b.cells[0][1].tile!.id).toBe(above);
    expect(b.cells[2][1].tile).not.toBeNull(); // filled by a diagonal slide
  });
});

describe('double ice', () => {
  it('needs two hits before the tile is free', () => {
    const b = board(['......', '..I...', '......'], ['......', '.000..', '......']);
    expect(b.cells[1][2].ice).toBe(2);
    const ev = b.clearPass([])!;
    expect(ev.ice).toEqual([{ r: 1, c: 2, delay: 0, left: 1 }]);
    expect(b.canSwap([1, 2], [0, 2])).toBe(false);
    b.cells[1][1].tile = { id: 900, color: -1, special: 'rocketH' };
    b.clearPass([b.tapAct([1, 1])!]);
    expect(b.cells[1][2].ice).toBe(0);
  });
});

describe('carpet', () => {
  it('a match touching carpet spreads it under all its tiles and counts for the goal', () => {
    const b = board(['......', '.c....', '......'], ['......', '.000..', '......'], [{ type: 'carpet', count: 4 }]);
    expect(b.goals[0].remaining).toBe(3); // the starting carpet counts
    const ev = b.clearPass([])!;
    expect(ev.carpet.map((k) => k.c).sort()).toEqual([2, 3]);
    expect(b.cells[1][3].carpet).toBe(true);
    expect(b.goals[0].remaining).toBe(1);
  });

  it('a match away from carpet spreads nothing', () => {
    const b = board(['c.....', '......', '......'], ['......', '......', '..000.']);
    expect(b.clearPass([])!.carpet).toHaveLength(0);
  });

  it('a booster fired from carpet lays it along its whole path', () => {
    const b = board(['......', 'c.....', '......'], ['......', '......', '......']);
    b.cells[1][0].tile = { id: 1, color: -1, special: 'rocketH' };
    const ev = b.clearPass([b.tapAct([1, 0])!])!;
    expect(ev.carpet).toHaveLength(5);
    expect(b.cells[1].every((cell) => cell.carpet)).toBe(true);
  });
});

describe('treasure chest', () => {
  it('takes three hits, opens without counting as a crate, and drops coins', () => {
    const b = board(['......', '......', '..t...'], ['......', '.000..', '......'], [{ type: 'box' }]);
    expect(b.cells[2][2].box).toBe(3);
    expect(b.goals[0].total).toBe(0); // chests are not crates
    const hits: number[] = [];
    let opened = 0;
    for (let i = 0; i < 3; i++) {
      for (let c = 1; c <= 3; c++) b.cells[1][c].tile = { id: 1000 + i * 10 + c, color: 5, special: 'none' };
      const ev = b.clearPass([])!;
      hits.push(b.cells[2][2].box);
      opened += ev.chests.length;
    }
    expect(hits).toEqual([2, 1, 0]);
    expect(opened).toBe(1);
  });
});

describe('golden eggs', () => {
  it('never match and ignore blasts', () => {
    const b = board(['......', '......'], ['***...', '......']);
    expect(b.findGroups()).toHaveLength(0);
    b.cells[1][0].tile = { id: 1, color: -1, special: 'rocketH' };
    b.cells[0][1].tile = { id: 2, color: -1, special: 'rocketV' };
    const ev = b.clearPass([b.tapAct([0, 1])!])!;
    expect(ev.cleared.some((t) => t.r === 0 && t.c === 1 && t.id !== 2)).toBe(false);
  });

  it('are collected when they reach the bottom and count for the goal', () => {
    const b = board(['...', '...', '...'], ['.*.', '._.', '._.'], [{ type: 'items' }]);
    b.collapse();
    expect(b.cells[2][1].tile!.item).toBe(true);
    expect(b.collect()).toEqual([{ id: expect.any(Number), r: 2, c: 1 }]);
    expect(b.goalsDone()).toBe(true);
  });

  it('pending eggs arrive through refills', () => {
    const b = board(['...', '...', '...'], ['...', '...', '...'], [{ type: 'items' }], 2);
    for (let i = 0; i < 300 && b.pendingItems > 0; i++) {
      for (const row of b.cells) for (const cell of row) if (!cell.tile?.item) cell.tile = null;
      b.collapse();
      b.collect();
    }
    expect(b.pendingItems).toBe(0);
  });
});

describe('score and stars', () => {
  it('scores tiles more deeper in a chain, plus obstacles', () => {
    const b = board(['......', '......', '..b...'], ['......', '.000..', '......']);
    expect(b.clearPass([], [], 0)!.score).toBe(3 * 10 + 20);
    const c = board(['......', '......'], ['......', '.000..']);
    expect(c.clearPass([], [], 2)!.score).toBe(3 * 10 * 3);
  });

  it('stars follow the moves left when the goals are done', () => {
    expect(starsFor(10, 20)).toBe(3);
    expect(starsFor(3, 20)).toBe(2);
    expect(starsFor(1, 20)).toBe(1);
  });
});

describe('lives', () => {
  it('lose one, refill one every 30 minutes up to the max', () => {
    const d = defaults();
    loseLife(d, T0);
    loseLife(d, T0);
    expect(lives(d, T0)).toBe(3);
    expect(nextLifeIn(d, T0 + 29 * MIN)).toBe(MIN);
    expect(lives(d, T0 + 30 * MIN)).toBe(4);
    expect(lives(d, T0 + 5 * 60 * MIN)).toBe(ECONOMY.maxLives);
    expect(nextLifeIn(d, T0 + 5 * 60 * MIN)).toBeNull();
  });

  it('survive closing the page (saved and reloaded)', () => {
    const d = defaults();
    loseLife(d, T0);
    loseLife(d, T0);
    const reloaded = decode(JSON.stringify(d));
    expect(lives(reloaded, T0 + 45 * MIN)).toBe(4);
    expect(nextLifeIn(reloaded, T0 + 45 * MIN)).toBe(15 * MIN);
  });

  it('moving the clock back grants nothing; setting it right restores the honest state', () => {
    const d = defaults();
    loseLife(d, T0);
    loseLife(d, T0);
    expect(lives(d, T0 + 10 * MIN)).toBe(3);
    expect(lives(d, T0 - 5 * 60 * MIN)).toBe(3);
    expect(lives(d, T0 + 11 * MIN)).toBe(3);
    expect(nextLifeIn(d, T0 + 11 * MIN)).toBe(19 * MIN);
  });

  it('never go below zero, and refilling with coins fills them', () => {
    const d = defaults();
    for (let i = 0; i < 9; i++) loseLife(d, T0);
    expect(lives(d, T0)).toBe(0);
    fillLives(d);
    expect(lives(d, T0)).toBe(ECONOMY.maxLives);
  });
});

describe('saving', () => {
  it('a first-version save is migrated: progress, coins and spent stars are kept', () => {
    const old = JSON.stringify({ level: 6, stars: 2, coins: 777, tasks: ['ground', 'walls'], boosters: { hammer: 5 }, muted: true });
    const d = decode(old);
    expect(d.version).toBe(SAVE_VERSION);
    expect(d.level).toBe(6);
    expect(d.coins).toBe(777);
    expect(d.tasks).toEqual(['ground', 'walls']);
    expect(d.boosters.hammer).toBe(5);
    expect(d.boosters.rocket).toBe(ECONOMY.boosters.rocket.starting);
    expect(d.muted).toBe(true);
    expect(starsAvailable(d)).toBe(2); // 5 wins = 5 stars, 3 spent on the castle
    expect(d.lives).toBe(ECONOMY.maxLives);
  });

  it('corrupted or missing data falls back to a fresh player', () => {
    for (const raw of [null, '', '{oops', '[1,2]', '{"version": 99}']) {
      expect(decode(raw)).toEqual(defaults());
    }
  });

  it('bad fields fall back one by one', () => {
    const d = decode(JSON.stringify({ version: 2, coins: -5, level: 4, levelStars: { 1: 3, 2: 9 }, lives: 'x' }));
    expect(d.coins).toBe(ECONOMY.startingCoins);
    expect(d.level).toBe(4);
    expect(d.levelStars).toEqual({ 1: 3 });
    expect(d.lives).toBe(ECONOMY.maxLives);
  });
});
