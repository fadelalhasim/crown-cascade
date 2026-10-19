import { drawFuseSpark, roundRect, type Ctx } from './art';
import type { Act, Board, ClearEvents, Pos, Special } from './board';
import type { Sfx } from './audio';
import { Camera } from './feel/camera';
import { Clock } from './feel/clock';
import { backOut, ease } from './feel/ease';
import { FEEL } from './feel/feelConfig';
import { Emitters } from './feel/emitters';
import { Particles, type Emit } from './feel/particles';
import { settings } from './feel/settings';
import { Sprites, TILE_BOX } from './feel/sprites';
import { TweenManager } from './feel/tween';
import { ViewModel, type MoveEvent } from './turn';

export { PALETTE, drawBox, drawCarpet, drawChest, drawGrass, drawIce, drawTile } from './art';

/** Called while events play, so the HUD and sounds stay in sync with the visuals. */
export interface PlayHooks {
  /** A clearing pass starts (score gain and goal counts after it). */
  pass?(e: Extract<MoveEvent, { type: 'pass' }>): void;
  /** Golden eggs reach an exit. */
  collect?(e: Extract<MoveEvent, { type: 'collect' }>): void;
  /** Playback was skipped: everything left was applied at once. */
  skipped?(rest: MoveEvent[]): void;
}

/** One tile on screen. Positions are in cells (fractional while moving). */
class TileView {
  id = 0;
  color = 0;
  special: Special = 'none';
  item = false;
  x = 0;
  y = 0;
  /** Where gravity is taking it. */
  tx = 0;
  ty = 0;
  vy = 0;
  /** Seconds before it starts falling (stagger). */
  wait = 0;
  falling = false;
  /** Horizontal distance left to cover while falling (diagonal slides). */
  fx0 = 0;
  fy0 = 0;
  scale = 1;
  sx = 1;
  sy = 1;
  alpha = 1;
  rot = 0;
  /** Offsets in cells (shakes, nudges, pushes). */
  ox = 0;
  oy = 0;
  /** Idle shine (1 → 0 while it sweeps). */
  shine = 0;
  /** Touch: 0 rest → 1 fully pressed. */
  press = 0;
  /** Extra scale while swapping (lead tile grows, trailing tile shrinks). */
  lift = 1;
  /** Refill entrance 0 → 1 (fade and scale in). */
  enter = 1;
  [key: string]: unknown;
}

/** A tile leaving the board: drawn normally until [t] reaches 0, then it pops. */
interface Dying {
  color: number;
  special: Special;
  item: boolean;
  x: number;
  y: number;
  t: number;
  /** Turns into this special at [convertAt] (light-ball conversions). */
  convertTo?: Special;
  convertAt?: number;
  popped: boolean;
  /** Pulled into a new special at this cell instead of popping. */
  pullTo?: Pos;
  x0?: number;
  y0?: number;
}

interface Effect {
  t: number;
  dur: number;
  start?: () => void;
  draw: (ctx: Ctx, p: number) => void;
}

const MARGIN = 0.75; // cells of canvas around the board for shake, zoom and debris

export class Renderer {
  board: Board | null = null;
  vm: ViewModel | null = null;
  cell = 40;
  selected: Pos | null = null;
  hint: [Pos, Pos] | null = null;
  sfx: Sfx | null = null;
  readonly clock = new Clock();
  readonly camera = new Camera();
  readonly tweens = new TweenManager();
  readonly particles = new Particles();
  readonly sprites = new Sprites();
  readonly emit = new Emitters(this.particles);
  private readonly ctx: Ctx;
  private dpr = 1;
  private time = 0;
  private tiles = new Map<number, TileView>();
  private pool: TileView[] = [];
  private dying: Dying[] = [];
  private fx: Effect[] = [];
  /** What obstacles look like right now (changes at each hit's delay). */
  private ob = { box: [] as number[][], chest: [] as boolean[][], ice: [] as number[][], grass: [] as boolean[][], carpet: [] as boolean[][] };
  private holes: boolean[][] = [];
  private exits: boolean[][] = [];
  private falling = 0;
  private fallWaiters: (() => void)[] = [];
  private skipping = false;
  /** True while a list of events is playing. */
  playing = false;
  /** The event being played (debug overlay). */
  current = "";
  private flash = 0;
  /** The tile under the finger. */
  private pressed: TileView | null = null;
  /** Running custom animations (swap arcs, nope shakes). */
  private motions: { p: number; done: boolean; step: () => void }[] = [];
  private landTicks = 0;
  /** Per-cell obstacle wobble (1 → 0 after a hit) and carpet unroll (0 → 1). */
  private jolt: number[][] = [];
  private unroll: number[][] = [];
  /** Watchdog: seconds playback has waited with nothing animating. */
  private stall = 0;
  private stallWake: (() => void) | null = null;
  private shineIn = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  // -------------------------------------------------------------- setup

  setBoard(board: Board): void {
    this.board = board;
    this.vm = new ViewModel(board);
    this.tweens.clear();
    this.particles.clear();
    this.camera.reset();
    this.dying = [];
    this.fx = [];
    this.selected = null;
    this.hint = null;
    this.falling = 0;
    this.fallWaiters = [];
    this.skipping = false;
    this.playing = false;
    this.pressed = null;
    this.motions = [];
    for (const t of this.tiles.values()) this.pool.push(t);
    this.tiles.clear();
    this.holes = board.cells.map((row) => row.map((c) => c.hole));
    this.jolt = board.cells.map((row) => row.map(() => 0));
    this.unroll = board.cells.map((row) => row.map(() => 1));
    this.exits = board.cells.map((row) => row.map((c) => c.exit));
    this.syncObstacles();
    // Opening drop: every tile falls in from above, column by column.
    for (const t of this.vm.tiles.values()) {
      const v = this.addTile(t.id, t.color, t.special, t.item, t.c, t.r - board.rows - 1);
      v.enter = 0;
      this.startFall(v, t.c, t.r, t.c * 0.035 + (board.rows - t.r) * 0.012);
    }
    this.resize();
  }

  private syncObstacles(): void {
    const vm = this.vm!;
    this.ob.box = vm.box.map((r) => r.slice());
    this.ob.chest = vm.chest.map((r) => r.slice());
    this.ob.ice = vm.ice.map((r) => r.slice());
    this.ob.grass = vm.grass.map((r) => r.slice());
    this.ob.carpet = vm.carpet.map((r) => r.slice());
  }

