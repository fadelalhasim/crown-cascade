import { Board, type LevelDef, type Pos, type PreBooster, type Special } from './board';
import { chooseHint } from './hint';
import { ECONOMY, IN_LEVEL, PRE_LEVEL, type BoosterKind } from './economy';
import { Rng } from './rng';

/**
 * Visual onboarding: what each tutorial shows, step by step. Pure logic (no
 * DOM): steps are worked out from the live board when they start, so they
 * always point at a real move. The DOM side (spotlight, hand, caption) lives
 * in tutorUI.ts; the game enforces the input lock.
 *
 * Tutorials never edit level data. When a script needs a particular move on
 * the first board (say, one that makes a rocket), the level's seed is
 * searched deterministically until the generated board offers it.
 */

export type TutorStep =
  /** Swap a and b (either direction); everything else is locked. */
  | { kind: 'swap'; a: Pos; b: Pos; caption: string }
  /** Tap the special at p. */
  | { kind: 'tap'; p: Pos; caption: string }
  /** Look at some cells or a HUD element; a tap anywhere continues. */
  | { kind: 'look'; cells?: Pos[]; target?: string; caption: string };

export interface Script {
  id: string;
  /** Each step is computed from the board when it starts; null skips it. */
  steps: ((b: Board) => TutorStep | null)[];
  /** The first step needs this move to exist on the starting board (the seed search looks for it). */
  needs?: (b: Board) => boolean;
}

type Made = 'rocket' | 'bomb' | 'propeller' | 'light';

const isKind = (s: Special, k: Made) => (k === 'rocket' ? s === 'rocketH' || s === 'rocketV' : s === k);

/** The first swap (in scan order) of two plain tiles that creates a special of this kind. */
export function findMakeMove(b: Board, kind: Made): [Pos, Pos] | null {
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      for (const [dr, dc] of RIGHT_DOWN) {
        const a: Pos = [r, c];
        const to: Pos = [r + dr, c + dc];
        if (!b.inside(to[0], to[1]) || !b.canSwap(a, to)) continue;
        const ta = b.tileAt(a);
        const tb = b.tileAt(to);
        if (!ta || !tb || ta.special !== 'none' || tb.special !== 'none' || ta.item || tb.item) continue;
        b.swap(a, to);
        const made = b.findGroups([a, to]).some((g) => isKind(g.special, kind));
        b.swap(a, to);
        if (made) return [a, to];
      }
    }
  }
  return null;
}

/** Where a special of this kind sits on the board (scan order), if any. */
export function findSpecial(b: Board, kind: Made): Pos | null {
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const t = b.cells[r][c].tile;
      if (t && isKind(t.special, kind) && b.cells[r][c].ice === 0) return [r, c];
    }
  }
  return null;
}

/** Two specials side by side that can be swapped (a combo), if any. */
export function findCombo(b: Board): [Pos, Pos] | null {
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      for (const [dr, dc] of RIGHT_DOWN) {
        const a: Pos = [r, c];
        const to: Pos = [r + dr, c + dc];
        if (!b.inside(to[0], to[1]) || !b.canSwap(a, to)) continue;
        if (b.tileAt(a)?.special !== 'none' && b.tileAt(to)?.special !== 'none') return [a, to];
      }
    }
  }
  return null;
}

/** Any swap of the light ball with a neighbor tile. */
function lightSwap(b: Board): [Pos, Pos] | null {
  const p = findSpecial(b, 'light');
  if (!p) return null;
  for (const [dr, dc] of NEIGHBORS) {
    const to: Pos = [p[0] + dr, p[1] + dc];
    if (b.inside(to[0], to[1]) && b.canSwap(p, to) && b.tileAt(to)?.special === 'none' && !b.tileAt(to)?.item) return [p, to];
  }
  return null;
}

