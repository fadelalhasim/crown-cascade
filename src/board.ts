import { Rng } from './rng';

/**
 * Pure board logic: no DOM, no timing. The game controller drives it in passes
 * (clearPass → collapse → clearPass …) and the renderer animates the events.
 */

export type Special = 'none' | 'rocketH' | 'rocketV' | 'bomb' | 'propeller' | 'light';
export type Pos = [number, number];

export interface Tile {
  id: number;
  /** -1 for boosters created by matches; boosters never match by color. */
  color: number;
  special: Special;
  /** A golden egg: never matches, ignores blasts, collected at an exit. */
  item?: boolean;
}

export interface Cell {
  hole: boolean;
  /** Remaining crate hits; a crate occupies the cell instead of a tile. */
  box: number;
  grass: boolean;
  /** Ice layers on the tile (0-2): it can't move, and each hit only breaks one layer. */
  ice: number;
  /** Carpet under the tile; matches touching carpet spread it. */
  carpet: boolean;
  /** The crate in this cell is a treasure chest (coins when it opens). */
  chest: boolean;
  /** Golden eggs that reach this cell are collected. */
  exit: boolean;
  /** The tile's one ice layer is a bubble: any match next to it pops it too. */
  bubble: boolean;
  /** The crate here is a colour jar (0-5): only a match of that colour beside it, or a blast, breaks it; -1 otherwise. */
  jar: number;
  tile: Tile | null;
}

export type GoalSpec =
  | { type: 'color'; color: number; count: number }
  | { type: 'box' }
  | { type: 'grass' }
  | { type: 'items' }
  | { type: 'carpet'; count: number }
  | { type: 'bubble' }
  | { type: 'jar' };

export interface LevelDef {
  id: number;
  moves: number;
  colors: number;
  /**
   * '.' tile, '#' hole, 'b' crate, 'B' strong crate, 'g' grass under a tile,
   * 'i' iced tile, 'I' double ice, '*' golden egg, 'c' carpet under a tile,
   * 't' treasure chest (3 hits, gives coins), 'o' bubble (a trapped tile any neighbouring match
   * pops), '0'-'5' colour jar (only a match of that colour beside it breaks it).
   * The lowest cell of each column is an exit.
   */
  layout: string[];
  goals: GoalSpec[];
  /** Extra golden eggs that drop in from the top during play. */
  itemSpawns?: number;
}

export interface Goal {
  type: GoalSpec['type'];
  color: number;
  total: number;
  remaining: number;
}

export type ActKind =
  | Exclude<Special, 'none'>
  | 'hit'
  | 'cross'
  | 'bigCross'
  | 'bigBomb'
  | 'clearAll'
  | 'lightConvert'
  | 'tripleProp';

/** One activation: a booster firing, a combo, or a single hit from the hammer. */
export interface Act {
  kind: ActKind;
  r: number;
  c: number;
  /** Seconds after the pass starts; used to stagger the visuals. */
  delay?: number;
  color?: number;
  /** For combos: the booster a propeller carries or a light ball spreads. */
  carry?: Special;
  /** Booster tiles used up by this act (removed without firing again). */
  consume?: number[];
  /** Filled in while processing: propeller landing cells, light-ball targets. */
  targets?: Pos[];
  /** For lightConvert: the special each target became (parallel to targets; 'none' if it stayed plain). */
  converted?: Special[];
  /** The booster whose blast set this one off (for drawing chain links). */
  from?: Pos;
  /** Set by an in-level booster (presentation only: the view draws the tool, not a rocket). */
  tool?: InLevelTool;
}

/** In-level boosters that act on the board. */
export type InLevelTool = 'hammer' | 'arrow' | 'cannon' | 'shuffle';
/** Pre-level boosters, placed on the board at the start. */
export type PreBooster = 'rocket' | 'bomb' | 'light';

export interface Group {
  cells: Pos[];
  color: number;
  special: Special;
  pos: Pos;
}

export interface ClearedTile {
  id: number;
  r: number;
  c: number;
  color: number;
  special: Special;
  delay: number;
}

export interface ClearEvents {
  cleared: ClearedTile[];
  /** [jar]: the colour of a jar that broke here. */
  boxes: { r: number; c: number; hp: number; delay: number; jar?: number }[];
  grass: { r: number; c: number; delay: number }[];
  /** [left] is the ice layers still on the tile; [bubble] when it was a bubble. */
  ice: { r: number; c: number; delay: number; left: number; bubble?: boolean }[];
  /** Cells newly covered by spreading carpet. */
  carpet: { r: number; c: number; delay: number }[];
  /** Treasure chests opened this pass. */
  chests: { r: number; c: number; delay: number }[];
  /** New specials; [from] are the matched cells that merged into it. */
  created: { r: number; c: number; tile: Tile; from: Pos[] }[];
  acts: Act[];
  groups: number;
  score: number;
}

