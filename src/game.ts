import { Board, CHEST_COINS, type Act, type LevelDef, type Pos, type Special } from './board';
import { Rng } from './rng';
import type { PlayHooks, Renderer } from './render';
import type { Sfx } from './audio';
import type { BoosterKind } from './economy';
import { FEEL } from './feel/feelConfig';
import { settings } from './feel/settings';
import { resolveBonus, resolveCascade, resolveShuffle, resolveSwap, type MoveEvent } from './turn';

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

const adjacent = (a: Pos, b: Pos) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
const samePos = (a: Pos | null, b: Pos) => !!a && a[0] === b[0] && a[1] === b[1];
const PRAISE = ['رائع!', 'مذهل!', 'خرافي!', 'أسطوري!'];
/** Combos big enough to buzz the phone. */
const BIG_ACTS = new Set<Act['kind']>(['bigBomb', 'bigCross', 'clearAll', 'lightConvert', 'tripleProp']);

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

/**
 * One level being played. Each move is resolved completely by the logic
 * (src/turn.ts) into events; the renderer then plays them back. Input is
 * locked only while that playback runs.
 */
export class Game {
  readonly board: Board;
  moves: number;
  busy = false;
  ended = false;
  /** Set when the player leaves, so late async steps don't touch the UI. */
  disposed = false;
  mode: TargetBooster | null = null;
  /** The real score (already final when a move's playback starts). */
  score = 0;
  /** What the HUD shows: catches up with [score] as the passes play. */
  shownScore = 0;
  /** Goal counts as the HUD shows them (they change as passes play). */
  shownGoals: number[];
  /** Moves left at the moment the goals were done (decides the stars). */
  movesAtWin = 0;
  /** True during the win bonus, which a tap can skip. */
  inBonus = false;
  private selected: Pos | null = null;
  private idle = 0;

  constructor(
    readonly def: LevelDef,
    private readonly view: Renderer,
    private readonly sfx: Sfx,
    private readonly ui: GameUI,
    preBoosters: Special[] = [],
    rng = new Rng((Date.now() ^ (def.id * 7919)) >>> 0),
  ) {
    this.board = new Board(def, rng);
    this.board.placeBoosters(preBoosters);
    this.moves = def.moves;
    this.shownGoals = this.board.goals.map((g) => g.remaining);
    view.setBoard(this.board);
  }

  update(dt: number): void {
    if (this.busy || this.ended) {
      this.idle = 0;
      return;
    }
    this.idle += dt;
    if (this.idle > FEEL.hint.after && !this.view.hint) this.view.hint = this.board.findHint();
  }

  onTap(p: Pos): void {
    if (this.inBonus) {
      this.view.skip();
      return;
    }
    if (this.busy || this.ended) return;
    this.poke();
    if (this.mode) {
      void this.useTargetBooster(p);
      return;
    }
    const act = this.board.tapAct(p);
    if (act) {
      this.select(null);
      this.spendMove();
      void this.run(resolveCascade(this.board, [act], []).events, true);
      return;
    }
    if (this.selected && adjacent(this.selected, p)) {
      const from = this.selected;
      this.select(null);
      this.trySwap(from, p);
      return;
    }
    this.select(this.board.tileAt(p) && !samePos(this.selected, p) ? p : null);
  }

  /** Finger down: the tile reacts right away (presentation only). */
  onPress(p: Pos): void {
    if (this.busy || this.ended || this.inBonus) return;
    if (this.view.press(p)) this.sfx.touch();
  }

  /** Finger moving (in cells, relative to where it went down). */
  onDrag(dx: number, dy: number): void {
    if (this.busy || this.ended) return;
    this.view.drag(dx, dy);
  }

  onRelease(): void {
    this.view.release();
  }

  onSwipe(from: Pos, to: Pos): void {
    if (this.busy || this.ended || this.mode) return;
    this.poke();
    this.select(null);
    this.trySwap(from, to);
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
    await this.run(resolveShuffle(this.board).events, true);
  }

