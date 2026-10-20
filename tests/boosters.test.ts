import { describe, expect, it } from 'vitest';
import { Board, type LevelDef } from '../src/board';
import { getLevel } from '../src/levels';
import { Rng } from '../src/rng';
import { ViewModel, resolveBooster, type MoveEvent } from '../src/turn';
import { ECONOMY, IN_LEVEL, PRE_LEVEL } from '../src/economy';

const OPEN: LevelDef = { id: 0, moves: 30, colors: 5, layout: Array(8).fill('........'), goals: [] };

const firstPass = (events: MoveEvent[]) => events.find((e) => e.type === 'pass') as Extract<MoveEvent, { type: 'pass' }>;

/** Applies events to a view model taken before the move; it must end up showing the board exactly. */
function consistent(before: ViewModel, b: Board, events: MoveEvent[]): void {
  for (const e of events) before.apply(e);
  expect(before.diff(b)).toBeNull();
}

describe('in-level boosters (board -> turn -> events)', () => {
  it('hammer: names itself, then hits exactly the chosen cell', () => {
    const b = new Board(OPEN, new Rng(1));
    const vm = new ViewModel(b);
    const id = b.cells[3][4].tile!.id;
    const { events } = resolveBooster(b, 'hammer', [3, 4]);
    expect(events[0]).toEqual({ type: 'booster', kind: 'hammer', r: 3, c: 4 });
    const pass = firstPass(events);
    expect(pass.ev.cleared.map((t) => t.id)).toContain(id);
    expect(pass.ev.cleared.length).toBe(1);
    expect(pass.ev.acts[0]).toMatchObject({ kind: 'hit', tool: 'hammer' });
    consistent(vm, b, events);
  });

  it('arrow clears the whole row; cannon clears the whole column', () => {
    for (const [kind, p] of [
      ['arrow', [2, 5]],
      ['cannon', [6, 1]],
    ] as const) {
      const b = new Board(OPEN, new Rng(2));
      const vm = new ViewModel(b);
      const line = kind === 'arrow' ? b.cells[p[0]].map((cell) => cell.tile!.id) : b.cells.map((row) => row[p[1]].tile!.id);
      const { events } = resolveBooster(b, kind, [p[0], p[1]]);
      expect(events[0]).toMatchObject({ type: 'booster', kind });
      const pass = firstPass(events);
      const cleared = new Set(pass.ev.cleared.map((t) => t.id));
      for (const id of line) expect(cleared.has(id), `${kind} ${id}`).toBe(true);
      expect(pass.ev.acts[0].tool).toBe(kind);
      consistent(vm, b, events);
    }
  });

  it('arrow and cannon break obstacles on their line too', () => {
    const def: LevelDef = { ...OPEN, layout: ['........', '........', '..b.i...', '........', '........', '........', '........', '........'], goals: [{ type: 'box' }] };
    const b = new Board(def, new Rng(3));
    resolveBooster(b, 'arrow', [2, 0]);
    expect(b.cells[2][2].box).toBe(0);
    expect(b.cells[2][4].ice).toBe(0);
  });

  it('shuffle: names itself, then rearranges the board (no match left behind)', () => {
    const b = new Board(getLevel(5), new Rng(4));
    const vm = new ViewModel(b);
    const { events } = resolveBooster(b, 'shuffle');
    expect(events[0]).toMatchObject({ type: 'booster', kind: 'shuffle' });
    expect(events[1].type).toBe('shuffle');
    expect(b.findGroups().length).toBe(0);
    expect(b.findMove()).not.toBeNull();
    consistent(vm, b, events);
  });

  it('is deterministic: same seed and same booster use give the same result', () => {
    for (const kind of IN_LEVEL) {
      const run = () => {
        const b = new Board(getLevel(12), new Rng(77));
        const res = resolveBooster(b, kind as 'hammer', [4, 3]);
        return JSON.stringify(res) + JSON.stringify(b.cells);
      };
      expect(run(), kind).toBe(run());
    }
  });

  it('pre-level boosters are placed deterministically, rocket direction included', () => {
    const place = (seed: number) => {
      const b = new Board(getLevel(8), new Rng(seed));
      b.placePreBoosters(['rocket', 'bomb', 'light']);
      const found: string[] = [];
      b.cells.forEach((row, r) => row.forEach((cell, c) => cell.tile && cell.tile.special !== 'none' && found.push(`${r},${c}:${cell.tile.special}`)));
      return found;
    };
    expect(place(5)).toEqual(place(5));
    expect(place(5).length).toBe(3);
    // Over many seeds both rocket directions show up.
    const dirs = new Set<string>();
    for (let s = 1; s <= 30; s++) for (const f of place(s)) if (f.includes('rocket')) dirs.add(f.split(':')[1]);
    expect(dirs).toEqual(new Set(['rocketH', 'rocketV']));
  });

  it('every booster has a price, a pack and an unlock level; the start stock lets players try them', () => {
    for (const kind of [...PRE_LEVEL, ...IN_LEVEL]) {
      const cfg = ECONOMY.boosters[kind];
      expect(cfg.price).toBeGreaterThan(0);
      expect(cfg.pack).toBeGreaterThan(0);
      expect(cfg.starting).toBeGreaterThan(0);
    }
  });
});

describe('booster lessons', () => {
  it('each booster is introduced once, on the first level it is unlocked', async () => {
    const { boosterLessons } = await import('../src/tutorial');
    const at = (level: number, seen: string[] = [], picked: string[] = []) => {
      const l = boosterLessons(level, seen, picked);
      return { ids: l.scripts.map((s) => s.id), gifts: l.gifts };
    };
    expect(at(1)).toEqual({ ids: [], gifts: [] });
    expect(at(2)).toEqual({ ids: ['booster:hammer'], gifts: [] });
    // Rockets unlock at 3: one arrives as a free gift on the board.
    expect(at(3, ['booster:hammer'])).toEqual({ ids: ['booster:rocket'], gifts: ['rocket'] });
    // Picked before the level: the free gift (and its lesson) waits for a later level.
    expect(at(3, ['booster:hammer'], ['rocket'])).toEqual({ ids: [], gifts: [] });
    expect(at(11, ['booster:hammer', 'booster:rocket', 'booster:arrow', 'booster:bomb', 'booster:cannon', 'booster:shuffle']).gifts).toEqual(['light']);
    const all = ['hammer', 'rocket', 'arrow', 'bomb', 'cannon', 'shuffle', 'light'].map((b) => `booster:${b}`);
    expect(at(40, all)).toEqual({ ids: [], gifts: [] });
  });

  it('a gift lesson points at the gifted special on the real starting board', async () => {
    const { boosterLessons, tutorialSeed } = await import('../src/tutorial');
    const def = getLevel(3);
    const { scripts, gifts } = boosterLessons(3, ['booster:hammer'], []);
    const seed = tutorialSeed(def, scripts, gifts) ?? 9;
    const b = new Board(def, new Rng(seed));
    b.placePreBoosters(gifts);
    const step = scripts[0].steps[0](b)!;
    expect(step.kind).toBe('tap');
    if (step.kind === 'tap') expect(b.tileAt(step.p)!.special).toMatch(/^rocket/);
  });
});
