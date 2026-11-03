import { describe, expect, it } from 'vitest';
import { Board, type Pos } from '../src/board';
import { chooseHint } from '../src/hint';
import { getLevel } from '../src/levels';
import { Rng } from '../src/rng';
import { resolveSwap } from '../src/turn';

const snapshot = (b: Board) => JSON.stringify(b.cells);

/** True if the hint is a move the game accepts. */
function valid(b: Board, [a, to]: [Pos, Pos]): boolean {
  if (a[0] === to[0] && a[1] === to[1]) return b.tapAct(a) !== null;
  if (!b.canSwap(a, to)) return false;
  b.swap(a, to);
  const ok = b.evaluateSwap(a, to) !== null;
  b.swap(a, to);
  return ok;
}

/** Does any swap on this board create a special? */
function canCreateSpecial(b: Board): boolean {
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      for (const n of [[r, c + 1], [r + 1, c]] as Pos[]) {
        if (!b.inside(n[0], n[1]) || !b.canSwap([r, c], n)) continue;
        const ta = b.tileAt([r, c])!;
        const tb = b.tileAt(n)!;
        if (ta.special !== 'none' || tb.special !== 'none') continue;
        b.swap([r, c], n);
        const made = b.findGroups([[r, c], n]).some((g) => g.special !== 'none');
        b.swap([r, c], n);
        if (made) return true;
      }
    }
  }
  return false;
}

describe('hint', () => {
  it('is always a valid move, leaves the board untouched, and plays through the real move', () => {
    for (let id = 1; id <= 30; id++) {
      const b = new Board(getLevel(id), new Rng(id * 31));
      for (let move = 0; move < 12; move++) {
        const before = snapshot(b);
        const h = chooseHint(b);
        expect(h, `level ${id} move ${move}`).not.toBeNull();
        expect(snapshot(b)).toBe(before);
        expect(valid(b, h!), `level ${id} move ${move}: ${JSON.stringify(h)}`).toBe(true);
        // Play the hint itself, so later boards follow from real moves.
        const [a, to] = h!;
        if (a[0] === to[0] && a[1] === to[1]) break; // a tap: stop here (resolveSwap is for swaps)
        expect(resolveSwap(b, a, to)?.valid).toBe(true);
      }
    }
  });

  it('is deterministic: the same seed gives the same hint', () => {
    for (let id = 1; id <= 20; id++) {
      const a = chooseHint(new Board(getLevel(id), new Rng(99 + id)));
      const b = chooseHint(new Board(getLevel(id), new Rng(99 + id)));
      expect(a).toEqual(b);
    }
  });

  it('prefers a move that makes a special when one exists', () => {
    let checked = 0;
    for (let seed = 1; seed <= 300 && checked < 25; seed++) {
      const b = new Board(getLevel(2), new Rng(seed));
      if (!canCreateSpecial(b)) continue;
      checked++;
      const [a, to] = chooseHint(b)!;
      b.swap(a, to);
      const made = b.findGroups([a, to]).some((g) => g.special !== 'none');
      b.swap(a, to);
      expect(made, `seed ${seed}`).toBe(true);
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('suggests a combo when two specials sit side by side', () => {
    const b = new Board(getLevel(1), new Rng(5));
    for (const [c, s] of [[2, 'bomb'], [3, 'rocketH']] as const) {
      const t = b.cells[4][c].tile!;
      t.special = s;
      t.color = -1;
    }
    expect(chooseHint(b)).toEqual([
      [4, 2],
      [4, 3],
    ]);
  });
});

describe('hint in a game', () => {
  it("a tutorial's move nudges its own tiles soon after a touch; a held board does not", async () => {
    const { installFakeDom } = await import('./helpers/fakeDom');
    const { Renderer } = await import('../src/render');
    const { Game } = await import('../src/game');
    const { FEEL } = await import('../src/feel/feelConfig');
    const anything = (): unknown => new Proxy(() => {}, { get: (_t, p) => (p === 'then' ? undefined : anything()), apply: () => undefined });
    const view = new Renderer(installFakeDom());
    const game = new Game(getLevel(2), view, anything() as never, anything() as never, [], new Rng(8));
    const tick = (s: number) => {
      for (let t = 0; t < s; t += 1 / 60) game.update(view.frame(1 / 60));
    };
    const [a, b] = chooseHint(game.board)!;
    game.lock = { a, b };
    tick(FEEL.hint.lessonAfter + 0.2);
    expect(view.hint).toEqual([a, b]);
    game.onPress([0, 0]);
    expect(view.hint).toBeNull();
    tick(FEEL.hint.lessonAfter + 0.2);
    expect(view.hint).toEqual([a, b]);
    // A "look" step holds everything: nothing nudges.
    game.onPress([0, 0]);
    game.lock = null;
    game.lockAll = true;
    tick(FEEL.hint.after + 0.2);
    expect(view.hint).toBeNull();
  });

  it('appears after the idle delay, never while a move plays, and any touch cancels it', async () => {
    const { installFakeDom } = await import('./helpers/fakeDom');
    const { Renderer } = await import('../src/render');
    const { Game } = await import('../src/game');
    const { FEEL } = await import('../src/feel/feelConfig');
    const anything = (): unknown => new Proxy(() => {}, { get: (_t, p) => (p === 'then' ? undefined : anything()), apply: () => undefined });
    const view = new Renderer(installFakeDom());
    const game = new Game(getLevel(2), view, anything() as never, anything() as never, [], new Rng(8));
    const tick = (s: number) => {
      for (let t = 0; t < s; t += 1 / 60) game.update(view.frame(1 / 60));
    };
    tick(1);
    expect(view.hint).toBeNull();
    tick(FEEL.hint.after + 0.2);
    expect(view.hint).toEqual(chooseHint(game.board));
    game.onPress([0, 0]);
    expect(view.hint).toBeNull();
    // While a move plays, no hint appears however long it takes.
    tick(FEEL.hint.after + 0.2);
    const [a, to] = view.hint!;
    game.onSwipe(a, to);
    expect(view.hint).toBeNull();
    let sawHintWhileBusy = false;
    for (let k = 0; k < 600 && game.busy; k++) {
      game.update(view.frame(1 / 60));
      if (view.hint) sawHintWhileBusy = true;
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(sawHintWhileBusy).toBe(false);
  });
});
