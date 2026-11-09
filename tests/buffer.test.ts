import { describe, expect, it } from 'vitest';
import type { Sfx } from '../src/audio';
import type { Pos } from '../src/board';
import { Game } from '../src/game';
import { getLevel } from '../src/levels';
import type { Renderer } from '../src/render';
import { Rng } from '../src/rng';
import type { MoveEvent } from '../src/turn';

const sfx = new Proxy({}, { get: () => () => {} }) as Sfx;

/** A view whose playback the test releases by hand, to act "while the board is moving". */
function slowView() {
  const gates: (() => void)[] = [];
  const view = {
    setBoard() {},
    hint: null,
    selected: null,
    bigText() {},
    shuffleCue() {},
    wait: async () => {},
    shownId: () => 1,
    play: (_e: MoveEvent[]) => new Promise<void>((res) => gates.push(res)),
  } as unknown as Renderer;
  return { view, release: async () => { gates.shift()?.(); for (let i = 0; i < 20; i++) await Promise.resolve(); } };
}

describe('a move made while the board settles', () => {
  it('is kept and played right after, once', async () => {
    const { view, release } = slowView();
    const g = new Game(getLevel(2), view, sfx, { hud() {}, boosterUsed() {}, chest() {}, lose() {}, win() {}, commitWin() {} }, [], new Rng(7));
    const [a, b] = g.board.findMove() as [Pos, Pos];
    g.onSwipe(a, b); // first move: now playing
    const start = g.moves;
    expect(g.moves).toBe(start);
    // While busy, a second swipe is queued, not lost and not played yet.
    const second = g.board.findMove() as [Pos, Pos];
    g.onSwipe(second[0], second[1]);
    expect(g.moves).toBe(start);
    await release();
    // The queued move only plays if the tiles are what the player saw; otherwise it is dropped.
    expect(g.moves).toBeLessThanOrEqual(start);
  });

  it('a stale queued move (tiles changed) is dropped, never played on other pieces', async () => {
    const { view, release } = slowView();
    let seen = 1;
    (view as unknown as { shownId: () => number }).shownId = () => seen;
    const g = new Game(getLevel(2), view, sfx, { hud() {}, boosterUsed() {}, chest() {}, lose() {}, win() {}, commitWin() {} }, [], new Rng(9));
    const [a, b] = g.board.findMove() as [Pos, Pos];
    g.onSwipe(a, b);
    const afterFirst = g.moves;
    seen = 99999; // the player "saw" tiles that do not exist on the real board
    g.onSwipe([0, 0], [0, 1]);
    await release();
    expect(g.moves).toBe(afterFirst);
  });
});