  resize(): void {
    const b = this.board;
    const parent = this.canvas.parentElement;
    if (!b || !parent) return;
    this.cell = Math.max(16, Math.floor(Math.min(parent.clientWidth / b.cols, parent.clientHeight / b.rows)));
    this.dpr = Math.min(window.devicePixelRatio || 1, FEEL.quality.dprCap[settings.tier]);
    const m = Math.round(MARGIN * this.cell);
    const w = this.cell * b.cols + m * 2;
    const h = this.cell * b.rows + m * 2;
    // The canvas overhangs the board by the margin on every side (negative margins keep the layout).
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.style.margin = `${-m}px`;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.sprites.setScale(this.cell, this.dpr);
    this.particles.cap = settings.particleCap;
  }

  private get margin(): number {
    return Math.round(MARGIN * this.cell);
  }

  cellAt(clientX: number, clientY: number): Pos | null {
    const b = this.board;
    if (!b) return null;
    const rect = this.canvas.getBoundingClientRect();
    const c = Math.floor((clientX - rect.left - this.margin) / this.cell);
    const r = Math.floor((clientY - rect.top - this.margin) / this.cell);
    return b.inside(r, c) ? [r, c] : null;
  }

  // -------------------------------------------------------------- tiles

  private addTile(id: number, color: number, special: Special, item: boolean, x: number, y: number): TileView {
    const v = this.pool.pop() ?? new TileView();
    v.id = id;
    v.color = color;
    v.special = special;
    v.item = item;
    v.x = v.tx = x;
    v.y = v.ty = y;
    v.vy = 0;
    v.wait = 0;
    v.falling = false;
    v.scale = v.sx = v.sy = v.alpha = 1;
    v.rot = v.ox = v.oy = v.shine = v.press = 0;
    v.lift = v.enter = 1;
    this.tiles.set(id, v);
    return v;
  }

  private dropTile(id: number): TileView | undefined {
    const v = this.tiles.get(id);
    if (!v) return undefined;
    this.tiles.delete(id);
    this.tweens.kill(v);
    if (v.falling) this.landed(v);
    if (this.pressed === v) this.pressed = null;
    this.pool.push(v);
    return v;
  }

  private startFall(v: TileView, c: number, r: number, wait: number): void {
    if (!v.falling) this.falling++;
    v.falling = true;
    v.tx = c;
    v.ty = r;
    v.fx0 = v.x;
    v.fy0 = v.y;
    v.vy = 0;
    v.wait = wait;
  }

  private landed(v: TileView): void {
    v.falling = false;
    this.falling--;
    if (this.falling <= 0) {
      this.falling = 0;
      const w = this.fallWaiters;
      this.fallWaiters = [];
      w.forEach((f) => f());
    }
  }

  private waitFalls(): Promise<void> {
    if (this.falling <= 0) return Promise.resolve();
    return new Promise((res) => this.fallWaiters.push(res));
  }

  /** Waits [s] seconds of game time (respects hit-stop and slow motion); a skip ends it early. */
  wait(s: number): Promise<void> {
    if (s <= 0 || this.skipping) return Promise.resolve();
    return new Promise((res) => {
      const done = () => {
        if (this.waits.delete(done)) res();
      };
      this.waits.add(done);
      this.tweens.delayCall(s, done);
    });
  }

  private waits = new Set<() => void>();

  // -------------------------------------------------------------- touch

  /** Finger down on a cell: the tile lifts with a glow. Returns whether a tile reacted. */
  press(p: Pos): boolean {
    this.release();
    const vm = this.vm;
    if (!vm || this.playing) return false;
    const id = vm.idAt(p[0], p[1]);
    const v = id === null ? undefined : this.tiles.get(id);
    if (!v || v.falling || vm.ice[p[0]][p[1]] > 0) return false;
    this.pressed = v;
    this.tweens.kill(v, 'press');
    this.tweens.to(v, 'press', 1, FEEL.touch.pressTime, { ease: ease.backOut });
    return true;
  }

  /** The finger moved by (dx, dy) cells: the tile follows a little along the main axis. */
  drag(dx: number, dy: number): void {
    const v = this.pressed;
    if (!v) return;
    const max = FEEL.touch.dragFollow;
    this.tweens.kill(v, 'ox');
    this.tweens.kill(v, 'oy');
    // Rubber band: follows freely at first, then resists.
    const band = (d: number) => Math.sign(d) * max * (1 - Math.exp(-Math.abs(d) / max));
    if (Math.abs(dx) >= Math.abs(dy)) {
      v.ox = band(dx);
      v.oy = 0;
    } else {
      v.oy = band(dy);
      v.ox = 0;
    }
  }

  /** Finger up (or the swap took over): the tile settles back. */
  release(): void {
    const v = this.pressed;
    if (!v) return;
    this.pressed = null;
    const t = FEEL.touch.releaseTime;
    this.tweens.kill(v, 'press');
    this.tweens.to(v, 'press', 0, t, { ease: ease.quadOut });
    if (v.ox || v.oy) {
      this.tweens.to(v, 'ox', 0, t, { ease: ease.backOut });
      this.tweens.to(v, 'oy', 0, t, { ease: ease.backOut });
    }
  }

  /** Runs [step] every frame while p eases 0 → 1 over [dur]. */
  private motion(dur: number, curve: (t: number) => number, step: (p: number) => void): Promise<void> {
    return new Promise((done) => {
      const m = { p: 0, done: false, step: () => step(m.p) };
      this.motions.push(m);
      this.tweens.to(m, 'p', 1, dur, {
        ease: curve,
        onComplete: () => {
          step(1);
          m.done = true;
          done();
        },
      });
    });
  }

  /** Takes a tile out of the player's hand, keeping where it is on screen. */
  private takeFromHand(v: TileView): void {
    if (this.pressed === v) this.pressed = null;
    this.tweens.kill(v, 'ox');
    this.tweens.kill(v, 'oy');
    this.tweens.kill(v, 'press');
    v.x += v.ox;
    v.y += v.oy;
    v.ox = v.oy = 0;
    if (v.press > 0) this.tweens.to(v, 'press', 0, FEEL.swap.time, { ease: ease.quadOut });
  }

