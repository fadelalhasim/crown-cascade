import { describe, expect, it } from 'vitest';
import { Board, type Pos } from '../src/board';
import { getLevel } from '../src/levels';
import { Rng } from '../src/rng';
import { decode, defaults, SAVE_VERSION } from '../src/save';
import {
  COMBO_SCRIPT,
  LEVEL_SCRIPTS,
  findCombo,
  findMakeMove,
  findSpecial,
  scriptsFor,
  seenBefore,
  tutorialSeed,
} from '../src/tutorial';
import { installFakeDom } from './helpers/fakeDom';
import { Renderer } from '../src/render';
import { Game } from '../src/game';

const ids = (def: number, seen: string[] = []) => scriptsFor(getLevel(def), seen).map((s) => s.id);

/** A do-nothing stand-in for Sfx / GameUI. */
const anything = (): unknown => new Proxy(() => {}, { get: (_t, p) => (p === 'then' ? undefined : anything()), apply: () => undefined });

describe('tutorial scripts', () => {
  it('each level start runs its obstacle intros, then its own lesson, skipping seen ones', () => {
    expect(ids(1)).toEqual(['level:1']);
    expect(ids(2)).toEqual(['level:2']);
    expect(ids(3)).toEqual(['obs:b']);
    expect(ids(4)).toEqual(['obs:g']);
    expect(ids(6)).toEqual(['obs:i']);
    expect(ids(7)).toEqual(['obs:b', 'obs:B', 'level:7']);
    expect(ids(7, ['obs:b', 'obs:B'])).toEqual(['level:7']);
    expect(ids(9)).toEqual(['obs:*']);
    expect(ids(1, ['level:1'])).toEqual([]);
    expect(ids(11)).toEqual([]);
  });

  it('special lessons find a board that offers their move (deterministically, level data untouched)', () => {
    for (const [id, kind] of [
      [2, 'rocket'],
      [5, 'bomb'],
      [7, 'propeller'],
      [8, 'light'],
    ] as const) {
      const def = getLevel(id);
      const before = JSON.stringify(def);
      const seed = tutorialSeed(def, [LEVEL_SCRIPTS[id]], []);
      expect(seed, `level ${id}`).not.toBeNull();
      expect(tutorialSeed(def, [LEVEL_SCRIPTS[id]], [])).toBe(seed);
      expect(JSON.stringify(def)).toBe(before);
      const b = new Board(def, new Rng(seed!));
      const move = findMakeMove(b, kind)!;
      expect(move).not.toBeNull();
      b.swap(move[0], move[1]);
      expect(b.findGroups(move).some((g) => (kind === 'rocket' ? g.special.startsWith('rocket') : g.special === kind))).toBe(true);
    }
    // Lessons that need nothing special keep the normal random seed.
    expect(tutorialSeed(getLevel(1), [LEVEL_SCRIPTS[1]], [])).toBeNull();
  });

  it('the search accounts for pre-level boosters placed on the board', () => {
    const def = getLevel(2);
    const seed = tutorialSeed(def, [LEVEL_SCRIPTS[2]], ['bomb']);
    const b = new Board(def, new Rng(seed!));
    b.placeBoosters(['bomb']);
    expect(findSpecial(b, 'bomb')).not.toBeNull();
    expect(findMakeMove(b, 'rocket')).not.toBeNull();
  });

  it('a whole lesson plays through the game under its input lock (rocket: make it, then tap it)', async () => {
    const def = getLevel(2);
    const view = new Renderer(installFakeDom());
    const ui = anything() as never;
    const game = new Game(def, view, anything() as never, ui, [], new Rng(tutorialSeed(def, [LEVEL_SCRIPTS[2]], [])!));
    const play = async () => {
      for (let k = 0; k < 3000 && game.busy; k++) {
        view.frame(1 / 60);
        await Promise.resolve();
        await Promise.resolve();
      }
    };
    const [make, use] = LEVEL_SCRIPTS[2].steps;
    const s1 = make(game.board)!;
    expect(s1.kind).toBe('swap');
    if (s1.kind !== 'swap') return;
    game.lock = { a: s1.a, b: s1.b };
    // Anything else is refused: no move spent.
    const other = findOtherSwap(game.board, s1.a, s1.b);
    game.onSwipe(other[0], other[1]);
    expect(game.busy).toBe(false);
    expect(game.moves).toBe(def.moves);
    game.onSwipe(s1.b, s1.a); // either direction
    expect(game.busy).toBe(true);
    await play();
    expect(game.moves).toBe(def.moves - 1);
    const s2 = use(game.board)!;
    expect(s2.kind).toBe('tap');
    if (s2.kind !== 'tap') return;
    expect(game.board.tileAt(s2.p)!.special).toMatch(/^rocket/);
    game.lock = { a: s2.p, b: s2.p };
    game.onTap([s2.p[0], (s2.p[1] + 1) % game.board.cols]); // elsewhere: refused
    expect(game.busy).toBe(false);
    game.onTap(s2.p);
    expect(game.busy).toBe(true);
    await play();
    expect(game.moves).toBe(def.moves - 2);
  });

  it('a lock-all (a "look" step) refuses every board input', () => {
    const view = new Renderer(installFakeDom());
    const game = new Game(getLevel(1), view, anything() as never, anything() as never, [], new Rng(4));
    game.lockAll = true;
    const [a, b] = findOtherSwap(game.board, [-1, -1], [-1, -1]);
    game.onSwipe(a, b);
    game.onTap(a);
    expect(game.busy).toBe(false);
    expect(game.moves).toBe(getLevel(1).moves);
  });

  it('the combo lesson points at two specials side by side', () => {
    const b = new Board(getLevel(10), new Rng(3));
    expect(findCombo(b)).toBeNull();
    for (const [c, s] of [[2, 'bomb'], [3, 'propeller']] as const) {
      const t = b.cells[1][c].tile!;
      t.special = s;
      t.color = -1;
    }
    const step = COMBO_SCRIPT.steps[0](b)!;
    expect(step).toMatchObject({ kind: 'swap', a: [1, 2], b: [1, 3] });
  });
});

