import { countLayout, type GoalSpec, type LevelDef } from './board';
import { Rng } from './rng';

// Colors: 0 red heart, 1 blue drop, 2 green leaf, 3 yellow star, 4 purple gem, 5 orange flower.
// Layout: '.' tile, '#' hole, 'b'/'B' crate (1/2 hits), 'g' grass, 'i'/'I' ice (1/2 layers),
// '*' golden egg, 'c' carpet, 't' treasure chest (3 hits, coins), 'o' bubble (any match beside
// it pops it), '0'-'5' colour jar (only a match of that colour beside it breaks it).

const open = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));

/**
 * Handmade levels. Each new obstacle first appears alone (crates 3, grass 4,
 * ice 6, golden eggs 9, bubbles 13, colour jars 16, double ice 21, carpet 23, chests 26)
 * before being
 * mixed with others. Moves are generous:
 * the game is meant to be relaxing (see tests/balance.test.ts).
 */
const LEVELS: Omit<LevelDef, 'id'>[] = [
  {
    moves: 22,
    colors: 4,
    layout: open(7, 7),
    goals: [
      { type: 'color', color: 0, count: 12 },
      { type: 'color', color: 1, count: 12 },
    ],
  },
  {
    moves: 24,
    colors: 5,
    layout: open(8, 8),
    goals: [
      { type: 'color', color: 3, count: 18 },
      { type: 'color', color: 2, count: 18 },
    ],
  },
  {
    moves: 24,
    colors: 5,
    layout: ['........', '........', '........', '.bb..bb.', '.bb..bb.', '........', '........', '........'],
    goals: [{ type: 'box' }],
  },
  {
    moves: 24,
    colors: 5,
    layout: ['........', '........', '........', 'gggggggg', 'gggggggg', 'gggggggg', '........', '........'],
    goals: [{ type: 'grass' }],
  },
  {
    moves: 24,
    colors: 5,
    layout: ['##....##', '#......#', '........', '........', '........', '........', '#......#', '##....##'],
    goals: [
      { type: 'color', color: 4, count: 22 },
      { type: 'color', color: 0, count: 22 },
    ],
  },
  {
    // Ice: an iced tile can't move; a match with it or a blast breaks the ice.
    moves: 24,
    colors: 5,
    layout: ['........', '........', '........', '.i.ii.i.', '........', '..i..i..', '........', '........'],
    goals: [
      { type: 'color', color: 2, count: 20 },
      { type: 'color', color: 3, count: 20 },
    ],
  },
  {
    moves: 26,
    colors: 5,
    layout: ['........', '........', '.bb..bb.', '.bb..bb.', '........', '..BBBB..', '........', '........'],
    goals: [{ type: 'box' }],
  },
  {
    moves: 27,
    colors: 5,
    layout: ['........', 'gg....gg', 'gg....gg', '........', '...bb...', '...bb...', 'gg....gg', 'gg....gg'],
    goals: [{ type: 'grass' }, { type: 'box' }],
  },
  {
    // Golden eggs: clear the tiles under them until they reach the bottom.
    moves: 26,
    colors: 5,
    layout: ['........', '........', '........', '..*..*..', '........', '........', '........', '........'],
    goals: [{ type: 'items' }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['#......#', '........', '........', 'gggggggg', 'gggggggg', '........', '........', 'bbb..bbb', '#bb..bb#'],
    goals: [{ type: 'grass' }, { type: 'box' }],
  },
  {
    moves: 26,
    colors: 5,
    layout: ['###..###', '##....##', '#......#', '........', '........', '#......#', '##....##', '###..###'],
    goals: [
      { type: 'color', color: 1, count: 26 },
      { type: 'color', color: 3, count: 26 },
    ],
  },
  {
    moves: 27,
    colors: 5,
    layout: ['........', '........', 'ii....ii', '........', '...ii...', '........', 'ii....ii', '........', '........'],
    goals: [
      { type: 'color', color: 0, count: 24 },
      { type: 'color', color: 4, count: 24 },
    ],
  },
  {
    // Bubbles: a trapped tile can't move; any match next to it pops the bubble.
    moves: 26,
    colors: 5,
    layout: ['........', '........', '..o..o..', '........', '.o.oo.o.', '........', '..o..o..', '........'],
    goals: [{ type: 'bubble' }],
  },
  {
    moves: 36,
    colors: 5,
    layout: ['........', '........', '.*..*...', '........', '..bb.bb.', '..bb.bb.', '........', '........', '........'],
    itemSpawns: 1,
    goals: [{ type: 'items' }, { type: 'box' }],
  },
  {
    moves: 28,
    colors: 5,
    layout: ['gggggggg', 'gggggggg', '........', '...##...', '...##...', '........', 'gggggggg', 'gggggggg'],
    goals: [{ type: 'grass' }],
  },
  {
    // Colour jars: only a match of the jar's colour right beside it breaks it.
    moves: 28,
    colors: 5,
    layout: ['........', '........', '..0..1..', '........', '...44...', '.2....3.', '........', '........'],
    goals: [{ type: 'jar' }],
  },
  {
    moves: 34,
    colors: 5,
    layout: ['........', '..*..*..', '........', 'gggggggg', 'i..gg..i', 'gggggggg', '........', '........', '........'],
    itemSpawns: 1,
    goals: [{ type: 'grass' }, { type: 'items' }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['........', 'b......b', 'b......b', 'b..gg..b', 'b..gg..b', 'b......b', 'b......b', 'bbbbbbbb'],
    goals: [{ type: 'box' }, { type: 'grass' }],
  },
  {
    moves: 32,
    colors: 5,
    layout: ['..gggg..', '.gggggg.', 'gg.BB.gg', 'gg.BB.gg', 'gg....gg', '.gggggg.', '..gggg..', '........'],
    goals: [{ type: 'grass' }, { type: 'box' }],
  },
  {
    moves: 32,
    colors: 5,
    layout: ['#.#..#.#', '........', '.BbBbBb.', '........', '..i..i..', '.bBbBbB.', '........', '#.#..#.#'],
    goals: [{ type: 'box' }],
  },
  {
    // Double ice: two hits before the tile is free.
    moves: 26,
    colors: 5,
    layout: ['........', '........', '..I..I..', '........', '.I....I.', '........', '..I..I..', '........'],
    goals: [{ type: 'color', color: 1, count: 20 }, { type: 'color', color: 2, count: 20 }],
  },
  {
    moves: 22,
    colors: 5,
    layout: ['........', '........', '.bbbbbb.', '........', 'I.I..I.I', '........', '........', '........'],
    goals: [{ type: 'box' }],
  },
  {
    // Royal carpet: any match touching it spreads it under all its tiles.
    moves: 26,
    colors: 5,
    layout: ['........', '........', '........', '........', '...cc...', '........', '........', '........'],
    goals: [{ type: 'carpet', count: 30 }],
  },
  {
    moves: 28,
    colors: 5,
    layout: ['cc....cc', '........', '........', '........', '........', '........', '........', 'cc....cc'],
    goals: [{ type: 'carpet', count: 40 }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['...*....', '........', '........', 'I......I', '.I....I.', '........', '........', '........'],
    goals: [{ type: 'items' }, { type: 'color', color: 3, count: 20 }],
  },
  {
    // Treasure chest: three hits, then coins for the player.
    moves: 26,
    colors: 5,
    layout: ['........', '........', '........', '..t..t..', '........', '........', '.bb..bb.', '........'],
    goals: [{ type: 'box' }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['##....##', '#......#', '........', '...cc...', '...cc...', '........', '#......#', '##....##'],
    goals: [{ type: 'carpet', count: 38 }],
  },
  {
    moves: 28,
    colors: 5,
    layout: ['........', 'gggggggg', 'gggggggg', '...tt...', 'gggggggg', '........', '........', '........'],
    goals: [{ type: 'grass' }],
  },
  {
    moves: 28,
    colors: 5,
    layout: ['........', 'i.I..I.i', '........', '........', '..iIIi..', '........', '........', '........'],
    goals: [{ type: 'color', color: 0, count: 24 }, { type: 'color', color: 4, count: 24 }],
  },
  {
    moves: 34,
    colors: 5,
    layout: ['c......c', '........', '.BB..BB.', '.BB..BB.', '........', '........', '........', 'c......c'],
    goals: [{ type: 'carpet', count: 36 }, { type: 'box' }],
  },
  {
    moves: 34,
    colors: 5,
    layout: ['#......#', '..*..*..', '........', 'bbb..bbb', '........', '........', '........', '........', '#......#'],
    goals: [{ type: 'items' }, { type: 'box' }],
  },
  {
    moves: 35,
    colors: 6,
    layout: ['o......o', '........', '...oo...', '........', 'I......I', '........', '...oo...', '........', 'o......o'],
    goals: [{ type: 'bubble' }, { type: 'color', color: 1, count: 18 }],
  },
  {
    moves: 34,
    colors: 5,
    layout: ['gggggggg', 'g......g', 'g......g', 'g..cc..g', 'g..cc..g', 'g......g', 'g......g', 'gggggggg'],
    goals: [{ type: 'grass' }, { type: 'carpet', count: 40 }],
  },
  {
    moves: 26,
    colors: 5,
    layout: ['........', '........', 't.t..t.t', '........', '........', '.bBbbBb.', '........', '........'],
    goals: [{ type: 'box' }],
  },
  {
    moves: 32,
    colors: 5,
    layout: ['..*..*..', '........', '........', '........', 'cccccccc', '........', '........', '........'],
    goals: [{ type: 'items' }, { type: 'carpet', count: 40 }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['###..###', '##....##', '#.0..1.#', '........', '..3..4..', '#......#', '##....##', '###..###'],
    goals: [{ type: 'jar' }, { type: 'color', color: 2, count: 22 }],
  },
  {
    moves: 34,
    colors: 5,
    layout: ['........', 'BBbbbbBB', '........', '........', 'i..ii..i', '........', 'gggggggg', 'gggggggg'],
    goals: [{ type: 'box' }, { type: 'grass' }],
  },
  {
    moves: 32,
    colors: 5,
    layout: ['c.......', '........', '........', '...tt...', '...tt...', '........', '........', '.......c'],
    goals: [{ type: 'carpet', count: 36 }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['........', '.*....*.', '........', 'I.I..I.I', '........', 'b.b..b.b', '........', '........'],
    goals: [{ type: 'items' }, { type: 'box' }],
  },
  {
    moves: 38,
    colors: 5,
    layout: ['#gggggg#', 'gg....gg', 'g..BB..g', 'g.cBBc.g', 'g..BB..g', 'gg....gg', '#gggggg#'],
    goals: [{ type: 'grass' }, { type: 'box' }, { type: 'carpet', count: 30 }],
  },
  {
    moves: 32,
    colors: 5,
    layout: ['........', '.oo..oo.', '........', '..0..1..', '........', '........', '.o.22.o.', '........'],
    goals: [{ type: 'bubble' }, { type: 'jar' }],
  },
  {
    moves: 32,
    colors: 5,
    layout: ['.c....c.', '........', '..tttt..', '........', '........', '........', '........', '........'],
    goals: [{ type: 'carpet', count: 40 }],
  },
  {
    itemSpawns: 1,
    moves: 40,
    colors: 5,
    layout: ['*......*', '........', 'gggggggg', 'gggggggg', '........', '...bb...', '........', '........'],
    goals: [{ type: 'items' }, { type: 'grass' }],
  },
  {
    moves: 36,
    colors: 6,
    layout: ['........', '..o..o..', '........', '...cc...', '...cc...', '........', '..o..o..', '........'],
    goals: [{ type: 'carpet', count: 40 }, { type: 'bubble' }],
  },
  {
    moves: 39,
    colors: 5,
    layout: ['BBB..BBB', 'B......B', '........', '..IIII..', '........', '........', 'B......B', 'BBB..BBB'],
    goals: [{ type: 'box' }],
  },
  {
    moves: 36,
    colors: 5,
    layout: ['gggggggg', 'gggggggg', 'g.t..t.g', 'g......g', 'g......g', 'g.t..t.g', 'gggggggg', 'gggggggg'],
    goals: [{ type: 'grass' }],
  },
  {
    moves: 38,
    colors: 5,
    layout: ['c......c', '.*....*.', '........', 'i.iIIi.i', '........', '........', '........', 'c......c'],
    goals: [{ type: 'items' }, { type: 'carpet', count: 40 }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['#..##..#', '........', '.BtBBtB.', '........', '........', '.bIbbIb.', '........', '#..##..#'],
    goals: [{ type: 'box' }],
  },
  {
    moves: 30,
    colors: 5,
    layout: ['........', '.gggggg.', '.gIccIg.', '.gIccIg.', '.gggggg.', '........', '........', '........'],
    goals: [{ type: 'grass' }, { type: 'carpet', count: 36 }],
  },
  {
    // The finale: everything together.
    moves: 42,
    colors: 5,
    layout: ['#.*..*.#', '........', 'gggggggg', '.BBttBB.', 'gggggggg', '........', '..IccI..', '........', '#......#'],
    goals: [{ type: 'items' }, { type: 'grass' }, { type: 'box' }],
  },
];

export const HANDMADE_LEVELS = LEVELS.length;

export function getLevel(n: number): LevelDef {
  if (n >= 1 && n <= LEVELS.length) return { id: n, ...LEVELS[n - 1] };
  return generate(n);
}

/** Endless levels after the handmade ones: mirrored layouts that get harder slowly. */
function generate(n: number): LevelDef {
  const rng = new Rng(n * 7919 + 17);
  const W = 8;
  const H = 9;
  const grid = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  const put = (r: number, c: number, ch: string) => {
    grid[r][c] = ch;
    grid[r][W - 1 - c] = ch;
  };

  if (rng.next() < 0.5) {
    const k = 1 + rng.int(2);
    for (let r = 0; r < k; r++) {
      for (let c = 0; c < k - r; c++) {
        put(r, c, '#');
        put(H - 1 - r, c, '#');
      }
    }
  }

  const feature = rng.int(3); // 0 crates, 1 grass, 2 both
  if (feature !== 1) {
    const blocks = 1 + rng.int(3);
    const strong = Math.min(0.6, n / 60);
    for (let k = 0; k < blocks; k++) {
      // Rows 3..H-2: never the bottom row, where golden eggs leave.
      const r0 = 3 + rng.int(H - 5);
      const c0 = rng.int(3);
      const w = 1 + rng.int(2);
      const h = 1 + rng.int(2);
      const ch = rng.next() < strong ? 'B' : 'b';
      for (let r = r0; r < Math.min(H - 1, r0 + h); r++) {
        for (let c = c0; c < c0 + w; c++) if (grid[r][c] !== '#') put(r, c, ch);
      }
    }
  }
  if (feature !== 0) {
    const start = 2 + rng.int(H - 4);
    const rows = 2 + rng.int(2);
    for (let r = start; r < Math.min(H, start + rows); r++) {
      for (let c = 0; c < W / 2; c++) if (grid[r][c] === '.') put(r, c, 'g');
    }
  }
  // Now and then: a few iced tiles, or golden eggs to bring down.
  if (rng.next() < 0.35) {
    for (let k = 0; k < 2; k++) {
      const r = 2 + rng.int(H - 4);
      const c = rng.int(W / 2);
      if (grid[r][c] === '.') put(r, c, rng.next() < 0.4 ? 'I' : 'i');
    }
  }
  // A treasure chest in the middle, or carpet to spread from the corners.
  if (rng.next() < 0.3 && grid[2][3] === '.') put(2, 3, 't');
  const withCarpet = rng.next() < 0.25;
  if (withCarpet) for (const r of [1, H - 2]) if (grid[r][0] === '.') put(r, 0, 'c');
  const withEggs = rng.next() < 0.3;
  if (withEggs) put(0, 1 + rng.int(3), '*');

  // Bubbles to pop, or a pair of colour jars (mirrored, so each side has one).
  const withBubbles = rng.next() < 0.3;
  if (withBubbles) {
    for (let k = 0; k < 2; k++) {
      const r = 1 + rng.int(H - 3);
      const c = rng.int(W / 2);
      if (grid[r][c] === '.') put(r, c, 'o');
    }
  }
  if (rng.next() < 0.25) {
    const r = 2 + rng.int(H - 4);
    const c = 1 + rng.int(W / 2 - 1);
    if (grid[r][c] === '.') {
      grid[r][c] = String(rng.int(5));
      grid[r][W - 1 - c] = String(rng.int(5));
    }
  }
  const layout = grid.map((row) => row.join(''));
  const goals: GoalSpec[] = [];
  if (withEggs) goals.push({ type: 'items' });
  if (countLayout(layout, 'box')) goals.push({ type: 'box' });
  if (countLayout(layout, 'grass') && goals.length < 2) goals.push({ type: 'grass' });
  if (withCarpet && goals.length < 2) goals.push({ type: 'carpet', count: 30 + Math.min(10, Math.floor(n / 10)) });
  if (countLayout(layout, 'bubble') && goals.length < 2) goals.push({ type: 'bubble' });
  if (countLayout(layout, 'jar') && goals.length < 2) goals.push({ type: 'jar' });
  if (goals.length < 2) goals.push({ type: 'color', color: rng.int(5), count: 18 + Math.min(16, Math.floor(n / 3)) });

  const strongCrates = [...layout.join('')].filter((ch) => ch === 'B').length;
  const moves = 26 + rng.int(5) + (goals.length > 1 ? 5 : 0) + (strongCrates ? 3 : 0) + (withEggs ? 4 : 0) + (withCarpet ? 3 : 0);
  return { id: n, moves, colors: n % 6 === 0 ? 6 : 5, layout, goals };
}