  // -------------------------------------------------------------- playback

  /** Plays a move's events in order. Resolves when the board is still again. */
  async play(events: MoveEvent[], hooks: PlayHooks = {}): Promise<void> {
    this.playing = true;
    try {
      for (let i = 0; i < events.length; i++) {
        if (this.skipping) {
          const rest = events.slice(i);
          for (const e of rest) this.vm!.apply(e);
          this.snap();
          hooks.skipped?.(rest);
          break;
        }
        this.current = events[i].type;
        await Promise.race([this.playEvent(events[i], hooks), new Promise<void>((res) => (this.stallWake = res))]);
      }
    } finally {
      this.playing = false;
      this.skipping = false;
    }
  }

  /** Finishes the current playback instantly (the result is already decided). */
  skip(): void {
    if (!this.playing) return;
    this.skipping = true;
    for (const done of [...this.waits]) done();
    const w = this.fallWaiters;
    this.fallWaiters = [];
    w.forEach((f) => f());
  }

  /** Rebuilds every tile and obstacle from the view model, with no animation. */
  private snap(): void {
    const vm = this.vm!;
    for (const id of [...this.tiles.keys()]) this.dropTile(id);
    this.falling = 0;
    this.dying = [];
    this.tweens.clear();
    for (const t of vm.tiles.values()) this.addTile(t.id, t.color, t.special, t.item, t.c, t.r);
    this.syncObstacles();
    const w = this.fallWaiters;
    this.fallWaiters = [];
    w.forEach((f) => f());
  }

  private async playEvent(e: MoveEvent, hooks: PlayHooks): Promise<void> {
    const vm = this.vm!;
    switch (e.type) {
      case 'swap': {
        const a = this.tiles.get(vm.idAt(e.a[0], e.a[1])!)!;
        const b = this.tiles.get(vm.idAt(e.b[0], e.b[1])!)!;
        vm.apply(e);
        this.sfx?.swap();
        await this.animSwap(a, b, e.b, e.a);
        break;
      }
      case 'swapBack': {
        const a = this.tiles.get(vm.idAt(e.a[0], e.a[1])!)!;
        const b = this.tiles.get(vm.idAt(e.b[0], e.b[1])!)!;
        this.sfx?.swap();
        await this.animSwapBack(a, b, e.a, e.b);
        break;
      }
      case 'pass': {
        hooks.pass?.(e);
        const settle = this.playPass(e.ev, e.cascade);
        vm.apply(e);
        await this.wait(settle);
        break;
      }
      case 'fall': {
        vm.apply(e);
        this.playFall(e);
        await this.waitFalls();
        break;
      }
      case 'collect': {
        vm.apply(e);
        hooks.collect?.(e);
        this.sfx?.collect();
        for (const it of e.items) {
          const v = this.dropTile(it.id);
          this.dying.push({ color: 0, special: 'none', item: true, x: v?.x ?? it.c, y: v?.y ?? it.r, t: 0, popped: false });
          this.emit.gold(it.c + 0.5, it.r + 0.5);
          this.camera.shake(0.12);
        }
        await this.wait(0.3);
        break;
      }
      case 'shuffle': {
        vm.apply(e);
        this.sfx?.swap();
        for (const t of e.tiles) {
          const v = this.tiles.get(t.id);
          if (!v) continue;
          this.tweens.to(v, 'x', t.c, 0.45, { ease: ease.cubicInOut });
          this.tweens.to(v, 'y', t.r, 0.45, { ease: ease.cubicInOut });
          this.tweens.to(v, 'scale', 0.7, 0.2, { ease: ease.quadOut }).then(v, 'scale', 1, 0.25, { ease: ease.backOut });
          v.color = t.color;
          v.special = t.special;
        }
        await this.wait(0.5);
        break;
      }
      case 'convert': {
        vm.apply(e);
        e.tiles.forEach((t, i) => {
          const v = this.tiles.get(t.id);
          if (!v) return;
          this.tweens.delayCall(i * FEEL.bonus.convertGap, () => {
            v.special = t.special;
            v.scale = 0.4;
            this.tweens.to(v, 'scale', 1, 0.25, { ease: ease.backOut });
            this.burst(t.c, t.r, '#ffe27a', 6);
            this.sfx?.create();
          });
        });
        await this.wait(e.tiles.length * FEEL.bonus.convertGap + 0.3);
        break;
      }
    }
  }

  /** The dragged tile [a] leads (grows, arcs one way); [b] trails (shrinks, arcs the other). */
  private async animSwap(a: TileView, b: TileView, aTo: Pos, bTo: Pos): Promise<void> {
    const S = FEEL.swap;
    this.takeFromHand(a);
    this.takeFromHand(b);
    const [ax, ay, bx, by] = [a.x, a.y, b.x, b.y];
    const horizontal = aTo[0] === bTo[0];
    await this.motion(S.time, ease.cubicInOut, (p) => {
      a.x = ax + (aTo[1] - ax) * p;
      a.y = ay + (aTo[0] - ay) * p;
      b.x = bx + (bTo[1] - bx) * p;
      b.y = by + (bTo[0] - by) * p;
      const arc = Math.sin(p * Math.PI);
      if (horizontal) {
        a.oy = -arc * S.arc;
        b.oy = arc * S.arc;
      } else {
        a.ox = -arc * S.arc;
        b.ox = arc * S.arc;
      }
      a.lift = 1 + (S.leadScale - 1) * arc;
      b.lift = 1 + (S.trailScale - 1) * arc;
    });
    // Settle: a small squash that springs back with overshoot.
    for (const v of [a, b]) {
      v.sx = horizontal ? 0.92 : 1.08;
      v.sy = horizontal ? 1.08 : 0.92;
      this.tweens.to(v, 'sx', 1, S.settleTime, { ease: backOut(S.settleOvershoot) });
      this.tweens.to(v, 'sy', 1, S.settleTime, { ease: backOut(S.settleOvershoot) });
    }
  }

