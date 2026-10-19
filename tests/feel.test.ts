import { describe, expect, it } from 'vitest';
import { Clock } from '../src/feel/clock';
import { backOut, ease } from '../src/feel/ease';
import { FEEL } from '../src/feel/feelConfig';
import { Particles } from '../src/feel/particles';
import { TweenManager } from '../src/feel/tween';

describe('easing', () => {
  it('every curve starts at 0 and ends at 1', () => {
    for (const [name, f] of Object.entries(ease)) {
      expect(f(0), name).toBeCloseTo(0, 5);
      expect(f(1), name).toBeCloseTo(1, 5);
    }
  });

  it('in/out curves are symmetric around the middle', () => {
    for (const name of ['quadInOut', 'cubicInOut', 'quartInOut', 'sineInOut', 'expoInOut'] as const) {
      expect(ease[name](0.5), name).toBeCloseTo(0.5, 5);
      expect(ease[name](0.25) + ease[name](0.75), name).toBeCloseTo(1, 5);
    }
  });

  it('back overshoots past 1 and its strength is configurable', () => {
    const peak = (f: (t: number) => number) => Math.max(...Array.from({ length: 101 }, (_, i) => f(i / 100)));
    expect(peak(ease.backOut)).toBeGreaterThan(1.05);
    expect(peak(backOut(3))).toBeGreaterThan(peak(backOut(1)));
    expect(peak(ease.elasticOut)).toBeGreaterThan(1);
    expect(peak(ease.bounceOut)).toBeLessThanOrEqual(1.0001);
  });
});

describe('tweens', () => {
  it('moves a field over time with delay and easing, then calls back once', () => {
    const tw = new TweenManager();
    const o = { x: 0 };
    let done = 0;
    tw.to(o, 'x', 10, 1, { delay: 0.5, onComplete: () => done++ });
    tw.update(0.5);
    expect(o.x).toBe(0);
    tw.update(0.5);
    expect(o.x).toBeCloseTo(5);
    tw.update(0.6);
    expect(o.x).toBe(10);
    expect(done).toBe(1);
    expect(tw.count).toBe(0);
  });

  it('carries the leftover of a delay into the same frame', () => {
    const tw = new TweenManager();
    const o = { x: 0 };
    tw.to(o, 'x', 1, 1, { delay: 0.25 });
    tw.update(0.75);
    expect(o.x).toBeCloseTo(0.5);
  });

  it('chains with then() and call(), and runs sequences and parallel groups', () => {
    const tw = new TweenManager();
    const o = { a: 0, b: 0 };
    const order: string[] = [];
    tw.to(o, 'a', 1, 0.1)
      .then(o, 'a', 2, 0.1)
      .call(() => order.push('chain'));
    tw.sequence(
      [() => tw.to(o, 'b', 1, 0.1), () => [tw.to(o, 'b', 3, 0.2), tw.to(o, 'a', 5, 0.3)], () => void order.push('step3')],
      () => order.push('seq'),
    );
    for (let i = 0; i < 100; i++) tw.update(0.01);
    expect(o.a).toBe(5);
    expect(o.b).toBe(3);
    expect(order).toContain('chain');
    expect(order.slice(-2)).toEqual(['step3', 'seq']);
  });

  it('parallel waits for every member', () => {
    const tw = new TweenManager();
    const o = { a: 0, b: 0 };
    let done = false;
    tw.parallel([tw.to(o, 'a', 1, 0.1), tw.to(o, 'b', 1, 0.5)], () => (done = true));
    tw.update(0.2);
    expect(done).toBe(false);
    tw.update(0.4);
    expect(done).toBe(true);
  });

  it('kill stops tweens without callbacks, and finished tweens are reused (no garbage)', () => {
    const tw = new TweenManager();
    const o = { x: 0, y: 0 };
    let called = false;
    tw.to(o, 'x', 1, 1, { onComplete: () => (called = true) });
    tw.to(o, 'y', 1, 1);
    tw.kill(o, 'x');
    tw.update(2);
    expect(called).toBe(false);
    expect(o.y).toBe(1);
    const pooled = tw.pooled;
    expect(pooled).toBeGreaterThanOrEqual(2);
    tw.to(o, 'x', 2, 0.1);
    expect(tw.pooled).toBe(pooled - 1);
  });
});

describe('particle pool', () => {
  it('never exceeds its cap and counts what it refused', () => {
    const p = new Particles();
    p.cap = FEEL.particles.cap.low;
    for (let i = 0; i < 1000; i++) p.emit({ x: 0, y: 0, life: 1, size: 0.1, color: '#fff' });
    expect(p.count).toBe(FEEL.particles.cap.low);
    expect(p.dropped).toBe(1000 - FEEL.particles.cap.low);
  });

  it('the pool never grows past the high-tier maximum', () => {
    const p = new Particles();
    for (let i = 0; i < 5000; i++) p.emit({ x: 0, y: 0, life: 1, size: 0.1, color: '#fff' });
    expect(p.count).toBe(FEEL.particles.cap.high);
    expect(p.x.length).toBe(FEEL.particles.cap.high);
  });

  it('dead particles free their slots; delayed ones wait before moving', () => {
    const p = new Particles();
    p.emit({ x: 0, y: 0, vx: 1, life: 0.2, size: 0.1, color: '#fff', gravity: 0 });
    p.emit({ x: 0, y: 0, vx: 1, life: 1, size: 0.1, color: '#f00', gravity: 0, delay: 0.5 });
    p.update(0.3);
    expect(p.count).toBe(1);
    expect(p.x[0]).toBe(0); // still waiting on its delay
    p.update(0.3);
    expect(p.x[0]).toBeCloseTo(0.1);
  });

  it('reuses one style entry per shape and color', () => {
    const p = new Particles();
    for (let i = 0; i < 50; i++) p.emit({ x: 0, y: 0, life: 1, size: 0.1, color: i % 2 ? '#fff' : '#000', shape: 'star' });
    expect(p.styles).toHaveLength(2);
  });
});

describe('clock', () => {
  it('clamps long frames, scales time and freezes for hit-stop', () => {
    const c = new Clock();
    expect(c.tick(5)).toBeCloseTo(FEEL.time.maxDt);
    c.scale = 0.5;
    expect(c.tick(0.02)).toBeCloseTo(0.01);
    c.hitStop(0.05);
    expect(c.tick(0.02)).toBe(0);
    expect(c.tick(0.02)).toBe(0);
    expect(c.tick(0.02)).toBe(0);
    expect(c.tick(0.02)).toBeCloseTo(0.01);
  });
});
