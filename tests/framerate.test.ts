import { describe, expect, it } from 'vitest';
import { Spring } from '../src/feel/spring';
import { TweenManager } from '../src/feel/tween';
import { ease } from '../src/feel/ease';
import { Particles } from '../src/feel/particles';
import { Camera } from '../src/feel/camera';
import { Clock } from '../src/feel/clock';
import { Timeline } from '../src/feel/timeline';
import { FEEL } from '../src/feel/feelConfig';
import { installFakeDom } from './helpers/fakeDom';
import { Renderer } from '../src/render';
import { Board } from '../src/board';
import { Rng } from '../src/rng';
import { resolveCascade } from '../src/turn';
import { idleBoard } from '../src/debug';
import { settings } from '../src/feel/settings';

/** Display rates the game must look identical at. */
const RATES = [60, 90, 120, 144];

/** Steps [update] at [hz] for [seconds], sampling [read] at the given times. */
function run(hz: number, seconds: number, update: (dt: number) => void, read: () => number, at: number[]): number[] {
  const dt = 1 / hz;
  const out: number[] = [];
  let t = 0;
  let next = 0;
  while (t < seconds - 1e-9) {
    update(dt);
    t += dt;
    while (next < at.length && t >= at[next] - 1e-9) out.push(read()), next++;
  }
  return out;
}

/** Sample at multiples of 1/6 s: a frame boundary at 60, 90, 120 and 144 Hz alike. */
const SAMPLES = [1, 2, 3, 4, 5, 6, 7].map((k) => k / 6);