  /** Tries the swap halfway, comes back with overshoot, then a small "nope" shake. */
  private async animSwapBack(a: TileView, b: TileView, aHome: Pos, bHome: Pos): Promise<void> {
    const I = FEEL.invalid;
    this.takeFromHand(a);
    this.takeFromHand(b);
    const [ax, ay, bx, by] = [a.x, a.y, b.x, b.y];
    const amx = aHome[1] + (bHome[1] - aHome[1]) * I.reach;
    const amy = aHome[0] + (bHome[0] - aHome[0]) * I.reach;
    const bmx = bHome[1] + (aHome[1] - bHome[1]) * I.reach;
    const bmy = bHome[0] + (aHome[0] - bHome[0]) * I.reach;
    await this.motion(I.outTime, ease.quadOut, (p) => {
      a.x = ax + (amx - ax) * p;
      a.y = ay + (amy - ay) * p;
      b.x = bx + (bmx - bx) * p;
      b.y = by + (bmy - by) * p;
    });
    this.sfx?.invalid();
    await this.motion(I.backTime, ease.backOut, (p) => {
      a.x = amx + (aHome[1] - amx) * p;
      a.y = amy + (aHome[0] - amy) * p;
      b.x = bmx + (bHome[1] - bmx) * p;
      b.y = bmy + (bHome[0] - bmy) * p;
    });
    const amp = I.shakePx / this.cell;
    await this.motion(I.shakeTime, ease.linear, (p) => {
      const wob = Math.sin(p * Math.PI * 6) * (1 - p) * amp;
      a.ox = wob;
      b.ox = wob;
    });
    a.ox = b.ox = 0;
  }

  /** Schedules everything one clearing pass shows; returns how long it takes to settle. */
  private playPass(ev: ClearEvents, cascade: number): number {
    let last = 0;
    const converts = new Map<number, { special: Special; at: number }>();
    for (const a of ev.acts) {
      if (a.kind === 'lightConvert' && a.targets && a.converted) {
        a.targets.forEach(([r, c], i) => {
          const sp = a.converted![i];
          const id = this.vm!.idAt(r, c);
          if (id !== null && sp && sp !== 'none') converts.set(id, { special: sp, at: (a.delay ?? 0) + 0.2 });
        });
      }
    }
    // Matched cells that merge into a new special get pulled into it.
    const pulls = new Map<number, Pos>();
    const W = this.board!.cols;
    for (const cr of ev.created) for (const [r, c] of cr.from) pulls.set(r * W + c, [cr.r, cr.c]);
    for (const cl of ev.cleared) {
      const v = this.tiles.get(cl.id);
      const conv = converts.get(cl.id);
      const pullTo = cl.delay === 0 && cl.special === 'none' ? pulls.get(cl.r * W + cl.c) : undefined;
      this.dying.push({
        pullTo,
        x0: v?.x ?? cl.c,
        y0: v?.y ?? cl.r,
        color: v?.color ?? cl.color,
        special: v?.special ?? cl.special,
        item: false,
        x: v?.x ?? cl.c,
        y: v?.y ?? cl.r,
        t: -cl.delay,
        convertTo: conv?.special,
        convertAt: conv ? -conv.at : undefined,
        popped: false,
      });
      this.dropTile(cl.id);
      last = Math.max(last, cl.delay);
    }
    const later = (delay: number, fn: () => void) => {
      last = Math.max(last, delay);
      if (delay <= 0) fn();
      else this.tweens.delayCall(delay, fn);
    };
    for (const b of ev.boxes) {
      later(b.delay, () => {
        const chest = this.ob.chest[b.r][b.c];
        this.ob.box[b.r][b.c] = b.hp;
        this.jolt[b.r][b.c] = 1;
        if (chest) this.emit.sparkles(b.c + 0.5, b.r + 0.5, '#ffe27a', 3);
        else this.emit.splinters(b.c + 0.5, b.r + 0.5, b.hp === 0);
        if (b.hp === 0) this.camera.shake(0.06);
      });
    }
    for (const k of ev.chests) {
      later(k.delay, () => {
        this.ob.chest[k.r][k.c] = false;
        this.emit.coins(k.c + 0.5, k.r + 0.5);
        this.emit.splinters(k.c + 0.5, k.r + 0.5, true);
        this.camera.shake(0.15);
      });
    }
    for (const g of ev.grass) {
      later(g.delay, () => {
        this.ob.grass[g.r][g.c] = false;
        this.emit.leaves(g.c + 0.5, g.r + 0.5);
      });
    }
    for (const i of ev.ice) {
      later(i.delay, () => {
        this.ob.ice[i.r][i.c] = i.left;
        this.jolt[i.r][i.c] = 1;
        this.emit.ice(i.c + 0.5, i.r + 0.5, i.left === 0);
      });
    }
    for (const k of ev.carpet) {
      later(k.delay, () => {
        this.ob.carpet[k.r][k.c] = true;
        this.unroll[k.r][k.c] = 0;
        this.emit.carpet(k.c + 0.5, k.r + 0.5);
      });
    }
    const M = FEEL.merge;
    for (const cr of ev.created) {
      const v = this.addTile(cr.tile.id, cr.tile.color, cr.tile.special, !!cr.tile.item, cr.c, cr.r);
      v.scale = 0;
      // The pulled tiles arrive, flash, and the new special pops out with overshoot.
      this.tweens.to(v, 'scale', 1, M.appearTime, { delay: M.pullTime, ease: backOut(M.appearOvershoot) });
      this.tweens.delayCall(M.pullTime, () => {
        const x = cr.c + 0.5;
        const y = cr.r + 0.5;
        this.emit.flash(x, y, 1.2, '#ffffff', M.flashTime, 0.95);
        this.emit.ring(x, y, 1.1, '#fff4c0', 0.32, 0.9);
        this.emit.sparkles(x, y, '#fff4c0', M.burst, 3.5);
        this.sfx?.create();
      });
      last = Math.max(last, M.pullTime + M.appearTime * 0.6);
    }
    for (const a of ev.acts) last = Math.max(last, this.actFx(a));
    this.passSounds(ev, cascade);
    return last + FEEL.match.swellTime + FEEL.match.popTime * 0.85;
  }

