import type { Act, Board, ClearEvents, InLevelTool, Pos, Special } from './board';

/**
 * The logic → presentation contract. A move is resolved completely and
 * synchronously into an ordered list of events; the view only plays them
 * back, so animation can never change a result.
 */

export interface TileInfo {
  id: number;
  color: number;
  special: Special;
  item: boolean;
}

/** A tile that moved during gravity (straight falls and diagonal slides). */
export interface TileMove {
  id: number;
  from: Pos;
  to: Pos;
}

/** A new tile entering from above the board. */
export interface SpawnInfo extends TileInfo {
  r: number;
  c: number;
  /** Row above the board it starts from (negative). */
  startRow: number;
}

export type MoveEvent =
  /** Two tiles traded places (ids are the tiles that were at a and b before). */
  | { type: 'swap'; a: Pos; b: Pos }
  /** An invalid swap: the tiles try and come back. */
  | { type: 'swapBack'; a: Pos; b: Pos }
  /** One clearing pass. [gain] is the score it earned, [goals] the remaining counts after it. */
  | { type: 'pass'; cascade: number; ev: ClearEvents; gain: number; goals: number[] }
  /** Gravity and refills after a pass. */
  | { type: 'fall'; moves: TileMove[]; spawns: SpawnInfo[] }
  /** Golden eggs leaving through exits. */
  | { type: 'collect'; items: { id: number; r: number; c: number }[]; goals: number[] }
  /** The whole board rearranged (tile positions and colors after). */
  | { type: 'shuffle'; tiles: (TileInfo & { r: number; c: number })[] }
  /** Tiles turned into specials outside a pass (the leftover-moves bonus). */
  | { type: 'convert'; tiles: { id: number; r: number; c: number; special: Special }[] }
  /** An in-level booster is used at (r, c) (the view plays its activation before the passes). */
  | { type: 'booster'; kind: InLevelTool; r: number; c: number };

export interface TurnResult {
  events: MoveEvent[];
  /** Score earned by the whole turn. */
  gain: number;
}

const goalCounts = (b: Board): number[] => b.goals.map((g) => g.remaining);

function positions(b: Board): Map<number, Pos> {
  const out = new Map<number, Pos>();
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const t = b.cells[r][c].tile;
      if (t) out.set(t.id, [r, c]);
    }
  }
  return out;
}

/** Gravity + refill as an event (moves are found by comparing tile positions). */
function fall(b: Board): MoveEvent & { type: 'fall' } {
  const before = positions(b);
  const spawns = b.collapse();
  const spawned = new Set(spawns.map((s) => s.id));
  const after = positions(b);
  const moves: TileMove[] = [];
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const t = b.cells[r][c].tile;
      if (!t || spawned.has(t.id)) continue;
      const from = before.get(t.id);
      if (from && (from[0] !== r || from[1] !== c)) moves.push({ id: t.id, from, to: [r, c] });
    }
  }
  return {
    type: 'fall',
    moves,
    // A spawned tile can keep falling within the same collapse: use where it ended up.
    spawns: spawns.map((s) => {
      const [r, c] = after.get(s.id)!;
      const t = b.cells[r][c].tile!;
      return { id: s.id, r, c, startRow: s.startRow, color: t.color, special: t.special, item: !!t.item };
    }),
  };
}

/** Collects eggs on exits, refilling after each round (as the game always did). */
function collectRounds(b: Board, out: MoveEvent[]): void {
  for (let round = 0; round < 20; round++) {
    const items = b.collect();
    if (!items.length) return;
    out.push({ type: 'collect', items, goals: goalCounts(b) });
    const f = fall(b);
    if (f.moves.length || f.spawns.length) out.push(f);
  }
}

/**
 * Resolves acts and/or matches until the board is stable: clear pass, fall,
 * eggs, and again, exactly as the old step-by-step loop did.
 */
export function resolveCascade(b: Board, acts: Act[], swapCells: Pos[], out: MoveEvent[] = []): TurnResult {
  let gain = 0;
  collectRounds(b, out); // a swap can move an egg straight onto an exit
  for (let cascade = 0; cascade < 60; cascade++) {
    const ev = b.clearPass(acts, swapCells, cascade);
    if (!ev) break;
    gain += ev.score;
    out.push({ type: 'pass', cascade, ev, gain: ev.score, goals: goalCounts(b) });
    const f = fall(b);
    if (f.moves.length || f.spawns.length) out.push(f);
    collectRounds(b, out);
    acts = [];
    swapCells = [];
  }
  return { events: out, gain };
}

