import { Board, CHEST_COINS, type Act, type LevelDef, type Pos, type PreBooster } from './board';
import { Rng } from './rng';
import type { PlayHooks, Renderer } from './render';
import type { Sfx } from './audio';
import type { BoosterKind } from './economy';
import { FEEL } from './feel/feelConfig';
import { chooseHint } from './hint';
import { settings } from './feel/settings';
import { resolveBonus, resolveBooster, resolveCascade, resolveShuffle, resolveSwap, type MoveEvent } from './turn';
import { t } from './i18n';

export interface GameUI {
  hud(g: Game): void;
  boosterUsed(kind: BoosterKind): void;
  win(g: Game, stars: number): void;
  /** A treasure chest opened: [coins] found inside. */
  chest(coins: number): void;
  /** The win bonus starts (true) or ends (false): show or hide "tap to skip". */
  bonus?(on: boolean): void;
  /** Goal items counted by a pass or collect: [before] are the counts shown until now. */
  goalFx?(g: Game, e: Extract<MoveEvent, { type: 'pass' | 'collect' }>, before: number[]): void;
  lose(g: Game): void;
  /**
   * The goals are done: the win (stars by moves left) is decided now, before
   * the bonus plays, so leaving or closing the app during the bonus never
   * loses it. Called once; win() later only shows the result.
   */
  commitWin?(g: Game, stars: number): void;
  /** A move's playback is starting (tutorials hide their overlay). */
  moveStart?(g: Game): void;
  /** A chain of 3+ plays: the queen reacts (presentation only). */
  cheer?(g: Game): void;
  /** A move (and its win/lose checks) finished playing. */
  turnEnd?(g: Game): void;
  /** Input refused by a tutorial lock. */
  blocked?(g: Game): void;
}

/** In-level boosters that wait for the player to tap a cell. */
export type TargetBooster = 'hammer' | 'arrow' | 'cannon';

const adjacent = (a: Pos, b: Pos) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
const samePos = (a: Pos | null, b: Pos) => !!a && a[0] === b[0] && a[1] === b[1];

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
/** A queued move is dropped if the board takes longer than this to settle (seconds). */
const QUEUE_KEEP = 2.5;