  private async useTargetBooster(p: Pos): Promise<void> {
    const kind = this.mode!;
    this.mode = null;
    this.ui.boosterUsed(kind);
    const act: Act = { kind: kind === 'hammer' ? 'hit' : kind === 'arrow' ? 'rocketH' : 'rocketV', r: p[0], c: p[1] };
    await this.run(resolveCascade(this.board, [act], []).events, true);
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

  private trySwap(a: Pos, b: Pos): void {
    const res = resolveSwap(this.board, a, b);
    if (!res) return;
    if (res.valid) this.spendMove();
    void this.run(res.events, res.valid);
  }

  /** HUD and feedback hooks that fire as each event plays. */
  private hooks(): PlayHooks {
    return {
      pass: (e) => {
        if (this.disposed) return;
        this.shownScore += e.gain;
        this.shownGoals = e.goals;
        this.ui.hud(this);
        if (e.ev.chests.length) this.ui.chest(e.ev.chests.length * CHEST_COINS);
        const big = e.ev.acts.some((a) => BIG_ACTS.has(a.kind));
        if (e.cascade >= 3 || big) settings.vibrate(e.cascade >= 3 ? 25 : 45);
        if (e.cascade >= 2 && e.ev.groups && e.cascade % 2 === 0) this.ui.banner(PRAISE[Math.min(PRAISE.length - 1, e.cascade / 2 - 1)]);
      },
      collect: (e) => {
        if (this.disposed) return;
        this.shownGoals = e.goals;
        this.ui.hud(this);
      },
      skipped: (rest) => {
        if (this.disposed) return;
        for (const e of rest) {
          if (e.type === 'pass') {
            this.shownScore += e.gain;
            this.shownGoals = e.goals;
          } else if (e.type === 'collect') this.shownGoals = e.goals;
        }
        this.shownScore = this.score;
        this.ui.hud(this);
      },
    };
  }

  /** Plays a resolved turn; unless [turn] is false, checks win/lose/dead board afterwards. */
  private async run(events: MoveEvent[], turn: boolean): Promise<void> {
    this.score += this.gainOf(events);
    this.busy = true;
    try {
      await this.view.play(events, this.hooks());
      if (turn) await this.afterTurn();
    } finally {
      this.busy = false;
      this.shownScore = this.score;
      if (!this.disposed) this.ui.hud(this);
    }
  }

  private gainOf(events: MoveEvent[]): number {
    let g = 0;
    for (const e of events) if (e.type === 'pass') g += e.gain;
    return g;
  }

  private async afterTurn(): Promise<void> {
    if (this.disposed) return;
    if (this.board.goalsDone()) {
      await this.victory();
      return;
    }
    if (!this.board.findMove()) {
      this.ui.banner('لا حركات… خلط!');
      await this.view.wait(0.6);
      const events = resolveShuffle(this.board).events;
      this.score += this.gainOf(events);
      await this.view.play(events, this.hooks());
    }
    if (this.moves <= 0) {
      this.ended = true;
      if (this.disposed) return;
      this.sfx.lose();
      this.ui.lose(this);
    }
  }

  /** Leftover moves turn into rockets, then every booster left on the board fires (a tap skips it). */
  private async victory(): Promise<void> {
    this.ended = true;
    const left = this.moves;
    this.movesAtWin = left;
    const bonus = resolveBonus(this.board, left);
    // The final score is known now; playback (or skipping it) only shows it.
    this.score += left * BONUS_PER_MOVE + bonus.gain;
    if (bonus.events.length) {
      if (left > 0) {
        this.ui.banner('مكافأة الحركات!');
        await this.view.wait(0.8);
        this.moves = 0;
        this.ui.hud(this);
      }
      this.inBonus = true;
      this.shownScore += left * BONUS_PER_MOVE;
      await this.view.play(bonus.events, this.hooks());
      this.inBonus = false;
    }
    this.shownScore = this.score;
    if (this.disposed) return;
    this.sfx.win();
    this.ui.win(this, starsFor(left, this.def.moves));
  }
}
