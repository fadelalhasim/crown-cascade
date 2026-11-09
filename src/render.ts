import { roundRect, type Ctx } from './art';
import { CHAIN_GAP, CHEST_COINS, LINE_STEP, type Act, type Board, type ClearEvents, type Pos, type Special } from './board';
import type { Sfx } from './audio';
import { Camera } from './feel/camera';
import { Clock } from './feel/clock';
import { backOut, ease } from './feel/ease';
import { out as sp, stepSpring, type SpringParams } from './feel/spring';
import { hash01, vary } from './feel/vary';
import { FEEL } from './feel/feelConfig';
import { Emitters } from './feel/emitters';
import { Particles, type Emit } from './feel/particles';
import { settings } from './feel/settings';
import { HAMMER_R, Sprites, TILE_BOX } from './feel/sprites';
import { TweenManager } from './feel/tween';
import { ViewModel, type MoveEvent } from './turn';

export { PALETTE, drawBox, drawBubble, drawCarpet, drawChest, drawGrass, drawIce, drawJar, drawTile } from './art';

/** Called while events play, so the HUD and sounds stay in sync with the visuals. */
export interface PlayHooks {
  /** A clearing pass starts (score gain and goal counts after it). */
  pass?(e: Extract<MoveEvent, { type: 'pass' }>): void;
  /** Golden eggs reach an exit. */
  collect?(e: Extract<MoveEvent, { type: 'collect' }>): void;
  /** Playback was skipped: everything left was applied at once. */
  skipped?(rest: MoveEvent[]): void;
  /** A tile became a bonus special ([index] counts up). */
  convert?(index: number): void;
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
  /** Touch: 0 rest → 1 fully pressed. */
  press = 0;
  /** Extra scale while swapping (lead tile grows, trailing tile shrinks). */
  lift = 1;
  /** Refill entrance 0 → 1 (fade and scale in). */
  enter = 1;
  /** Spring velocities for sx/sy (wobble after squash). */
  svx = 0;
  svy = 0;
  wob = false;
  /** Sympathetic jiggle offset (cells) and its velocity, sprung back to 0. */
  jx = 0;
  jy = 0;
  jvx = 0;
  jvy = 0;
  jig = false;
  /** Drag: target offset, offset velocities, and whether the offset is sprung. */
  dragX = 0;
  dragY = 0;
  ovx = 0;
  ovy = 0;
  dragging = false;
  offs = false;
  /** Per-tile gravity multiplier (deterministic variation). */
  grav = 1;
  /** Idle-detail period and the game time its next window starts (computed once, not per frame). */
  /** Idle detail period as a factor of FEEL.idle.every (deterministic per tile). */
  idlePeriod = 1;
  idleNext = 0;
  /** In an idle detail right now (counts toward the attention budget). */
  idleOn = false;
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
  /** Destroyed by a blast (lighter pop, so big blasts stay readable). */
  blast?: boolean;
  /** Knocked off the board by a power-up: velocity (cells/s), spin (rad/s) and angle. */
  toss?: { vx: number; vy: number; spin: number; rot: number };
  x0?: number;
  y0?: number;
}

interface Effect {
  t: number;
  dur: number;
  start?: () => void;
  draw: (ctx: Ctx, p: number) => void;
  /** Runs every frame while live (emitting trails), with progress 0-1. */
  tick?: (p: number) => void;
}

const MARGIN = 0.75; // cells of canvas around the board for shake, zoom and debris

/** Light-ball beam colors (precomputed so no color strings are built per frame). */
const BEAM_COLORS = Array.from({ length: 8 }, (_, k) => `hsl(${(k * 47) % 360}, 100%, 75%)`);

/** Scratch slot for idle details: dx, dy, scale, rotation (no allocation per tile). */
const IDLE = [0, 0, 1, 0];

type IdleParams = typeof FEEL.idle;
/** Phase B's livelier idle values, kept for the debug idle A/B switch. */
const IDLE_B: IdleParams = { every: 5.5, time: 0.7, amp: 1, maxActive: 1, startGap: 0, breathe: 0.035, breatheSpeed: 3.2, propellerSpin: 3, lightSpin: 2 };

/** A tile color's pop style. */
function popStyle(color: number): (typeof FEEL.tiles.pop)[number] {
  return FEEL.tiles.pop[((color % 6) + 6) % 6];
}

/** How big a combo feels. */
function comboTier(kind: Act['kind']): keyof typeof FEEL.combos {
  switch (kind) {
    case 'clearAll':
      return 'huge';
    case 'lightConvert':
    case 'bigBomb':
    case 'bigCross':
      return 'big';
    case 'cross':
    case 'tripleProp':
    case 'propeller':
      return 'medium';
    default:
      return 'small';
  }
}

/** Anticipation before a player-fired special goes off. */
function windUp(kind: Act['kind']): number {
  switch (kind) {
    case 'light':
    case 'lightConvert':
    case 'clearAll':
      return FEEL.light.chargeTime;
    case 'propeller':
    case 'tripleProp':
      return FEEL.propeller.liftTime;
    case 'hit':
      return 0;
    case 'bomb':
    case 'bigBomb':
      return FEEL.bomb.windUp;
    default:
      return FEEL.rocket.windUp;
  }
}

export class Renderer {
  board: Board | null = null;
  vm: ViewModel | null = null;
  cell = 40;
  selected: Pos | null = null;
  /** An in-level booster being aimed: the board dims; [aim] is the cell under the finger. */
  targeting: 'hammer' | 'arrow' | 'cannon' | null = null;
  aim: Pos | null = null;
  /** The suggested move ([p, p] for a special to tap); its nudge starts when it is set. */
  get hint(): [Pos, Pos] | null {
    return this.hintMove;
  }
  set hint(h: [Pos, Pos] | null) {
    if (h === this.hintMove) return;
    this.hintMove = h;
    this.hintAt = this.time;
  }
  private hintMove: [Pos, Pos] | null = null;
  private hintAt = 0;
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
  private ob = { box: [] as number[][], chest: [] as boolean[][], ice: [] as number[][], grass: [] as boolean[][], carpet: [] as boolean[][], bubble: [] as boolean[][], jar: [] as number[][] };
  private holes: boolean[][] = [];
  private exits: boolean[][] = [];
  private falling = 0;
  private fallWaiters: (() => void)[] = [];
  private skipping = false;
  /** True while a list of events is playing. */
  playing = false;
  /** Floating score numbers (board space, cells). */
  private floats: { x: number; y: number; text: string; color: string; size: number; t: number }[] = [];
  /** The "Level complete!" banner (the only words ever drawn on the board). */
  private bannerNow: { text: string; fill: string; stroke: string; size: number; hold: number; t: number; tilt: number } | null = null;
  /** How many banners were shown (tests check no words appear during play). */
  bannersShown = 0;
  /** Called when a combo lands (music duck). */
  onCombo: ((tier: keyof typeof FEEL.combos) => void) | null = null;
  /** The event being played (debug overlay). */
  current = "";
  private flash = 0;
  /** The tile under the finger. */
  private pressed: TileView | null = null;
  /** Running custom animations (swap arcs, nope shakes). */
  private motions: { p: number; done: boolean; step: (dt: number) => void }[] = [];
  private landTicks = 0;
  /** Time compression of the pass being scheduled (1 = normal); effects read it when created. */
  private pace = 1;
  /** Cascade energy 0-1 (and its target) driving glow, rays and particle size. */
  energy = 0;
  private energyTarget = 0;
  /** Last-moves tension 0-1 (vignette), eased toward [tensionTarget]. */
  tension = 0;
  tensionTarget = 0;
  private frameGlow: HTMLCanvasElement | null = null;
  private vignetteImg: HTMLCanvasElement | null = null;
  /** Per-cell obstacle wobble (1 → 0 after a hit) and carpet unroll (0 → 1). */
  private jolt: number[][] = [];
  private unroll: number[][] = [];
  /** The camera matrix of the current frame (rotated pieces compose with it, no save/restore). */
  private m = [1, 0, 0, 1, 0, 0];
  /** Expanding shock ripples (see ripple()). */
  private ripples: { r: number; c: number; strength: number; reach: number; front: number }[] = [];
  private lastGlowKey = -1;
  private lastGlowAt = -1;
  /** Recent playback steps, printed if the watchdog ever fires. */
  private trace: string[] = [];
  /** Resolvers of running motions, released if tweens are cleared (snap/setBoard). */
  private motionDone = new Set<() => void>();
  /** Watchdog: seconds playback has waited with nothing animating. */
  private stall = 0;
  /** Attention budget: tiles in an idle detail last frame, this frame, and started this frame. */
  private idlePrev = 0;
  private idleNow = 0;
  private idleStarted = 0;
  private idleLastStart = -1;
  private stallWake: (() => void) | null = null;

  /** Static floor layer (background, grass, settled carpet, exits) on its own canvas. */
  private readonly floor: HTMLCanvasElement | null;
  private readonly floorCtx: Ctx | null;
  private floorDirty = true;
  private floorExits = false;
  private floorTransform = '';
  /** Particle sprite per style id (filled lazily, cleared on resize). */
  private styleImgs: (HTMLCanvasElement | undefined)[] = [];
  private trail: HTMLCanvasElement | null = null;
  private fonts = new Map<number, string>();