/**
 * A swap attempt from a to b. Invalid swaps leave the board unchanged and
 * produce only a swapBack event (and no move is spent).
 */
export function resolveSwap(b: Board, a: Pos, to: Pos): (TurnResult & { valid: boolean }) | null {
  if (!b.canSwap(a, to)) return null;
  b.swap(a, to);
  const acts = b.evaluateSwap(a, to);
  if (!acts) {
    b.swap(a, to);
    return { valid: false, events: [{ type: 'swapBack', a, b: to }], gain: 0 };
  }
  const events: MoveEvent[] = [{ type: 'swap', a, b: to }];
  const res = resolveCascade(b, acts, [to, a], events);
  return { valid: true, ...res };
}

/**
 * An in-level booster: the hammer hits one cell, the arrow clears row r, the
 * cannon clears column c, the shuffle rearranges the board. It never costs a
 * move. The first event names the booster so the view can play its own
 * activation; the rest is an ordinary cascade.
 */
export function resolveBooster(b: Board, kind: InLevelTool, p: Pos = [0, 0]): TurnResult {
  const [r, c] = p;
  const events: MoveEvent[] = [{ type: 'booster', kind, r, c }];
  if (kind === 'shuffle') {
    const res = resolveShuffle(b);
    return { events: [...events, ...res.events], gain: res.gain };
  }
  const act: Act = { kind: kind === 'hammer' ? 'hit' : kind === 'arrow' ? 'rocketH' : 'rocketV', r, c, tool: kind };
  return resolveCascade(b, [act], [], events);
}

/** Rearranges the board (dead board or shuffle booster) and resolves any matches. */
export function resolveShuffle(b: Board): TurnResult {
  b.shuffle();
  const tiles: (TileInfo & { r: number; c: number })[] = [];
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const t = b.cells[r][c].tile;
      if (t) tiles.push({ id: t.id, r, c, color: t.color, special: t.special, item: !!t.item });
    }
  }
  const events: MoveEvent[] = [{ type: 'shuffle', tiles }];
  const res = resolveCascade(b, [], [], events);
  return res;
}

/**
 * The win bonus: leftover moves turn tiles into rockets that fire, then every
 * special still on the board fires. Returns the events and the bonus score
 * earned by the blasts (the per-move bonus is added by the caller).
 */
export function resolveBonus(b: Board, movesLeft: number): TurnResult {
  const events: MoveEvent[] = [];
  let gain = 0;
  if (movesLeft > 0) {
    const acts = b.rushActs(Math.min(movesLeft, 15));
    events.push({
      type: 'convert',
      tiles: acts.map((a) => ({ id: a.consume![0], r: a.r, c: a.c, special: a.kind as Special })),
    });
    gain += resolveCascade(b, acts, [], events).gain;
  }
  for (let round = 0; round < 5; round++) {
    const rest = b.specialActs();
    if (!rest.length) break;
    gain += resolveCascade(b, rest, [], events).gain;
  }
  return { events, gain };
}

/**
 * A headless copy of what the view shows, updated only from events. Used by
 * tests to prove the events fully describe the board, and by the renderer as
 * its tile model.
 */
export class ViewModel {
  tiles = new Map<number, TileInfo & { r: number; c: number }>();
  grid: (number | null)[][];
  box: number[][];
  chest: boolean[][];
  ice: number[][];
  grass: boolean[][];
  carpet: boolean[][];
  bubble: boolean[][];
  jar: number[][];

  constructor(b: Board) {
    this.grid = b.cells.map((row) => row.map((cell) => cell.tile?.id ?? null));
    this.box = b.cells.map((row) => row.map((cell) => cell.box));
    this.chest = b.cells.map((row) => row.map((cell) => cell.chest));
    this.ice = b.cells.map((row) => row.map((cell) => cell.ice));
    this.grass = b.cells.map((row) => row.map((cell) => cell.grass));
    this.carpet = b.cells.map((row) => row.map((cell) => cell.carpet));
    this.bubble = b.cells.map((row) => row.map((cell) => cell.bubble));
    this.jar = b.cells.map((row) => row.map((cell) => cell.jar));
    b.cells.forEach((row, r) =>
      row.forEach((cell, c) => {
        const t = cell.tile;
        if (t) this.tiles.set(t.id, { id: t.id, color: t.color, special: t.special, item: !!t.item, r, c });
      }),
    );
  }

  idAt(r: number, c: number): number | null {
    return this.grid[r]?.[c] ?? null;
  }

  private place(id: number, r: number, c: number): void {
    const t = this.tiles.get(id)!;
    t.r = r;
    t.c = c;
    this.grid[r][c] = id;
  }

