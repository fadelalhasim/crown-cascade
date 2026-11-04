import type { Pos } from './board';
import type { Game } from './game';
import type { Renderer } from './render';
import type { Sfx } from './audio';
import { FEEL } from './feel/feelConfig';
import { settings } from './feel/settings';
import type { Script, TutorStep } from './tutorial';
import { t } from './i18n';

const SVG = 'http://www.w3.org/2000/svg';

/**
 * The visible side of a tutorial: a one-line caption in a panel above the
 * board (never on the tiles) and, on "look" steps, a spotlight mask that
 * darkens everything but the cells (or HUD element) that matter. A move to
 * make has no overlay: the game nudges its tiles like the idle hint. The game
 * enforces the input lock; this class sets it.
 */
export class TutorUI {
  private game: Game | null = null;
  private queue: Script[] = [];
  private script: Script | null = null;
  private stepIndex = 0;
  private step: TutorStep | null = null;
  private readonly root: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly holes: SVGGElement;
  private readonly caption: HTMLElement;
  private readonly text: HTMLElement;
  private showTimer = 0;
  private sayTimer = 0;
  /** The caption button's action outside tutorials (e.g. cancel aiming). */
  private saying: (() => void) | null = null;
  /** Where the board was when the spotlight was placed (re-placed if it moves). */
  private boardKey = '';
  private checkIn = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly sfx: Sfx,
    /** A script was completed or skipped: remember it as seen. */
    private readonly onSeen: (id: string) => void,
  ) {
    this.root = document.getElementById('tutor')!;
    this.caption = document.getElementById('tutor-caption')!;
    this.text = this.caption.querySelector('span')!;
    this.svg = document.createElementNS(SVG, 'svg') as SVGSVGElement;
    this.svg.innerHTML =
      '<defs><mask id="tutor-mask"><rect width="100%" height="100%" fill="#fff"/><g fill="#000"></g></mask></defs>' +
      '<rect width="100%" height="100%" mask="url(#tutor-mask)" class="tutor-dim"/>' +
      '<g class="tutor-rings"></g>';
    this.holes = this.svg.querySelector('mask g') as SVGGElement;
    this.root.append(this.svg);
    // A tap anywhere moves a "look" step on (the root only catches taps then).
    this.root.addEventListener('pointerdown', (e) => {
      if (this.step?.kind !== 'look') return;
      e.preventDefault();
      this.sfx.click();
      this.next();
    });
    this.caption.querySelector('button')!.onclick = () => {
      if (this.script) return this.skip();
      const act = this.saying;
      this.unsay();
      act?.();
    };
    window.addEventListener('resize', () => this.layout());
  }

  get active(): boolean {
    return this.script !== null;
  }

  /** Runs these scripts one after another on [game]. */
  run(game: Game, scripts: Script[]): void {
    this.stop();
    if (!scripts.length) return;
    this.game = game;
    this.queue = [...scripts];
    game.lockAll = true;
    this.nextScript();
  }

  /** Ends any tutorial at once and gives the input back (leaving the level, win, lose). */
  stop(): void {
    window.clearTimeout(this.showTimer);
    if (this.game) {
      this.game.lock = null;
      this.game.lockAll = false;
    }
    this.game = null;
    this.queue = [];
    this.script = null;
    this.step = null;
    this.renderer.hint = null;
    this.hide();
  }

  /**
   * Shows a caption above the board outside any tutorial: what to tap while
   * aiming a booster, or a short note. [action] labels the button (null hides
   * it); [seconds] > 0 hides it again after that long.
   */
  say(text: string, action: string | null, seconds = 0, onAction?: () => void): void {
    if (this.step || this.script) return;
    window.clearTimeout(this.sayTimer);
    this.saying = onAction ?? null;
    this.text.textContent = t(text);
    const btn = this.caption.querySelector('button')!;
    btn.hidden = action === null;
    btn.textContent = action ? t(action) : '';
    this.caption.classList.remove('hidden');
    if (seconds > 0) this.sayTimer = window.setTimeout(() => this.unsay(), seconds * 1000);
  }

  unsay(): void {
    if (this.step || this.script) return;
    window.clearTimeout(this.sayTimer);
    this.saying = null;
    this.caption.classList.add('hidden');
  }

  /** Skip: every queued tutorial counts as seen. */
  skip(): void {
    this.sfx.click();
    if (this.script) this.onSeen(this.script.id);
    for (const s of this.queue) this.onSeen(s.id);
    this.stop();
  }

  /** The player made the move: hide the overlay while it plays. */
  moveStart(): void {
    if (!this.step || this.step.kind === 'look') return;
    this.step = null;
    this.hide();
    if (this.game) this.game.lockAll = true;
  }

  /** A move finished: the next step (its target comes from the new board). */
  turnEnd(g: Game): void {
    if (g !== this.game || !this.script || this.step) return;
    if (g.ended) return this.stop();
    this.next();
  }

  /** Input outside the lock: the touch restarts the nudge, so the way is clear again. */
  blocked(): void {
    if (this.step) this.sfx.invalid();
  }

  private nextScript(): void {
    const s = this.queue.shift();
    if (!s) return this.stop();
    this.script = s;
    this.stepIndex = 0;
    this.showStep();
  }

  private next(): void {
    this.stepIndex++;
    this.showStep();
  }

  private showStep(): void {
    const g = this.game;
    const s = this.script;
    if (!g || !s) return;
    if (this.stepIndex >= s.steps.length) {
      this.onSeen(s.id);
      this.sfx.lessonDone();
      settings.vibrate(FEEL.haptics.lesson);
      this.script = null;
      this.step = null;
      return this.nextScript();
    }
    const step = s.steps[this.stepIndex](g.board);
    if (!step) return this.next();
    this.step = step;
    g.lock = step.kind === 'swap' ? { a: step.a, b: step.b } : step.kind === 'tap' ? { a: step.p, b: step.p } : null;
    g.lockAll = step.kind === 'look';
    this.text.textContent = t(step.caption);
    const btn = this.caption.querySelector('button')!;
    btn.hidden = false;
    btn.textContent = t('تخطي');
    window.clearTimeout(this.sayTimer);
    this.caption.classList.remove('hidden');
    this.root.classList.remove('on');
    window.clearTimeout(this.showTimer);
    // Only a "look" step dims the board; a move to make is shown by the nudge alone.
    if (step.kind !== 'look') return this.root.classList.add('hidden');
    this.root.classList.add('catch');
    this.layout();
    // Fade the spotlight in (a beat later than the caption, so the eye follows).
    this.root.classList.remove('hidden');
    this.showTimer = window.setTimeout(() => this.root.classList.add('on'), settings.reducedMotion ? 0 : FEEL.tutor.fadeDelay * 1000);
  }

  private hide(): void {
    this.root.classList.add('hidden');
    this.root.classList.remove('on', 'catch');
    this.caption.classList.add('hidden');
  }

  /**
   * Called every frame: a few times a second, re-place the spotlight if the
   * board moved (screen entrance, rotation, the HUD changing size).
   */
  update(dt: number): void {
    if (!this.step) return;
    this.checkIn -= dt;
    if (this.checkIn > 0) return;
    this.checkIn = 0.2;
    if (this.key() !== this.boardKey) this.layout();
  }

  private key(): string {
    const r = (document.getElementById('board') as HTMLElement).getBoundingClientRect();
    return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${this.renderer.cell}`;
  }

  /** Places the spotlight holes for the current "look" step. */
  layout(): void {
    const step = this.step;
    if (step?.kind !== 'look') return;
    this.boardKey = this.key();
    const rects: DOMRect[] = [];
    const cellRect = ([r, c]: Pos): DOMRect => {
      const [x, y] = this.renderer.cellToScreen(r, c);
      const s = this.renderer.cell;
      return new DOMRect(x - s / 2, y - s / 2, s, s);
    };
    for (const p of step.cells ?? []) rects.push(cellRect(p));
    const els = step.target ? [...document.querySelectorAll(step.target)] : [];
    for (const el of els) rects.push(pad(el.getBoundingClientRect(), 6));
    this.holes.innerHTML = rects
      .map((r) => `<rect x="${r.left - 3}" y="${r.top - 3}" width="${r.width + 6}" height="${r.height + 6}" rx="${Math.min(18, r.width / 4)}"/>`)
      .join('');
    (this.svg.querySelector('.tutor-rings') as SVGGElement).innerHTML = rects
      .map((r) => `<rect x="${r.left - 3}" y="${r.top - 3}" width="${r.width + 6}" height="${r.height + 6}" rx="${Math.min(18, r.width / 4)}"/>`)
      .join('');
  }
}

const pad = (r: DOMRect, p: number): DOMRect => new DOMRect(r.left - p, r.top - p, r.width + 2 * p, r.height + 2 * p);
