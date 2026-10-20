import { describe, expect, it } from 'vitest';
import { ECONOMY, offerPrice } from '../src/economy';
import { Game, type GameUI } from '../src/game';
import { getLevel } from '../src/levels';
import { Rng } from '../src/rng';
import { Renderer } from '../src/render';
import { installFakeDom } from './helpers/fakeDom';
import type { Pos } from '../src/board';
import type { Sfx } from '../src/audio';

const sfx = new Proxy({}, { get: () => () => {} }) as Sfx;

describe('out of moves', () => {
  it('the +moves offer gets dearer each time in the same level (first price unchanged)', () => {
    expect(offerPrice(0)).toBe(ECONOMY.extraMovesPrice);
    expect(offerPrice(0)).toBe(100);
    expect(offerPrice(1)).toBe(150);
    expect(offerPrice(2)).toBe(250);
    expect(offerPrice(7)).toBe(250);
    for (let k = 1; k < 5; k++) expect(offerPrice(k)).toBeGreaterThanOrEqual(offerPrice(k - 1));
  });

  it('continuing keeps the exact board, score and goals, and counts the continue', async () => {
    let lost = 0;
    const ui: GameUI = { hud() {}, boosterUsed() {}, chest() {}, win() {}, lose: () => lost++ };
    const view = new Renderer(installFakeDom());
    const g = new Game(getLevel(4), view, sfx, ui, [], new Rng(21));
    g.moves = 1;
    const move = g.board.findMove()!;
    const [a, b] = move as [Pos, Pos];
    if (a[0] === b[0] && a[1] === b[1]) g.onTap(a);
    else g.onSwipe(a, b);
    for (let k = 0; k < 4000 && g.busy; k++) {
      view.frame(1 / 60);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(g.moves).toBe(0);
    expect(g.board.goalsDone()).toBe(false);
    expect(g.ended).toBe(true);
    expect(lost).toBe(1);
    const board = JSON.stringify(g.board.cells);
    const goals = JSON.stringify(g.board.goals);
    const score = g.score;
    g.addMoves(ECONOMY.extraMoves);
    expect(g.ended).toBe(false);
    expect(g.moves).toBe(ECONOMY.extraMoves);
    expect(g.continues).toBe(1);
    expect(JSON.stringify(g.board.cells)).toBe(board);
    expect(JSON.stringify(g.board.goals)).toBe(goals);
    expect(g.score).toBe(score);
    expect(offerPrice(g.continues)).toBe(150);
    // And play goes on: the next move is accepted.
    const next = g.board.findMove()!;
    if (next[0][0] === next[1][0] && next[0][1] === next[1][1]) g.onTap(next[0]);
    else g.onSwipe(next[0], next[1]);
    expect(g.busy).toBe(true);
  });
});
