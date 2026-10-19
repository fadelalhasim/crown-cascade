import { Board, CHEST_COINS, type Act, type ClearEvents, type LevelDef, type Pos, type Special } from './board';
import { Rng } from './rng';
import type { Renderer } from './render';
import type { Sfx } from './audio';
import type { BoosterKind } from './economy';

export interface GameUI {
  hud(g: Game): void;
  banner(text: string): void;
  boosterUsed(kind: BoosterKind): void;
  win(g: Game, stars: number): void;
  /** A treasure chest opened: [coins] found inside. */
  chest(coins: number): void;
  lose(g: Game): void;
}

/** In-level boosters that wait for the player to tap a cell. */
export type TargetBooster = 'hammer' | 'arrow' | 'cannon';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const adjacent = (a: Pos, b: Pos) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
const samePos = (a: Pos | null, b: Pos) => !!a && a[0] === b[0] && a[1] === b[1];
const PRAISE = ['رائع!', 'مذهل!', 'خرافي!', 'أسطوري!'];
/** Combos big enough to buzz the phone. */
const BIG_ACTS = new Set<Act['kind']>(['bigBomb', 'bigCross', 'clearAll', 'lightConvert', 'tripleProp']);
const HINT_AFTER = 5;

/** Points for each move left over when the goals are done. */
export const BONUS_PER_MOVE = 100;

/**
 * Stars for a win, by moves left over when the goals were done: 3 with at
 * least a quarter of the moves, 2 with at least a tenth, otherwise 1.
 */
export function starsFor(movesLeft: number, totalMoves: number): number {
  if (movesLeft >= totalMoves * 0.25) return 3;
  if (movesLeft >= totalMoves * 0.1) return 2;
  return 1;
}

/** One level being played: input, move counting, the resolve loop and win/lose. */
export class Game {
  readonly board: Board;
  moves: number;
  busy = false;
  ended = false;
  /** Set when the player leaves, so late async steps don't touch the UI. */
  disposed = false;
  mode: TargetBooster | null = null;
  score = 0;
  /** Moves left at the moment the goals were done (decides the stars). */
  movesAtWin = 0;
  private selected: Pos | null = null;
  private idle = 0;

  constructor(
    readonly def: LevelDef,
    private readonly view: Renderer,
    private readonly sfx: Sfx,
    private readonly ui: GameUI,
    preBoosters: Special[] = [],
  ) {
    this.board = new Board(def, new Rng((Date.now() ^ (def.id * 7919)) >>> 0));
    this.board.placeBoosters(preBoosters);
    this.moves = def.moves;
    view.setBoard(this.board);
  }

  update(dt: number): void {
    if (this.busy || this.ended) {
      this.idle = 0;
      return;
    }
    this.idle += dt;
    if (this.idle > HINT_AFTER && !this.view.hint) this.view.hint = this.board.findHint();
  }

  onTap(p: Pos): void {
    if (this.busy || this.ended) return;
    this.poke();
    if (this.mode) {
      void this.useTargetBooster(p);
      return;
    }
    const act = this.board.tapAct(p);
    if (act) {
      this.select(null);
      void this.play(async () => {
        this.spendMove();
        await this.resolve([act], []);
      });
      return;
    }
    if (this.selected && adjacent(this.selected, p)) {
      const from = this.selected;
      this.select(null);
      void this.trySwap(from, p);
      return;
    }
    this.select(this.board.tileAt(p) && !samePos(this.selected, p) ? p : null);
  }

  onSwipe(from: Pos, to: Pos): void {
    if (this.busy || this.ended || this.mode) return;
    this.poke();
    this.select(null);
    void this.trySwap(from, to);
  }

  toggleMode(kind: TargetBooster): void {
    this.mode = this.mode === kind ? null : kind;
    this.select(null);
    this.poke();
  }

  addMoves(n: number): void {
    this.moves += n;
    this.ended = false;
    this.ui.hud(this);
  }

  async shuffleBooster(): Promise<void> {
    if (this.busy || this.ended) return;
    this.poke();
    await this.play(async () => {
      this.board.shuffle();
      this.sfx.swap();
      await this.view.waitSettled();
      await this.resolve([], []);
    });
  }

  private async useTargetBooster(p: Pos): Promise<void> {
    const kind = this.mode!;
    this.mode = null;
    this.ui.boosterUsed(kind);
    const act: Act = { kind: kind === 'hammer' ? 'hit' : kind === 'arrow' ? 'rocketH' : 'rocketV', r: p[0], c: p[1] };
    await this.play(() => this.resolve([act], []));
  }

  private select(p: Pos | null): void {
    this.selected = p;
    this.view.selected = p;
  }

  private poke(): void {
    this.idle = 0;
    this.view.hint = null;
  }

  private spendMove(): void {
    this.moves--;
    this.ui.hud(this);
  }