  /**
   * Board reaction layers as DOM elements around the canvases: their opacity
   * is animated by the compositor, so glow, rays and vignette cost no canvas
   * pixels per frame.
   */
  private layers: { glow: HTMLElement | null; rays: HTMLElement | null; vignette: HTMLElement | null } = { glow: null, rays: null, vignette: null };
  private layerOpacity = { glow: -1, rays: -1, vignette: -1 };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    const stack = canvas.parentElement;
    if (stack && typeof stack.querySelector === 'function') {
      this.layers.glow = stack.querySelector('.board-glow');
      this.layers.rays = stack.querySelector('.board-rays');
      this.layers.vignette = stack.querySelector('.board-vignette');
    }
    const floor = canvas.previousElementSibling;
    this.floor = floor instanceof HTMLCanvasElement ? floor : null;
    this.floorCtx = this.floor?.getContext('2d') ?? null;
  }

  // -------------------------------------------------------------- setup

  setBoard(board: Board, intro = true): void {
    this.board = board;
    this.vm = new ViewModel(board);
    this.tweens.clear();
    this.releaseMotions();
    this.trace = [];
    this.particles.clear();
    this.camera.reset();
    this.dying = [];
    this.fx = [];
    this.floats = [];
    this.ripples = [];
    this.bannerNow = null;
    this.energy = this.energyTarget = this.tension = this.tensionTarget = 0;
    this.frameGlow = null;
    this.vignetteImg = null;
    this.selected = null;
    this.hint = null;
    this.targeting = null;
    this.aim = null;
    this.falling = 0;
    this.fallWaiters = [];
    this.skipping = false;
    this.playing = false;
    this.pressed = null;
    this.motions = [];
    for (const t of this.tiles.values()) this.pool.push(t);
    this.tiles.clear();
    this.warmSprites(board);
    this.holes = board.cells.map((row) => row.map((c) => c.hole));
    this.jolt = board.cells.map((row) => row.map(() => 0));
    this.unroll = board.cells.map((row) => row.map(() => 1));
    this.exits = board.cells.map((row) => row.map((c) => c.exit));
    this.syncObstacles();
    // Opening drop: every tile falls in from above, column by column.
    for (const t of this.vm.tiles.values()) {
      if (!intro) {
        this.addTile(t.id, t.color, t.special, t.item, t.c, t.r);
        continue;
      }
      const v = this.addTile(t.id, t.color, t.special, t.item, t.c, t.r - board.rows - 1);
      v.enter = 0;
      this.startFall(v, t.c, t.r, t.c * 0.035 + (board.rows - t.r) * 0.012);
    }
    this.resize();
  }

  private syncObstacles(): void {
    const vm = this.vm!;
    this.floorDirty = true;
    this.ob.box = vm.box.map((r) => r.slice());
    this.ob.chest = vm.chest.map((r) => r.slice());
    this.ob.ice = vm.ice.map((r) => r.slice());
    this.ob.grass = vm.grass.map((r) => r.slice());
    this.ob.carpet = vm.carpet.map((r) => r.slice());
    this.ob.bubble = vm.bubble.map((r) => r.slice());
    this.ob.jar = vm.jar.map((r) => r.slice());
  }

  resize(): void {
    const b = this.board;
    const parent = (this.canvas.closest('#board-wrap') as HTMLElement | null) ?? this.canvas.parentElement;
    if (!b || !parent) return;
    this.cell = Math.max(16, Math.floor(Math.min(parent.clientWidth / b.cols, parent.clientHeight / b.rows)));
    this.dpr = Math.min(window.devicePixelRatio || 1, FEEL.quality.dprCap[settings.tier]);
    const m = Math.round(MARGIN * this.cell);
    const w = this.cell * b.cols + m * 2;
    const h = this.cell * b.rows + m * 2;
    // The canvas overhangs the board by the margin on every side (negative margins keep the layout).
    const holder = this.floor ? (this.canvas.parentElement as HTMLElement) : this.canvas;
    holder.style.margin = `${-m}px`;
    holder.style.setProperty('--m', `${m}px`);
    for (const cv of this.floor ? [this.canvas, this.floor] : [this.canvas]) {
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      cv.width = Math.round(w * this.dpr);
      cv.height = Math.round(h * this.dpr);
    }
    this.sprites.setScale(this.cell, this.dpr);
    this.styleImgs = [];
    this.trail = null;
    this.frameGlow = null;
    this.vignetteImg = null;
    this.floorDirty = true;
    this.floorTransform = '';
    this.particles.cap = settings.particleCap;
    // A new scale empties the sprite cache: paint this board's sprites again now, not mid-play.
    if (this.board) this.warmSprites(this.board);
  }

  /**
   * Draws every sprite this board will need now (tile bodies with and
   * without shadow, specials, the egg, obstacle states), so the first match
   * or special never pays for painting it mid-play. A level start is a load.
   */
  private warmSprites(board: Board): void {
    const S = this.sprites;
    for (let color = 0; color < board.def.colors; color++) {
      S.piece(color, 'none', false, true);
      S.piece(color, 'none', false, false);
    }
    for (const sp of ['rocketH', 'rocketV', 'bomb', 'propeller', 'light'] as const) S.piece(0, sp);
    S.piece(0, 'none', true, true);
    S.glow();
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
    v.rot = v.ox = v.oy = v.press = 0;
    v.lift = v.enter = v.grav = 1;
    v.idlePeriod = vary(0.25, id, 6);
    v.idleNext = this.time + hash01(id, 7) * v.idlePeriod * this.idleParams().every;
    v.idleOn = false;
    v.svx = v.svy = v.jx = v.jy = v.jvx = v.jvy = v.dragX = v.dragY = v.ovx = v.ovy = 0;
    v.wob = v.jig = v.dragging = v.offs = false;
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
    // Tiny deterministic differences so cascades never look robotic.
    const B = settings.motion === 'B';
    v.grav = B ? vary(0.08, v.id, c, r, 1) : 1;
    v.wait = B ? wait * vary(0.1, v.id, c, r, 2) : wait;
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
    if (settings.motion === 'B') {
      // Spring-smoothed follow (stepped in update) with a tilt into the drag.
      const h = Math.abs(dx) >= Math.abs(dy);
      v.dragX = h ? band(dx) : 0;
      v.dragY = h ? 0 : band(dy);
      v.dragging = true;
      v.offs = true;
      return;
    }
    if (Math.abs(dx) >= Math.abs(dy)) {
      v.ox = band(dx);
      v.oy = 0;
    } else {
      v.oy = band(dy);
      v.ox = 0;
    }
  }

  /** The tile the player currently sees in this cell (the view lags the logic while a turn plays). */
  shownId(p: Pos): number | null {
    return this.vm?.idAt(p[0], p[1]) ?? null;
  }

  /** Finger up (or the swap took over): the tile settles back. */
  release(): void {
    const v = this.pressed;
    if (!v) return;
    this.pressed = null;
    const t = FEEL.touch.releaseTime;
    this.tweens.kill(v, 'press');
    this.tweens.to(v, 'press', 0, t, { ease: ease.quadOut });
    if (v.dragging || v.offs) {
      // Springs back home with a little wobble.
      v.dragging = false;
      v.dragX = v.dragY = 0;
      v.offs = true;
      return;
    }
    if (v.ox || v.oy) {
      this.tweens.to(v, 'ox', 0, t, { ease: ease.backOut });
      this.tweens.to(v, 'oy', 0, t, { ease: ease.backOut });
    }
  }

  /** Runs [step] every frame while p eases 0 → 1 over [dur]. */
  private motion(dur: number, curve: (t: number) => number, step: (p: number) => void): Promise<void> {
    return new Promise((done) => {
      const m = { p: 0, done: false, step: (_dt: number) => step(m.p) };
      const finish = () => {
        this.motionDone.delete(finish);
        if (m.done) return;
        m.done = true;
        done();
      };
      this.motionDone.add(finish);
      this.motions.push(m);
      this.tweens.to(m, 'p', 1, dur, {
        ease: curve,
        onComplete: () => {
          step(1);
          finish();
        },
      });
    });
  }

  /** Releases anything awaiting a motion whose tween was cleared (never leave playback hanging). */
  private releaseMotions(): void {
    for (const f of [...this.motionDone]) f();
  }

  /**
   * Sets a tile's shape (squash/stretch) and lets the settle spring bring it
   * back to 1 with a soft wobble (Phase B). Phase A eased back instead.
   */
  private kick(v: TileView, sx: number, sy: number, params: SpringParams = FEEL.spring.settle): void {
    this.tweens.kill(v, 'sx');
    this.tweens.kill(v, 'sy');
    v.sx = sx;
    v.sy = sy;
    if (settings.motion === 'A') {
      this.tweens.to(v, 'sx', 1, FEEL.land.time, { ease: ease.backOut });
      this.tweens.to(v, 'sy', 1, FEEL.land.time, { ease: ease.backOut });
      return;
    }
    v.svx = v.svy = 0;
    v.wob = true;
    v.wobP = params;
  }

  /** Neighbors of a landed tile get a tiny sympathetic bump (secondary motion). */
  private jiggleNeighbors(v: TileView, strength: number): void {
    if (settings.motion === 'A' || settings.reducedMotion || !this.vm) return;
    const r = v.ty;
    const c = v.tx;
    for (let k = 0; k < 4; k++) {
      const rr = r + (k === 0 ? 1 : k === 1 ? -1 : 0);
      const cc = c + (k === 2 ? 1 : k === 3 ? -1 : 0);
      const id = this.vm.idAt(rr, cc);
      const n = id === null ? undefined : this.tiles.get(id);
      if (!n || n.falling) continue;
      n.jvy += 0.55 * strength * vary(0.3, n.id, k, 3);
      n.jvx += (cc - c) * 0.3 * strength;
      n.jig = true;
    }
  }

  /**
   * Springs a numeric field to [target] (with an optional starting
   * velocity) and resolves when it comes to rest.
   */
  private springField(obj: Record<string, unknown>, key: string, target: number, params: SpringParams, v0 = 0): Promise<void> {
    return new Promise((done) => {
      let vel = v0;
      const m = {
        p: 0,
        done: false,
        step: (dt: number) => {
          const moving = stepSpring(obj[key] as number, vel, target, params, dt);
          obj[key] = sp.x;
          vel = sp.v;
          if (!moving) {
            m.done = true;
            done();
          }
        },
      };
      this.motions.push(m);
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
    v.ox = v.oy = v.ovx = v.ovy = v.dragX = v.dragY = 0;
    v.dragging = v.offs = false;
    v.rot = 0;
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
        this.log(`> ${events[i].type} [${i + 1}/${events.length}]`);
        await Promise.race([this.playEvent(events[i], hooks), new Promise<void>((res) => (this.stallWake = res))]);
      }
    } finally {
      this.energyTarget = 0;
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
    this.releaseMotions();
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
      case 'booster':
        await this.boosterFx(e.kind, e.r, e.c);
        break;
      case 'convert': {
        vm.apply(e);
        e.tiles.forEach((t, i) => {
          const v = this.tiles.get(t.id);
          if (!v) return;
          this.tweens.delayCall(i * FEEL.bonus.convertGap, () => {
            hooks.convert?.(i);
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

  /**
   * Phase B swap: anticipation (both compress toward each other) → travel on
   * an arc, stretching along the path → arrival squash → spring wobble.
   */
  private async animSwap(a: TileView, b: TileView, aTo: Pos, bTo: Pos): Promise<void> {
    if (settings.motion === 'A') return this.animSwapA(a, b, aTo, bTo);
    const S = FEEL.swap;
    this.takeFromHand(a);
    this.takeFromHand(b);
    const horizontal = aTo[0] === bTo[0];
    // Shape along the swap axis (k < 1 squashes, k > 1 stretches); volume kept.
    const shape = (v: TileView, k: number) => {
      v.sx = horizontal ? k : 1 / k;
      v.sy = horizontal ? 1 / k : k;
    };
    for (const v of [a, b]) {
      this.tweens.kill(v, 'sx');
      this.tweens.kill(v, 'sy');
      v.wob = false;
    }
    let [ax, ay, bx, by] = [a.x, a.y, b.x, b.y];
    if (S.anticipation > 0 && !settings.reducedMotion) {
      const lean = 0.05;
      const [dx, dy] = [Math.sign(aTo[1] - ax) * lean, Math.sign(aTo[0] - ay) * lean];
      await this.motion(S.anticipation, ease.quadOut, (p) => {
        a.x = ax + dx * p;
        a.y = ay + dy * p;
        b.x = bx - dx * p;
        b.y = by - dy * p;
        shape(a, 1 - S.anticipationSquash * p);
        shape(b, 1 - S.anticipationSquash * p);
      });
      [ax, ay, bx, by] = [a.x, a.y, b.x, b.y];
    }
    const t = S.time * vary(0.06, a.id, b.id, 4);
    // Sine in-out: a gentle start and a soft arrival, so the swap glides instead of lurching.
    await this.motion(t, ease.sineInOut, (p) => {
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
      // Stretch with speed (fastest mid-way), from the anticipation squash.
      const k = 1 + S.stretch * arc - S.anticipationSquash * Math.max(0, 1 - p * 4);
      shape(a, k);
      shape(b, k);
    });
    a.ox = a.oy = b.ox = b.oy = 0;
    a.lift = b.lift = 1;
    // Arrival: squash along the axis, then the settle spring wobbles it home.
    const sq = 1 - FEEL.land.squash * 0.6;
    for (const v of [a, b]) this.kick(v, horizontal ? sq : 1 / sq, horizontal ? 1 / sq : sq);
  }

  /** The dragged tile [a] leads (grows, arcs one way); [b] trails (shrinks, arcs the other). */
  private async animSwapA(a: TileView, b: TileView, aTo: Pos, bTo: Pos): Promise<void> {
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

  /**
   * Phase B refusal: the tiles rush at each other, bump (squash on contact,
   * a little twist), and spring back home with a wobble.
   */
  private async animSwapBack(a: TileView, b: TileView, aHome: Pos, bHome: Pos): Promise<void> {
    if (settings.motion === 'A') return this.animSwapBackA(a, b, aHome, bHome);
    const I = FEEL.invalid;
    this.takeFromHand(a);
    this.takeFromHand(b);
    const horizontal = aHome[0] === bHome[0];
    const reach = 0.32;
    const [ax, ay, bx, by] = [a.x, a.y, b.x, b.y];
    const amx = aHome[1] + (bHome[1] - aHome[1]) * reach;
    const amy = aHome[0] + (bHome[0] - aHome[0]) * reach;
    const bmx = bHome[1] + (aHome[1] - bHome[1]) * reach;
    const bmy = bHome[0] + (aHome[0] - bHome[0]) * reach;
    await this.motion(I.outTime, ease.quadIn, (p) => {
      a.x = ax + (amx - ax) * p;
      a.y = ay + (amy - ay) * p;
      b.x = bx + (bmx - bx) * p;
      b.y = by + (bmy - by) * p;
      const k = 1 + 0.08 * p;
      a.sx = b.sx = horizontal ? k : 1 / k;
      a.sy = b.sy = horizontal ? 1 / k : k;
    });
    // Bump!
    this.sfx?.invalid();
    const sq = 0.8;
    this.kick(a, horizontal ? sq : 1 / sq, horizontal ? 1 / sq : sq, FEEL.spring.jiggle);
    this.kick(b, horizontal ? sq : 1 / sq, horizontal ? 1 / sq : sq, FEEL.spring.jiggle);
    if (!settings.reducedMotion) {
      a.rot = 0.14;
      b.rot = -0.14;
      this.tweens.to(a, 'rot', 0, 0.35, { ease: ease.elasticOut });
      this.tweens.to(b, 'rot', 0, 0.35, { ease: ease.elasticOut });
    }
    // Spring back home with a bit of recoil velocity.
    const back = FEEL.spring.settle;
    const push = 2.2;
    await Promise.all([
      this.springField(a as never, 'x', aHome[1], back, Math.sign(aHome[1] - amx) * push),
      this.springField(a as never, 'y', aHome[0], back, Math.sign(aHome[0] - amy) * push),
      this.springField(b as never, 'x', bHome[1], back, Math.sign(bHome[1] - bmx) * push),
      this.springField(b as never, 'y', bHome[0], back, Math.sign(bHome[0] - bmy) * push),
    ]);
    a.x = aHome[1];
    a.y = aHome[0];
    b.x = bHome[1];
    b.y = bHome[0];
  }

  /** Tries the swap halfway, comes back with overshoot, then a small "nope" shake. */
  private async animSwapBackA(a: TileView, b: TileView, aHome: Pos, bHome: Pos): Promise<void> {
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
    const W = this.board!.cols;
    // Phase B: light-ball pops land on the beam grid (presentation timing only).
    for (const a of ev.acts) {
      if (a.kind !== 'light' || !a.targets) continue;
      const gap = this.beamGap(a, a.targets.length);
      if (gap === 0.02) continue;
      const retime = new Map<number, number>();
      a.targets.forEach(([r, c], k) => retime.set(r * W + c, (a.delay ?? 0) + 0.15 + k * gap));
      for (const cl of ev.cleared) {
        const re = retime.get(cl.r * W + cl.c);
        if (re !== undefined) cl.delay = re;
      }
    }
    // Phase B: a spectacle never drags on - a pass longer than the cap is
    // compressed as a whole, and its effects run at the same pace.
    this.pace = 1;
    if (settings.motion === 'B') {
      let max = 0;
      for (const x of ev.cleared) max = Math.max(max, x.delay);
      for (const a of ev.acts) max = Math.max(max, a.delay ?? 0);
      const cap = FEEL.react.spectacleCap;
      if (max > cap) {
        const f = cap / max;
        this.pace = f;
        for (const x of ev.cleared) x.delay *= f;
        for (const list of [ev.boxes, ev.grass, ev.ice, ev.carpet, ev.chests]) for (const x of list) x.delay *= f;
        for (const a of ev.acts) if (a.delay) a.delay *= f;
      }
    }
    // A special the player fired gets a short wind-up before everything happens.
    const first = ev.acts.find((a) => (a.delay ?? 0) === 0 && a.consume?.length);
    const lead = cascade === 0 && first ? windUp(first.kind) : 0;
    // Each cascade is a little bigger than the last.
    const C = FEEL.cascade;
    const R = FEEL.react;
    if (settings.motion === 'B') this.energyTarget = Math.max(this.energyTarget, Math.min(1, cascade / (R.energyFull - 1)));
    this.emit.intensity = Math.min(C.maxIntensity, 1 + cascade * C.intensityStep) * (1 + this.energy * 0.4);
    this.scoreFloats(ev, lead);
    const converts = new Map<number, { special: Special; at: number }>();
    for (const a of ev.acts) {
      if (a.kind === 'lightConvert' && a.targets && a.converted) {
        a.targets.forEach(([r, c], i) => {
          const sp = a.converted![i];
          const id = this.vm!.idAt(r, c);
          // One by one, ahead of each target's hit (logic: 0.35 + k * 0.04).
          if (id !== null && sp && sp !== 'none') converts.set(id, { special: sp, at: (a.delay ?? 0) + lead + (0.12 + i * 0.04) * this.pace });
        });
      }
    }
    // Matched cells that merge into a new special get pulled into it.
    const pulls = new Map<number, Pos>();
    for (const cr of ev.created) for (const [r, c] of cr.from) pulls.set(r * W + c, [cr.r, cr.c]);
    for (const cl of ev.cleared) {
      const v = this.tiles.get(cl.id);
      const conv = converts.get(cl.id);
      const pullTo = cl.delay === 0 && cl.special === 'none' ? pulls.get(cl.r * W + cl.c) : undefined;
      const blast = ev.acts.length > 0;
      this.dying.push({
        blast,
        toss: blast && !pullTo && !conv && cl.special === 'none' ? this.tossFrom(ev.acts, cl.r, cl.c) : undefined,
        pullTo,
        x0: v?.x ?? cl.c,
        y0: v?.y ?? cl.r,
        color: v?.color ?? cl.color,
        special: v?.special ?? cl.special,
        item: false,
        x: v?.x ?? cl.c,
        y: v?.y ?? cl.r,
        t: -(cl.delay + lead),
        convertTo: conv?.special,
        convertAt: conv ? -conv.at : undefined,
        popped: false,
      });
      this.dropTile(cl.id);
      last = Math.max(last, cl.delay + lead);
    }
    const later = (delay: number, fn: () => void) => {
      delay += lead;
      last = Math.max(last, delay);
      if (delay <= 0) fn();
      else this.tweens.delayCall(delay, fn);
    };
    for (const b of ev.boxes) {
      later(b.delay, () => {
        const chest = this.ob.chest[b.r][b.c];
        this.ob.box[b.r][b.c] = b.hp;
        this.jolt[b.r][b.c] = 1;
        if (b.jar !== undefined) {
          // A jar shatters into shards of its glaze.
          this.ob.jar[b.r][b.c] = -1;
          const sw = Sprites.color(b.jar);
          this.emit.shards(b.c + 0.5, b.r + 0.5, sw.main, sw.dark, 10, 1.2);
          this.emit.sparkles(b.c + 0.5, b.r + 0.5, sw.light, 4);
        } else if (chest) this.emit.sparkles(b.c + 0.5, b.r + 0.5, '#ffe27a', 3);
        else this.emit.splinters(b.c + 0.5, b.r + 0.5, b.hp === 0);
        this.sfx?.crack(0, b.hp === 0);
        if (b.hp === 0) this.camera.shake(0.06);
      });
    }
    for (const k of ev.chests) {
      later(k.delay, () => {
        this.addFloat(k.c + 0.5, k.r + 0.2, '+' + CHEST_COINS + ' 🪙', '#ffd23f', 0.62, 0);
        this.ob.chest[k.r][k.c] = false;
        this.emit.coins(k.c + 0.5, k.r + 0.5);
        this.sfx?.chestOpen();
        this.emit.splinters(k.c + 0.5, k.r + 0.5, true);
        this.camera.shake(0.15);
      });
    }
    for (const g of ev.grass) {
      later(g.delay, () => {
        this.ob.grass[g.r][g.c] = false;
        this.floorDirty = true;
        this.emit.leaves(g.c + 0.5, g.r + 0.5);
        this.sfx?.grass();
      });
    }
    for (const i of ev.ice) {
      later(i.delay, () => {
        this.ob.ice[i.r][i.c] = i.left;
        this.jolt[i.r][i.c] = 1;
        if (i.bubble) {
          // A bubble pops: a quick ring and a few droplets, no ice shards.
          this.ob.bubble[i.r][i.c] = false;
          this.emit.ring(i.c + 0.5, i.r + 0.5, 0.7, '#e8dcff', 0.25, 0.8);
          this.emit.sparkles(i.c + 0.5, i.r + 0.5, '#d8f0ff', 6, 2);
          this.sfx?.ice(0, false);
          return;
        }
        this.emit.ice(i.c + 0.5, i.r + 0.5, i.left === 0);
        this.sfx?.ice(0, i.left === 0);
      });
    }
    for (const k of ev.carpet) {
      later(k.delay, () => {
        this.ob.carpet[k.r][k.c] = true;
        this.unroll[k.r][k.c] = 0;
        this.emit.carpet(k.c + 0.5, k.r + 0.5);
        this.sfx?.carpet();
      });
    }
    const M = FEEL.merge;
    if (settings.motion === 'B') for (const cr of ev.created) this.tweens.delayCall(FEEL.merge.pullTime, () => this.ripple(cr.r, cr.c, -0.45, 1.6));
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
        this.sfx?.create(cr.tile.special);
      });
      last = Math.max(last, M.pullTime + M.appearTime * 0.6);
    }
    for (const a of ev.acts) last = Math.max(last, this.actFx(a, lead));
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

  /** Stereo position of a column: -0.3 (left) … +0.3 (right). */
  panOf(c: number): number {
    const cols = this.board?.cols ?? 1;
    return cols > 1 ? ((c / (cols - 1)) * 2 - 1) * 0.3 : 0;
  }

  private passSounds(ev: ClearEvents, cascade: number): void {
    const sfx = this.sfx;
    if (!sfx) return;
    if (ev.groups) {
      // Each tile type in the match adds its own voice on a chord tone.
      const colors: number[] = [];
      for (const cl of ev.cleared) if (cl.special === 'none' && cl.color >= 0 && !colors.includes(cl.color)) colors.push(cl.color);
      sfx.match(cascade, Math.round(ev.cleared.length / ev.groups), colors, this.panOf(ev.cleared[0]?.c ?? 0));
    }
    for (const a of ev.acts.slice(0, 8)) {
      const d = a.delay ?? 0;
      switch (a.kind) {
        case 'rocketH':
        case 'rocketV':
        case 'cross':
        case 'bigCross':
          sfx.rocket(d);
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
        m.step(dt);
        this.motions[n++] = m;
      }
      this.motions.length = n;
    }
    this.landTicks = 0;
    // Energy rises fast with the chain and calms down after the board settles.
    const R = FEEL.react;
    if (this.energy < this.energyTarget) this.energy = Math.min(this.energyTarget, this.energy + R.energyRise * dt);
    else if (this.energy > this.energyTarget) this.energy = Math.max(this.energyTarget, this.energy - dt / R.energyCalm);
    this.tension += (this.tensionTarget - this.tension) * (1 - Math.exp(-3 * dt));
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
      v.vy = Math.min(v.vy + F.gravity * v.grav * dt, F.maxSpeed);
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
          // Harder landings squash more (and every tile a little differently).
          const k = L.squash * Math.min(1.3, 0.6 + dist * 0.15) * vary(0.12, v.id, v.tx, v.ty, 5);
          this.kick(v, 1 + k, 1 / (1 + k));
          this.jiggleNeighbors(v, Math.min(1, dist / 4));
          if (this.landTicks < L.maxTicksPerFrame) {
            this.landTicks++;
            this.sfx?.land(Math.min(1, dist / 5), this.panOf(v.tx));
          }
        }
      }
    }

    if (this.ripples.length) this.stepRipples(dt);
    this.stepSprings(dt);

    for (const d of this.dying) {
      d.t += dt;
      if (d.convertTo && d.convertAt !== undefined) {
        d.convertAt += dt;
        if (d.convertAt >= 0) {
          d.special = d.convertTo;
          d.convertTo = undefined;
          this.emit.sparkles(d.x + 0.5, d.y + 0.5, '#ffffff', 3, 2);
          this.emit.flash(d.x + 0.5, d.y + 0.5, 0.8, '#fff6c8', 0.15, 0.7);
          this.sfx?.convert();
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
      if (d.toss) {
        if (d.t <= 0) continue;
        if (!d.popped) {
          d.popped = true;
          this.popFx(d);
        }
        const k = d.toss;
        d.x += k.vx * dt;
        d.y += k.vy * dt;
        k.vy += FEEL.toss.gravity * dt;
        k.rot += k.spin * dt;
        continue;
      }
      if (!d.popped && d.t >= FEEL.match.swellTime) {
        d.popped = true;
        this.popFx(d);
      }
    }
    let n = 0;
    const M = FEEL.match;
    for (const d of this.dying) if (d.t < (d.pullTo ? FEEL.merge.pullTime : d.toss ? FEEL.toss.time : M.swellTime + M.popTime)) this.dying[n++] = d;
    this.dying.length = n;
    this.updateCells(dt);

    for (const f of this.fx) {
      const before = f.t;
      f.t += dt;
      if (before < 0 && f.t >= 0) f.start?.();
      if (f.t >= 0 && f.tick) f.tick(Math.min(1, f.t / f.dur));
    }
    n = 0;
    for (const f of this.fx) if (f.t < f.dur) this.fx[n++] = f;
    this.fx.length = n;
    this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.floats.length) {
      let k = 0;
      for (const f of this.floats) {
        f.t += dt;
        if (f.t < FEEL.score.floatTime) this.floats[k++] = f;
      }
      this.floats.length = k;
    }
    if (this.bannerNow) {
      this.bannerNow.t += dt;
      if (this.bannerNow.t > FEEL.banner.enter + this.bannerNow.hold + 0.25) this.bannerNow = null;
    }
  }

  // -------------------------------------------------------------- effects

  private center(v: number): number {
    return (v + 0.5) * this.cell;
  }

  /** Visuals for one activation; returns when its last hit lands (seconds). */
  private actFx(a: Act, lead: number): number {
    const d = (a.delay ?? 0) + lead;
    const b = this.board!;
    const line = Math.max(b.cols, b.rows) * LINE_STEP * this.pace;
    if (a.from) this.link(a.from, [a.r, a.c], d - CHAIN_GAP);
    // Two specials swapped together: a combo with its own impact.
    if ((a.consume?.length ?? 0) >= 2) this.comboImpact(comboTier(a.kind), d, a);
    switch (a.kind) {
      case 'rocketH':
        this.rocket(a.r, a.c, 'h', d, true, 1, a.tool === 'arrow' ? 'arrow' : 'rocket');
        return d + line;
      case 'rocketV':
        this.rocket(a.r, a.c, 'v', d, true, 1, a.tool === 'cannon' ? 'cannon' : 'rocket');
        return d + line;
      case 'cross':
        // Two crossing trails from one point.
        this.rocket(a.r, a.c, 'h', d, true, 1.35);
        this.rocket(a.r, a.c, 'v', d, true, 1.35);
        this.star(a.r, a.c, d, 1.6);
        return d + line;
      case 'bigCross':
        // Three-wide row and column, the middle ones brightest.
        for (let k = -1; k <= 1; k++) {
          this.rocket(a.r + k, a.c, 'h', d, k === 0, k === 0 ? 1.7 : 1.1);
          this.rocket(a.r, a.c + k, 'v', d, k === 0, k === 0 ? 1.7 : 1.1);
        }
        this.star(a.r, a.c, d, 2.4);
        return d + line;
      case 'bomb':
        this.bomb(a.r, a.c, d, FEEL.bomb.ringRadius, FEEL.bomb.shake);
        return d + 0.12;
      case 'bigBomb':
        // A double shockwave: a fast inner ring, then a wide outer one.
        this.bomb(a.r, a.c, d, 2.6, 0.5);
        this.bomb(a.r, a.c, d + 0.11, 4.6, 0.8);
        return d + 0.25;
      case 'clearAll':
        this.whiteout(a.r, a.c, d);
        return d + (b.rows + b.cols) * 0.03;
      case 'propeller':
      case 'tripleProp':
        (a.targets ?? []).forEach((t, i) => this.propeller([a.r, a.c], t, d, i, a.carry));
        return d + FEEL.propeller.flight;
      case 'light':
      case 'lightConvert':
        return this.lightBall(a, d);
      case 'hit':
        this.hammer(a.r, a.c, d);
        return d;
    }
  }


  /**
   * How a piece hit by a power-up flies off: away from the nearest blast (a rocket's
   * row sends pieces along the row, a bomb sends them out in a ring), kicked upward,
   * spinning. Null when the board should stay calm (reduced motion, low quality).
   */
  private tossFrom(acts: Act[], r: number, c: number): Dying['toss'] {
    if (settings.reducedMotion || settings.motion === 'A' || settings.tier === 'low') return undefined;
    let best = acts[0];
    let bd = Infinity;
    for (const a of acts) {
      const d = (a.r - r) ** 2 + (a.c - c) ** 2;
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    const T = FEEL.toss;
    // Deterministic per cell, so the same blast always looks the same.
    const h = Math.sin((r * 12.9898 + c * 78.233) * 43758.5453);
    const j = h - Math.floor(h);
    let dx = c - best.c;
    let dy = r - best.r;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) {
      dx = j - 0.5;
      dy = -1;
    } else {
      dx /= len;
      dy /= len;
    }
    const speed = T.speed * (0.8 + 0.5 * j);
    if (best.kind === 'rocketH' || best.kind === 'rocketV' || best.kind === 'cross' || best.kind === 'bigCross') {
      // A line blast pops pieces up out of the line (not along it, over their neighbors).
      const along = best.kind === 'rocketV' ? 0 : dx;
      return {
        vx: along * 1.1 + (j - 0.5) * 2.2,
        vy: -T.lift * (0.85 + 0.4 * j),
        spin: (j < 0.5 ? -1 : 1) * T.spin * (0.6 + 0.8 * j),
        rot: 0,
      };
    }
    return {
      vx: dx * speed,
      vy: dy * speed * 0.6 - T.lift * (0.75 + 0.5 * j),
      spin: (j < 0.5 ? -1 : 1) * T.spin * (0.6 + 0.8 * j),
      rot: 0,
    };
  }

  private fireSprite?: CanvasGradient;
  /** The bomb's fireball fill: white-hot center, orange, then a red edge fading out (radius 64, scaled when drawn). */
  private makeFire(ctx: Ctx): CanvasGradient {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 64);
    g.addColorStop(0, 'rgba(255, 252, 230, 1)');
    g.addColorStop(0.3, 'rgba(255, 200, 80, 0.95)');
    g.addColorStop(0.65, 'rgba(255, 110, 40, 0.6)');
    g.addColorStop(1, 'rgba(200, 40, 30, 0)');
    return g;
  }

  /** Adds an effect; [tick] runs every frame while it is live (for trails). */
  private addFx(delay: number, dur: number, draw: Effect['draw'], start?: () => void, tick?: Effect['tick']): void {
    this.fx.push({ t: -delay, dur, draw, start, tick });
  }

  /**
   * Rocket: two heads fly out from the cell at the same speed as the logic's
   * line stagger, so tiles break in order as each head passes, with a
   * glowing trail and sparks.
   */
  private rocket(r: number, c: number, dir: 'h' | 'v', delay: number, loud = true, width = 1, look: 'rocket' | 'arrow' | 'cannon' = 'rocket'): void {
    const b = this.board!;
    const R = FEEL.rocket;
    const len = (dir === 'h' ? b.cols : b.rows) + 1;
    // The arrow and cannon boosters fly their own heads (arrows, cannonballs) along the same path.
    const sprite = look === 'rocket' ? this.sprites.piece(0, dir === 'h' ? 'rocketH' : 'rocketV') : this.sprites.tool(look);
    const sparkColor = look === 'arrow' ? '#ffe9a0' : look === 'cannon' ? '#d8d0c4' : '#ffb84a';
    /** Head rotation: rocket sprites are pre-turned for V; the arrow turns to its direction; balls don't. */
    const turn = (sgn: number) => (look === 'cannon' ? 0 : look === 'rocket' || dir === 'h' ? (sgn < 0 ? Math.PI : 0) : sgn < 0 ? -Math.PI / 2 : Math.PI / 2);
    const alongX = look === 'arrow' || dir === 'h';
    /** Tool sprites sit in a 1.6-cell box, rocket sprites in TILE_BOX: draw them at the same on-screen size. */
    const size = look === 'rocket' ? 1 : (1.6 / TILE_BOX) * (look === 'cannon' ? 0.75 : 1);
    const STEP = LINE_STEP * this.pace;
    const dur = len * STEP + 0.12;
    const heads = [-1, 1];
    const zipped = [0, 0];
    /** Trail sparks emitted so far (on a fixed emission clock, so 120 Hz doesn't double them). */
    let emitted = 0;
    const pos = (t: number, sgn: number): [number, number] => {
      const dist = Math.min(len, t / STEP);
      return dir === 'h' ? [c + sgn * dist, r] : [c, r + sgn * dist];
    };
    this.addFx(
      delay,
      dur,
      (ctx, p) => {
        const t = p * dur;
        const s = this.cell;
        ctx.globalCompositeOperation = 'lighter';
        for (const sgn of heads) {
          const [hx, hy] = pos(t, sgn);
          const x0 = this.center(c);
          const y0 = this.center(r);
          const x1 = this.center(hx);
          const y1 = this.center(hy);
          // Trail: a cached gradient strip stretched from the start to the head.
          const len = Math.hypot(x1 - x0, y1 - y0);
          if (len > 1) {
            const h = s * 0.55 * width;
            ctx.globalAlpha = 1 - p * 0.7;
            ctx.save();
            ctx.translate(x0, y0);
            ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
            ctx.drawImage(this.trailSprite(), 0, -h / 2, len, h);
            ctx.restore();
          }
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        const w = s * TILE_BOX * 0.62 * size;
        const B = settings.motion === 'B';
        for (const sgn of heads) {
          // Motion blur: fading, stretched copies just behind the head.
          if (B && settings.tier !== 'low') {
            ctx.globalCompositeOperation = 'lighter';
            for (let g = R.blurCopies; g >= 1; g--) {
              const [gx, gy] = pos(Math.max(0, t - g * R.blurGap), sgn);
              ctx.globalAlpha = 0.28 / g;
              this.place(ctx, this.center(gx), this.center(gy), turn(sgn));
              const stretch = 1 + 0.22 * g;
              if (alongX) ctx.drawImage(sprite, (-w * stretch) / 2, -w / 2, w * stretch, w);
              else ctx.drawImage(sprite, -w / 2, (-w * stretch) / 2, w, w * stretch);
              this.unplace(ctx);
            }
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
          }
          const [hx, hy] = pos(t, sgn);
          // The sprite points along +x for H (+y rotated for V); flip for the back head.
          this.place(ctx, this.center(hx), this.center(hy), turn(sgn));
          ctx.drawImage(sprite, -w / 2, -w / 2, w, w);
          this.unplace(ctx);
        }
      },
      () => {
        this.camera.shake(R.shake);
        this.camera.recoil(dir === 'h' ? 0 : 0.04, dir === 'h' ? 0.04 : 0);
        this.emit.flash(c + 0.5, r + 0.5, 1, '#fff2c0', 0.18);
        if (loud) this.emit.sparks(c + 0.5, r + 0.5, look === 'rocket' ? '#ffd27a' : sparkColor, 8, 7);
        if (look === 'cannon') this.emit.dust(c + 0.5, r + 0.5, '#e8e0d0', 6, 0.5);
      },
      (p) => {
        const t = p * dur;
        // Trail sparks on a fixed clock: 60 per second (30 on low), whatever the refresh rate.
        const due = Math.floor(t * (settings.tier === 'low' ? FEEL.rocket.trailRate / 2 : FEEL.rocket.trailRate));
        const sparks = due > emitted;
        if (sparks) emitted = due;
        for (let h = 0; h < 2; h++) {
          const sgn = heads[h];
          const [hx, hy] = pos(t, sgn);
          if (hx < -1 || hy < -1 || hx > b.cols || hy > b.rows) continue;
          if (sparks) this.emit.sparks(hx + 0.5, hy + 0.5, sparkColor, R.trailSparks, 4, dir === 'h' ? -sgn : 0, dir === 'h' ? 0 : -sgn, 1.2);
          // A quick "zip" each time a head crosses into a new cell.
          const cell = Math.floor(Math.min(len, t / STEP));
          if (cell > zipped[h] && loud && settings.audio === 'B') {
            zipped[h] = cell;
            this.sfx?.zip(cell, this.panOf(dir === 'h' ? hx : c));
          }
        }
      },
    );
  }

  /**
   * Bomb: a shockwave ring, debris and smoke; nearby tiles that survive are
   * pushed outward and spring back; medium camera shake.
   */
  private bomb(r: number, c: number, delay: number, radius: number, shake: number): void {
    const B = FEEL.bomb;
    const x = c + 0.5;
    const y = r + 0.5;
    this.addFx(
      delay,
      B.ringTime,
      (ctx, p) => {
        const s = this.cell;
        const k = ease.cubicOut(p);
        const rad = (0.4 + k * radius) * s;
        ctx.globalCompositeOperation = 'lighter';
        // A fireball: a hot orange core that swells fast and burns out.
        const fire = Math.min(1, p * 4);
        ctx.globalAlpha = (1 - p) * (1 - p) * 0.85;
        ctx.fillStyle = this.fireSprite ??= this.makeFire(ctx);
        const fr = rad * (0.55 + 0.25 * fire);
        ctx.save();
        ctx.translate(x * s, y * s);
        ctx.scale(fr / 64, fr / 64);
        ctx.beginPath();
        ctx.arc(0, 0, 64, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.strokeStyle = '#ffe2a0';
        ctx.lineWidth = s * 0.32 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(x * s, y * s, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = (1 - p) * 0.35;
        ctx.fillStyle = '#fff6dc';
        ctx.beginPath();
        ctx.arc(x * s, y * s, rad * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      },
      () => {
        this.camera.shake(shake);
        this.emit.flash(x, y, 1.6, '#fff4d0', 0.22, 1);
        this.emit.sparks(x, y, '#ffcc66', B.debris, 9);
        this.emit.shards(x, y, '#3a4470', '#ffb03a', 8, 1.3);
        this.emit.dust(x, y, '#d8c8b0', 6, 0.6);
        this.sfx?.bomb();
        if (settings.motion === 'B') {
          this.ripple(r, c, Math.min(2.2, radius / 2.4), radius + 2);
          this.afterglow(r, c, radius);
        } else this.pushTiles(r, c, radius);
      },
    );
  }

  /**
   * Shock ripple: a wave travels out from (r, c); each tile it reaches gets an
   * outward kick that its spring swings back (negative strength pulls tiles
   * in, e.g. leaning toward a newborn special). Nothing moves with reduced motion.
   */
  ripple(r: number, c: number, strength: number, reach: number): void {
    // Low quality keeps the board still (cheaper); reduced motion never moves it.
    if (settings.reducedMotion || settings.motion === 'A' || settings.tier === 'low') return;
    if (this.ripples.length >= 6) this.ripples.shift();
    this.ripples.push({ r, c, strength, reach, front: 0 });
  }

  /**
   * Advances every ripple's wavefront; a tile is kicked once, the frame the
   * front passes its center (no timers or allocations per tile).
   */
  private stepRipples(dt: number): void {
    const R = FEEL.react;
    let n = 0;
    for (const w of this.ripples) {
      const prev = w.front;
      w.front += R.rippleSpeed * dt;
      for (const v of this.tiles.values()) {
        if (v.falling) continue;
        const dx = v.tx - w.c;
        const dy = v.ty - w.r;
        const d2 = dx * dx + dy * dy;
        if (d2 < 0.25 || d2 > w.reach * w.reach) continue;
        const dist = Math.sqrt(d2);
        if (dist <= prev || dist > w.front) continue;
        const k = 1 - dist / w.reach;
        const kick = (R.rippleKick * w.strength * k * k) / dist;
        v.jvx += dx * kick;
        v.jvy += dy * kick;
        v.jig = true;
      }
      if (w.front < w.reach) this.ripples[n++] = w;
    }
    this.ripples.length = n;
  }

  /** The warm glow around the board frame (rendered once per size). */
  private frameGlowSprite(): HTMLCanvasElement {
    if (this.frameGlow) return this.frameGlow;
    const b = this.board!;
    const s = this.cell;
    const pad = s * 0.6;
    const w = b.cols * s + pad * 2;
    const h = b.rows * s + pad * 2;
    const c = document.createElement('canvas');
    const k = Math.min(1, this.dpr);
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    const g = c.getContext('2d')!;
    g.scale(k, k);
    g.shadowColor = 'rgba(255, 170, 70, 1)';
    g.shadowBlur = pad * 0.9;
    g.strokeStyle = 'rgba(255, 200, 110, 0.9)';
    g.lineWidth = s * 0.12;
    roundRect(g, pad, pad, b.cols * s, b.rows * s, s * 0.3);
    g.stroke();
    g.shadowBlur = 0;
    this.frameGlow = c;
    return c;
  }

  /** Darkened edges for the last moves (rendered once per size). */
  private vignetteSprite(): HTMLCanvasElement {
    if (this.vignetteImg) return this.vignetteImg;
    const b = this.board!;
    const s = this.cell;
    const w = b.cols * s;
    const h = b.rows * s;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w / 2));
    c.height = Math.max(1, Math.round(h / 2));
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.3, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.72);
    grad.addColorStop(0, 'rgba(10, 5, 40, 0)');
    grad.addColorStop(1, 'rgba(10, 5, 40, 1)');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    this.vignetteImg = c;
    return c;
  }

  /** Sets the DOM reaction layers' opacity (only when it changed). */
  private updateLayers(): void {
    const R = FEEL.react;
    const e = this.energy;
    const rays = e > R.raysFrom && settings.tier !== 'low' && !settings.reducedMotion ? (e - R.raysFrom) / (1 - R.raysFrom) : 0;
    this.setLayer('glow', Math.min(1, e * 1.1));
    this.setLayer('rays', rays);
    this.setLayer('vignette', this.tension * R.vignette);
  }

  private setLayer(key: 'glow' | 'rays' | 'vignette', v: number): void {
    const el = this.layers[key];
    if (!el) return;
    const q = Math.round(v * 50) / 50;
    if (q === this.layerOpacity[key]) return;
    this.layerOpacity[key] = q;
    el.style.opacity = String(q);
  }

  /** Behind the tiles: warm frame glow, and light rays for long chains (canvas fallback, unused with DOM layers). */
  private drawEnergy(ctx: Ctx): void {
    const e = this.energy;
    if (e <= 0.01) return;
    const b = this.board!;
    const s = this.cell;
    ctx.globalCompositeOperation = 'lighter';
    const glow = this.frameGlowSprite();
    const pad = s * 0.6;
    ctx.globalAlpha = Math.min(1, e * 1.1);
    // Only the glowing frame band is drawn (four strips), never the empty middle.
    const W = b.cols * s + pad * 2;
    const H = b.rows * s + pad * 2;
    const T = pad * 2;
    const kx = glow.width / W;
    const ky = glow.height / H;
    ctx.drawImage(glow, 0, 0, glow.width, T * ky, -pad, -pad, W, T);
    ctx.drawImage(glow, 0, (H - T) * ky, glow.width, T * ky, -pad, H - T - pad, W, T);
    ctx.drawImage(glow, 0, T * ky, T * kx, (H - 2 * T) * ky, -pad, T - pad, T, H - 2 * T);
    ctx.drawImage(glow, (W - T) * kx, T * ky, T * kx, (H - 2 * T) * ky, W - T - pad, T - pad, T, H - 2 * T);
    const R = FEEL.react;
    if (e > R.raysFrom && settings.tier !== 'low' && !settings.reducedMotion) {
      const k = (e - R.raysFrom) / (1 - R.raysFrom);
      const cx = (b.cols * s) / 2;
      const cy = (b.rows * s) / 2;
      const len = Math.max(b.cols, b.rows) * s * 0.8;
      ctx.globalAlpha = 0.16 * k;
      ctx.fillStyle = '#fff2c8';
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = this.time * 0.6 + (i * Math.PI * 2) / 12;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a - 0.09) * len, cy + Math.sin(a - 0.09) * len);
        ctx.lineTo(cx + Math.cos(a + 0.09) * len, cy + Math.sin(a + 0.09) * len);
        ctx.closePath();
      }
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /**
   * Seconds between light-ball beams. Phase B puts them on the music's grid
   * (16th, 32nd or 64th notes, whichever lets the volley fit); the pops are
   * re-timed to match (presentation only).
   */
  beamGap(a: Act, n: number): number {
    if (a.kind !== 'light' || settings.motion === 'A') return 0.02;
    const sixteenth = 60 / (this.sfx?.bpm ?? 112) / 4;
    for (const g of [sixteenth, sixteenth / 2, sixteenth / 4]) if (n * g <= FEEL.light.volleyMax) return g;
    return sixteenth / 4;
  }

  /** A warm scorch glow that lingers and fades after a blast. */
  private afterglow(r: number, c: number, radius: number): void {
    const A = FEEL.bomb.afterglow;
    if (settings.tier === 'low') return;
    // One afterglow per spot (a double bomb would otherwise stack two).
    const key = r * 100 + c;
    if (key === this.lastGlowKey && this.time - this.lastGlowAt < 0.3) return;
    this.lastGlowKey = key;
    this.lastGlowAt = this.time;
    this.addFx(0, A, (ctx, p) => {
      const s = this.cell;
      const w = s * (1 + radius * 0.32);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.32 * (1 - p) * (1 - p);
      ctx.drawImage(this.sprites.glow('#ffb46a'), this.center(c) - w / 2, this.center(r) - w / 2, w, w);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    });
    this.emit.dust(c + 0.5, r + 0.5, '#bcae9c', 3, 0.7);
  }

  /** Surviving tiles near a blast lean away and spring back. */
  private pushTiles(r: number, c: number, radius: number): void {
    if (settings.reducedMotion) return;
    const B = FEEL.bomb;
    const reach = Math.max(B.pushRadius, radius + 1);
    for (const v of this.tiles.values()) {
      if (v.falling) continue;
      const dx = v.x - c;
      const dy = v.y - r;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.5 || dist > reach) continue;
      const f = B.push * (1 - dist / reach);
      this.tweens.kill(v, 'ox');
      this.tweens.kill(v, 'oy');
      this.tweens.to(v, 'ox', (dx / dist) * f, 0.06, { ease: ease.quadOut }).then(v, 'ox', 0, 0.4, { ease: ease.elasticOut });
      this.tweens.to(v, 'oy', (dy / dist) * f, 0.06, { ease: ease.quadOut }).then(v, 'oy', 0, 0.4, { ease: ease.elasticOut });
    }
  }

  /**
   * Propeller: lifts off spinning, flies a curved path (with an air trail) to
   * its target and dives in. [carry] is a special riding along (combos).
   */
  private propeller(from: Pos, to: Pos, delay: number, index: number, carry?: Special): void {
    const P = FEEL.propeller;
    const flight = P.flight * this.pace;
    const sprite = this.sprites.piece(0, 'propeller');
    const carried = carry && carry !== 'none' && carry !== 'propeller' ? this.sprites.piece(0, carry) : null;
    // Bezier control point: up and to the side (each propeller of a triple bends differently).
    const side = index === 0 ? 1 : index === 1 ? -1 : 0.4;
    const mx = (from[1] + to[1]) / 2 + side * 1.2;
    const my = Math.min(from[0], to[0]) - P.arcHeight;
    const at = (p: number): [number, number] => {
      const q = 1 - p;
      return [q * q * from[1] + 2 * q * p * mx + p * p * to[1], q * q * from[0] + 2 * q * p * my + p * p * to[0]];
    };
    let trail = 0;
    this.addFx(
      delay,
      flight,
      (ctx, p) => {
        const s = this.cell;
        const lift = Math.min(1, p / (P.liftTime / flight));
        const fly = ease.sineInOut(Math.max(0, (p * flight - P.liftTime) / (flight - P.liftTime)));
        const [cx, cy] = at(fly);
        // Grows while airborne, then dives (shrinks) into the target.
        const sc = 1 + 0.35 * lift * (1 - fly) + (P.diveScale - 1) * Math.sin(fly * Math.PI) * 0.4;
        const w = s * TILE_BOX * sc;
        ctx.save();
        ctx.translate(this.center(cx), this.center(cy) - lift * s * 0.15 * (1 - fly));
        if (settings.motion === 'B' && !settings.reducedMotion) {
          // Playful flight: a little wobble, banking into the turn.
          const [nx, ny] = at(Math.min(1, fly + 0.03));
          const heading = Math.atan2(ny - cy, nx - cx);
          const air = Math.sin(fly * Math.PI);
          ctx.translate(Math.sin(this.time * 31 + index) * P.wobble * s * air, Math.cos(this.time * 23 + index) * P.wobble * s * air);
          const bank = Math.cos(heading) * P.bank * air;
          ctx.rotate(bank);
          ctx.scale(1 - Math.abs(bank) * 0.35, 1);
        }
        if (carried) {
          const cw = w * 0.7;
          ctx.drawImage(carried, -cw / 2, -cw / 2 + s * 0.2, cw, cw);
        }
        ctx.rotate(this.time * 22);
        ctx.drawImage(sprite, -w / 2, -w / 2, w, w);
        ctx.restore();
      },
      () => this.sfx?.propeller(),
      (p) => {
        // Dust puffs on a fixed 30 Hz clock (independent of the display rate).
        const due = Math.floor(p * flight * 30);
        if (due <= trail) return;
        trail = due;
        const fly = Math.max(0, (p * flight - P.liftTime) / (flight - P.liftTime));
        if (fly <= 0) return;
        const [cx, cy] = at(ease.sineInOut(fly));
        this.emit.dust(cx + 0.5, cy + 0.5, '#e8f8ff', 1, 0.18);
      },
    );
    // Dive impact.
    this.tweens.delayCall(Math.max(0, delay + flight), () => {
      this.emit.ring(to[1] + 0.5, to[0] + 0.5, 0.9, '#bff4ff', 0.25, 0.8);
      this.emit.dust(to[1] + 0.5, to[0] + 0.5, '#e8f8ff', 4, 0.35);
      this.camera.shake(P.shake);
    });
  }

  /**
   * Light ball: gathers energy, then shoots beams one by one to every target
   * (in the logic's order), each target glowing before it pops; rising pitch.
   */
  private lightBall(a: Act, d: number): number {
    const L = FEEL.light;
    const targets = a.targets ?? [];
    const convert = a.kind === 'lightConvert';
    // Must match the logic's target schedule (board.ts runAct).
    const gap = this.beamGap(a, targets.length);
    const pace = this.pace;
    const hitAt = (k: number) => (convert ? 0.35 + k * 0.04 : 0.15 + k * gap) * pace;
    const dur = hitAt(Math.max(0, targets.length - 1)) + L.beamLife + 0.1;
    const ball = this.sprites.piece(0, 'light');
    const ox = this.center(a.c);
    const oy = this.center(a.r);
    let fired = 0;
    this.addFx(
      d,
      dur,
      (ctx, p) => {
        const s = this.cell;
        const t = p * dur;
        // The ball itself: swells and spins while it fires.
        const charge = Math.min(1, t / L.chargeTime);
        const fade = Math.max(0, (t - (dur - 0.15)) / 0.15);
        const w = s * TILE_BOX * (1 + 0.4 * charge) * (1 - fade);
        if (w > 1) {
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(this.time * 8);
          ctx.drawImage(ball, -w / 2, -w / 2, w, w);
          ctx.restore();
        }
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        targets.forEach(([r, c], k) => {
          const age = t - (hitAt(k) - 0.05);
          if (age < 0 || age > L.beamLife) return;
          const q = age / L.beamLife;
          const tx = this.center(c);
          const ty = this.center(r);
          ctx.globalAlpha = 1 - q;
          ctx.strokeStyle = BEAM_COLORS[k % BEAM_COLORS.length];
          ctx.lineWidth = s * 0.16 * (1 - q * 0.6);
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.quadraticCurveTo((ox + tx) / 2 + Math.sin(k * 2.7) * s * 0.6, (oy + ty) / 2 + Math.cos(k * 1.9) * s * 0.6, tx, ty);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = s * 0.05;
          ctx.stroke();
          // Target glow.
          const gw = s * 1.3 * (1 + q * 0.3);
          ctx.drawImage(this.sprites.glow(), tx - gw / 2, ty - gw / 2, gw, gw);
        });
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      },
      () => {
        this.camera.shake(L.shake * 0.5);
        this.emit.ring(a.c + 0.5, a.r + 0.5, 1.2, '#ffffff', 0.3, 0.9);
        this.ripple(a.r, a.c, 0.6, 4);
      },
      (p) => {
        const t = p * dur;
        // One sparkle and one rising note per beam as it leaves.
        while (fired < targets.length && t >= hitAt(fired) - 0.05) {
          const [r, c] = targets[fired];
          this.emit.sparkles(c + 0.5, r + 0.5, '#ffffff', 2, 2);
          this.sfx?.beam(fired, targets.length);
          fired++;
          if (fired === targets.length && settings.audio === 'B') this.sfx?.chord(this.panOf(c));
        }
      },
    );
    return d + hitAt(Math.max(0, targets.length - 1));
  }

  /**
   * The weight of a combo: hit-stop (freeze), trauma shake, punch zoom, a
   * low-alpha board flash and a vibration pattern, scaled by its tier.
   */
  private comboImpact(tier: keyof typeof FEEL.combos, delay: number, a: Act): void {
    const T = FEEL.combos[tier];
    this.tweens.delayCall(Math.max(0, delay), () => {
      if (settings.motion === 'B') {
        const k = { small: 0.3, medium: 0.55, big: 0.8, huge: 1 }[tier];
        this.energyTarget = Math.max(this.energyTarget, k);
        this.ripple(a.r, a.c, 0.8 + k, 3 + k * 5);
      }
      // A tiny camera recoil right after the hit, in a stable direction per combo.
      const ang = hash01(a.r, a.c, 9) * Math.PI * 2;
      this.tweens.delayCall(0.06, () => this.camera.recoil(Math.cos(ang) * T.recoil, Math.sin(ang) * T.recoil));
      this.sfx?.impact(T.hitStop);
      if (settings.feature.hitStop) this.clock.hitStop((settings.reducedMotion ? T.hitStop * 0.5 : T.hitStop) * FEEL.scale.hitStop);
      this.camera.shake(T.trauma);
      this.camera.punch(T.punch);
      this.flash = Math.max(this.flash, T.flash);
      settings.vibrate(T.vibrate);
      this.emit.flash(a.c + 0.5, a.r + 0.5, 2.2, '#ffffff', 0.3, 1);
      this.sfx?.combo(tier);
      this.onCombo?.(tier);
    });
  }

  /** A star-shaped flare at a combo's center. */
  private star(r: number, c: number, delay: number, size: number): void {
    this.addFx(Math.max(0, delay), 0.35, (ctx, p) => {
      const s = this.cell;
      const w = s * size * (0.6 + p * 1.4);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - p;
      ctx.save();
      ctx.translate(this.center(c), this.center(r));
      ctx.rotate(p * 1.5);
      ctx.drawImage(this.sprites.particle('star', '#fff6c8'), -w / 2, -w / 2, w, w);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    });
  }

  /**
   * Light + light: the whole board charges with light, then clears from the
   * center outward in a wave (matching the logic's distance stagger).
   */
  private whiteout(r: number, c: number, delay: number): void {
    const b = this.board!;
    const reach = b.rows + b.cols;
    const dur = reach * 0.03 + 0.35;
    const charge = FEEL.light.chargeTime;
    this.addFx(Math.max(0, delay - charge), charge, (ctx, p) => {
      const s = this.cell;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 * p;
      ctx.fillStyle = '#fff6dc';
      ctx.fillRect(0, 0, b.cols * s, b.rows * s);
      const w = s * (1.5 + p * 2.5);
      ctx.globalAlpha = p;
      ctx.drawImage(this.sprites.glow(), this.center(c) - w / 2, this.center(r) - w / 2, w, w);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    });
    this.addFx(
      Math.max(0, delay),
      dur,
      (ctx, p) => {
        const s = this.cell;
        const rad = ((p * dur) / 0.03) * s; // manhattan radius in px
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.strokeStyle = '#fffbe8';
        ctx.lineWidth = s * 0.5 * (1 - p) + 2;
        const x = this.center(c);
        const y = this.center(r);
        ctx.beginPath();
        ctx.moveTo(x, y - rad);
        ctx.lineTo(x + rad, y);
        ctx.lineTo(x, y + rad);
        ctx.lineTo(x - rad, y);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = (1 - p) * 0.25;
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      },
      () => {
        this.flash = Math.max(this.flash, 0.6);
        this.emit.ring(c + 0.5, r + 0.5, 6, '#ffffff', 0.6, 1);
      },
      (p) => {
        // Sparkles ride the wave front.
        const rad = (p * dur) / 0.03;
        for (let k = 0; k < 3; k++) {
          const a = Math.random() * Math.PI * 2;
          const x = c + 0.5 + Math.cos(a) * rad * 0.7;
          const y = r + 0.5 + Math.sin(a) * rad * 0.7;
          if (x > 0 && y > 0 && x < b.cols && y < b.rows) this.emit.sparkles(x, y, '#ffffff', 1, 1.5);
        }
      },
    );
  }

  /** Hammer: a quick smash with a ring and dust. */
  /**
   * An in-level booster's own activation, played before its passes: the
   * hammer winds up and swings down onto the cell, the arrow is drawn back,
   * the cannon fires with a puff and a kick, the shuffle lifts every tile.
   * Returns when the passes should start (the impact lands on the first one).
   */
  private async boosterFx(kind: 'hammer' | 'arrow' | 'cannon' | 'shuffle', r: number, c: number): Promise<void> {
    const T = FEEL.boosters;
    const reduced = settings.reducedMotion;
    const pan = this.panOf(c);
    switch (kind) {
      case 'hammer': {
        const swing = reduced ? 0 : T.hammerSwing;
        this.sfx?.tool('hammer', pan, swing);
        this.tweens.delayCall(swing, () => settings.vibrate(FEEL.haptics.hammer));
        if (reduced) break;
        const sprite = this.sprites.tool('hammer');
        const total = swing + T.hammerLinger;
        this.addFx(0, total, (ctx, p) => {
          const t = p * total;
          const s = this.cell;
          const box = s * 1.6;
          // The head (local -y) strikes leftward onto the cell from a pivot to its right.
          const pivotLen = s * HAMMER_R * 1.6;
          let ang: number;
          if (t < swing) {
            const q = t / swing;
            ang = q < 0.45 ? 0.35 * ease.quadOut(q / 0.45) : 0.35 - (0.35 + Math.PI / 2) * ease.quadIn((q - 0.45) / 0.55);
          } else ang = -Math.PI / 2 + 0.12 * Math.sin(Math.min(1, (t - swing) / 0.12) * Math.PI);
          ctx.globalAlpha = t < swing ? 1 : Math.max(0, 1 - (t - swing) / T.hammerLinger);
          this.place(ctx, this.center(c) + pivotLen, this.center(r), ang);
          ctx.drawImage(sprite, -box / 2, -box / 2 - s * HAMMER_R * 0.9, box, box);
          this.unplace(ctx);
          ctx.globalAlpha = 1;
        });
        await this.wait(swing);
        break;
      }
      case 'arrow':
      case 'cannon': {
        const draw = reduced ? 0 : kind === 'arrow' ? T.arrowDraw : T.cannonFire;
        this.sfx?.tool(kind, pan);
        settings.vibrate(FEEL.haptics[kind]);
        if (reduced) break;
        const sprite = this.sprites.tool(kind);
        this.addFx(0, draw, (ctx, p) => {
          const s = this.cell;
          const w = s * 1.6 * 0.62 * (kind === 'cannon' ? 0.75 : 1);
          const k = ease.backOut(Math.min(1, p * 1.6));
          // The arrow is pulled back a little before it flies; the ball swells.
          const back = kind === 'arrow' ? -0.18 * s * ease.quadOut(p) : 0;
          ctx.drawImage(sprite, this.center(c) + back - (w * k) / 2, this.center(r) - (w * k) / 2, w * k, w * k);
        });
        if (kind === 'cannon') {
          this.camera.recoil(0, 0.05);
          this.emit.dust(c + 0.5, r + 0.5, '#e8e0d0', 5, 0.45);
        }
        await this.wait(draw);
        break;
      }
      case 'shuffle': {
        this.sfx?.tool('shuffle');
        settings.vibrate(FEEL.haptics.shuffle);
        if (reduced) break;
        for (const v of this.tiles.values()) this.tweens.to(v, 'scale', 1.12, T.shuffleLift, { ease: ease.quadOut });
        const b = this.board!;
        this.emit.ring(b.cols / 2, b.rows / 2, Math.max(b.cols, b.rows) * 0.6, '#ffffff', 0.4, 0.5);
        await this.wait(T.shuffleLift);
        break;
      }
    }
  }

  /** Aiming a booster: the board dims and the cells it would hit light up under the finger. */
  private drawTargeting(ctx: Ctx): void {
    const b = this.board;
    const kind = this.targeting;
    if (!b || !kind) return;
    const s = this.cell;
    const T = FEEL.boosters;
    ctx.globalAlpha = T.dim;
    ctx.fillStyle = '#0a0828';
    ctx.fillRect(0, 0, b.cols * s, b.rows * s);
    const aim = this.aim;
    if (aim) {
      const [r, c] = aim;
      const x = kind === 'arrow' ? 0 : c * s;
      const y = kind === 'cannon' ? 0 : r * s;
      const w = kind === 'arrow' ? b.cols * s : s;
      const h = kind === 'cannon' ? b.rows * s : s;
      ctx.globalAlpha = T.aimAlpha;
      ctx.fillStyle = '#fff6d0';
      roundRect(ctx, x + s * 0.04, y + s * 0.04, w - s * 0.08, h - s * 0.08, s * 0.18);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = s * 0.06;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private hammer(r: number, c: number, delay: number): void {
    this.tweens.delayCall(Math.max(0, delay), () => {
      this.emit.ring(c + 0.5, r + 0.5, 0.9, '#ffffff', 0.25, 0.9);
      this.emit.dust(c + 0.5, r + 0.5, '#e8e0d0', 5, 0.4);
      this.emit.sparks(c + 0.5, r + 0.5, '#ffe9a0', 6, 6);
      this.camera.shake(0.25);
      this.camera.punch(0.015);
    });
  }

  /** A bright arc from a special to one it set off, so chains can be followed. */
  private link(from: Pos, to: Pos, delay: number): void {
    this.addFx(Math.max(0, delay), FEEL.chain.linkTime, (ctx, p) => {
      const s = this.cell;
      const x0 = this.center(from[1]);
      const y0 = this.center(from[0]);
      const x1 = this.center(to[1]);
      const y1 = this.center(to[0]);
      const head = Math.min(1, p * 2.5);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = '#fff3b0';
      ctx.lineWidth = s * 0.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2 - (y1 - y0) * 0.25, (y0 + y1) / 2 + (x1 - x0) * 0.25, x0 + (x1 - x0) * head, y0 + (y1 - y0) * head);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    });
  }

  /** Big centered text, used only for "Level complete!" after the goals are done. */
  bigText(text: string, fill: string, stroke: string, size: number, hold: number): void {
    this.bannersShown++;
    this.bannerNow = { text, fill, stroke, size, hold, t: 0, tilt: -FEEL.banner.tilt };
  }

  /** The board ran out of moves: a wordless swirl before the shuffle. */
  shuffleCue(): void {
    const b = this.board;
    if (!b) return;
    this.addFx(0, 0.6, (ctx, p) => {
      const s = this.cell;
      const cx = (b.cols * s) / 2;
      const cy = (b.rows * s) / 2;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.6;
      ctx.strokeStyle = '#dff4ff';
      ctx.lineCap = 'round';
      ctx.lineWidth = s * 0.14;
      for (let k = 0; k < 3; k++) {
        const a0 = p * 7 + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(cx, cy, s * (1 + p * 2.2), a0, a0 + 1.4);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    });
    this.sfx?.swap();
  }

  /** Sparkle bursts all over the board. */
  celebrate(): void {
    const b = this.board;
    if (!b) return;
    const colors = ['#ffe27a', '#ffffff', '#7dff9a', '#ff9ad8', '#9ae6ff'];
    for (let k = 0; k < 7; k++) {
      const x = 0.5 + Math.random() * (b.cols - 1);
      const y = 0.5 + Math.random() * (b.rows - 1);
      this.tweens.delayCall(k * 0.09, () => {
        this.emit.sparkles(x, y, colors[k % colors.length], 10, 4);
        this.emit.ring(x, y, 1.4, colors[k % colors.length], 0.4, 0.8);
      });
    }
    this.camera.punch(0.025);
  }

  private addFloat(x: number, y: number, text: string, color: string, size: number, delay: number): void {
    this.floats.push({ x, y, text, color, size, t: -delay });
  }

  /**
   * Floating score: cleared tiles are grouped by distance, so one match shows
   * one number (and a big blast a few), each at its group's center.
   */
  private scoreFloats(ev: ClearEvents, lead: number): void {
    if (!ev.score || !ev.cleared.length) return;
    const S = FEEL.score;
    const groups: { x: number; y: number; n: number; delay: number }[] = [];
    for (const cl of ev.cleared) {
      const g = groups.find((q) => Math.abs(q.x / q.n - cl.c) < S.mergeDist && Math.abs(q.y / q.n - cl.r) < S.mergeDist);
      if (g) {
        g.x += cl.c;
        g.y += cl.r;
        g.n++;
        g.delay = Math.max(g.delay, cl.delay);
      } else groups.push({ x: cl.c, y: cl.r, n: 1, delay: cl.delay });
    }
    // Too many little numbers is clutter: merge down to the biggest few.
    groups.sort((a, b) => b.n - a.n);
    const maxFloats = settings.motion === 'B' ? (ev.cleared.length > 12 ? 1 : S.maxFloats) : 4;
    const keep = groups.slice(0, maxFloats);
    for (const g of groups.slice(maxFloats)) keep[keep.length - 1].n += g.n;
    const total = keep.reduce((s, g) => s + g.n, 0);
    let left = ev.score;
    keep.forEach((g, i) => {
      const value = i === keep.length - 1 ? left : Math.round((ev.score * g.n) / total / 10) * 10;
      left -= value;
      if (value <= 0) return;
      const color = value >= 1000 ? '#ff9ad8' : value >= 300 ? '#ffb347' : value >= 100 ? '#ffe27a' : '#ffffff';
      const size = value >= 1000 ? 0.75 : value >= 300 ? 0.62 : value >= 100 ? 0.52 : 0.44;
      this.addFloat(g.x / g.n + 0.5, g.y / g.n + 0.5, String(value), color, size, g.delay + lead + FEEL.match.swellTime);
    });
  }

  /** Screen position of a cell's center (for things that fly off the board). */
  cellToScreen(r: number, c: number): [number, number] {
    const rect = this.canvas.getBoundingClientRect();
    return [rect.left + this.margin + (c + 0.5) * this.cell, rect.top + this.margin + (r + 0.5) * this.cell];
  }

  /** The sprite that stands for a goal (for icons flying to the HUD). */
  goalSprite(type: string, color: number): HTMLCanvasElement {
    switch (type) {
      case 'color':
        return this.sprites.piece(color, 'none');
      case 'items':
        return this.sprites.piece(0, 'none', true);
      case 'box':
        return this.sprites.obstacle('box', 1);
      case 'grass':
        return this.sprites.obstacle('grass');
      case 'bubble':
        return this.sprites.obstacle('bubble');
      case 'jar':
        return this.sprites.obstacle('jar', 0);
      default:
        return this.sprites.obstacle('carpet');
    }
  }

  private drawText(ctx: Ctx, text: string, x: number, y: number, px: number, fill: string, stroke: string): void {
    const size = Math.round(px);
    let font = this.fonts.get(size);
    if (!font) this.fonts.set(size, (font = `${size}px 'Lilita One', Lalezar, system-ui, sans-serif`));
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, px * 0.16);
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  private drawFloats(ctx: Ctx): void {
    const S = FEEL.score;
    const s = this.cell;
    for (const f of this.floats) {
      if (f.t < 0) continue;
      const p = f.t / S.floatTime;
      const pop = p < 0.15 ? ease.backOut(p / 0.15) : 1;
      const B = settings.motion === 'B';
      const size = f.size * (B ? S.floatScale : 1);
      ctx.globalAlpha = (p > 0.5 ? 1 - (p - 0.5) / 0.5 : 1) * (B ? S.floatAlpha : 1);
      // Phase B starts them a little above the action so they never cover it.
      this.drawText(ctx, f.text, f.x * s, (f.y - (B ? 0.3 : 0) - S.floatRise * ease.quadOut(p)) * s, size * s * pop, f.color, 'rgba(30, 20, 80, 0.7)');
    }
    ctx.globalAlpha = 1;
  }

  private drawBanner(ctx: Ctx): void {
    const pr = this.bannerNow;
    if (!pr) return;
    const P = FEEL.banner;
    const b = this.board!;
    const s = this.cell;
    const inP = Math.min(1, pr.t / P.enter);
    const out = Math.max(0, (pr.t - P.enter - pr.hold) / 0.25);
    const scale = ease.backOut(inP) * (1 + out * 0.3);
    ctx.save();
    ctx.translate((b.cols * s) / 2, (b.rows * s) * 0.42);
    ctx.rotate(pr.tilt * (1 - inP) + pr.tilt * 0.3);
    ctx.scale(scale, scale);
    ctx.globalAlpha = (1 - out) * 0.35;
    this.drawText(ctx, pr.text, 0, s * 0.1, s * pr.size, 'rgba(0, 0, 0, 0.6)', 'rgba(0, 0, 0, 0.6)');
    ctx.globalAlpha = 1 - out;
    this.drawText(ctx, pr.text, 0, 0, s * pr.size, pr.fill, pr.stroke);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Redraws the static floor layer (only when something on it changed). */
  private drawFloor(showExits: boolean): void {
    const f = this.floorCtx!;
    const b = this.board!;
    const s = this.cell;
    const m = this.margin;
    const dpr = this.dpr;
    this.floorDirty = false;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.clearRect(0, 0, this.floor!.width, this.floor!.height);
    f.setTransform(dpr, 0, 0, dpr, m * dpr, m * dpr);
    const bg = this.sprites.background(this.holes);
    const pad = this.sprites.bgPad;
    f.drawImage(bg, -pad, -pad, bg.width / dpr, bg.height / dpr);
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        if (this.holes[r][c]) continue;
        if (this.ob.carpet[r][c] && this.unroll[r][c] >= 1) f.drawImage(this.sprites.obstacle('carpet'), c * s, r * s, s, s);
        if (this.ob.grass[r][c]) f.drawImage(this.sprites.obstacle('grass'), c * s, r * s, s, s);
        if (showExits && this.exits[r][c]) f.drawImage(this.sprites.obstacle('exit'), c * s, r * s, s, s);
      }
    }
  }

  /** The rocket trail: transparent → warm glow → bright head, with a white core. */
  private trailSprite(): HTMLCanvasElement {
    if (this.trail) return this.trail;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const g = c.getContext('2d')!;
    const glow = g.createLinearGradient(0, 0, 128, 0);
    glow.addColorStop(0, 'rgba(255, 170, 60, 0)');
    glow.addColorStop(0.7, 'rgba(255, 200, 90, 0.45)');
    glow.addColorStop(1, 'rgba(255, 250, 220, 0.95)');
    g.fillStyle = glow;
    g.fillRect(0, 4, 128, 24);
    const core = g.createLinearGradient(0, 0, 128, 0);
    core.addColorStop(0, 'rgba(255, 255, 255, 0)');
    core.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
    g.fillStyle = core;
    g.fillRect(0, 13, 128, 6);
    this.trail = c;
    return c;
  }

  /** A tile popping: shards in its color, sparkles, a soft flash and a small ring. */
  private popFx(d: Dying): void {
    const x = d.x + 0.5;
    const y = d.y + 0.5;
    if (d.item) {
      this.emit.gold(x, y);
      return;
    }
    if (d.special !== 'none') return; // the special's own effect plays
    const sw = Sprites.color(d.color);
    if (d.blast) {
      this.emit.shards(x, y, sw.main, sw.dark, 4, 1.2);
      this.emit.sparkles(x, y, sw.light, 1);
      return;
    }
    if (settings.motion === 'A') {
      this.emit.shards(x, y, sw.main, sw.dark);
      this.emit.sparkles(x, y, sw.light);
      this.emit.flash(x, y, 0.7, '#ffffff', FEEL.match.flashTime, 0.6);
      this.emit.ring(x, y, FEEL.match.ringRadius, sw.light, FEEL.match.ringTime, 0.55);
      return;
    }
    if (settings.tier === 'low') {
      // Low quality: a light, shared pop (cheaper than the personality pops).
      this.emit.shards(x, y, sw.main, sw.dark, 5);
      this.emit.sparkles(x, y, sw.light, 2);
      return;
    }
    // Each tile type pops in its own way (same strength for all).
    switch (popStyle(d.color)) {
      case 'puff':
        this.emit.puff(x, y, sw.main, sw.light);
        break;
      case 'splash':
        this.emit.splash(x, y, sw.main, sw.light);
        break;
      case 'spin':
        this.emit.spinBurst(x, y, sw.main, sw.dark);
        break;
      case 'sparkle':
        this.emit.dissolve(x, y, sw.main, sw.light);
        break;
      case 'shatter':
        this.emit.shatter(x, y, sw.main, sw.dark);
        break;
      case 'split':
        this.emit.petals(x, y, sw.main, sw.light);
        break;
    }
    this.emit.flash(x, y, 0.55, '#ffffff', FEEL.match.flashTime, 0.45);
  }

  /**
   * The tile's own pop shape after the swell (q: 0 → 1). Returns true when
   * it drew the tile itself.
   */
  private drawPop(ctx: Ctx, d: Dying, q: number, box: number): boolean {
    const s = this.cell;
    const px = (d.x + 0.5) * s;
    const py = (d.y + 0.5) * s;
    const Mt = FEEL.match;
    const fade = 1 - q;
    switch (popStyle(d.color)) {
      case 'puff': {
        // Inflates and fades, like a soft balloon.
        const k = Mt.swell * (1 + 0.2 * ease.quadOut(q));
        ctx.globalAlpha = fade * fade;
        this.drawPiece(ctx, d.color, 'none', false, px, py, k, k, 0, box);
        return true;
      }
      case 'splash': {
        // Flattens like a drop hitting the floor.
        ctx.globalAlpha = fade;
        this.drawPiece(ctx, d.color, 'none', false, px, py + q * s * 0.15, Mt.swell * (1 + 0.5 * q), Mt.swell * (1 - 0.85 * q), 0, box);
        return true;
      }
      case 'spin': {
        const k = Mt.swell * fade;
        ctx.globalAlpha = fade;
        this.drawPiece(ctx, d.color, 'none', false, px, py, k, k, q * 9, box);
        return true;
      }
      case 'sparkle': {
        // Flickers as it dissolves.
        const k = Mt.swell * (1 - 0.6 * q);
        ctx.globalAlpha = fade * (0.6 + 0.4 * Math.sin(q * 40));
        this.drawPiece(ctx, d.color, 'none', false, px, py, k, k, 0, box);
        return true;
      }
      case 'shatter': {
        // Gone almost at once: crisp.
        if (q > 0.35) return true;
        const k = Mt.swell * (1 + 0.15 * q);
        ctx.globalAlpha = 1 - q / 0.35;
        this.drawPiece(ctx, d.color, 'none', false, px, py, k, k, 0, box);
        return true;
      }
      case 'split': {
        // Two halves slide apart and tumble.
        const img = this.sprites.piece(d.color, 'none');
        const w = (img.width / this.dpr) * Mt.swell;
        const half = img.width / 2;
        const off = q * s * 0.35;
        ctx.globalAlpha = fade;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(px + side * off, py + q * q * s * 0.3);
          ctx.rotate(side * q * 0.8);
          ctx.drawImage(img, side < 0 ? 0 : half, 0, half, img.height, side < 0 ? -w / 2 : 0, -w / 2, w / 2, w);
          ctx.restore();
        }
        return true;
      }
    }
    return false;
  }

  /**
   * A rare, small idle detail per tile type (each tile on its own phase):
   * heart beats, drop bobs, leaf sways, star spins, gem rocks, flower turns.
   * Motion only: nothing on the board shines or twinkles while it rests.
   * Returns [dx, dy, scale, rotation] adjustments.
   */
  private idleDetail(v: TileView): void {
    IDLE[0] = IDLE[1] = IDLE[3] = 0;
    IDLE[2] = 1;
    if (settings.motion === 'A' || settings.reducedMotion || settings.tier === 'low' || v.special !== 'none' || v.item || v.falling) {
      v.idleOn = false;
      return;
    }
    if (this.time < v.idleNext) return;
    const P = this.idleParams();
    const period = v.idlePeriod * P.every;
    const t = this.time - v.idleNext;
    if (t > P.time) {
      v.idleOn = false;
      v.idleNext += period * Math.max(1, Math.ceil(t / period));
      return;
    }
    if (!v.idleOn) {
      // Attention budget: no new detail while the board plays a move, or when
      // enough tiles are already moving; try again a little later.
      const calm = P !== IDLE_B;
      // New details are spaced in time (not per frame, so 120 Hz isn't livelier), and tiles never start in sync.
      const spaced = this.time - this.idleLastStart >= (P === IDLE_B ? 0 : FEEL.idle.startGap);
      const full = this.idleStarted > 0 || !spaced || this.idlePrev + this.idleStarted >= Math.max(1, Math.round(P.maxActive * this.tiles.size));
      if (calm && (this.playing || full)) {
        v.idleNext = this.time + P.every * (0.15 + 0.35 * hash01(v.id, Math.floor(this.time * 4)));
        return;
      }
      v.idleOn = true;
      this.idleStarted++;
      this.idleLastStart = this.time;
    }
    this.idleNow++;
    const q = t / P.time;
    const env = Math.sin(q * Math.PI) * P.amp; // in and out
    switch (FEEL.tiles.idle[((v.color % 6) + 6) % 6]) {
      case 'beat':
        IDLE[2] = 1 + 0.06 * env * Math.abs(Math.sin(q * Math.PI * 4));
        break;
      case 'bob':
        IDLE[1] = -0.05 * env * Math.sin(q * Math.PI * 2);
        break;
      case 'sway':
        IDLE[3] = 0.12 * env * Math.sin(q * Math.PI * 3);
        break;
      case 'spin':
        IDLE[2] = 1 + 0.04 * env;
        IDLE[3] = 0.25 * env;
        break;
      case 'rock':
        IDLE[3] = 0.08 * env * Math.sin(q * Math.PI * 2);
        break;
      case 'turn':
        IDLE[3] = 0.4 * ease.sineInOut(q) * env;
        break;
    }
  }

  /** The idle motion values in use: calm (FEEL.idle) or Phase B's (debug A/B). */
  private idleParams(): IdleParams {
    return settings.idleMotion === 'B' ? IDLE_B : FEEL.idle;
  }

  /** Obstacle wobble decay and carpet unrolling. */
  private updateCells(dt: number): void {
    const unrollRate = dt / FEEL.obstacles.carpetRipple;
    for (let r = 0; r < this.jolt.length; r++) {
      const jr = this.jolt[r];
      const ur = this.unroll[r];
      for (let c = 0; c < jr.length; c++) {
        if (jr[c] > 0) jr[c] = Math.max(0, jr[c] - dt * 5);
        if (ur[c] < 1) {
          ur[c] = Math.min(1, ur[c] + unrollRate);
          if (ur[c] >= 1) this.floorDirty = true; // settled: bake it into the floor
        }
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
    const M = this.m;
    M[0] = ma;
    M[1] = mb;
    M[2] = mc;
    M[3] = md;
    M[4] = me;
    M[5] = mf;

    const showExits = b.pendingItems > 0 || b.goals.some((g) => g.type === 'items');
    if (showExits !== this.floorExits) {
      this.floorExits = showExits;
      this.floorDirty = true;
    }
    if (this.floor) {
      if (this.floorDirty) this.drawFloor(showExits);
      // The floor follows the camera with a CSS transform (composited, no redraw).
      const T = `matrix(${ma / dpr},${mb / dpr},${mc / dpr},${md / dpr},${(me - (ma + mc) * m) / dpr},${(mf - (mb + md) * m) / dpr})`;
      if (T !== this.floorTransform) {
        this.floorTransform = T;
        this.floor.style.transform = T;
      }
    } else {
      const bg = this.sprites.background(this.holes);
      const pad = this.sprites.bgPad;
      ctx.drawImage(bg, -pad, -pad, bg.width / dpr, bg.height / dpr);
    }

    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        if (this.holes[r][c]) continue;
        if (this.ob.carpet[r][c]) {
          const u = this.unroll[r][c];
          if (u >= 1) {
            if (!this.floor) ctx.drawImage(this.sprites.obstacle('carpet'), c * s, r * s, s, s);
          } else {
            // Unrolls like cloth: grows with a little overshoot from its center.
            const k = ease.backOut(u);
            const w = s * k;
            ctx.globalAlpha = Math.min(1, u * 2);
            ctx.drawImage(this.sprites.obstacle('carpet'), c * s + (s - w) / 2, r * s + (s - s * Math.min(1, k)) / 2, w, s * Math.min(1, k));
            ctx.globalAlpha = 1;
          }
        }
        if (this.floor) continue;
        if (this.ob.grass[r][c]) ctx.drawImage(this.sprites.obstacle('grass'), c * s, r * s, s, s);
        if (showExits && this.exits[r][c]) ctx.drawImage(this.sprites.obstacle('exit'), c * s, r * s, s, s);
      }
    }

    this.updateLayers();

    const shadow = this.sprites.shadow();
    const box = s * TILE_BOX;
    const hint = this.hint;
    const H = FEEL.hint;
    const I = this.idleParams();
    const reduced = settings.reducedMotion;
    this.idlePrev = this.idleNow;
    this.idleNow = this.idleStarted = 0;
    const pressScale = FEEL.touch.pressScale - 1;
    const refillScale = FEEL.refill.startScale;
    // Hint: the two tiles nudge toward each other and back (twice), then rest. Never during a move.
    const showHint = !!hint && !this.playing;
    let hintWave = 0;
    if (showHint && !reduced) {
      const q = ((this.time - this.hintAt) % H.every) / H.nudgeTime;
      if (q < 1) hintWave = Math.sin(q * Math.PI * 2) ** 2;
    }
    let glows = 0;
    for (const v of this.tiles.values()) {
      if (v.y < -1.2) continue;
      let sc = v.scale * v.lift * (1 + pressScale * v.press);
      let nx = 0;
      let ny = 0;
      if (hintWave > 0 && hint && !v.falling) {
        const k = hint[0][0] === v.ty && hint[0][1] === v.tx ? 0 : hint[1][0] === v.ty && hint[1][1] === v.tx ? 1 : -1;
        if (k >= 0) {
          const o = hint[1 - k];
          if (o[0] === v.ty && o[1] === v.tx) ny = -H.hop * hintWave;
          else {
            nx = (o[1] - v.tx) * H.nudge * hintWave;
            ny = (o[0] - v.ty) * H.nudge * hintWave;
          }
        }
      }
      if (v.special !== 'none' && !v.item && !reduced) sc *= 1 + I.breathe * Math.sin(this.time * I.breatheSpeed + v.id * 1.7);
      this.idleDetail(v);
      sc *= IDLE[2];
      nx += IDLE[0];
      ny += IDLE[1];
      if (v.enter < 1) sc *= refillScale + (1 - refillScale) * v.enter;
      const alpha = v.alpha * (v.enter < 1 ? v.enter : 1);
      if (sc <= 0.01 || alpha <= 0.01) continue;
      const px = (v.x + v.ox + v.jx + nx + 0.5) * s;
      // Squash keeps the tile's bottom on the floor.
      const py = (v.y + v.oy + v.jy + ny + 0.5) * s + (1 - v.sy) * s * 0.4;
      ctx.globalAlpha = alpha;
      if (v.special === 'propeller' || v.special === 'light' || v.rot + IDLE[3] !== 0) ctx.drawImage(shadow, px - s / 2, py + s * 0.3, s, s * 0.3);
      this.drawPiece(ctx, v.color, v.special, v.item, px, py, sc * v.sx, sc * v.sy, v.rot + IDLE[3], box, true);
      if (v.press > 0.01) glows++;
    }
    ctx.globalAlpha = 1;
    if (glows) this.drawGlows(ctx);

    const Mt = FEEL.match;
    for (const d of this.dying) {
      let sc = 1;
      let alpha = 1;
      if (d.special !== 'none' && !d.item) {
        if (d.t >= 0) continue; // its effect draws it from here
        const W = FEEL.rocket.windUp + 0.04;
        if (d.t > -W) {
          const q = 1 + d.t / W;
          sc = 1 + (FEEL.rocket.windUpScale - 1) * Math.sin(q * Math.PI * 0.5) + 0.05 * Math.sin(q * 40);
        }
      } else if (d.toss && d.t > 0) {
        // Knocked away: a quick pop toward the camera, then shrinking as it flies and falls.
        const T = FEEL.toss;
        const q = Math.min(1, d.t / T.time);
        sc = q < 0.15 ? 1 + (T.scaleUp - 1) * ease.quadOut(q / 0.15) : T.scaleUp + (T.scaleEnd - T.scaleUp) * ease.quadIn((q - 0.15) / 0.85);
        alpha = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
        ctx.globalAlpha = alpha;
        const x = (d.x + 0.5) * s;
        const y = (d.y + 0.5) * s;
        this.drawPiece(ctx, d.color, d.special, d.item, x, y, sc, sc, d.toss.rot, box);
        if (d.t < T.flash) {
          // The hit: the piece flashes white for a moment.
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 1 - d.t / T.flash;
          this.drawPiece(ctx, d.color, d.special, d.item, x, y, sc, sc, d.toss.rot, box);
          ctx.globalCompositeOperation = 'source-over';
        }
        continue;
      } else if (d.t > 0) {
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
          if (settings.motion === 'B' && settings.tier !== 'low' && !d.item && !d.blast && this.drawPop(ctx, d, q, box)) continue;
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
        const jar = this.ob.jar[r][c];
        if (hp > 0) this.drawCell(ctx, jar >= 0 ? this.sprites.obstacle('jar', jar) : this.sprites.obstacle(this.ob.chest[r][c] ? 'chest' : 'box', hp), r, c);
        const ice = this.ob.ice[r][c];
        if (ice > 0) this.drawCell(ctx, this.ob.bubble[r][c] ? this.sprites.obstacle('bubble') : this.sprites.obstacle('ice', ice), r, c);
      }
    }

    this.drawTargeting(ctx);

    if (hint && !this.playing && settings.reducedMotion) {
      // Reduced motion: the hint is a soft, still outline on its tiles.
      ctx.globalAlpha = FEEL.hint.outlineAlpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = s * 0.05;
      for (const [r, c] of hint) {
        roundRect(ctx, c * s + s * 0.08, r * s + s * 0.08, s * 0.84, s * 0.84, s * 0.18);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    if (this.selected) {
      const [r, c] = this.selected;
      // A steady outline: it marks the player's choice without blinking at them.
      ctx.globalAlpha = settings.idleMotion === 'B' && !settings.reducedMotion ? 0.75 + 0.25 * Math.sin(this.time * 8) : 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = s * 0.07;
      roundRect(ctx, c * s + s * 0.06, r * s + s * 0.06, s * 0.88, s * 0.88, s * 0.18);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (const f of this.fx) if (f.t >= 0) f.draw(ctx, Math.min(1, f.t / f.dur));

    this.drawParticles(ctx, ma, mb, mc, md, me, mf);

    if (this.floats.length) this.drawFloats(ctx);
    if (this.bannerNow) this.drawBanner(ctx);

    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, this.flash);
      ctx.fillStyle = '#fff8e8';
      ctx.fillRect(-s * 0.3, -s * 0.3, b.cols * s + s * 0.6, b.rows * s + s * 0.6);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /**
   * Safety net: if playback ever waits while nothing is animating, move on
   * rather than locking input forever (and say so in the console).
   */
  private log(step: string): void {
    this.trace.push(`${this.time.toFixed(3)} ${step} tw=${this.tweens.count} mo=${this.motions.length} fall=${this.falling} waits=${this.waits.size} skip=${this.skipping}`);
    if (this.trace.length > 30) this.trace.shift();
  }

  private watchdog(dt: number): void {
    const quiet = !this.tweens.count && !this.motions.length && !this.falling && !this.dying.length && !this.waits.size;
    this.stall = this.playing && quiet ? this.stall + dt : 0;
    if (this.stall > 0.75 && this.stallWake) {
      console.warn('[renderer] playback stalled on', this.current, '- continuing. Recent steps:\n' + this.trace.join('\n'));
      this.stall = 0;
      const wake = this.stallWake;
      this.stallWake = null;
      wake();
    }
  }

  /** Steps every tile's active spring channels (wobble, jiggle, drag) with no allocation. */
  private stepSprings(dt: number): void {
    const S = FEEL.spring;
    for (const v of this.tiles.values()) {
      if (v.wob) {
        const p = (v.wobP as SpringParams | undefined) ?? S.settle;
        const mx = stepSpring(v.sx, v.svx, 1, p, dt);
        v.sx = sp.x;
        v.svx = sp.v;
        const my = stepSpring(v.sy, v.svy, 1, p, dt);
        v.sy = sp.x;
        v.svy = sp.v;
        v.wob = mx || my;
      }
      if (v.jig) {
        const mx = stepSpring(v.jx, v.jvx, 0, S.jiggle, dt);
        v.jx = sp.x;
        v.jvx = sp.v;
        const my = stepSpring(v.jy, v.jvy, 0, S.jiggle, dt);
        v.jy = sp.x;
        v.jvy = sp.v;
        v.jig = mx || my;
      }
      if (v.offs) {
        const p = v.dragging ? S.drag : S.settle;
        const mx = stepSpring(v.ox, v.ovx, v.dragX, p, dt);
        v.ox = sp.x;
        v.ovx = sp.v;
        const my = stepSpring(v.oy, v.ovy, v.dragY, p, dt);
        v.oy = sp.x;
        v.ovy = sp.v;
        // Lean into a sideways drag.
        v.rot = settings.reducedMotion ? 0 : v.ox * 0.55;
        v.offs = v.dragging || mx || my;
        if (!v.offs) v.rot = 0;
      }
    }
  }

  /** The press glow under a finger: a response to touch, never an idle shine. */
  private drawGlows(ctx: Ctx): void {
    const s = this.cell;
    const glow = this.sprites.glow();
    ctx.globalCompositeOperation = 'lighter';
    for (const v of this.tiles.values()) {
      const a = 0.45 * v.press;
      if (a <= 0.01) continue;
      const w = s * 1.35;
      ctx.globalAlpha = a;
      ctx.drawImage(glow, (v.x + v.ox + 0.5) * s - w / 2, (v.y + v.oy + 0.5) * s - w / 2, w, w);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Draws one piece (body sprite + its animated bits) centered at px, py. */
  private drawPiece(
    ctx: Ctx,
    color: number,
    special: Special,
    item: boolean,
    px: number,
    py: number,
    sx: number,
    sy: number,
    rot: number,
    box: number,
    withShadow = false,
  ): void {
    const I = this.idleParams();
    const spin = settings.reducedMotion ? 0 : special === 'propeller' ? this.time * I.propellerSpin : special === 'light' ? this.time * I.lightSpin : 0;
    // Spinning pieces can't carry a baked shadow (it would spin too).
    const sprite = this.sprites.piece(color, special, item, withShadow && spin === 0 && rot === 0);
    // Each sprite has its own box (plain tiles are tighter than specials).
    box = sprite.width / this.dpr;
    const angle = rot + spin;
    if (angle === 0) {
      const w = box * sx;
      const h = box * sy;
      ctx.drawImage(sprite, px - w / 2, py - h / 2, w, h);
    } else {
      this.place(ctx, px, py, angle);
      ctx.drawImage(sprite, (-box * sx) / 2, (-box * sy) / 2, box * sx, box * sy);
      this.unplace(ctx);
    }
  }

  /** Camera · translate(x, y) · rotate(a) in one setTransform (cheaper than save/translate/rotate/restore). */
  private place(ctx: Ctx, x: number, y: number, a: number): void {
    const m = this.m;
    const ma = m[0];
    const mb = m[1];
    const mc = m[2];
    const md = m[3];
    const me = m[4];
    const mf = m[5];
    const c = Math.cos(a);
    const n = Math.sin(a);
    ctx.setTransform(ma * c + mc * n, mb * c + md * n, -ma * n + mc * c, -mb * n + md * c, ma * x + mc * y + me, mb * x + md * y + mf);
  }

  private unplace(ctx: Ctx): void {
    const m = this.m;
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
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
        const id = t > 0.5 ? P.style2[i] : P.style[i];
        const style = P.styles[id];
        const x = P.x[i] * s;
        const y = P.y[i] * s;
        if (style.shape === 'ring') {
          // A stroked circle only touches the ring's pixels (a scaled sprite fills the whole square).
          ctx.setTransform(ma, mb, mc, md, me, mf);
          ctx.globalAlpha = P.alpha[i] * (1 - t);
          ctx.strokeStyle = style.color;
          ctx.lineWidth = Math.max(1, s * 0.12 * (1 - t));
          ctx.beginPath();
          ctx.arc(x, y, size * 0.42, 0, Math.PI * 2);
          ctx.stroke();
          continue;
        }
        const img = (this.styleImgs[id] ??= this.sprites.particle(style.shape, style.color));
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
