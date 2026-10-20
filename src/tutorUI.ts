import type { Pos } from './board';
import type { Game } from './game';
import type { Renderer } from './render';
import type { Sfx } from './audio';
import { FEEL } from './feel/feelConfig';
import { settings } from './feel/settings';
import type { Script, TutorStep } from './tutorial';

const SVG = 'http://www.w3.org/2000/svg';

/**
 * The visible side of a tutorial: a spotlight mask that darkens everything
 * but the cells (or HUD element) that matter, an animated hand showing the
 * swipe or tap, and a one-line caption in a panel above the board (never on
 * the tiles). The game enforces the input lock; this class sets it.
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
  private readonly hand: HTMLElement;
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
    this.hand = document.createElement('div');
    this.hand.className = 'tutor-hand';
    this.hand.innerHTML = HAND_SVG;
    this.root.append(this.hand);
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
    this.text.textContent = text;
    const btn = this.caption.querySelector('button')!;
    btn.hidden = action === null;
    btn.textContent = action ?? '';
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

  /** Input outside the lock: show the hand again so the way is clear. */
  blocked(): void {
    if (!this.step) return;
    this.sfx.invalid();
    this.restartHand();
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
    this.text.textContent = step.caption;
    const btn = this.caption.querySelector('button')!;
    btn.hidden = false;
    btn.textContent = 'تخطي';
    window.clearTimeout(this.sayTimer);
    this.caption.classList.remove('hidden');
    this.root.classList.toggle('catch', step.kind === 'look');
    this.layout();
    // Fade the spotlight in (a beat later than the caption, so the eye follows).
    this.root.classList.remove('hidden');
    this.root.classList.remove('on');
    window.clearTimeout(this.showTimer);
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

  /** Places the spotlight holes and the hand for the current step. */
  layout(): void {
    const step = this.step;
    if (!step) return;
    this.boardKey = this.key();
    const rects: DOMRect[] = [];
    const cellRect = ([r, c]: Pos): DOMRect => {
      const [x, y] = this.renderer.cellToScreen(r, c);
      const s = this.renderer.cell;
      return new DOMRect(x - s / 2, y - s / 2, s, s);
    };
    let from: [number, number];
    let to: [number, number] | null = null;
    if (step.kind === 'swap') {
      rects.push(union(cellRect(step.a), cellRect(step.b)));
      from = this.renderer.cellToScreen(step.a[0], step.a[1]);
      to = this.renderer.cellToScreen(step.b[0], step.b[1]);
    } else if (step.kind === 'tap') {
      rects.push(cellRect(step.p));
      from = this.renderer.cellToScreen(step.p[0], step.p[1]);
    } else {
      for (const p of step.cells ?? []) rects.push(cellRect(p));
      const els = step.target ? [...document.querySelectorAll(step.target)] : [];
      for (const el of els) rects.push(pad(el.getBoundingClientRect(), 6));
      const first = rects[0];
      from = first ? [first.left + first.width / 2, first.top + first.height / 2] : [innerWidth / 2, innerHeight / 2];
    }
    this.holes.innerHTML = rects
      .map((r) => `<rect x="${r.left - 3}" y="${r.top - 3}" width="${r.width + 6}" height="${r.height + 6}" rx="${Math.min(18, r.width / 4)}"/>`)
      .join('');
    (this.svg.querySelector('.tutor-rings') as SVGGElement).innerHTML = rects
      .map((r) => `<rect x="${r.left - 3}" y="${r.top - 3}" width="${r.width + 6}" height="${r.height + 6}" rx="${Math.min(18, r.width / 4)}"/>`)
      .join('');
    // The hand's fingertip (top middle of its box) sits on the target.
    const size = Math.max(44, Math.min(64, this.renderer.cell * 0.95));
    this.hand.style.width = this.hand.style.height = `${size}px`;
    this.hand.style.left = `${from[0] - size * 0.42}px`;
    this.hand.style.top = `${from[1] - size * 0.06}px`;
    this.hand.style.setProperty('--dx', `${to ? to[0] - from[0] : 0}px`);
    this.hand.style.setProperty('--dy', `${to ? to[1] - from[1] : 0}px`);
    // A HUD element is pointed out by the spotlight alone (a hand there would cover the caption).
    this.hand.hidden = step.kind === 'look' && !step.cells?.length;
    this.hand.classList.toggle('swipe', step.kind === 'swap');
    this.hand.classList.toggle('tap', step.kind !== 'swap');
    this.restartHand();
  }

  private restartHand(): void {
    this.hand.style.animation = 'none';
    void this.hand.offsetWidth;
    this.hand.style.animation = '';
  }
}

const union = (a: DOMRect, b: DOMRect): DOMRect => {
  const l = Math.min(a.left, b.left);
  const t = Math.min(a.top, b.top);
  return new DOMRect(l, t, Math.max(a.right, b.right) - l, Math.max(a.bottom, b.bottom) - t);
};
const pad = (r: DOMRect, p: number): DOMRect => new DOMRect(r.left - p, r.top - p, r.width + 2 * p, r.height + 2 * p);

/** A pointing glove, drawn as paths (fingertip at the top middle). */
const HAND_SVG =
  '<svg viewBox="0 0 64 64" aria-hidden="true">' +
  '<g stroke="#3b2a55" stroke-width="3" stroke-linejoin="round" fill="#fffaf0">' +
  '<path d="M22 30 V8 a5 5 0 0 1 10 0 V28"/>' +
  '<path d="M32 27 a5 5 0 0 1 10 0 V33 a5 5 0 0 1 9 1 V44 C51 55 44 61 34 61 H30 C22 61 16 56 13 49 L8 38 a4.5 4.5 0 0 1 8 -4 L22 41 V28"/>' +
  '<path d="M42 33 V37 M32 27 V36" fill="none"/>' +
  '</g>' +
  '<path d="M18 52 h22" stroke="#e7dccb" stroke-width="3" stroke-linecap="round"/>' +
  '</svg>';
