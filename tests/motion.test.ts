import { describe, expect, it } from 'vitest';
import { Clock } from '../src/feel/clock';
import { Spring, out, stepSpring } from '../src/feel/spring';
import { Timeline } from '../src/feel/timeline';
import { hash01, vary } from '../src/feel/vary';

/** Runs a spring from 1 toward 0 and returns its trace. */
function trace(stiffness: number, damping: number, seconds = 2, dt = 1 / 60): number[] {
  const s = new Spring(1, 0, { stiffness, damping });
  const xs: number[] = [];
  for (let t = 0; t < seconds; t += dt) {
    s.update(dt);
    xs.push(s.x);
  }
  return xs;
}

const crossings = (xs: number[]) => xs.slice(1).filter((x, i) => Math.sign(x) !== Math.sign(xs[i]) && x !== 0).length;

describe('damped spring', () => {
  it('converges to its target and comes to rest exactly', () => {
    const xs = trace(600, 22);
    expect(xs[xs.length - 1]).toBe(0);
    expect(stepSpring(0, 0, 0, { stiffness: 600, damping: 22 }, 1 / 60)).toBe(false);
  });

  it('never produces NaN, even with huge steps or extreme settings', () => {
    for (const [k, c] of [
      [5000, 0.1],
      [1, 200],
      [1400, 6],
    ]) {
      let x = 1;
      let v = 50;
      for (let i = 0; i < 200; i++) {
        stepSpring(x, v, 0, { stiffness: k, damping: c }, 0.5);
        x = out.x;
        v = out.v;
        expect(Number.isFinite(x) && Number.isFinite(v)).toBe(true);
      }
    }
  });

  it('respects damping: low damping wobbles, critical damping does not overshoot', () => {
    const wobbly = trace(600, 10);
    const critical = trace(600, 2 * Math.sqrt(600));
    expect(crossings(wobbly)).toBeGreaterThanOrEqual(2);
    expect(Math.min(...critical)).toBeGreaterThanOrEqual(-1e-6);
    // More damping → smaller overshoot.
    expect(Math.min(...trace(600, 30))).toBeGreaterThan(Math.min(...trace(600, 12)));
  });

  it('is frame-rate independent (30 fps and 144 fps end in the same place)', () => {
    const a = trace(600, 22, 0.25, 1 / 30);
    const b = trace(600, 22, 0.25, 1 / 144);
    expect(Math.abs(a[a.length - 1] - b[b.length - 1])).toBeLessThan(0.03);
  });
});

describe('deterministic presentation variation', () => {
  it('the same inputs always give the same value; different tiles differ', () => {
    expect(vary(0.08, 42, 3, 5)).toBe(vary(0.08, 42, 3, 5));
    expect(hash01(1, 2, 3)).toBe(hash01(1, 2, 3));
    const values = new Set(Array.from({ length: 50 }, (_, i) => vary(0.08, i, 2, 7).toFixed(6)));
    expect(values.size).toBeGreaterThan(45);
  });

  it('stays within the requested range and is spread across it', () => {
    const xs = Array.from({ length: 2000 }, (_, i) => vary(0.1, i, i % 9, i % 7));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0.9);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1.1);
    expect(Math.min(...xs)).toBeLessThan(0.91);
    expect(Math.max(...xs)).toBeGreaterThan(1.09);
  });
});


describe('UI timeline on the game clock', () => {
  /** Runs [realSeconds] of 60 fps frames through a clock into the timeline. */
  function run(t: Timeline, clock: Clock, realSeconds: number) {
    for (let i = 0; i < Math.round(realSeconds * 60); i++) t.update(clock.tick(1 / 60));
  }

  it('fires events at their game time, and slow motion delays them in real time', () => {
    const fired: string[] = [];
    const normal = new Timeline();
    const slow = new Timeline();
    const c1 = new Clock();
    const c2 = new Clock();
    c2.scale = 0.5;
    for (const t of [normal, slow]) {
      t.at(0.5, () => fired.push(t === normal ? 'n' : 's'));
    }
    run(normal, c1, 0.6);
    run(slow, c2, 0.6);
    expect(fired).toEqual(['n']); // slow-motion timeline hasn't reached 0.5 s of game time yet
    run(slow, c2, 0.5);
    expect(fired).toEqual(['n', 's']);
  });

  it('hit-stop pauses it, and over() reports progress to completion', () => {
    const t = new Timeline();
    const c = new Clock();
    const ps: number[] = [];
    let done = false;
    t.over(0.2, (p) => ps.push(p), () => (done = true));
    c.hitStop(0.1);
    run(t, c, 0.1);
    expect(done).toBe(false);
    run(t, c, 0.3);
    expect(done).toBe(true);
    expect(ps[ps.length - 1]).toBe(1);
    expect(ps.every((p, i) => i === 0 || p >= ps[i - 1])).toBe(true);
  });
});