  /**
   * Gravity with a natural stagger: columns start in a wave from the middle of
   * the action, and within a column the lowest tiles start first.
   */
  private playFall(e: Extract<MoveEvent, { type: 'fall' }>): void {
    const F = FEEL.fall;
    const jobs: { v: TileView; r: number; c: number }[] = [];
    for (const m of e.moves) {
      const v = this.tiles.get(m.id);
      if (v) jobs.push({ v, r: m.to[0], c: m.to[1] });
    }
    for (const s of e.spawns) {
      const v = this.addTile(s.id, s.color, s.special, s.item, s.c, s.startRow);
      v.enter = 0;
      jobs.push({ v, r: s.r, c: s.c });
    }
    if (!jobs.length) return;
    const mid = jobs.reduce((sum, j) => sum + j.c, 0) / jobs.length;
    jobs.sort((p, q) => q.r - p.r);
    const perColumn = new Map<number, number>();
    for (const j of jobs) {
      const k = perColumn.get(j.c) ?? 0;
      perColumn.set(j.c, k + 1);
      const wait = Math.min(F.maxStagger, Math.abs(j.c - mid) * F.columnStagger + k * F.rowStagger);
      this.startFall(j.v, j.c, j.r, wait);
    }
  }

  private passSounds(ev: ClearEvents, cascade: number): void {
    const sfx = this.sfx;
    if (!sfx) return;
    if (ev.groups) sfx.match(cascade);
    for (const a of ev.acts.slice(0, 8)) {
      const d = a.delay ?? 0;
      switch (a.kind) {
        case 'rocketH':
        case 'rocketV':
        case 'cross':
        case 'bigCross':
          sfx.rocket(d);
          break;
        case 'bomb':
        case 'bigBomb':
        case 'clearAll':
          sfx.bomb(d);
          break;
        case 'propeller':
        case 'tripleProp':
          sfx.propeller(d);
          break;
        case 'light':
        case 'lightConvert':
          sfx.light(d);
          break;
        case 'hit':
          sfx.crack(d);
          break;
      }
    }
    if (ev.boxes.length) sfx.crack(Math.min(...ev.boxes.map((b) => b.delay)));
    if (ev.ice.length) sfx.ice(Math.min(...ev.ice.map((i) => i.delay)));
  }

  // -------------------------------------------------------------- frame

  /** Advances by real seconds: clock (time scale, hit-stop), then update and draw. */
  frame(realDt: number): number {
    const dt = this.clock.tick(realDt);
    settings.reportFrame(realDt);
    this.time += dt;
    if (this.board) {
      this.update(dt);
      this.draw();
    }
    return dt;
  }

  private update(dt: number): void {
    this.tweens.update(dt);
    if (this.motions.length) {
      let n = 0;
      for (const m of this.motions) {
        if (m.done) continue;
        m.step();
        this.motions[n++] = m;
      }
      this.motions.length = n;
    }
    this.landTicks = 0;
    this.idleShine(dt);
    this.watchdog(dt);
    this.camera.update(dt);
    this.particles.cap = settings.particleCap;
    this.particles.update(dt);

    const F = FEEL.fall;
    for (const v of this.tiles.values()) {
      if (!v.falling) continue;
      if (v.wait > 0) {
        v.wait -= dt;
        continue;
      }
      v.vy = Math.min(v.vy + F.gravity * dt, F.maxSpeed);
      v.y += v.vy * dt;
      if (v.enter < 1 && v.y > -1) v.enter = Math.min(1, v.enter + dt / FEEL.refill.fadeTime);
      const span = v.ty - v.fy0;
      const p = span > 0 ? Math.min(1, (v.y - v.fy0) / span) : 1;
      v.x = v.fx0 + (v.tx - v.fx0) * p;
      if (v.y >= v.ty) {
        const dist = v.ty - v.fy0;
        v.y = v.ty;
        v.x = v.tx;
        v.vy = 0;
        v.enter = 1;
        this.landed(v);
        if (dist >= FEEL.land.minFall) {
          const L = FEEL.land;
          v.sx = L.squashX;
          v.sy = L.squashY;
          this.tweens.to(v, 'sx', 1, L.time, { ease: ease.backOut });
          this.tweens.to(v, 'sy', 1, L.time, { ease: ease.backOut });
          if (this.landTicks < L.maxTicksPerFrame) {
            this.landTicks++;
            this.sfx?.land(Math.min(1, dist / 5));
          }
        }
      }
    }

    for (const d of this.dying) {
      d.t += dt;
      if (d.convertTo && d.convertAt !== undefined) {
        d.convertAt += dt;
        if (d.convertAt >= 0) {
          d.special = d.convertTo;
          d.convertTo = undefined;
        }
      }
      if (d.pullTo) {
        // Pulled toward the new special (ease-in), then gone.
        const q = Math.min(1, Math.max(0, d.t) / FEEL.merge.pullTime);
        const k = q * q * q;
        d.x = d.x0! + (d.pullTo[1] - d.x0!) * k;
        d.y = d.y0! + (d.pullTo[0] - d.y0!) * k;
        continue;
      }
      if (!d.popped && d.t >= FEEL.match.swellTime) {
        d.popped = true;
        this.popFx(d);
      }
    }
    let n = 0;
    const M = FEEL.match;
    for (const d of this.dying) if (d.t < (d.pullTo ? FEEL.merge.pullTime : M.swellTime + M.popTime)) this.dying[n++] = d;
    this.dying.length = n;
    this.updateCells(dt);

    for (const f of this.fx) {
      const before = f.t;
      f.t += dt;
      if (before < 0 && f.t >= 0) f.start?.();
    }
    n = 0;
    for (const f of this.fx) if (f.t < f.dur) this.fx[n++] = f;
    this.fx.length = n;
    this.flash = Math.max(0, this.flash - dt * 2);
  }

  // -------------------------------------------------------------- effects

  private center(v: number): number {
    return (v + 0.5) * this.cell;
  }