const RIGHT_DOWN: Pos[] = [
  [0, 1],
  [1, 0],
];
const NEIGHBORS: Pos[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

const swapStep = (move: [Pos, Pos] | null, caption: string): TutorStep | null => (move ? { kind: 'swap', a: move[0], b: move[1], caption } : null);
const tapStep = (p: Pos | null, caption: string): TutorStep | null => (p ? { kind: 'tap', p, caption } : null);

/** Make a special, then use it. */
function specialScript(id: string, kind: Made, make: string, use: string): Script {
  return {
    id,
    needs: (b) => findMakeMove(b, kind) !== null,
    steps: [
      (b) => swapStep(findMakeMove(b, kind), make),
      (b) => (kind === 'light' ? swapStep(lightSwap(b), use) : tapStep(findSpecial(b, kind), use)),
    ],
  };
}

/** Scripted levels: the first board teaches one thing. */
export const LEVEL_SCRIPTS: Record<number, Script> = {
  1: {
    id: 'level:1',
    steps: [
      (b) => swapStep(chooseHint(b), 'اسحب قطعة لتصنع 3 متشابهة في صف'),
      () => ({ kind: 'look', target: '.hud-goals', caption: 'اجمع هالقطع قبل ما تخلص الحركات' }),
      () => ({ kind: 'look', target: '.hud-moves', caption: 'هون عدد الحركات الباقية' }),
    ],
  },
  2: specialScript('level:2', 'rocket', 'طابق 4 بخط واحد لتصنع صاروخ', 'اضغط على الصاروخ ليمسح خطّه كله'),
  5: specialScript('level:5', 'bomb', 'طابق على شكل L أو T لتصنع قنبلة', 'اضغط على القنبلة لتفجّر ما حولها'),
  7: specialScript('level:7', 'propeller', 'طابق مربع 2×2 لتصنع مروحة', 'اضغط على المروحة فتطير لهدف'),
  8: specialScript('level:8', 'light', 'طابق 5 بخط واحد لتصنع كرة الضوء', 'بدّل كرة الضوء مع لون لتمسحه كله'),
};

/** Shown the first time two specials sit side by side (after the light ball is taught). */
export const COMBO_SCRIPT: Script = {
  id: 'combo',
  steps: [(b) => swapStep(findCombo(b), 'بدّل قطعتين خاصتين معاً لضربة أقوى!')],
};
export const COMBO_FROM_LEVEL = 9;

/** One-line intros for each obstacle (by layout char), the first time a level has it. */
/**
 * A swap of two plain tiles whose match touches a cell that [hits] accepts for that match's
 * colour (scan order), so a lesson can ask the player to try the rule on the real board.
 */
function matchBeside(b: Board, hits: (r: number, c: number, color: number) => boolean): [Pos, Pos] | null {
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      for (const [dr, dc] of RIGHT_DOWN) {
        const a: Pos = [r, c];
        const to: Pos = [r + dr, c + dc];
        if (!b.inside(to[0], to[1]) || !b.canSwap(a, to)) continue;
        const ta = b.tileAt(a);
        const tb = b.tileAt(to);
        if (!ta || !tb || ta.special !== 'none' || tb.special !== 'none' || ta.item || tb.item) continue;
        b.swap(a, to);
        const ok = b.findGroups([a, to]).some((g) => g.cells.some(([gr, gc]) => NEIGHBORS.some(([nr, nc]) => b.inside(gr + nr, gc + nc) && hits(gr + nr, gc + nc, g.color))));
        b.swap(a, to);
        if (ok) return [a, to];
      }
    }
  }
  return null;
}

export const bubbleMove = (b: Board) => matchBeside(b, (r, c) => b.cells[r][c].bubble && b.cells[r][c].ice > 0);
export const jarMove = (b: Board) => matchBeside(b, (r, c, color) => b.cells[r][c].jar >= 0 && b.cells[r][c].jar === color);