  apply(e: MoveEvent): void {
    switch (e.type) {
      case 'swap': {
        const ia = this.idAt(e.a[0], e.a[1])!;
        const ib = this.idAt(e.b[0], e.b[1])!;
        this.place(ia, e.b[0], e.b[1]);
        this.place(ib, e.a[0], e.a[1]);
        break;
      }
      case 'swapBack':
      case 'booster':
        break;
      case 'pass': {
        const ev = e.ev;
        for (const a of ev.acts) {
          if (a.kind === 'lightConvert' && a.targets && a.converted) {
            a.targets.forEach(([r, c], i) => {
              const id = this.idAt(r, c);
              const sp = a.converted![i];
              if (id !== null && sp && sp !== 'none') this.tiles.get(id)!.special = sp;
            });
          }
        }
        for (const cl of ev.cleared) {
          this.tiles.delete(cl.id);
          if (this.grid[cl.r][cl.c] === cl.id) this.grid[cl.r][cl.c] = null;
        }
        for (const bx of ev.boxes) {
          this.box[bx.r][bx.c] = bx.hp;
          if (bx.hp === 0) this.jar[bx.r][bx.c] = -1;
        }
        for (const ch of ev.chests) this.chest[ch.r][ch.c] = false;
        for (const g of ev.grass) this.grass[g.r][g.c] = false;
        for (const i of ev.ice) {
          this.ice[i.r][i.c] = i.left;
          if (i.left === 0) this.bubble[i.r][i.c] = false;
        }
        for (const k of ev.carpet) this.carpet[k.r][k.c] = true;
        for (const cr of ev.created) {
          const t = cr.tile;
          this.tiles.set(t.id, { id: t.id, color: t.color, special: t.special, item: !!t.item, r: cr.r, c: cr.c });
          this.grid[cr.r][cr.c] = t.id;
        }
        break;
      }
      case 'fall': {
        for (const m of e.moves) if (this.grid[m.from[0]][m.from[1]] === m.id) this.grid[m.from[0]][m.from[1]] = null;
        for (const m of e.moves) this.place(m.id, m.to[0], m.to[1]);
        for (const s of e.spawns) {
          this.tiles.set(s.id, { id: s.id, color: s.color, special: s.special, item: s.item, r: s.r, c: s.c });
          this.grid[s.r][s.c] = s.id;
        }
        break;
      }
      case 'collect':
        for (const it of e.items) {
          this.tiles.delete(it.id);
          if (this.grid[it.r][it.c] === it.id) this.grid[it.r][it.c] = null;
        }
        break;
      case 'shuffle':
        for (const row of this.grid) row.fill(null);
        for (const t of e.tiles) {
          const v = this.tiles.get(t.id)!;
          v.color = t.color;
          v.special = t.special;
          this.place(t.id, t.r, t.c);
        }
        break;
      case 'convert':
        for (const t of e.tiles) {
          const v = this.tiles.get(t.id);
          if (v) v.special = t.special;
        }
        break;
    }
  }

  /** Where this model differs from the board, or null when it shows exactly what the board holds. */
  diff(b: Board): string | null {
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const cell = b.cells[r][c];
        const id = this.grid[r][c];
        const t = cell.tile;
        const at = `(${r},${c})`;
        if ((t?.id ?? null) !== id) return `${at} tile ${t?.id ?? null} vs view ${id}`;
        if (t) {
          const v = this.tiles.get(t.id);
          if (!v || v.r !== r || v.c !== c) return `${at} tile ${t.id} position`;
          if (v.special !== t.special || v.color !== t.color) return `${at} tile ${t.id} ${t.special}/${t.color} vs ${v.special}/${v.color}`;
        }
        if (this.box[r][c] !== cell.box) return `${at} box ${cell.box} vs ${this.box[r][c]}`;
        if (this.ice[r][c] !== cell.ice) return `${at} ice ${cell.ice} vs ${this.ice[r][c]}`;
        if (this.grass[r][c] !== cell.grass) return `${at} grass`;
        if (this.carpet[r][c] !== cell.carpet) return `${at} carpet`;
        if (this.bubble[r][c] !== cell.bubble) return `${at} bubble`;
        if (this.jar[r][c] !== cell.jar) return `${at} jar`;
        if (this.chest[r][c] !== cell.chest) return `${at} chest`;
      }
    }
    const n = positions(b).size;
    return this.tiles.size === n ? null : `tile count ${n} vs view ${this.tiles.size}`;
  }
}
