import { describe, expect, it } from 'vitest';
import type { Sfx } from '../src/audio';
import { Game, type GameUI } from '../src/game';
import { getLevel } from '../src/levels';
import type { PlayHooks, Renderer } from '../src/render';
import { Rng } from '../src/rng';
import type { MoveEvent } from '../src/turn';

/** A view that either plays every event (calling the hooks) or skips them all. */
function fakeView(skip: boolean): Renderer {
  return {
    setBoard() {},
    hint: null,
    selected: null,
    bigText() {},
    celebrate() {},
    wait: async () => {},
    skip() {},
    async play(events: MoveEvent[], hooks: PlayHooks = {}) {
      if (skip) {
        hooks.skipped?.(events);
        return;
      }
      for (const e of events) {
        if (e.type === 'pass') hooks.pass?.(e);
        if (e.type === 'collect') hooks.collect?.(e);
        if (e.type === 'convert') e.tiles.forEach((_, k) => hooks.convert?.(k));
      }
    },
  } as unknown as Renderer;
}

const sfx = new Proxy({}, { get: () => () => {} }) as Sfx;

async function finish(skip: boolean): Promise<{ score: number; shown: number; stars: number }> {
  let stars = -1;
  const ui: GameUI = { hud() {}, banner() {}, boosterUsed() {}, chest() {}, lose() {}, win: (_g, s) => (stars = s) };
  const g = new Game(getLevel(3), fakeView(skip), sfx, ui, [], new Rng(42));
  // Pretend the goals were just finished with 9 moves left.
  for (const goal of g.board.goals) goal.remaining = 0;
  g.moves = 9;
  await (g as unknown as { victory(): Promise<void> }).victory();
  return { score: g.score, shown: g.shownScore, stars };
}

describe('win bonus', () => {
  it('skipping the bonus gives exactly the same final score as watching it', async () => {
    const full = await finish(false);
    const skipped = await finish(true);
    expect(full.score).toBeGreaterThan(9 * 100);
    expect(skipped.score).toBe(full.score);
    expect(skipped.shown).toBe(full.shown);
    expect(full.shown).toBe(full.score);
    expect(skipped.stars).toBe(full.stars);
  });
});