export const OBSTACLES: {
  ch: string;
  chars?: string;
  caption: string;
  at: (b: Board, r: number, c: number) => boolean;
  /** An interactive second step: the player tries the rule with this move. */
  practice?: { move: (b: Board) => [Pos, Pos] | null; caption: string };
}[] = [
  { ch: 'b', caption: 'الصناديق بتنكسر لما تطابق جنبها', at: (b, r, c) => b.cells[r][c].box === 1 && !b.cells[r][c].chest },
  { ch: 'B', caption: 'الصندوق المقوّى بدّه ضربتين', at: (b, r, c) => b.cells[r][c].box === 2 && !b.cells[r][c].chest },
  { ch: 'g', caption: 'طابق فوق العشب لتجزّه', at: (b, r, c) => b.cells[r][c].grass },
  { ch: 'i', caption: 'القطعة المجمّدة ما بتتحرك: طابق معها لتكسر الجليد', at: (b, r, c) => b.cells[r][c].ice === 1 },
  { ch: 'I', caption: 'جليد مضاعف: بدّه ضربتين', at: (b, r, c) => b.cells[r][c].ice === 2 },
  { ch: '*', caption: 'نزّل البيضة الذهبية لآخر اللوحة لتجمعها', at: (b, r, c) => !!b.cells[r][c].tile?.item },
  { ch: 'c', caption: 'طابق فوق السجّاد لتفرشه أبعد', at: (b, r, c) => b.cells[r][c].carpet },
  { ch: 't', caption: 'صندوق الكنز بدّه 3 ضربات، وفيه عملات!', at: (b, r, c) => b.cells[r][c].chest },
  {
    ch: 'o',
    caption: 'الفقاعة حابسة القطعة: طابق جنبها لتفقعها',
    at: (b, r, c) => b.cells[r][c].bubble,
    practice: { move: bubbleMove, caption: 'جرّب: طابق هون جنب الفقاعة' },
  },
  {
    ch: '0',
    chars: '012345',
    caption: 'الجرّة بتنكسر بس لما تطابق جنبها نفس لونها',
    at: (b, r, c) => b.cells[r][c].jar >= 0,
    practice: { move: jarMove, caption: 'جرّب: طابق نفس لون الجرّة جنبها' },
  },
];

/** Whether a level's layout contains this obstacle (any of its layout characters). */
const has = (chars: string, o: (typeof OBSTACLES)[number]) => [...(o.chars ?? o.ch)].some((ch) => chars.includes(ch));

/** Obstacles in this level the player hasn't been introduced to yet (for the level-start note). */
export function newObstacles(def: LevelDef, seen: readonly string[]): (typeof OBSTACLES)[number][] {
  const chars = def.layout.join('');
  return OBSTACLES.filter((o) => has(chars, o) && !seen.includes(`obs:${o.ch}`));
}

export function obstacleScript(o: (typeof OBSTACLES)[number]): Script {
  const practice = o.practice;
  return {
    id: `obs:${o.ch}`,
    // With a practice step, the seed search looks for a board that offers the move.
    needs: practice ? (b) => practice.move(b) !== null : undefined,
    steps: [
      (b) => {
        const cells: Pos[] = [];
        for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) if (o.at(b, r, c)) cells.push([r, c]);
        return cells.length ? { kind: 'look', cells, caption: o.caption } : null;
      },
      ...(practice ? [(b: Board) => swapStep(practice.move(b), practice.caption)] : []),
    ],
  };
}

/** The tutorials a level start should run (obstacle intros first), skipping seen ones. */
export function scriptsFor(def: LevelDef, seen: readonly string[]): Script[] {
  const chars = def.layout.join('');
  const out: Script[] = [];
  for (const o of OBSTACLES) if (has(chars, o) && !seen.includes(`obs:${o.ch}`)) out.push(obstacleScript(o));
  const level = LEVEL_SCRIPTS[def.id];
  if (level && !seen.includes(level.id)) out.push(level);
  return out;
}