describe('frame-rate independence (60 / 90 / 120 / 144 Hz)', () => {
  it('springs follow the same curve and settle at the same place', () => {
    const curve = (hz: number) => {
      const s = new Spring(0, 1, FEEL.spring.settle);
      s.impulse(4);
      return run(hz, 1.5, (dt) => void s.update(dt), () => s.x, SAMPLES);
    };
    const ref = curve(60);
    for (const hz of RATES) curve(hz).forEach((x, i) => expect(x, `${hz} Hz at ${SAMPLES[i]}s`).toBeCloseTo(ref[i], 2));
  });

  it('springs stay stable on tiny and huge frame times (no NaN, no blow-up)', () => {
    for (const dt of [1e-5, 1 / 1000, 1 / 20, 0.25, 2]) {
      const s = new Spring(0, 1, FEEL.spring.jiggle);
      s.impulse(10);
      for (let k = 0; k < 400; k++) s.update(dt);
      expect(Number.isFinite(s.x)).toBe(true);
      expect(Math.abs(s.x - 1)).toBeLessThan(1.5);
    }
  });

  it('tweens reach the same values at the same times', () => {
    const curve = (hz: number) => {
      const tm = new TweenManager();
      const o = { v: 0 };
      tm.to(o, 'v', 10, 0.6, { ease: ease.cubicInOut, delay: 0.1 });
      return run(hz, 1.01, (dt) => tm.update(dt), () => o.v, SAMPLES.slice(0, 6));
    };
    const ref = curve(60);
    for (const hz of RATES) curve(hz).forEach((v, i) => expect(v, `${hz} Hz`).toBeCloseTo(ref[i], 0));
    for (const hz of RATES) expect(curve(hz)[5]).toBeCloseTo(10, 6);
  });

  it('particles with drag and gravity land in the same place', () => {
    const where = (hz: number) => {
      const p = new Particles();
      p.emit({ x: 0, y: 0, vx: 6, vy: -8, life: 2, size: 0.1, drag: 3, gravity: 9 } as never);
      const x = () => (p as unknown as { x: Float32Array }).x[0];
      const y = () => (p as unknown as { y: Float32Array }).y[0];
      const xs = run(hz, 1, (dt) => p.update(dt), x, [1 / 3, 2 / 3, 1]);
      return [...xs, y()];
    };
    const ref = where(60);
    for (const hz of RATES) where(hz).forEach((v, i) => expect(v, `${hz} Hz #${i}`).toBeCloseTo(ref[i], 1));
  });

  it('camera shake fades and the zoom punch returns at the same speed', () => {
    const fade = (hz: number) => {
      const c = new Camera();
      c.shake(0.8);
      c.punch(0.05);
      const trauma = run(hz, 0.5, (dt) => c.update(dt), () => (c as unknown as { trauma: number }).trauma, [1 / 6, 2 / 6, 3 / 6]);
      return [...trauma, c.scale];
    };
    const ref = fade(60);
    for (const hz of RATES) fade(hz).forEach((v, i) => expect(v, `${hz} Hz #${i}`).toBeCloseTo(ref[i], 2));
  });

  it('hit-stop freezes for the same real time, and timelines fire on time', () => {
    for (const hz of RATES) {
      const clock = new Clock();
      clock.hitStop(0.07);
      let frozen = 0;
      for (let t = 0; t < 0.3; t += 1 / hz) if (clock.tick(1 / hz) === 0) frozen += 1 / hz;
      expect(frozen, `${hz} Hz`).toBeGreaterThan(0.07 - 1 / hz - 1e-9);
      expect(frozen, `${hz} Hz`).toBeLessThan(0.07 + 1 / hz + 1e-9);
      const tl = new Timeline();
      let firedAt = -1;
      let now = 0;
      tl.at(0.25, () => (firedAt = now));
      for (let k = 0; k < hz; k++) {
        now += 1 / hz;
        tl.update(1 / hz);
      }
      expect(firedAt, `${hz} Hz`).toBeGreaterThanOrEqual(0.25 - 1e-9);
      expect(firedAt, `${hz} Hz`).toBeLessThan(0.25 + 1 / hz + 1e-9);
    }
  });

  it('a long frame (tab switch) is clamped: no time jump', () => {
    const clock = new Clock();
    expect(clock.tick(5)).toBeCloseTo(FEEL.time.maxDt, 6);
    expect(clock.tick(-1)).toBe(0);
  });

  it('a rocket leaves the same trail at 60 and 120 Hz (sparks are emitted on a clock, not per frame)', async () => {
    const sparks = async (hz: number) => {
      settings.quality = 'high';
      const view = new Renderer(installFakeDom());
      const b = new Board({ id: 0, moves: 9, colors: 5, layout: Array(8).fill('........'), goals: [] }, new Rng(3));
      view.setBoard(b, false);
      let emitted = 0;
      const emit = view.particles.emit.bind(view.particles);
      view.particles.emit = (e) => (emitted++, emit(e));
      const { events } = resolveCascade(b, [{ kind: 'rocketH', r: 3, c: 3 }], []);
      let done = false;
      void view.play(events).then(() => (done = true));
      for (let k = 0; k < hz * 4 && !done; k++) {
        view.frame(1 / hz);
        await Promise.resolve();
        await Promise.resolve();
      }
      settings.quality = 'auto';
      return emitted;
    };
    const at60 = await sparks(60);
    const at120 = await sparks(120);
    expect(at60).toBeGreaterThan(20);
    expect(Math.abs(at120 - at60) / at60).toBeLessThan(0.15);
  });

  it('idle details start at the same rate at 60 and 144 Hz', () => {
    const starts = (hz: number) => {
      settings.quality = 'high';
      const view = new Renderer(installFakeDom());
      view.setBoard(idleBoard(new Rng(42)), false);
      const raw = view as unknown as { idleStarted: number };
      let n = 0;
      for (let k = 0; k < hz * 60; k++) {
        view.frame(1 / hz);
        n += raw.idleStarted;
      }
      settings.quality = 'auto';
      return n;
    };
    const a = starts(60);
    const b = starts(144);
    expect(a).toBeGreaterThan(10);
    expect(Math.abs(b - a) / a).toBeLessThan(0.15);
  });
});
