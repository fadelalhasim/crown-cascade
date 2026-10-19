import { describe, expect, it } from 'vitest';
import { Board, type Pos } from '../src/board';
import { getLevel } from '../src/levels';
import { Rng } from '../src/rng';
import { ViewModel, resolveBonus, resolveCascade, resolveShuffle, resolveSwap, type MoveEvent } from '../src/turn';

/** Every valid-looking swap on the board. */
function swaps(b: Board): [Pos, Pos][] {
  const out: [Pos, Pos][] = [];
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      for (const n of [[r, c + 1], [r + 1, c]] as Pos[]) if (b.canSwap([r, c], n)) out.push([[r, c], n]);
    }
  }
  return out;
}

describe('logic → presentation events', () => {
  it('replaying the events reproduces the board exactly, move after move', () => {
    for (const id of [1, 6, 9, 14, 21, 23, 26, 30, 38, 50, 57]) {
      const b = new Board(getLevel(id), new Rng(id * 31));
      b.placeBoosters(['rocketH', 'bomb', 'light', 'propeller']);
      const view = new ViewModel(b);
      const rng = new Rng(id);
      for (let move = 0; move < 25; move++) {
        let events: MoveEvent[];
        // Mostly real swaps, sometimes a tap on a special, sometimes a shuffle.
        const tap = (() => {
          for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) if (b.tapAct([r, c])) return [r, c] as Pos;
          return null;
        })();
        if (tap && rng.next() < 0.3) {
          events = resolveCascade(b, [b.tapAct(tap)!], []).events;
        } else if (rng.next() < 0.05) {
          events = resolveShuffle(b).events;
        } else {
          const list = swaps(b);
          if (!list.length) break;
          const [a, to] = list[rng.int(list.length)];
          events = resolveSwap(b, a, to)!.events;
        }
        for (const e of events) view.apply(e);
        expect(view.diff(b), `level ${id} move ${move}`).toBeNull();
      }
      for (const e of resolveBonus(b, 6).events) view.apply(e);
      expect(view.diff(b), `level ${id} bonus`).toBeNull();
    }
  });

  it('a valid swap starts with the swap and then the passes; an invalid one only bounces', () => {
    const b = new Board(getLevel(2), new Rng(5));
    const list = swaps(b);
    let sawValid = false;
    let sawInvalid = false;
    for (const [a, to] of list) {
      const snapshot = JSON.stringify(b.cells);
      const res = resolveSwap(b, a, to)!;
      if (res.valid) {
        expect(res.events[0].type).toBe('swap');
        expect(res.events.some((e) => e.type === 'pass')).toBe(true);
        expect(res.gain).toBeGreaterThan(0);
        sawValid = true;
        break;
      }
      expect(res.events).toEqual([{ type: 'swapBack', a, b: to }]);
      expect(JSON.stringify(b.cells)).toBe(snapshot);
      sawInvalid = true;
    }
    expect(sawValid).toBe(true);
    expect(sawInvalid || list.length > 0).toBe(true);
  });

  it('pass events carry the score gain and the goal counts after the pass', () => {
    const b = new Board(getLevel(1), new Rng(9));
    for (const [a, to] of swaps(b)) {
      const res = resolveSwap(b, a, to)!;
      if (!res.valid) continue;
      const passes = res.events.filter((e) => e.type === 'pass');
      expect(passes.reduce((s, e) => s + (e.type === 'pass' ? e.gain : 0), 0)).toBe(res.gain);
      const last = passes[passes.length - 1];
      expect(last.type === 'pass' && last.goals).toEqual(b.goals.map((g) => g.remaining));
      return;
    }
  });

  it('created specials list the matched cells that merged into them', () => {
    const b = new Board({ id: 0, moves: 10, colors: 5, layout: ['.....', '.....', '.....'], goals: [] }, new Rng(1));
    let id = 1;
    b.cells.forEach((row, r) => row.forEach((cell, c) => (cell.tile = { id: id++, color: (r * 2 + c) % 5, special: 'none' })));
    for (let c = 0; c < 4; c++) b.cells[1][c].tile = { id: 100 + c, color: 4, special: 'none' };
    b.cells[1][4].tile = { id: 200, color: 0, special: 'none' };
    b.cells[0][0].tile!.color = 1;
    b.cells[2][0].tile!.color = 2;
    const ev = b.clearPass([])!;
    expect(ev.created).toHaveLength(1);
    expect(ev.created[0].from).toHaveLength(4);
  });
});