/** Every tutorial id a player past [level] has effectively seen (for the save migration). */
export function seenBefore(level: number, layouts: (id: number) => string[]): string[] {
  const ids = new Set<string>();
  for (const [id, s] of Object.entries(LEVEL_SCRIPTS)) if (Number(id) < level) ids.add(s.id);
  if (level > COMBO_FROM_LEVEL) ids.add(COMBO_SCRIPT.id);
  for (let id = 1; id < level; id++) {
    const chars = layouts(id).join('');
    for (const o of OBSTACLES) if (has(chars, o)) ids.add(`obs:${o.ch}`);
  }
  return [...ids];
}

/** Max seeds tried when looking for a board that offers a script's move. */
export const SEED_TRIES = 400;

/**
 * A seed whose starting board (with these pre-level boosters) offers what the
 * scripts need, searched deterministically from the level id. Null if no
 * script needs anything or nothing was found (the game then uses a random seed).
 */
export function tutorialSeed(def: LevelDef, scripts: Script[], boosters: readonly PreBooster[]): number | null {
  const needs = scripts.map((s) => s.needs).filter((n): n is (b: Board) => boolean => !!n);
  if (!needs.length) return null;
  for (let k = 0; k < SEED_TRIES; k++) {
    const seed = (def.id * 7919 + k * 104729) >>> 0;
    const b = new Board(def, new Rng(seed));
    b.placePreBoosters(boosters);
    if (needs.every((n) => n(b))) return seed;
  }
  return null;
}

// ---------------------------------------------------------------- boosters

/** First unlock of an in-level booster: the spotlight finds it in the tray. */
export function trayScript(kind: string, caption: string): Script {
  return { id: `booster:${kind}`, steps: [() => ({ kind: 'look', target: `#boosters [data-kind="${kind}"]`, caption })] };
}

/**
 * First unlock of a pre-level booster: one is placed on the board as a gift
 * and the player fires it, then learns where to pick it before a level.
 */
export function giftScript(kind: PreBooster, caption: string): Script {
  return {
    id: `booster:${kind}`,
    steps: [
      (b) => tapStep(findSpecial(b, kind), caption),
      () => ({ kind: 'look', caption: 'تقدر تختار المعززات قبل أي مستوى من نافذة البدء' }),
    ],
  };
}

/** One-line captions shown the first time each booster unlocks (tutorial system). */
export const BOOSTER_INTRO: Record<BoosterKind, string> = {
  hammer: 'جديد! المطرقة: اضغطها ثم اختر قطعة لتحطيمها',
  arrow: 'جديد! السهم: اضغطه ثم اختر صفاً ليمسحه كله',
  cannon: 'جديد! المدفع: اضغطه ثم اختر عموداً ليمسحه كله',
  shuffle: 'جديد! الخلط: يعيد ترتيب القطع متى احتجت',
  rocket: 'هدية! صاروخ مجاني على اللوحة: اضغط عليه',
  bomb: 'هدية! قنبلة مجانية على اللوحة: اضغط عليها',
  light: 'هدية! كرة ضوء مجانية على اللوحة: اضغط عليها',
};

/**
 * Booster lessons for a level start: each booster unlocking at or before this
 * level that the player hasn't been shown. A pre-level one arrives as a free
 * gift placed on the board (unless the player already picked it).
 */
export function boosterLessons(levelId: number, seen: readonly string[], picked: readonly string[]): { scripts: Script[]; gifts: PreBooster[] } {
  const fresh = (b: BoosterKind) => levelId >= ECONOMY.boosters[b].unlockLevel && !seen.includes(`booster:${b}`);
  const gifts = PRE_LEVEL.filter((b) => fresh(b) && !picked.includes(b)) as PreBooster[];
  const scripts = gifts.map((b) => giftScript(b, BOOSTER_INTRO[b]));
  for (const b of IN_LEVEL) if (fresh(b)) scripts.push(trayScript(b, BOOSTER_INTRO[b]));
  return { scripts, gifts };
}