/** Any valid plain swap other than a↔b. */
function findOtherSwap(b: Board, x: Pos, y: Pos): [Pos, Pos] {
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c + 1 < b.cols; c++) {
      const p: Pos = [r, c];
      const q: Pos = [r, c + 1];
      const same = (u: Pos, v: Pos) => u[0] === v[0] && u[1] === v[1];
      if ((same(p, x) && same(q, y)) || (same(p, y) && same(q, x)) || !b.canSwap(p, q)) continue;
      b.swap(p, q);
      const ok = b.findGroups([p, q]).length > 0;
      b.swap(p, q);
      if (ok) return [p, q];
    }
  }
  throw new Error('no other move');
}

describe('save v3: tutorials', () => {
  it('a fresh player has seen nothing', () => {
    expect(defaults().tutorials).toEqual([]);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(3);
  });

  it('a v2 player keeps all progress and never sees lessons for levels already passed', () => {
    const v2 = {
      version: 2,
      level: 10,
      levelStars: { 1: 3, 2: 2 },
      coins: 1234,
      seenObstacles: ['i'],
      seenTips: ['hammer', 'rocket'],
      boosters: { hammer: 4 },
      tasks: ['ground'],
    };
    const d = decode(JSON.stringify(v2));
    expect(d.version).toBe(SAVE_VERSION);
    expect(d.level).toBe(10);
    expect(d.coins).toBe(1234);
    expect(d.levelStars).toEqual({ 1: 3, 2: 2 });
    expect(d.boosters.hammer).toBe(4);
    expect(d.tasks).toEqual(['ground']);
    expect(d.seenObstacles).toEqual(['i']);
    for (const id of ['level:1', 'level:2', 'level:5', 'level:7', 'level:8', 'obs:b', 'obs:B', 'obs:g', 'obs:i', 'obs:*', 'combo', 'booster:hammer', 'booster:rocket']) {
      expect(d.tutorials, id).toContain(id);
    }
    // Lessons ahead of the player are still to come.
    expect(d.tutorials).not.toContain('obs:I');
    expect(d.tutorials).not.toContain('obs:c');
    // Level 10's own obstacles (crates, grass) were taught on earlier levels.
    expect(scriptsFor(getLevel(10), d.tutorials).map((s) => s.id)).toEqual([]);
    expect(seenBefore(2, (id) => getLevel(id).layout)).toEqual(['level:1']);
  });

  it('a first-version save migrates through v2 to v3', () => {
    const d = decode(JSON.stringify({ level: 3, stars: 1, coins: 50 }));
    expect(d.version).toBe(SAVE_VERSION);
    expect(d.level).toBe(3);
    expect(d.tutorials.sort()).toEqual(['level:1', 'level:2']);
  });

  it('v3 documents round-trip; bad tutorial data falls back to none', () => {
    const d = defaults();
    d.tutorials = ['level:1', 'obs:b', 'level:1'];
    expect(decode(JSON.stringify(d)).tutorials).toEqual(['level:1', 'obs:b']);
    expect(decode(JSON.stringify({ ...defaults(), tutorials: 'oops' })).tutorials).toEqual([]);
    expect(decode(JSON.stringify({ ...defaults(), tutorials: [1, 'combo', null] })).tutorials).toEqual(['combo']);
  });
});

describe('bubble and jar lessons', () => {
  it('first encounter: look at the obstacle, then try a real move on a board that offers it', async () => {
    const { Board } = await import('../src/board');
    const { Rng } = await import('../src/rng');
    const { getLevel } = await import('../src/levels');
    const { scriptsFor, tutorialSeed, bubbleMove, jarMove, newObstacles } = await import('../src/tutorial');
    for (const [id, ch, move] of [
      [13, 'o', bubbleMove],
      [16, '0', jarMove],
    ] as const) {
      const def = getLevel(id);
      expect(newObstacles(def, []).map((o) => o.ch)).toContain(ch);
      expect(newObstacles(def, [`obs:${ch}`]).map((o) => o.ch)).not.toContain(ch);
      const scripts = scriptsFor(def, []).filter((s) => s.id === `obs:${ch}`);
      expect(scripts).toHaveLength(1);
      expect(scripts[0].steps).toHaveLength(2);
      const seed = tutorialSeed(def, scripts, []);
      expect(seed, `level ${id}`).not.toBeNull();
      const b = new Board(def, new Rng(seed!));
      expect(scripts[0].steps[0](b)?.kind).toBe('look');
      const step = scripts[0].steps[1](b);
      expect(step?.kind).toBe('swap');
      expect(move(b)).not.toBeNull();
      // Seen once: never again (unless the player resets lessons in settings).
      expect(scriptsFor(def, [`obs:${ch}`]).some((s) => s.id === `obs:${ch}`)).toBe(false);
    }
  });
});