/** Praise by cascade index (0 is the player's own match). */
const PRAISE: Record<number, string> = { 2: 'حلو!', 3: 'رائع!', 5: 'مذهل!' };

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
  /** Debug sandbox: no win, lose or dead-board checks. */
  sandbox = false;
  /**
   * Tutorial input lock: only this swap (either direction) is allowed, or
   * only a tap on [a] when a equals b. [lockAll] refuses every board input.
   */
  lock: { a: Pos; b: Pos } | null = null;
  lockAll = false;
  private selected: Pos | null = null;
  private idle = 0;
  /**
   * One move made while the board was still settling. It is remembered with the tiles the
   * player saw under the finger, and played the moment the board is free, but only if those
   * same tiles are still there (so a move never lands on pieces that changed meanwhile).
   */
  private queued: { from: Pos; to: Pos; ids: [number | null, number | null]; at: number } | null = null;

  constructor(
    readonly def: LevelDef,
    private readonly view: Renderer,
    private readonly sfx: Sfx,
    private readonly ui: GameUI,
    preBoosters: readonly PreBooster[] = [],
    rng = new Rng((Date.now() ^ (def.id * 7919)) >>> 0),
  ) {
    this.board = new Board(def, rng);
    this.board.placePreBoosters(preBoosters);
    this.moves = def.moves;
    this.shownGoals = this.board.goals.map((g) => g.remaining);
    view.setBoard(this.board);
  }

  /** Seconds this level has run (for how long a queued move stays wanted). */
  private clock = 0;

  /** Plays the move queued during the last turn, if it still means what the player saw. */
  private flushQueued(): void {
    const q = this.queued;
    this.queued = null;
    if (!q || this.busy || this.ended || this.disposed || this.mode || this.locked) return;
    if (this.clock - q.at > QUEUE_KEEP) return;
    const now = (p: Pos) => this.board.tileAt(p)?.id ?? null;
    const same = q.ids[0] === null && q.ids[1] === null ? true : now(q.from) === q.ids[0] && now(q.to) === q.ids[1];
    if (!same || !this.board.canSwap(q.from, q.to)) return;
    this.select(null);
    this.trySwap(q.from, q.to);
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.busy || this.ended) {
      this.idle = 0;
      return;
    }
    this.idle += dt;
    if (this.view.hint) return;
    // A tutorial's move nudges almost at once; a free board waits for idle seconds.
    if (this.lock && !this.lockAll) {
      if (this.idle > FEEL.hint.lessonAfter) this.view.hint = [this.lock.a, this.lock.b];
    } else if (this.idle > FEEL.hint.after && !this.locked) this.view.hint = chooseHint(this.board);
  }

  /** A tutorial is holding the input. */
  get locked(): boolean {
    return this.lockAll || this.lock !== null;
  }

  private lockCell(p: Pos): boolean {
    const L = this.lock;
    return !this.lockAll && (!L || samePos(L.a, p) || samePos(L.b, p));
  }

  private refuse(): void {
    this.ui.blocked?.(this);
  }

  onTap(p: Pos): void {
    if (this.inBonus) {
      this.view.skip();
      return;
    }
    if (this.busy || this.ended) return;
    this.poke();
    if (!this.lockCell(p)) return this.refuse();
    if (this.mode) {
      void this.useTargetBooster(p);
      return;
    }
    // Under a swap lock, tapping a special only selects it (the lesson is the swap).
    const swapLock = !!this.lock && !samePos(this.lock.a, this.lock.b);
    const act = swapLock ? null : this.board.tapAct(p);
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
    // Any touch cancels the hint at once (and restarts its timer).
    this.poke();
    if (this.busy || this.ended || this.inBonus || !this.lockCell(p)) return;
    // Aiming a booster: the cells it would hit light up under the finger.
    if (this.mode) this.view.aim = p;
    if (this.view.press(p)) this.sfx.touch();
  }

  /** Finger moving (in cells, relative to where it went down). */
  onDrag(dx: number, dy: number): void {
    this.poke();
    if (this.busy || this.ended) return;
    this.view.drag(dx, dy);
  }

  onRelease(): void {
    this.view.release();
  }

  onSwipe(from: Pos, to: Pos): void {
    if (this.busy && !this.ended && !this.mode && !this.inBonus && !this.locked && this.board.inside(to[0], to[1])) {
      // The board is still moving: keep this move for the moment it settles.
      const shown = (p: Pos) => this.view.shownId?.(p) ?? null;
      this.queued = { from, to, ids: [shown(from), shown(to)], at: this.clock };
      this.sfx.touch();
      return;
    }
    if (this.busy || this.ended || this.mode) return;
    this.poke();
    if (this.locked && !this.lockedSwap(from, to)) return this.refuse();
    this.select(null);
    this.trySwap(from, to);
  }

  toggleMode(kind: TargetBooster): void {
    this.setMode(this.mode === kind ? null : kind);
    this.select(null);
    this.poke();
  }

  /** Enters or leaves booster targeting (the board dims while aiming). */
  setMode(kind: TargetBooster | null): void {
    this.mode = kind;
    this.view.targeting = kind;
    this.view.aim = null;
  }

  /** Times the player bought extra moves in this level (the offer gets dearer). */
  continues = 0;

  /** Out of moves, offer accepted: the same board, score and goals carry on with [n] more moves. */
  addMoves(n: number): void {
    this.moves += n;
    this.continues++;
    this.ended = false;
    this.ui.hud(this);
  }

  /** Debug sandbox: fires any act directly (no move spent). */
  debugAct(act: Act): void {
    if (this.busy) return;
    void this.run(resolveCascade(this.board, [act], []).events, false);
  }

  async shuffleBooster(): Promise<void> {
    if (this.busy || this.ended) return;
    this.poke();
    await this.run(resolveBooster(this.board, 'shuffle').events, true);
  }

  private async useTargetBooster(p: Pos): Promise<void> {
    const kind = this.mode!;
    this.view.aim = p;
    this.setMode(null);
    this.ui.boosterUsed(kind);
    await this.run(resolveBooster(this.board, kind, p).events, true);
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

  /** Is this swap the one a tutorial asks for? */
  private lockedSwap(a: Pos, b: Pos): boolean {
    const L = this.lock;
    if (this.lockAll || !L || samePos(L.a, L.b)) return false;
    return (samePos(L.a, a) && samePos(L.b, b)) || (samePos(L.a, b) && samePos(L.b, a));
  }

  private trySwap(a: Pos, b: Pos): void {
    if (this.locked && !this.lockedSwap(a, b)) return this.refuse();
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
        const before = this.shownGoals;
        this.shownScore += e.gain;
        this.shownGoals = e.goals;
        this.ui.goalFx?.(this, e, before);
        this.ui.hud(this);
        if (e.ev.chests.length) this.ui.chest(e.ev.chests.length * CHEST_COINS);
        if (e.cascade >= 3) {
          settings.vibrate(25);
          this.ui.cheer?.(this);
        }
        // A chain gets a word: once at the third, fourth and sixth link, so it never spams.
        const word = PRAISE[e.cascade];
        if (word) this.view.bigText(t(word), '#ffffff', '#6a3fc0', 0.85, 0.45);
      },
      collect: (e) => {
        if (this.disposed) return;
        const before = this.shownGoals;
        this.shownGoals = e.goals;
        this.ui.goalFx?.(this, e, before);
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
    if (turn) this.ui.moveStart?.(this);
    try {
      await this.view.play(events, this.hooks());
      if (turn) await this.afterTurn();
    } finally {
      this.busy = false;
      this.shownScore = this.score;
      if (!this.disposed) this.ui.hud(this);
    }
    if (turn && !this.disposed) this.ui.turnEnd?.(this);
    this.flushQueued();
  }

  private gainOf(events: MoveEvent[]): number {
    let g = 0;
    for (const e of events) if (e.type === 'pass') g += e.gain;
    return g;
  }

  private async afterTurn(): Promise<void> {
    if (this.disposed || this.sandbox) return;
    if (this.board.goalsDone()) {
      await this.victory();
      return;
    }
    if (!this.board.findMove()) {
      this.view.shuffleCue();
      await this.view.wait(0.6);
      const events = resolveShuffle(this.board).events;
      this.score += this.gainOf(events);
      await this.view.play(events, this.hooks());
    }
    if (this.moves <= 0) {
      this.ended = true;
      if (this.disposed) return;
      // The UI runs the "almost!" beat and the offer; the lose sound waits for a decline.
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
    if (!this.disposed && !this.sandbox) this.ui.commitWin?.(this, starsFor(left, this.def.moves));
    // "Level complete!" with a burst, then the bonus.
    this.view.bigText(t('اكتمل المستوى!'), '#ffe27a', '#b5650d', 1.3, FEEL.bonus.bannerTime);
    this.view.celebrate();
    this.sfx.goalDone();
    await this.view.wait(FEEL.bonus.bannerTime);
    if (bonus.events.length) {
      this.inBonus = true;
      this.ui.bonus?.(true);
      this.shownScore += left * BONUS_PER_MOVE;
      const hooks = this.hooks();
      // Each leftover move visibly becomes a special: the counter ticks down.
      hooks.convert = (i) => {
        this.moves = Math.max(0, left - i - 1);
        this.ui.hud(this);
      };
      await this.view.play(bonus.events, hooks);
      this.inBonus = false;
      this.ui.bonus?.(false);
    }
    this.moves = 0;
    this.shownScore = this.score;
    if (this.disposed) return;
    this.sfx.win();
    this.ui.win(this, starsFor(left, this.def.moves));
  }
}