  /** Visuals for one activation; returns when its last hit lands (seconds). */
  private actFx(a: Act): number {
    const d = a.delay ?? 0;
    const b = this.board!;
    const line = Math.max(b.cols, b.rows) * 0.035;
    switch (a.kind) {
      case 'rocketH':
        this.rocket(a.r, a.c, 'h', d);
        return d + line;
      case 'rocketV':
        this.rocket(a.r, a.c, 'v', d);
        return d + line;
      case 'cross':
        this.rocket(a.r, a.c, 'h', d);
        this.rocket(a.r, a.c, 'v', d);
        return d + line;
      case 'bigCross':
        for (let k = -1; k <= 1; k++) {
          this.rocket(a.r + k, a.c, 'h', d);
          this.rocket(a.r, a.c + k, 'v', d);
        }
        return d + line;
      case 'bomb':
        this.ring(a.r, a.c, 2.6, d, 0.5);
        return d + 0.1;
      case 'bigBomb':
        this.ring(a.r, a.c, 3.8, d, 0.9);
        return d + 0.15;
      case 'clearAll':
        this.ring(a.r, a.c, 9, d, 1);
        this.tweens.delayCall(d, () => (this.flash = 0.8));
        return d + (b.rows + b.cols) * 0.03;
      case 'propeller':
      case 'tripleProp':
        for (const t of a.targets ?? []) this.propFlight([a.r, a.c], t, d);
        return d + FEEL.propeller.flight;
      case 'light':
      case 'lightConvert':
        this.beams([a.r, a.c], a.targets ?? [], d);
        return d + 0.6;
      case 'hit':
        this.ring(a.r, a.c, 0.9, d, 0.25);
        return d;
    }
  }

  private rocket(r: number, c: number, dir: 'h' | 'v', delay: number): void {
    const b = this.board!;
    const len = Math.max(b.cols, b.rows) + 1;
    const sprite = this.sprites.piece(0, dir === 'h' ? 'rocketH' : 'rocketV');
    this.fx.push({
      t: -delay,
      dur: len * 0.035 + 0.15,
      draw: (ctx, p) => {
        const dist = Math.min(1, p * 1.2) * len;
        for (const sgn of [-1, 1]) {
          const x0 = this.center(c);
          const y0 = this.center(r);
          const x1 = this.center(dir === 'h' ? c + sgn * dist : c);
          const y1 = this.center(dir === 'h' ? r : r + sgn * dist);
          ctx.globalAlpha = 1 - p * 0.6;
          ctx.strokeStyle = 'rgba(255, 238, 170, 0.9)';
          ctx.lineWidth = this.cell * 0.3 * (1 - p * 0.5);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.globalAlpha = 1;
          const w = this.cell * TILE_BOX * 0.55;
          ctx.save();
          ctx.translate(x1, y1);
          if (sgn < 0) ctx.rotate(Math.PI);
          ctx.drawImage(sprite, -w / 2, -w / 2, w, w);
          ctx.restore();
        }
      },
    });
  }

