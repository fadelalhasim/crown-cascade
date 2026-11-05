import { describe, expect, it } from 'vitest';
import { Board, type Act, type Pos } from '../src/board';
import { HANDMADE_LEVELS, getLevel } from '../src/levels';
import { Rng } from '../src/rng';

/**
 * Plays every level with a greedy bot (one move ahead, no planning: weaker
 * than a person) and checks the game stays relaxed. Prints a table so the
 * moves in src/levels.ts can be tuned.
 */

const RUNS = 30;

/** One whole turn without animation: clears, falls, eggs, cascades. */
function resolve(b: Board, acts: Act[], swap: Pos[]): void {
  b.collect();
  for (let cascade = 0; cascade < 60; cascade++) {
    const ev = b.clearPass(acts, swap, cascade);
    if (!ev) break;
    b.collapse();
    for (let k = 0; k < 20 && b.collect().length; k++) b.collapse();
    acts = [];
    swap = [];
  }
  if (!b.findMove()) {
    b.shuffle();
    resolve(b, [], []);
  }
}

function value(b: Board, a: Pos, c: Pos, rng: Rng): number {
  b.swap(a, c);
  const acts = b.evaluateSwap(a, c);
  let v = -1;
  if (acts) {
    v = acts.length ? 40 : 0;
    const needColor = new Set(b.goals.filter((g) => g.type === 'color' && g.remaining > 0).map((g) => g.color));
    const need = (t: string) => b.goals.some((g) => g.type === t && g.remaining > 0);
    for (const g of b.findGroups([c, a])) {
      if (!g.cells.some(([r, k]) => (r === a[0] && k === a[1]) || (r === c[0] && k === c[1]))) continue;
      v += g.cells.length + (g.special !== 'none' ? 12 : 0);
      for (const [r, k] of g.cells) {
        if (needColor.has(g.color)) v += 3;
        const cell = b.cells[r][k];
        if (cell.grass && need('grass')) v += 4;
        if (cell.ice > 0) v += 2;
        if (!cell.carpet && need('carpet') && g.cells.some(([rr, kk]) => b.cells[rr][kk].carpet)) v += 3;
        for (const [dr, dk] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          if (!b.inside(r + dr, k + dk)) continue;
          const n = b.cells[r + dr][k + dk];
          if (n.box > 0 && n.jar < 0 && need('box')) v += 5;
          if (n.jar >= 0 && n.jar === g.color && need('jar')) v += 6;
          if (n.bubble && need('bubble')) v += 4;
        }
        if (need('items')) for (let rr = r - 1; rr >= 0; rr--) if (b.cells[rr][k].tile?.item) v += 8;
      }
    }
    v += a[0] * 0.05 + rng.next() * 0.5;
  }
  b.swap(a, c);
  return v;
}

/** Plays one level; returns the moves left at the win, or -1 for a loss. */
function play(id: number, seed: number): number {
  const def = getLevel(id);
  const b = new Board(def, new Rng(seed));
  const rng = new Rng(seed + 1);
  // Like a new player: two free hammers from level 2, used only to free a
  // golden egg stuck one row above the exit.
  let hammers = id >= 2 ? 2 : 0;
  for (let moves = def.moves; moves > 0; moves--) {
    if (hammers > 0 && b.goals.some((g) => g.type === 'items' && g.remaining > 0)) {
      for (let c = 0; c < b.cols && hammers > 0; c++) {
        const exitRow = b.cells.findIndex((row) => row[c].exit);
        if (exitRow > 0 && b.cells[exitRow - 1][c].tile?.item && b.cells[exitRow][c].tile && !b.cells[exitRow][c].tile!.item) {
          hammers--;
          resolve(b, [{ kind: 'hit', r: exitRow, c }], []);
        }
      }
      if (b.goalsDone()) return moves;
    }
    // Tap a booster if there is one; otherwise make the best swap.
    let tapped = false;
    for (let r = 0; r < b.rows && !tapped; r++) {
      for (let c = 0; c < b.cols && !tapped; c++) {
        const act = b.tapAct([r, c]);
        if (act) {
          resolve(b, [act], []);
          tapped = true;
        }
      }
    }
    if (!tapped) {
      let best: [Pos, Pos] | null = null;
      let bestV = -1;
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c < b.cols; c++) {
          for (const n of [[r, c + 1], [r + 1, c]] as Pos[]) {
            if (!b.canSwap([r, c], n)) continue;
            const v = value(b, [r, c], n, rng);
            if (v > bestV) {
              bestV = v;
              best = [[r, c], n];
            }
          }
        }
      }
      if (!best) return -1;
      b.swap(best[0], best[1]);
      resolve(b, b.evaluateSwap(best[0], best[1]) ?? [], [best[1], best[0]]);
    }
    if (b.goalsDone()) return moves - 1;
  }
  return -1;
}

describe('difficulty', () => {
  const last = HANDMADE_LEVELS + 20;
  const rows: string[] = [];
  const results: { id: number; winRate: number }[] = [];

  for (let id = 1; id <= last; id++) {
    let wins = 0;
    let left = 0;
    for (let i = 0; i < RUNS; i++) {
      const m = play(id, i * 7919 + id);
      if (m >= 0) {
        wins++;
        left += m;
      }
    }
    const winRate = wins / RUNS;
    results.push({ id, winRate });
    rows.push(
      `| ${id} | ${getLevel(id).moves} | ${Math.round(winRate * 100)}% | ${wins ? (left / wins).toFixed(1) : '-'} |`,
    );
  }

  it('prints the table', () => {
    console.log(['| Level | Moves | Bot win rate | Avg moves left |', '|---:|---:|---:|---:|', ...rows].join('\n'));
  });

  it('every level is comfortable: even the greedy bot wins most of the time', () => {
    for (const r of results) expect(r.winRate, `level ${r.id}`).toBeGreaterThanOrEqual(0.7);
  });
});
