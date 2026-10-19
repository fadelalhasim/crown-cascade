import { ease as E, type Ease } from './ease';

/**
 * Pooled tweens on numeric fields. Creating a tween reuses a pooled object,
 * and updating allocates nothing, so a busy board makes no per-frame garbage.
 *
 *   tweens.to(v, 's', 1.2, 0.08, { ease: E.backOut }).then(v, 's', 1, 0.1);
 *   tweens.parallel([a, b], () => done());
 */

export type Target = Record<string, unknown>;

export interface TweenOpts {
  delay?: number;
  ease?: Ease;
  /** Starting value; by default the field's value when the tween starts. */
  from?: number;
  onComplete?: () => void;
}

export class Tween {
  target: Target | null = null;
  key = '';
  from = 0;
  to = 0;
  dur = 0;
  delay = 0;
  t = 0;
  ease: Ease = E.linear;
  fixedFrom = false;
  started = false;
  onComplete: (() => void) | null = null;
  /** Started when this one ends (chaining). */
  next: Tween | null = null;
  /** The manager this tween belongs to. */
  owner: TweenManager | null = null;
  /** Set while the tween is running or waiting in a chain. */
  alive = false;

  /** Chains another tween that starts when this one finishes. */
  then(target: Target, key: string, to: number, duration: number, opts?: TweenOpts): Tween {
    const tw = this.owner!.make(target, key, to, duration, opts);
    let last: Tween = this;
    while (last.next) last = last.next;
    last.next = tw;
    return tw;
  }

  /** Chains a callback after this tween (and anything already chained). */
  call(fn: () => void, delay = 0): Tween {
    return this.then(DUMMY, 'v', 0, 0, { delay, onComplete: fn });
  }
}

const DUMMY: Target = { v: 0 };

export class TweenManager {
  private pool: Tween[] = [];
  private active: Tween[] = [];

  /** Number of running tweens (for the debug overlay). */
  get count(): number {
    return this.active.length;
  }

  /** Tweens target[key] to [to] over [duration] seconds. */
  to(target: Target, key: string, to: number, duration: number, opts?: TweenOpts): Tween {
    const tw = this.make(target, key, to, duration, opts);
    this.active.push(tw);
    return tw;
  }

  /** Runs [fn] after [delay] seconds of game time. */
  delayCall(delay: number, fn: () => void): Tween {
    return this.to(DUMMY, 'v', 0, 0, { delay, onComplete: fn });
  }

  /** Calls [onComplete] once every tween in the group has finished. */
  parallel(tweens: Tween[], onComplete: () => void): void {
    let left = 0;
    const done = () => {
      if (--left === 0) onComplete();
    };
    for (const tw of tweens) {
      let last = tw;
      while (last.next) last = last.next;
      left++;
      const prev = last.onComplete;
      last.onComplete = prev
        ? () => {
            prev();
            done();
          }
        : done;
    }
    if (left === 0) onComplete();
  }

  /** Runs the steps one after another; each step returns the tweens it started. */
  sequence(steps: (() => Tween[] | Tween | void)[], onComplete?: () => void): void {
    const run = (i: number) => {
      if (i >= steps.length) return onComplete?.();
      const out = steps[i]();
      const list = !out ? [] : Array.isArray(out) ? out : [out];
      this.parallel(list, () => run(i + 1));
    };
    run(0);
  }

  /** Stops every tween on [target] (optionally only one field), without callbacks. */
  kill(target: Target, key?: string): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const tw = this.active[i];
      if (tw.target === target && (key === undefined || tw.key === key)) this.remove(i);
    }
  }

  clear(): void {
    for (let i = this.active.length - 1; i >= 0; i--) this.remove(i);
  }

  /** Advances every tween; finished ones complete, start their chain and return to the pool. */
  update(dt: number): void {
    // Iterate over a fixed length: tweens started during callbacks run next frame.
    for (let i = 0; i < this.active.length; i++) {
      const tw = this.active[i];
      let step = dt;
      if (tw.delay > 0) {
        tw.delay -= step;
        if (tw.delay > 0) continue;
        step = -tw.delay; // carry over the leftover time
        tw.delay = 0;
      }
      if (!tw.started) {
        tw.started = true;
        if (!tw.fixedFrom) tw.from = (tw.target![tw.key] as number) ?? 0;
      }
      tw.t += step;
      const p = tw.dur <= 0 ? 1 : Math.min(1, tw.t / tw.dur);
      tw.target![tw.key] = tw.from + (tw.to - tw.from) * tw.ease(p);
      if (p >= 1) {
        tw.target![tw.key] = tw.to;
        const cb = tw.onComplete;
        const next = tw.next;
        tw.next = null;
        this.remove(i);
        i--;
        if (next) this.active.push(next);
        cb?.();
      }
    }
  }

  /** @internal Takes a tween from the pool without starting it. */
  make(target: Target, key: string, to: number, duration: number, opts?: TweenOpts): Tween {
    const tw = this.pool.pop() ?? new Tween();
    tw.owner = this;
    tw.target = target;
    tw.key = key;
    tw.to = to;
    tw.dur = duration;
    tw.delay = opts?.delay ?? 0;
    tw.ease = opts?.ease ?? E.linear;
    tw.fixedFrom = opts?.from !== undefined;
    tw.from = opts?.from ?? 0;
    tw.onComplete = opts?.onComplete ?? null;
    tw.t = 0;
    tw.started = false;
    tw.next = null;
    tw.alive = true;
    if (tw.fixedFrom) target[key] = tw.from;
    return tw;
  }

  private remove(i: number): void {
    const tw = this.active[i];
    // Swap-remove keeps it O(1); order between tweens doesn't matter.
    const last = this.active.pop()!;
    if (i < this.active.length) this.active[i] = last;
    let chained = tw.next;
    while (chained) {
      const n = chained.next;
      this.release(chained);
      chained = n;
    }
    this.release(tw);
  }

  private release(tw: Tween): void {
    tw.target = null;
    tw.onComplete = null;
    tw.next = null;
    tw.alive = false;
    this.pool.push(tw);
  }

  /** Pool size (for tests). */
  get pooled(): number {
    return this.pool.length;
  }
}