  private ring(r: number, c: number, radius: number, delay: number, shake: number): void {
    this.fx.push({
      t: -delay,
      dur: 0.4,
      start: () => this.camera.shake(shake * 0.6),
      draw: (ctx, p) => {
        const x = this.center(c);
        const y = this.center(r);
        const rad = (0.3 + p * radius) * this.cell;
        if (p < 0.4) {
          ctx.globalAlpha = 0.5 - p;
          ctx.fillStyle = '#fffadc';
          ctx.beginPath();
          ctx.arc(x, y, rad * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#ffdc8c';
        ctx.lineWidth = this.cell * 0.25 * (1 - p);
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      },
    });
  }

  private propFlight(from: Pos, to: Pos, delay: number): void {
    const sprite = this.sprites.piece(0, 'propeller');
    this.fx.push({
      t: -delay,
      dur: FEEL.propeller.flight,
      draw: (ctx, p) => {
        const x = from[1] + (to[1] - from[1]) * p;
        const y = from[0] + (to[0] - from[0]) * p - Math.sin(p * Math.PI) * 1.4;
        const w = this.cell * TILE_BOX * (1 + 0.3 * Math.sin(p * Math.PI));
        ctx.save();
        ctx.translate(this.center(x), this.center(y));
        ctx.rotate(this.time * 9);
        ctx.drawImage(sprite, -w / 2, -w / 2, w, w);
        ctx.restore();
      },
    });
  }

  private beams(from: Pos, targets: Pos[], delay: number): void {
    this.fx.push({
      t: -delay,
      dur: 0.6,
      draw: (ctx, p) => {
        ctx.globalAlpha = p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7;
        ctx.lineWidth = this.cell * 0.08;
        ctx.lineCap = 'round';
        targets.forEach(([r, c], i) => {
          ctx.strokeStyle = `hsl(${(i * 47 + this.time * 240) % 360}, 100%, 72%)`;
          const mx = (this.center(from[1]) + this.center(c)) / 2 + Math.sin(i * 3.1 + this.time * 30) * this.cell * 0.2;
          const my = (this.center(from[0]) + this.center(r)) / 2 + Math.cos(i * 2.3 + this.time * 30) * this.cell * 0.2;
          ctx.beginPath();
          ctx.moveTo(this.center(from[1]), this.center(from[0]));
          ctx.lineTo(mx, my);
          ctx.lineTo(this.center(c), this.center(r));
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      },
    });
  }

  /** A tile popping: shards in its color, sparkles, a soft flash and a small ring. */
  private popFx(d: Dying): void {
    const x = d.x + 0.5;
    const y = d.y + 0.5;
    if (d.item) {
      this.emit.gold(x, y);
      return;
    }
    if (d.special !== 'none') {
      this.emit.sparkles(x, y, '#ffe27a', 6, 3);
      this.emit.flash(x, y, 1, '#fff4c0', 0.18);
      return;
    }
    const sw = Sprites.color(d.color);
    this.emit.shards(x, y, sw.main, sw.dark);
    this.emit.sparkles(x, y, sw.light);
    this.emit.flash(x, y, 0.7, '#ffffff', FEEL.match.flashTime, 0.6);
    this.emit.ring(x, y, FEEL.match.ringRadius, sw.light, FEEL.match.ringTime, 0.55);
  }

  /** Obstacle wobble decay and carpet unrolling. */
  private updateCells(dt: number): void {
    const unrollRate = dt / FEEL.obstacles.carpetRipple;
    for (let r = 0; r < this.jolt.length; r++) {
      const jr = this.jolt[r];
      const ur = this.unroll[r];
      for (let c = 0; c < jr.length; c++) {
        if (jr[c] > 0) jr[c] = Math.max(0, jr[c] - dt * 5);
        if (ur[c] < 1) ur[c] = Math.min(1, ur[c] + unrollRate);
      }
    }
  }

  /** Draws an obstacle sprite with its hit wobble. */
  private drawCell(ctx: Ctx, img: HTMLCanvasElement, r: number, c: number): void {
    const s = this.cell;
    const j = this.jolt[r]?.[c] ?? 0;
    if (j <= 0) {
      ctx.drawImage(img, c * s, r * s, s, s);
      return;
    }
    const k = 1 + 0.14 * Math.sin(j * Math.PI) ;
    const w = s * k;
    const off = Math.sin(j * 20) * j * s * 0.04;
    ctx.drawImage(img, c * s + (s - w) / 2 + off, r * s + (s - w) / 2, w, w);
  }

  /** Simple round burst at a cell (cells → px happens at draw time). */
  private burst(cx: number, cy: number, color: string, n: number): void {
    const count = Math.round(n * settings.particleScale());
    const e: Emit = { x: 0, y: 0, life: 0, size: 0, color, shape: 'circle' };
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      e.x = cx + 0.5;
      e.y = cy + 0.5;
      e.vx = Math.cos(a) * sp;
      e.vy = Math.sin(a) * sp - 2;
      e.life = 0.4 + Math.random() * 0.3;
      e.size = 0.12 + Math.random() * 0.14;
      e.endSize = 0.1;
      e.gravity = 14;
      this.particles.emit(e);
    }
  }

  // -------------------------------------------------------------- draw

  private draw(): void {
    const ctx = this.ctx;
    const b = this.board!;
    const s = this.cell;
    const m = this.margin;
    const dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Camera: shake offset, small rotation and zoom around the board center.
    const cam = this.camera;
    const cx = m + (b.cols * s) / 2;
    const cy = m + (b.rows * s) / 2;
    const cos = Math.cos(cam.angle) * cam.scale * dpr;
    const sin = Math.sin(cam.angle) * cam.scale * dpr;
    const tx = (cx + cam.x * s) * dpr;
    const ty = (cy + cam.y * s) * dpr;
    // world (board px) → canvas px: translate(cx,cy)·rotate·scale·translate(-board center)
    const ma = cos;
    const mb = sin;
    const mc = -sin;
    const md = cos;
    const me = tx - (ma * (b.cols * s)) / 2 - (mc * (b.rows * s)) / 2;
    const mf = ty - (mb * (b.cols * s)) / 2 - (md * (b.rows * s)) / 2;
    ctx.setTransform(ma, mb, mc, md, me, mf);

    const bg = this.sprites.background(this.holes);
    const pad = this.sprites.bgPad;
    ctx.drawImage(bg, -pad, -pad, bg.width / dpr, bg.height / dpr);

    const showExits = b.pendingItems > 0 || b.goals.some((g) => g.type === 'items');
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        if (this.holes[r][c]) continue;
        if (this.ob.carpet[r][c]) {
          const u = this.unroll[r][c];
          if (u >= 1) ctx.drawImage(this.sprites.obstacle('carpet'), c * s, r * s, s, s);
          else {
            // Unrolls like cloth: grows with a little overshoot from its center.
            const k = ease.backOut(u);
            const w = s * k;
            ctx.globalAlpha = Math.min(1, u * 2);
            ctx.drawImage(this.sprites.obstacle('carpet'), c * s + (s - w) / 2, r * s + (s - s * Math.min(1, k)) / 2, w, s * Math.min(1, k));
            ctx.globalAlpha = 1;
          }
        }
        if (this.ob.grass[r][c]) ctx.drawImage(this.sprites.obstacle('grass'), c * s, r * s, s, s);
        if (showExits && this.exits[r][c]) ctx.drawImage(this.sprites.obstacle('exit'), c * s, r * s, s, s);
      }
    }

    const shadow = this.sprites.shadow();
    const box = s * TILE_BOX;
    const hint = this.hint;
    const H = FEEL.hint;
    const I = FEEL.idle;
    const pressScale = FEEL.touch.pressScale - 1;
    const refillScale = FEEL.refill.startScale;
    // Hint: both tiles pulse and nudge toward each other.
    const hintWave = 0.5 - 0.5 * Math.cos(this.time * H.pulseSpeed);
    let glows = 0;
    for (const v of this.tiles.values()) {
      if (v.y < -1.2) continue;
      let sc = v.scale * v.lift * (1 + pressScale * v.press);
      let nx = 0;
      let ny = 0;
      if (hint && !v.falling) {
        const k = hint[0][0] === v.ty && hint[0][1] === v.tx ? 0 : hint[1][0] === v.ty && hint[1][1] === v.tx ? 1 : -1;
        if (k >= 0) {
          sc *= 1 + H.pulse * hintWave;
          const o = hint[1 - k];
          nx = (o[1] - v.tx) * H.nudge * hintWave;
          ny = (o[0] - v.ty) * H.nudge * hintWave;
          glows++;
        }
      }
      if (v.special !== 'none' && !v.item) sc *= 1 + I.breathe * Math.sin(this.time * I.breatheSpeed + v.id * 1.7);
      if (v.enter < 1) sc *= refillScale + (1 - refillScale) * v.enter;
      const alpha = v.alpha * (v.enter < 1 ? v.enter : 1);
      if (sc <= 0.01 || alpha <= 0.01) continue;
      const px = (v.x + v.ox + nx + 0.5) * s;
      // Squash keeps the tile's bottom on the floor.
      const py = (v.y + v.oy + ny + 0.5) * s + (1 - v.sy) * s * 0.4;
      ctx.globalAlpha = alpha;
      ctx.drawImage(shadow, px - s / 2, py + s * 0.3, s, s * 0.3);
      this.drawPiece(ctx, v.color, v.special, v.item, px, py, sc * v.sx, sc * v.sy, v.rot, box);
      if (v.press > 0.01 || v.shine > 0.01) glows++;
    }
    ctx.globalAlpha = 1;
    if (glows) this.drawGlows(ctx, hintWave);

    const Mt = FEEL.match;
    for (const d of this.dying) {
      let sc = 1;
      let alpha = 1;
      if (d.t > 0) {
        if (d.pullTo) {
          const q = Math.min(1, d.t / FEEL.merge.pullTime);
          sc = 1 - 0.45 * q;
          alpha = 1 - 0.3 * q;
        } else if (d.t < Mt.swellTime) {
          sc = 1 + (Mt.swell - 1) * ease.quadOut(d.t / Mt.swellTime);
        } else {
          const q = Math.min(1, (d.t - Mt.swellTime) / Mt.popTime);
          sc = Mt.swell * (1 - q) * (1 - q);
          alpha = 1 - q;
        }
      }
      if (sc <= 0.01 || alpha <= 0.01) continue;
      ctx.globalAlpha = alpha;
      this.drawPiece(ctx, d.color, d.special, d.item, (d.x + 0.5) * s, (d.y + 0.5) * s, sc, sc, 0, box);
    }
    ctx.globalAlpha = 1;

    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const hp = this.ob.box[r][c];
        if (hp > 0) this.drawCell(ctx, this.sprites.obstacle(this.ob.chest[r][c] ? 'chest' : 'box', hp), r, c);
        const ice = this.ob.ice[r][c];
        if (ice > 0) this.drawCell(ctx, this.sprites.obstacle('ice', ice), r, c);
      }
    }

