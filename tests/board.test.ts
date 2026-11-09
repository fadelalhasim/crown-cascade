import { describe, expect, it } from 'vitest';
import { Board, type LevelDef, type Special } from '../src/board';
import { getLevel } from '../src/levels';
import { Rng } from '../src/rng';

const SPECIALS: Record<string, Special> = { R: 'rocketH', V: 'rocketV', T: 'bomb', P: 'propeller', L: 'light' };

/**
 * Builds a board from a pattern: '.' is a filler tile whose colors never match,
 * digits are test colors (5 + digit), letters are boosters, '_' is an empty cell.
 */
function make(pattern: string[], layout?: string[], goals: LevelDef['goals'] = []): Board {
  const rows = pattern.length;
  const cols = pattern[0].length;
  const def: LevelDef = { id: 0, moves: 10, colors: 5, layout: layout ?? Array(rows).fill('.'.repeat(cols)), goals };
  const b = new Board(def, new Rng(42));
  let id = 1000;
  pattern.forEach((line, r) =>
    [...line].forEach((ch, c) => {
      const cell = b.cells[r][c];
      if (cell.hole || cell.box) cell.tile = null;
      else if (ch === '.') cell.tile = { id: id++, color: (r + 2 * c) % 5, special: 'none' };
      else if (ch === '_') cell.tile = null;
      else if (SPECIALS[ch]) cell.tile = { id: id++, color: -1, special: SPECIALS[ch] };
      else cell.tile = { id: id++, color: 5 + Number(ch), special: 'none' };
    }),
  );
  return b;
}

const allFilled = (b: Board) => b.cells.every((row) => row.every((cell) => cell.hole || cell.box > 0 || cell.tile));

describe('match detection', () => {
  it('finds a plain line of three', () => {
    const groups = make(['........', '.000....', '........']).findGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0].special).toBe('none');
    expect(groups[0].cells).toHaveLength(3);
  });

  it('makes a rocket from four in a row', () => {
    expect(make(['........', '.0000...', '........']).findGroups()[0].special).toBe('rocketH');
    expect(make(['..0.....', '..0.....', '..0.....', '..0.....']).findGroups()[0].special).toBe('rocketV');
  });

  it('makes a light ball from five in a row', () => {
    expect(make(['........', '.00000..', '........']).findGroups()[0].special).toBe('light');
  });

  it('makes a bomb from an L shape, placed at the corner', () => {
    const [g] = make(['0.......', '0.......', '000.....']).findGroups();
    expect(g.special).toBe('bomb');
    expect(g.pos).toEqual([2, 0]);
  });

  it('makes a propeller from a 2x2 square', () => {
    const groups = make(['.00.....', '.00.....', '........']).findGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0].special).toBe('propeller');
  });

  it('places the booster where the player swapped', () => {
    const [g] = make(['........', '.0000...', '........']).findGroups([[1, 4]]);
    expect(g.pos).toEqual([1, 4]);
  });

  it('starts every level with no matches and at least one move', () => {
    for (let n = 1; n <= 40; n++) {
      const b = new Board(getLevel(n), new Rng(n));
      expect(b.findGroups(), `level ${n}`).toHaveLength(0);
      expect(b.findHint(), `level ${n}`).not.toBeNull();
    }
  });
});

describe('swaps', () => {
  it('rejects a swap that makes no match', () => {
    const b = make(['........', '........']);
    b.swap([0, 0], [0, 1]);
    expect(b.evaluateSwap([0, 0], [0, 1])).toBeNull();
  });

  it('combines two rockets into a cross', () => {
    const b = make(['........', '...RV...', '........']);
    b.swap([1, 3], [1, 4]);
    const acts = b.evaluateSwap([1, 3], [1, 4])!;
    expect(acts[0].kind).toBe('cross');
    const ev = b.clearPass(acts)!;
    expect(ev.cleared).toHaveLength(8 + 2);
  });

  it('a light ball swapped with a tile clears that color', () => {
    const b = make(['........', '...L0...', '......0.']);
    b.swap([1, 3], [1, 4]);
    const ev = b.clearPass(b.evaluateSwap([1, 3], [1, 4])!)!;
    expect(ev.cleared.filter((t) => t.color === 5)).toHaveLength(2);
  });
});

describe('clearing and gravity', () => {
  it('a rocket clears its whole row and the board refills', () => {
    const b = make(['........', '...R....', '........']);
    const ev = b.clearPass([b.tapAct([1, 3])!])!;
    expect(ev.cleared).toHaveLength(8);
    expect(ev.cleared.every((t) => t.r === 1)).toBe(true);
    b.collapse();
    expect(allFilled(b)).toBe(true);
  });

  it('matches damage adjacent crates and count toward the goal', () => {
    const b = make(['........', '..000...', '........'], ['........', '........', '...b....'], [{ type: 'box' }]);
    const ev = b.clearPass([])!;
    expect(ev.boxes).toEqual([{ r: 2, c: 3, hp: 0, delay: 0 }]);
    expect(b.goalsDone()).toBe(true);
  });

  it('removes grass under cleared tiles', () => {
    const b = make(['........', '..000...'], ['........', '..ggg...'], [{ type: 'grass' }]);
    const ev = b.clearPass([])!;
    expect(ev.grass).toHaveLength(3);
    expect(b.goals[0].remaining).toBe(0);
  });

  it('chains boosters hit by other boosters', () => {
    const b = make(['........', '.R....V.', '........', '........']);
    const ev = b.clearPass([b.tapAct([1, 1])!])!;
    expect(ev.acts.map((a) => a.kind)).toEqual(['rocketH', 'rocketV']);
    expect(ev.cleared).toHaveLength(8 + 3);
  });

  it('fills cells under a crate by sliding in diagonally', () => {
    const b = make(['........', '........', '..._....'], ['........', '...b....', '........']);
    b.collapse();
    expect(allFilled(b)).toBe(true);
  });

  it('shuffle leaves a playable board without ready matches', () => {
    const b = new Board(getLevel(5), new Rng(7));
    b.shuffle();
    expect(b.findGroups()).toHaveLength(0);
    expect(b.findHint()).not.toBeNull();
  });
});

describe('every level starts fair', () => {
  it('no ready matches, a move to make, no goal already met, for many seeds', async () => {
    const { HANDMADE_LEVELS, getLevel } = await import('../src/levels');
    for (let id = 1; id <= HANDMADE_LEVELS + 30; id++) {
      for (let seed = 1; seed <= 6; seed++) {
        const b = new Board(getLevel(id), new Rng(seed * 101 + id));
        expect(b.findGroups().length, `level ${id} seed ${seed}: ready match`).toBe(0);
        expect(b.findMove(), `level ${id} seed ${seed}: no move`).not.toBeNull();
        expect(b.goalsDone(), `level ${id}: already done`).toBe(false);
      }
    }
  });
});
