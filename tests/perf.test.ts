import { describe, expect, it } from 'vitest';
import { PerfMonitor } from '../src/perf';

describe('performance monitor', () => {
  it('detects the display rate from steady frames (60 / 120 / 144 Hz)', () => {
    for (const hz of [60, 90, 120, 144]) {
      const m = new PerfMonitor();
      for (let i = 0; i < 300; i++) m.push(1000 / hz + (i % 7 === 0 ? 3 : 0), 1);
      expect(m.detectRefresh()).toBe(hz);
    }
  });

  it('reports percentiles, the worst frame and dropped frames for a section', () => {
    const m = new PerfMonitor();
    for (let i = 0; i < 300; i++) m.push(1000 / 120, 2);
    m.detectRefresh();
    m.begin('combo');
    for (let i = 0; i < 100; i++) m.push(i === 50 ? 40 : 1000 / 120, i === 50 ? 12 : 2);
    m.end();
    m.push(500, 1); // after the section: not counted in it
    const s = m.report().combo;
    expect(s.frames).toBe(100);
    expect(s.dropped).toBe(1);
    expect(s.worst).toBe(40);
    expect(s.p50).toBeCloseTo(8.33, 1);
    expect(s.work99).toBe(12);
    expect(s.fps).toBeGreaterThan(110);
  });

  it('ignores the first frame and returns from a background tab', () => {
    const m = new PerfMonitor();
    m.push(0, 0);
    m.push(5000, 0);
    m.push(NaN, 0);
    expect(m.recent().frames).toBe(0);
  });
});
