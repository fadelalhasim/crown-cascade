import { drawFuseSpark, roundRect, type Ctx } from './art';
import type { Act, Board, ClearEvents, Pos, Special } from './board';
import type { Sfx } from './audio';
import { Camera } from './feel/camera';
import { Clock } from './feel/clock';
import { ease } from './feel/ease';
import { FEEL } from './feel/feelConfig';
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
  /** Extra brightness 0-1 (idle shine, press glow). */
  shine = 0;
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
  private flash = 0;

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
    for (const t of this.tiles.values()) this.pool.push(t);
    this.tiles.clear();
    this.holes = board.cells.map((row) => row.map((c) => c.hole));
    this.exits = board.cells.map((row) => row.map((c) => c.exit));
    this.syncObstacles();
    // Opening drop: every tile falls in from above, column by column.
    for (const t of this.vm.tiles.values()) {
      const v = this.addTile(t.id, t.color, t.special, t.item, t.c, t.r - board.rows - 1);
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
    v.rot = v.ox = v.oy = v.shine = 0;
    this.tiles.set(id, v);
    return v;
  }

  private dropTile(id: number): TileView | undefined {
    const v = this.tiles.get(id);
    if (!v) return undefined;
    this.tiles.delete(id);
    this.tweens.kill(v);
    if (v.falling) this.landed(v);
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
        await this.playEvent(events[i], hooks);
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
        this.sfx?.invalid();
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
          this.ring(it.r, it.c, 1.2, 0, 0.2);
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

  private animSwap(a: TileView, b: TileView, aTo: Pos, bTo: Pos): Promise<void> {
    const t = FEEL.swap.time;
    return new Promise((done) => {
      this.tweens.to(a, 'x', aTo[1], t, { ease: ease.cubicInOut });
      this.tweens.to(a, 'y', aTo[0], t, { ease: ease.cubicInOut });
      this.tweens.to(b, 'x', bTo[1], t, { ease: ease.cubicInOut });
      this.tweens.to(b, 'y', bTo[0], t, { ease: ease.cubicInOut, onComplete: done });
    });
  }

  private animSwapBack(a: TileView, b: TileView, aHome: Pos, bHome: Pos): Promise<void> {
    const out = FEEL.invalid.outTime;
    const back = FEEL.invalid.backTime;
    const reach = FEEL.invalid.reach;
    return new Promise((done) => {
      const mid = (p: number, q: number) => p + (q - p) * reach;
      this.tweens.to(a, 'x', mid(aHome[1], bHome[1]), out, { ease: ease.quadOut }).then(a, 'x', aHome[1], back, { ease: ease.backOut });
      this.tweens.to(a, 'y', mid(aHome[0], bHome[0]), out, { ease: ease.quadOut }).then(a, 'y', aHome[0], back, { ease: ease.backOut });
      this.tweens.to(b, 'x', mid(bHome[1], aHome[1]), out, { ease: ease.quadOut }).then(b, 'x', bHome[1], back, { ease: ease.backOut });
      this.tweens
        .to(b, 'y', mid(bHome[0], aHome[0]), out, { ease: ease.quadOut })
        .then(b, 'y', bHome[0], back, { ease: ease.backOut, onComplete: done });
    });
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
    for (const cl of ev.cleared) {
      const v = this.tiles.get(cl.id);
      const conv = converts.get(cl.id);
      this.dying.push({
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
        this.ob.box[b.r][b.c] = b.hp;
        this.burst(b.c, b.r, '#c27a3a', 10);
      });
    }
    for (const k of ev.chests) {
      later(k.delay, () => {
        this.ob.chest[k.r][k.c] = false;
        this.burst(k.c, k.r, '#ffd23f', 22);
      });
    }
    for (const g of ev.grass) {
      later(g.delay, () => {
        this.ob.grass[g.r][g.c] = false;
        this.burst(g.c, g.r, '#8be35f', 6);
      });
    }
    for (const i of ev.ice) {
      later(i.delay, () => {
        this.ob.ice[i.r][i.c] = i.left;
        this.burst(i.c, i.r, '#e6f8ff', 10);
      });
    }
    for (const k of ev.carpet) {
      later(k.delay, () => {
        this.ob.carpet[k.r][k.c] = true;
        this.burst(k.c, k.r, '#e04a63', 6);
      });
    }
    for (const cr of ev.created) {
      const v = this.addTile(cr.tile.id, cr.tile.color, cr.tile.special, !!cr.tile.item, cr.c, cr.r);
      v.scale = 0;
      this.tweens.to(v, 'scale', 1, 0.25, { delay: 0.12, ease: ease.backOut });
      last = Math.max(last, 0.3);
    }
    for (const a of ev.acts) last = Math.max(last, this.actFx(a));
    this.passSounds(ev, cascade);
    return last + 0.24;
  }

  private playFall(e: Extract<MoveEvent, { type: 'fall' }>): void {
    for (const m of e.moves) {
      const v = this.tiles.get(m.id);
      if (v) this.startFall(v, m.to[1], m.to[0], 0);
    }
    for (const s of e.spawns) {
      const v = this.addTile(s.id, s.color, s.special, s.item, s.c, s.startRow);
      this.startFall(v, s.c, s.r, 0);
    }
  }

  private passSounds(ev: ClearEvents, cascade: number): void {
    const sfx = this.sfx;
    if (!sfx) return;
    if (ev.groups) sfx.match(cascade);
    if (ev.created.length) sfx.create();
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
      const span = v.ty - v.fy0;
      const p = span > 0 ? Math.min(1, (v.y - v.fy0) / span) : 1;
      v.x = v.fx0 + (v.tx - v.fx0) * p;
      if (v.y >= v.ty) {
        const hard = v.vy > 4;
        v.y = v.ty;
        v.x = v.tx;
        v.vy = 0;
        this.landed(v);
        if (hard) {
          v.sx = FEEL.land.squashX;
          v.sy = FEEL.land.squashY;
          this.tweens.to(v, 'sx', 1, FEEL.land.time, { ease: ease.backOut });
          this.tweens.to(v, 'sy', 1, FEEL.land.time, { ease: ease.backOut });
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
      if (!d.popped && d.t >= 0) {
        d.popped = true;
        const plain = d.special === 'none' && !d.item;
        this.burst(d.x, d.y, plain ? Sprites.color(d.color).main : '#ffe27a', plain ? 7 : 14);
      }
    }
    let n = 0;
    for (const d of this.dying) if (d.t < FEEL.match.popTime + 0.08) this.dying[n++] = d;
    this.dying.length = n;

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
        if (this.ob.carpet[r][c]) ctx.drawImage(this.sprites.obstacle('carpet'), c * s, r * s, s, s);
        if (this.ob.grass[r][c]) ctx.drawImage(this.sprites.obstacle('grass'), c * s, r * s, s, s);
        if (showExits && this.exits[r][c]) ctx.drawImage(this.sprites.obstacle('exit'), c * s, r * s, s, s);
      }
    }

    const shadow = this.sprites.shadow();
    const box = s * TILE_BOX;
    const hint = this.hint;
    for (const v of this.tiles.values()) {
      if (v.y < -1.2) continue;
      let sc = v.scale;
      if (hint && ((hint[0][0] === v.ty && hint[0][1] === v.tx) || (hint[1][0] === v.ty && hint[1][1] === v.tx)) && !v.falling) {
        sc *= 1 + FEEL.hint.pulse * Math.sin(this.time * FEEL.hint.pulseSpeed);
      }
      if (sc <= 0.01 || v.alpha <= 0.01) continue;
      const px = (v.x + v.ox + 0.5) * s;
      const py = (v.y + v.oy + 0.5) * s;
      ctx.globalAlpha = v.alpha;
      ctx.drawImage(shadow, px - s / 2, py + s * 0.3, s, s * 0.3);
      this.drawPiece(ctx, v.color, v.special, v.item, px, py, sc * v.sx, sc * v.sy, v.rot, box);
    }
    ctx.globalAlpha = 1;

    for (const d of this.dying) {
      const p = Math.max(0, d.t / FEEL.match.popTime);
      const sc = d.t < 0 ? 1 : (1 + 0.35 * Math.sin(Math.min(1, p) * Math.PI)) * Math.max(0, 1 - p * p);
      if (sc <= 0.01) continue;
      ctx.globalAlpha = d.t < 0 ? 1 : Math.max(0, 1 - p * 0.4);
      this.drawPiece(ctx, d.color, d.special, d.item, (d.x + 0.5) * s, (d.y + 0.5) * s, sc, sc, 0, box);
    }
    ctx.globalAlpha = 1;

    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const hp = this.ob.box[r][c];
        if (hp > 0) ctx.drawImage(this.sprites.obstacle(this.ob.chest[r][c] ? 'chest' : 'box', hp), c * s, r * s, s, s);
        const ice = this.ob.ice[r][c];
        if (ice > 0) ctx.drawImage(this.sprites.obstacle('ice', ice), c * s, r * s, s, s);
      }
    }

    if (this.selected) {
      const [r, c] = this.selected;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = s * 0.07;
      roundRect(ctx, c * s + s * 0.06, r * s + s * 0.06, s * 0.88, s * 0.88, s * 0.18);
      ctx.stroke();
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