    if (this.selected) {
      const [r, c] = this.selected;
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(this.time * 8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = s * 0.07;
      roundRect(ctx, c * s + s * 0.06, r * s + s * 0.06, s * 0.88, s * 0.88, s * 0.18);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (const f of this.fx) if (f.t >= 0) f.draw(ctx, Math.min(1, f.t / f.dur));

    this.drawParticles(ctx, ma, mb, mc, md, me, mf);

    if (this.flash > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = Math.min(1, this.flash);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalAlpha = 1;
    }
  }

  /**
   * Safety net: if playback ever waits while nothing is animating, move on
   * rather than locking input forever (and say so in the console).
   */
  private watchdog(dt: number): void {
    const quiet = !this.tweens.count && !this.motions.length && !this.falling && !this.dying.length && !this.waits.size;
    this.stall = this.playing && quiet ? this.stall + dt : 0;
    if (this.stall > 0.75 && this.stallWake) {
      console.warn('[renderer] playback stalled on', this.current, '- continuing');
      this.stall = 0;
      const wake = this.stallWake;
      this.stallWake = null;
      wake();
    }
  }

  /** Additive glows: press ring, idle shines and the hint. */
  private drawGlows(ctx: Ctx, hintWave: number): void {
    const s = this.cell;
    const glow = this.sprites.glow();
    const hint = this.hint;
    ctx.globalCompositeOperation = 'lighter';
    for (const v of this.tiles.values()) {
      let a = 0;
      if (v.press > 0.01) a = Math.max(a, 0.45 * v.press);
      if (v.shine > 0.01) a = Math.max(a, 0.5 * Math.sin((1 - v.shine) * Math.PI));
      if (hint && !v.falling && ((hint[0][0] === v.ty && hint[0][1] === v.tx) || (hint[1][0] === v.ty && hint[1][1] === v.tx))) {
        a = Math.max(a, 0.12 + 0.28 * hintWave);
      }
      if (a <= 0.01) continue;
      const w = s * 1.35;
      ctx.globalAlpha = a;
      ctx.drawImage(glow, (v.x + v.ox + 0.5) * s - w / 2, (v.y + v.oy + 0.5) * s - w / 2, w, w);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Now and then a random resting tile catches the light, so the board never looks dead. */
  private idleShine(dt: number): void {
    this.shineIn -= dt;
    if (this.shineIn > 0) return;
    const I = FEEL.idle;
    this.shineIn = I.shineEvery * (0.5 + Math.random());
    if (this.playing || settings.reducedMotion || !this.tiles.size) return;
    let k = Math.floor(Math.random() * this.tiles.size);
    for (const v of this.tiles.values()) {
      if (k-- > 0) continue;
      if (v.falling || v.shine > 0) return;
      v.shine = 1;
      this.tweens.to(v, 'shine', 0, I.shineTime, { ease: ease.linear });
      return;
    }
  }

  /** Draws one piece (body sprite + its animated bits) centered at px, py. */
  private drawPiece(ctx: Ctx, color: number, special: Special, item: boolean, px: number, py: number, sx: number, sy: number, rot: number, box: number): void {
    const sprite = this.sprites.piece(color, special, item);
    const spin = special === 'propeller' ? this.time * 3 : special === 'light' ? this.time * 2 : 0;
    const angle = rot + spin;
    if (angle === 0) {
      const w = box * sx;
      const h = box * sy;
      ctx.drawImage(sprite, px - w / 2, py - h / 2, w, h);
    } else {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.drawImage(sprite, (-box * sx) / 2, (-box * sy) / 2, box * sx, box * sy);
      ctx.restore();
    }
    if (special === 'bomb') {
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(sx, sy);
      drawFuseSpark(ctx, this.cell * 0.4, this.time, false);
      ctx.restore();
    }
  }

  private drawParticles(ctx: Ctx, ma: number, mb: number, mc: number, md: number, me: number, mf: number): void {
    const P = this.particles;
    const s = this.cell;
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 1) ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < P.count; i++) {
        if (P.add[i] !== pass || P.age[i] < 0) continue;
        const t = P.age[i] / P.life[i];
        const size = P.size[i] * (1 + (P.endSize[i] - 1) * t) * s;
        if (size <= 0.2) continue;
        const style = P.styles[t > 0.5 ? P.style2[i] : P.style[i]];
        const img = this.sprites.particle(style.shape, style.color);
        const x = P.x[i] * s;
        const y = P.y[i] * s;
        let rot = P.rot[i];
        let sx = size;
        const sy = size;
        if (P.stretch[i] > 0) {
          rot = Math.atan2(P.vy[i], P.vx[i]);
          sx = size * (1 + P.stretch[i] * Math.hypot(P.vx[i], P.vy[i]) * 0.1);
        }
        const c = Math.cos(rot);
        const n = Math.sin(rot);
        // Combine the camera matrix with this particle's translate·rotate.
        ctx.setTransform(ma * c + mc * n, mb * c + md * n, -ma * n + mc * c, -mb * n + md * c, ma * x + mc * y + me, mb * x + md * y + mf);
        ctx.globalAlpha = P.alpha[i] * (1 - t);
        ctx.drawImage(img, -sx / 2, -sy / 2, sx, sy);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.setTransform(ma, mb, mc, md, me, mf);
  }
}