export interface Spawn {
  id: number;
  r: number;
  c: number;
  /** Row (negative, above the board) the new tile falls in from. */
  startRow: number;
}

type HitFn = (r: number, c: number, delay: number) => void;

const JAR = /^[0-5]$/;

const DIRS: Pos[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
/** Seconds between cells as a line clear travels (the view's rockets match it). */
export const LINE_STEP = 0.045;
/** Delay before a special set off by another one fires (presentation only). */
export const CHAIN_GAP = 0.09;
export const PROP_FLIGHT = 0.65;

export function countLayout(layout: string[], type: 'box' | 'grass' | 'items' | 'carpet' | 'bubble' | 'jar'): number {
  const chars = { box: 'bB', grass: 'g', carpet: 'c', items: '*', bubble: 'o', jar: '012345' }[type];
  return [...layout.join('')].filter((ch) => chars.includes(ch)).length;
}

/** Everything a goal can count, as written in the level. */
export function goalTotal(def: LevelDef, g: GoalSpec): number {
  if (g.type === 'color' || g.type === 'carpet') return g.count;
  const total = countLayout(def.layout, g.type);
  return g.type === 'items' ? total + (def.itemSpawns ?? 0) : total;
}

/** Points: tiles score more deeper in a chain; obstacles add a little. */
export const POINTS = { tile: 10, boxLayer: 20, grass: 10, ice: 10, carpet: 10 } as const;

/** Coins inside each treasure chest. */
export const CHEST_COINS = 15;

const isRocket = (s: Special) => s === 'rocketH' || s === 'rocketV';

export class Board {
  readonly rows: number;
  readonly cols: number;
  readonly cells: Cell[][];
  readonly goals: Goal[];
  private nextId = 1;
  /** Golden eggs still to drop in from the top. */
  pendingItems: number;

  constructor(
    readonly def: LevelDef,
    private readonly rng: Rng,
  ) {
    this.rows = def.layout.length;
    this.cols = def.layout[0].length;
    this.cells = def.layout.map((line) =>
      [...line].map((ch) => ({
        hole: ch === '#',
        box: ch === 'b' || JAR.test(ch) ? 1 : ch === 'B' ? 2 : ch === 't' ? 3 : 0,
        grass: ch === 'g',
        ice: ch === 'I' ? 2 : ch === 'i' || ch === 'o' ? 1 : 0,
        bubble: ch === 'o',
        jar: JAR.test(ch) ? Number(ch) : -1,
        carpet: ch === 'c',
        chest: ch === 't',
        exit: false,
        tile: null,
      })),
    );
    for (let c = 0; c < this.cols; c++) {
      for (let r = this.rows - 1; r >= 0; r--) {
        if (!this.cells[r][c].hole) {
          this.cells[r][c].exit = true;
          break;
        }
      }
    }
    this.pendingItems = def.itemSpawns ?? 0;
    this.goals = def.goals.map((g) => {
      const total = goalTotal(def, g);
      // Carpet already laid counts toward the goal from the start.
      const done = g.type === 'carpet' ? Math.min(total, countLayout(def.layout, 'carpet')) : 0;
      return { type: g.type, color: g.type === 'color' ? g.color : -1, total, remaining: total - done };
    });
    this.fill();
  }

  inside(r: number, c: number): boolean {
    return r >= 0 && c >= 0 && r < this.rows && c < this.cols;
  }

  tileAt([r, c]: Pos): Tile | null {
    return this.inside(r, c) ? this.cells[r][c].tile : null;
  }

  findTile(id: number): Pos | null {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) if (this.cells[r][c].tile?.id === id) return [r, c];
    }
    return null;
  }

  goalsDone(): boolean {
    return this.goals.every((g) => g.remaining <= 0);
  }

  // ---------------------------------------------------------------- setup

  private playable(r: number, c: number): boolean {
    if (!this.inside(r, c)) return false;
    const cell = this.cells[r][c];
    return !cell.hole && cell.box === 0;
  }

  private colorAt(r: number, c: number): number {
    if (!this.inside(r, c)) return -1;
    const t = this.cells[r][c].tile;
    return t && t.special === 'none' && !t.item ? t.color : -1;
  }

  /** A tile that may move: not iced, not in a crate. */
  private movable(r: number, c: number): boolean {
    if (!this.inside(r, c)) return false;
    const cell = this.cells[r][c];
    return !!cell.tile && cell.ice === 0 && cell.box === 0;
  }

  /** Cells that stop falling tiles: crates and iced tiles. */
  private blocks(r: number, c: number): boolean {
    const cell = this.cells[r][c];
    return cell.box > 0 || (cell.ice > 0 && !!cell.tile);
  }

  private newItem(): Tile {
    return { id: this.nextId++, color: -1, special: 'none', item: true };
  }

  /** Golden eggs currently on the board. */
  get itemsOnBoard(): number {
    let n = 0;
    for (const row of this.cells) for (const cell of row) if (cell.tile?.item) n++;
    return n;
  }

  private newTile(color: number, special: Special = 'none'): Tile {
    return { id: this.nextId++, color, special };
  }

  private randColor(): number {
    return this.rng.int(this.def.colors);
  }

  private fill(): void {
    for (let attempt = 0; attempt < 100; attempt++) {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          this.cells[r][c].tile = null;
          if (!this.playable(r, c)) continue;
          if (this.def.layout[r][c] === '*') {
            this.cells[r][c].tile = this.newItem();
            continue;
          }
          const options = this.rng.shuffle([...Array(this.def.colors).keys()]);
          const color = options.find((col) => !this.makesMatch(r, c, col)) ?? options[0];
          this.cells[r][c].tile = this.newTile(color);
        }
      }
      if (this.findMove()) return;
    }
  }

  /** Only looks left and up, which is all that is filled while filling row by row. */
  private makesMatch(r: number, c: number, col: number): boolean {
    const is = (rr: number, cc: number) => this.colorAt(rr, cc) === col;
    return (
      (is(r, c - 1) && is(r, c - 2)) ||
      (is(r - 1, c) && is(r - 2, c)) ||
      (is(r, c - 1) && is(r - 1, c) && is(r - 1, c - 1))
    );
  }

  // ---------------------------------------------------------------- matching

  /**
   * Finds every match group (lines of 3+ and 2x2 squares, merged when they share
   * cells) and decides which booster it creates and where.
   */
  findGroups(swapCells: Pos[] = []): Group[] {
    const W = this.cols;
    const H = this.rows;
    const n = W * H;
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    };
    const union = (a: number, b: number) => {
      parent[find(a)] = find(b);
    };
    const hLen = new Uint8Array(n);
    const vLen = new Uint8Array(n);
    const square = new Uint8Array(n);
    const hit = new Uint8Array(n);

    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; ) {
        const col = this.colorAt(r, c);
        let e = c;
        if (col >= 0) while (e + 1 < W && this.colorAt(r, e + 1) === col) e++;
        const len = e - c + 1;
        if (col >= 0 && len >= 3) {
          for (let k = c; k <= e; k++) {
            const i = r * W + k;
            hit[i] = 1;
            hLen[i] = len;
            union(i, r * W + c);
          }
        }
        c = e + 1;
      }
    }
    for (let c = 0; c < W; c++) {
      for (let r = 0; r < H; ) {
        const col = this.colorAt(r, c);
        let e = r;
        if (col >= 0) while (e + 1 < H && this.colorAt(e + 1, c) === col) e++;
        const len = e - r + 1;
        if (col >= 0 && len >= 3) {
          for (let k = r; k <= e; k++) {
            const i = k * W + c;
            hit[i] = 1;
            vLen[i] = len;
            union(i, r * W + c);
          }
        }
        r = e + 1;
      }
    }
    for (let r = 0; r + 1 < H; r++) {
      for (let c = 0; c + 1 < W; c++) {
        const col = this.colorAt(r, c);
        if (col < 0 || this.colorAt(r, c + 1) !== col || this.colorAt(r + 1, c) !== col || this.colorAt(r + 1, c + 1) !== col) continue;
        for (const i of [r * W + c, r * W + c + 1, (r + 1) * W + c, (r + 1) * W + c + 1]) {
          hit[i] = 1;
          square[i] = 1;
          union(i, r * W + c);
        }
      }
    }

    const byRoot = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      if (!hit[i]) continue;
      const root = find(i);
      const list = byRoot.get(root);
      if (list) list.push(i);
      else byRoot.set(root, [i]);
    }

    const groups: Group[] = [];
    for (const idxs of byRoot.values()) {
      let maxH = 0;
      let maxV = 0;
      let hasSquare = false;
      let cross = -1;
      for (const i of idxs) {
        maxH = Math.max(maxH, hLen[i]);
        maxV = Math.max(maxV, vLen[i]);
        if (square[i]) hasSquare = true;
        if (hLen[i] >= 3 && vLen[i] >= 3) cross = i;
      }
      const special: Special =
        Math.max(maxH, maxV) >= 5
          ? 'light'
          : maxH >= 3 && maxV >= 3
            ? 'bomb'
            : maxH === 4
              ? 'rocketH'
              : maxV === 4
                ? 'rocketV'
                : hasSquare
                  ? 'propeller'
                  : 'none';
      const cells = idxs.map((i) => [Math.floor(i / W), i % W] as Pos);
      const fromSwap = swapCells.find(([r, c]) => idxs.includes(r * W + c));
      const fallback = cross >= 0 ? cells[idxs.indexOf(cross)] : cells[Math.floor(cells.length / 2)];
      groups.push({ cells, color: this.colorAt(cells[0][0], cells[0][1]), special, pos: fromSwap ?? fallback });
    }
    return groups;
  }

  /** Any move the player can make (the first found): a matching swap, or [p, p] for a booster. */
  findMove(): [Pos, Pos] | null {
    return this.moves(true)[0] ?? null;
  }

  /**
   * The move to suggest: a booster to tap if there is one, otherwise the swap
   * that does most for the goals — above all, clearing tiles under a golden
   * egg so it drops toward the exit.
   */
  findHint(): [Pos, Pos] | null {
    const moves = this.moves(false);
    if (!moves.length) return null;
    const [first] = moves;
    // A booster to tap is listed as [p, p]: always worth suggesting.
    if (first[0][0] === first[1][0] && first[0][1] === first[1][1]) return first;
    const wantsEggs = this.goals.some((g) => g.type === 'items' && g.remaining > 0);
    const wantsColor = new Set(this.goals.filter((g) => g.type === 'color' && g.remaining > 0).map((g) => g.color));
    let best = moves[0];
    let bestScore = -1;
    for (const [a, b] of moves) {
      this.swap(a, b);
      let score = 0;
      for (const g of this.findGroups()) {
        if (!g.cells.some(([r, c]) => (r === a[0] && c === a[1]) || (r === b[0] && c === b[1]))) continue;
        score += g.cells.length + (g.special !== 'none' ? 6 : 0) + (wantsColor.has(g.color) ? 3 : 0);
        if (wantsEggs) {
          for (const [r, c] of g.cells) {
            for (let rr = r - 1; rr >= 0; rr--) if (this.cells[rr][c].tile?.item) score += 10;
          }
        }
      }
      this.swap(a, b);
      if (score > bestScore) {
        best = [a, b];
        bestScore = score;
      }
    }
    return best;
  }

  /** Every available move, boosters to tap first; [firstOnly] stops at the first. */
  private moves(firstOnly: boolean): [Pos, Pos][] {
    const out: [Pos, Pos][] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const t = this.cells[r][c].tile;
        if (t && t.special !== 'none' && this.cells[r][c].ice === 0) {
          out.push([[r, c], [r, c]]);
          if (firstOnly) return out;
        }
      }
    }
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        for (const [dr, dc] of [
          [0, 1],
          [1, 0],
        ]) {
          const a: Pos = [r, c];
          const b: Pos = [r + dr, c + dc];
          if (!this.canSwap(a, b)) continue;
          this.swap(a, b);
          const ok = this.findGroups().length > 0;
          this.swap(a, b);
          if (ok) {
            out.push([a, b]);
            if (firstOnly) return out;
          }
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- moves

  canSwap(a: Pos, b: Pos): boolean {
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return false;
    return this.movable(a[0], a[1]) && this.movable(b[0], b[1]);
  }

  swap(a: Pos, b: Pos): void {
    const ca = this.cells[a[0]][a[1]];
    const cb = this.cells[b[0]][b[1]];
    [ca.tile, cb.tile] = [cb.tile, ca.tile];
  }

  /**
   * Call after swap(a, b), where the dragged tile went from a to b.
   * Returns the acts to fire ([] for a plain match), or null if the swap is invalid.
   */
  evaluateSwap(a: Pos, b: Pos): Act[] | null {
    const moved = this.tileAt(b)!;
    const other = this.tileAt(a)!;
    if (moved.special !== 'none' && other.special !== 'none') return [this.combo(moved, other, b)];
    if (moved.special !== 'none') return [this.fire(moved, b, other.color)];
    if (other.special !== 'none') return [this.fire(other, a, moved.color)];
    return this.findGroups().length ? [] : null;
  }

  /** Tapping a booster fires it in place. */
  tapAct(p: Pos): Act | null {
    const t = this.tileAt(p);
    return t && t.special !== 'none' && this.cells[p[0]][p[1]].ice === 0 ? this.fire(t, p) : null;
  }

  private fire(t: Tile, [r, c]: Pos, otherColor?: number): Act {
    return {
      kind: t.special as ActKind,
      r,
      c,
      consume: [t.id],
      color: t.special === 'light' ? otherColor : undefined,
    };
  }

  private combo(a: Tile, b: Tile, [r, c]: Pos): Act {
    const base = { r, c, consume: [a.id, b.id] };
    if (a.special === 'light' && b.special === 'light') return { ...base, kind: 'clearAll' };
    if (a.special === 'light' || b.special === 'light') {
      return { ...base, kind: 'lightConvert', carry: a.special === 'light' ? b.special : a.special };
    }
    const key = [a.special, b.special]
      .map((s) => (isRocket(s) ? 'rocket' : s))
      .sort()
      .join('+');
    switch (key) {
      case 'rocket+rocket':
        return { ...base, kind: 'cross' };
      case 'bomb+rocket':
        return { ...base, kind: 'bigCross' };
      case 'bomb+bomb':
        return { ...base, kind: 'bigBomb' };
      case 'propeller+propeller':
        return { ...base, kind: 'tripleProp' };
      default:
        // propeller + rocket/bomb: the propeller flies the other booster to a target.
        return { ...base, kind: 'propeller', carry: a.special === 'propeller' ? b.special : a.special };
    }
  }

  // ---------------------------------------------------------------- clearing

  /**
   * One resolution pass: clears current matches plus everything the given acts
   * (and any boosters they set off) hit, damages crates, removes grass, updates
   * goals and places boosters created by matches. Returns null if nothing happened.
   */
  clearPass(acts: Act[], swapCells: Pos[] = [], cascade = 0): ClearEvents | null {
    const groups = this.findGroups(swapCells);
    if (!groups.length && !acts.length) return null;

    const W = this.cols;
    const clear = new Map<number, number>();
    const boxHit = new Map<number, number>();
    const iceHit = new Map<number, number>();
    const spread = new Map<number, number>();
    /** Whether the match or booster being processed touches carpet. */
    let onCarpet = false;
    /** The act being processed, so chained boosters know what set them off. */
    let source: Act | null = null;
    const activated = new Set<number>();
    const chosen = new Set<number>();
    const queue: Act[] = [];
    const done: Act[] = [];

    const mark = (map: Map<number, number>, i: number, delay: number) => {
      const prev = map.get(i);
      if (prev === undefined || delay < prev) map.set(i, delay);
    };
    const hit: HitFn = (r, c, delay) => {
      if (!this.inside(r, c)) return;
      const cell = this.cells[r][c];
      if (cell.hole) return;
      const i = r * W + c;
      if (cell.box > 0) {
        mark(boxHit, i, delay);
        return;
      }
      const t = cell.tile;
      if (!t || t.item) return;
      if (onCarpet) mark(spread, i, delay);
      if (cell.ice) {
        mark(iceHit, i, delay);
        return;
      }
      mark(clear, i, delay);
      if (t.special !== 'none' && !activated.has(t.id)) {
        activated.add(t.id);
        queue.push({ kind: t.special, r, c, delay: delay + CHAIN_GAP, from: source ? [source.r, source.c] : undefined });
      }
    };
    const taken = () => new Set([...clear.keys(), ...boxHit.keys(), ...iceHit.keys(), ...chosen]);

    for (const g of groups) {
      // A match that touches carpet covers all of its cells.
      const carpeted = g.cells.some(([r, c]) => this.cells[r][c].carpet);
      for (const [r, c] of g.cells) {
        if (carpeted) mark(spread, r * W + c, 0);
        // A matched iced tile only loses its ice.
        mark(this.cells[r][c].ice ? iceHit : clear, r * W + c, 0);
        for (const [dr, dc] of DIRS) {
          const rr = r + dr;
          const cc = c + dc;
          if (!this.inside(rr, cc)) continue;
          const n = this.cells[rr][cc];
          // A colour jar only answers a match of its own colour.
          if (n.box > 0 && (n.jar < 0 || n.jar === g.color)) mark(boxHit, rr * W + cc, 0);
          // A bubble pops when anything matches next to it.
          if (n.bubble && n.ice > 0 && n.tile) mark(iceHit, rr * W + cc, 0);
        }
      }
    }
    for (const a of acts) {
      a.delay ??= 0;
      for (const id of a.consume ?? []) {
        activated.add(id);
        const p = this.findTile(id);
        if (p) mark(clear, p[0] * W + p[1], a.delay);
      }
      queue.push(a);
    }
    while (queue.length) {
      const a = queue.shift()!;
      done.push(a);
      // A booster fired from carpet lays carpet everywhere it clears.
      onCarpet = this.inside(a.r, a.c) && this.cells[a.r][a.c].carpet;
      source = a;
      this.runAct(a, hit, queue, taken, chosen);
      onCarpet = false;
      source = null;
    }
    return this.apply(groups, clear, boxHit, iceHit, spread, done, cascade);
  }

  private runAct(a: Act, hit: HitFn, queue: Act[], taken: () => Set<number>, chosen: Set<number>): void {
    const { r, c } = a;
    const d = a.delay ?? 0;
    const row = (rr: number) => {
      for (let cc = 0; cc < this.cols; cc++) hit(rr, cc, d + Math.abs(cc - c) * LINE_STEP);
    };
    const col = (cc: number) => {
      for (let rr = 0; rr < this.rows; rr++) hit(rr, cc, d + Math.abs(rr - r) * LINE_STEP);
    };
    const area = (rad: number, cutCorners: boolean) => {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (cutCorners && Math.abs(dr) === rad && Math.abs(dc) === rad) continue;
          hit(r + dr, c + dc, d + Math.max(Math.abs(dr), Math.abs(dc)) * 0.04);
        }
      }
    };

    switch (a.kind) {
      case 'hit':
        hit(r, c, d);
        break;
      case 'rocketH':
        row(r);
        break;
      case 'rocketV':
        col(c);
        break;
      case 'cross':
        row(r);
        col(c);
        break;
      case 'bigCross':
        for (let k = -1; k <= 1; k++) {
          row(r + k);
          col(c + k);
        }
        break;
      case 'bomb':
        area(2, true);
        break;
      case 'bigBomb':
        area(3, false);
        break;
      case 'clearAll':
        for (let rr = 0; rr < this.rows; rr++) {
          for (let cc = 0; cc < this.cols; cc++) hit(rr, cc, d + (Math.abs(rr - r) + Math.abs(cc - c)) * 0.03);
        }
        break;
      case 'light':
      case 'lightConvert': {
        hit(r, c, d);
        const skip = taken();
        const color = a.kind === 'light' && a.color !== undefined && a.color >= 0 ? a.color : this.mostCommon(skip);
        a.color = color;
        a.targets = [];
        if (a.kind === 'lightConvert') a.converted = [];
        let k = 0;
        for (let rr = 0; rr < this.rows; rr++) {
          for (let cc = 0; cc < this.cols; cc++) {
            const t = this.cells[rr][cc].tile;
            if (!t || t.item || t.special !== 'none' || t.color !== color || skip.has(rr * this.cols + cc)) continue;
            a.targets.push([rr, cc]);
            if (a.kind === 'lightConvert' && this.cells[rr][cc].ice > 0) a.converted!.push('none');
            if (a.kind === 'lightConvert' && this.cells[rr][cc].ice === 0) {
              t.special = isRocket(a.carry ?? 'none')
                ? this.rng.next() < 0.5
                  ? 'rocketH'
                  : 'rocketV'
                : a.carry && a.carry !== 'none'
                  ? a.carry
                  : 'bomb';
              a.converted!.push(t.special);
              hit(rr, cc, d + 0.35 + k * 0.04);
            } else {
              hit(rr, cc, d + 0.15 + k * 0.02);
            }
            k++;
          }
        }
        break;
      }
      case 'propeller':
      case 'tripleProp': {
        hit(r, c, d);
        for (const [dr, dc] of DIRS) hit(r + dr, c + dc, d + 0.05);
        a.targets = [];
        const count = a.kind === 'tripleProp' ? 3 : 1;
        for (let k = 0; k < count; k++) {
          const t = this.pickTarget(taken(), [r, c]);
          chosen.add(t[0] * this.cols + t[1]);
          a.targets.push(t);
          const landing = d + PROP_FLIGHT;
          if (a.carry && a.carry !== 'none') queue.push({ kind: a.carry, r: t[0], c: t[1], delay: landing });
          hit(t[0], t[1], landing);
        }
        break;
      }
    }
  }

  /** Propellers aim for whatever the goals still need. */
  private pickTarget(taken: Set<number>, origin: Pos): Pos {
    const needs = (type: Goal['type']) => this.goals.some((g) => g.type === type && g.remaining > 0);
    const colors = new Set(this.goals.filter((g) => g.type === 'color' && g.remaining > 0).map((g) => g.color));
    const tiers: Pos[][] = [[], [], []];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.cells[r][c];
        if (cell.hole || taken.has(r * this.cols + c)) continue;
        if (cell.box > 0) {
          if (needs('box')) tiers[0].push([r, c]);
        } else if (cell.tile && !cell.tile.item) {
          if (cell.grass && needs('grass')) tiers[0].push([r, c]);
          else if (cell.ice > 0 && needs('items')) tiers[0].push([r, c]);
          else if (!cell.carpet && needs('carpet')) tiers[1].push([r, c]);
          else if (colors.has(cell.tile.color)) tiers[1].push([r, c]);
          else tiers[2].push([r, c]);
        }
      }
    }
    for (const tier of tiers) if (tier.length) return this.rng.pick(tier);
    return origin;
  }

  private mostCommon(skip: Set<number>): number {
    const counts = new Map<number, number>();
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const t = this.cells[r][c].tile;
        if (!t || t.item || t.special !== 'none' || skip.has(r * this.cols + c)) continue;
        counts.set(t.color, (counts.get(t.color) ?? 0) + 1);
      }
    }
    let best = 0;
    let bestCount = -1;
    for (const [color, count] of counts) {
      if (count > bestCount) {
        best = color;
        bestCount = count;
      }
    }
    return best;
  }

  private progress(type: Goal['type'], color = -1): void {
    for (const g of this.goals) {
      if (g.type === type && (type !== 'color' || g.color === color) && g.remaining > 0) g.remaining--;
    }
  }

  private apply(
    groups: Group[],
    clear: Map<number, number>,
    boxHit: Map<number, number>,
    iceHit: Map<number, number>,
    spread: Map<number, number>,
    acts: Act[],
    cascade: number,
  ): ClearEvents {
    const W = this.cols;
    const ev: ClearEvents = {
      cleared: [],
      boxes: [],
      grass: [],
      ice: [],
      carpet: [],
      chests: [],
      created: [],
      acts,
      groups: groups.length,
      score: 0,
    };
    for (const [i, delay] of clear) {
      const r = Math.floor(i / W);
      const c = i % W;
      const cell = this.cells[r][c];
      const t = cell.tile;
      if (!t) continue;
      ev.cleared.push({ id: t.id, r, c, color: t.color, special: t.special, delay });
      if (t.color >= 0) this.progress('color', t.color);
      if (cell.grass) {
        cell.grass = false;
        ev.grass.push({ r, c, delay });
        this.progress('grass');
      }
      cell.tile = null;
    }
    for (const [i, delay] of boxHit) {
      const r = Math.floor(i / W);
      const c = i % W;
      const cell = this.cells[r][c];
      cell.box = Math.max(0, cell.box - 1);
      ev.boxes.push({ r, c, hp: cell.box, delay, jar: cell.box === 0 && cell.jar >= 0 ? cell.jar : undefined });
      if (cell.box === 0) {
        if (cell.chest) {
          cell.chest = false;
          ev.chests.push({ r, c, delay });
        } else if (cell.jar >= 0) {
          cell.jar = -1;
          this.progress('jar');
        } else {
          this.progress('box');
        }
      }
    }
    for (const [i, delay] of iceHit) {
      const r = Math.floor(i / W);
      const c = i % W;
      const cell = this.cells[r][c];
      cell.ice = Math.max(0, cell.ice - 1);
      const bubble = cell.bubble;
      ev.ice.push({ r, c, delay, left: cell.ice, bubble: bubble || undefined });
      if (bubble && cell.ice === 0) {
        cell.bubble = false;
        this.progress('bubble');
      }
    }
    for (const [i, delay] of spread) {
      const r = Math.floor(i / W);
      const c = i % W;
      const cell = this.cells[r][c];
      if (cell.carpet || cell.hole || cell.box > 0) continue;
      cell.carpet = true;
      ev.carpet.push({ r, c, delay });
      this.progress('carpet');
    }
    for (const g of groups) {
      if (g.special === 'none') continue;
      // The usual spot, or another emptied cell of the match if an iced tile stayed there.
      const free = (p: Pos) => !this.cells[p[0]][p[1]].tile;
      const pos = free(g.pos) ? g.pos : g.cells.find(free);
      if (!pos) continue;
      const [r, c] = pos;
      const tile = this.newTile(-1, g.special);
      this.cells[r][c].tile = tile;
      ev.created.push({ r, c, tile, from: g.cells });
    }
    ev.score =
      ev.cleared.length * POINTS.tile * (cascade + 1) +
      boxHit.size * POINTS.boxLayer +
      ev.grass.length * POINTS.grass +
      ev.ice.length * POINTS.ice +
      ev.carpet.length * POINTS.carpet;
    return ev;
  }

  // ---------------------------------------------------------------- gravity

  /**
   * Drops tiles into empty cells. Tiles fall straight through holes, crates block
   * them, and cells shadowed by a crate are filled by sliding in diagonally.
   */
  collapse(): Spawn[] {
    const spawns: Spawn[] = [];
    const counts = new Array<number>(this.cols).fill(0);
    let items = this.itemsOnBoard;
    for (let guard = 0; guard < 2000; guard++) {
      let moved = false;
      for (let c = 0; c < this.cols; c++) {
        for (let r = this.rows - 1; r >= 0; r--) {
          const cell = this.cells[r][c];
          if (cell.hole || cell.box > 0 || cell.tile) continue;
          let rr = r - 1;
          while (rr >= 0) {
            const above = this.cells[rr][c];
            if (above.hole || (above.box === 0 && !above.tile)) rr--;
            else break;
          }
          if (rr < 0) {
            const t = this.spawnTile(items);
            if (t.item) items++;
            cell.tile = t;
            counts[c]++;
            spawns.push({ id: t.id, r, c, startRow: -counts[c] });
            moved = true;
          } else if (!this.blocks(rr, c)) {
            cell.tile = this.cells[rr][c].tile;
            this.cells[rr][c].tile = null;
            moved = true;
          }
        }
      }
      if (moved) continue;
      if (!this.slideOne()) break;
    }
    return spawns;
  }

  private slideOne(): boolean {
    for (let r = this.rows - 1; r >= 1; r--) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.cells[r][c];
        if (cell.hole || cell.box > 0 || cell.tile) continue;
        for (const dc of [-1, 1]) {
          if (!this.inside(r - 1, c + dc)) continue;
          const src = this.cells[r - 1][c + dc];
          if (this.movable(r - 1, c + dc)) {
            cell.tile = src.tile;
            src.tile = null;
            return true;
          }
        }
      }
    }
    return false;
  }

  /** A new tile from the top: usually a color, sometimes a pending golden egg. */
  private spawnTile(itemsOnBoard: number): Tile {
    if (this.pendingItems > 0 && itemsOnBoard < 2 && this.rng.next() < 0.15) {
      this.pendingItems--;
      return this.newItem();
    }
    return this.newTile(this.randColor());
  }

  /** Removes golden eggs standing on an exit; returns where they were. */
  collect(): { id: number; r: number; c: number }[] {
    const out: { id: number; r: number; c: number }[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.cells[r][c];
        if (cell.exit && cell.tile?.item) {
          out.push({ id: cell.tile.id, r, c });
          cell.tile = null;
          this.progress('items');
        }
      }
    }
    return out;
  }

  /** Rearranges plain tiles until there is a move and no ready-made match. */
  shuffle(): void {
    const pos: Pos[] = [];
    const tiles: Tile[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const t = this.cells[r][c].tile;
        if (t && t.special === 'none' && !t.item && this.cells[r][c].ice === 0) {
          pos.push([r, c]);
          tiles.push(t);
        }
      }
    }
    const place = () => pos.forEach(([r, c], i) => (this.cells[r][c].tile = tiles[i]));
    for (let attempt = 0; attempt < 200; attempt++) {
      this.rng.shuffle(tiles);
      place();
      if (!this.findGroups().length && this.findMove()) return;
    }
    // Not enough variety to rearrange: recolor instead (any matches get resolved by the caller).
    for (let attempt = 0; attempt < 200; attempt++) {
      for (const t of tiles) t.color = this.randColor();
      if (this.findMove()) return;
    }
  }

  // ---------------------------------------------------------------- end of level

  /** Puts pre-level boosters on random plain tiles (never iced ones or eggs). */
  placeBoosters(kinds: Special[]): void {
    const spots: Pos[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const t = this.cells[r][c].tile;
        if (t && t.special === 'none' && !t.item && this.cells[r][c].ice === 0) spots.push([r, c]);
      }
    }
    this.rng.shuffle(spots);
    kinds.forEach((kind, i) => {
      const p = spots[i];
      if (!p) return;
      const t = this.cells[p[0]][p[1]].tile!;
      t.special = kind;
      t.color = -1;
    });
  }

  /**
   * Places pre-level boosters, choosing each rocket's direction from the
   * board's own seeded RNG (so the same seed always gives the same start).
   */
  placePreBoosters(kinds: readonly PreBooster[]): void {
    this.placeBoosters(kinds.map((k): Special => (k === 'rocket' ? (this.rng.next() < 0.5 ? 'rocketH' : 'rocketV') : k)));
  }

  /** Turns n random tiles into rockets for the leftover-moves bonus. */
  rushActs(n: number): Act[] {
    const cand: Pos[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const t = this.cells[r][c].tile;
        if (t && t.special === 'none' && !t.item && this.cells[r][c].ice === 0) cand.push([r, c]);
      }
    }
    this.rng.shuffle(cand);
    return cand.slice(0, n).map(([r, c], i) => {
      const t = this.cells[r][c].tile!;
      const special = this.rng.next() < 0.5 ? 'rocketH' : 'rocketV';
      t.special = special;
      return { kind: special, r, c, consume: [t.id], delay: 0.1 + i * 0.12 };
    });
  }

  /** Fires every booster still on the board. */
  specialActs(): Act[] {
    const acts: Act[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const t = this.cells[r][c].tile;
        if (t && t.special !== 'none' && this.cells[r][c].ice === 0) acts.push({ kind: t.special, r, c, consume: [t.id], delay: acts.length * 0.15 });
      }
    }
    return acts;
  }
}