  private async trySwap(a: Pos, b: Pos): Promise<void> {
    if (!this.board.canSwap(a, b)) return;
    await this.play(async () => {
      this.board.swap(a, b);
      this.sfx.swap();
      await this.view.waitSettled();
      const acts = this.board.evaluateSwap(a, b);
      if (!acts) {
        this.board.swap(a, b);
        this.sfx.invalid();
        await this.view.waitSettled();
        return false;
      }
      this.spendMove();
      await this.resolve(acts, [b, a]);
      return true;
    });
  }

  /** Runs a turn; unless it returns false, checks for win, lose and dead boards afterwards. */
  private async play(turn: () => Promise<boolean | void>): Promise<void> {
    this.busy = true;
    try {
      if ((await turn()) !== false) await this.afterTurn();
    } finally {
      this.busy = false;
      if (!this.disposed) this.ui.hud(this);
    }
  }

  private async resolve(acts: Act[], swapCells: Pos[]): Promise<void> {
    await this.collect(); // a swap can move an egg straight onto an exit
    for (let cascade = 0; cascade < 60; cascade++) {
      const ev = this.board.clearPass(acts, swapCells, cascade);
      if (!ev) return;
      this.score += ev.score;
      this.view.playClear(ev);
      if (ev.chests.length && !this.disposed) this.ui.chest(ev.chests.length * CHEST_COINS);
      this.sounds(ev, cascade);
      if (!this.disposed) this.ui.hud(this);
      if (cascade >= 3 || ev.acts.some((a) => BIG_ACTS.has(a.kind))) this.sfx.buzz(cascade >= 3 ? 25 : 45);
      if (cascade >= 2 && ev.groups && cascade % 2 === 0) this.ui.banner(PRAISE[Math.min(PRAISE.length - 1, cascade / 2 - 1)]);
      await this.view.waitSettled();
      this.view.addSpawns(this.board.collapse());
      await this.view.waitSettled();
      await this.collect();
      acts = [];
      swapCells = [];
    }
  }

  /** Collects golden eggs standing on exits, refilling after each round. */
  private async collect(): Promise<void> {
    for (let round = 0; round < 20; round++) {
      const got = this.board.collect();
      if (!got.length) return;
      this.view.playCollect(got);
      this.sfx.collect();
      if (!this.disposed) this.ui.hud(this);
      await this.view.waitSettled();
      this.view.addSpawns(this.board.collapse());
      await this.view.waitSettled();
    }
  }

  private sounds(ev: ClearEvents, cascade: number): void {
    if (ev.groups) this.sfx.match(cascade);
    if (ev.created.length) this.sfx.create();
    for (const a of ev.acts.slice(0, 8)) {
      const d = a.delay ?? 0;
      switch (a.kind) {
        case 'rocketH':
        case 'rocketV':
        case 'cross':
        case 'bigCross':
          this.sfx.rocket(d);
          break;
        case 'bomb':
        case 'bigBomb':
        case 'clearAll':
          this.sfx.bomb(d);
          break;
        case 'propeller':
        case 'tripleProp':
          this.sfx.propeller(d);
          break;
        case 'light':
        case 'lightConvert':
          this.sfx.light(d);
          break;
        case 'hit':
          this.sfx.crack(d);
          break;
      }
    }
    if (ev.boxes.length) this.sfx.crack(Math.min(...ev.boxes.map((b) => b.delay)));
    if (ev.ice.length) this.sfx.ice(Math.min(...ev.ice.map((i) => i.delay)));
  }

  private async afterTurn(): Promise<void> {
    if (this.disposed) return;
    if (this.board.goalsDone()) {
      await this.victory();
      return;
    }
    if (!this.board.findMove()) {
      this.ui.banner('لا حركات… خلط!');
      await sleep(600);
      this.board.shuffle();
      await this.view.waitSettled();
      await this.resolve([], []);
    }
    if (this.moves <= 0) {
      this.ended = true;
      if (this.disposed) return;
      this.sfx.lose();
      this.ui.lose(this);
    }
  }

  /** Leftover moves turn into rockets, then every booster left on the board fires. */
  private async victory(): Promise<void> {
    this.ended = true;
    const left = this.moves;
    this.movesAtWin = left;
    this.score += left * BONUS_PER_MOVE;
    if (left > 0) {
      this.ui.banner('مكافأة الحركات!');
      await sleep(800);
      const acts = this.board.rushActs(Math.min(left, 15));
      this.moves = 0;
      this.ui.hud(this);
      await this.resolve(acts, []);
    }
    for (let round = 0; round < 5; round++) {
      const rest = this.board.specialActs();
      if (!rest.length) break;
      await this.resolve(rest, []);
    }
    if (this.disposed) return;
    this.sfx.win();
    this.ui.win(this, starsFor(left, this.def.moves));
  }
}
