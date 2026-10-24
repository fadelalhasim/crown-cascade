/**
 * On-device performance monitor: real frame intervals and per-frame work time
 * in preallocated ring buffers (nothing allocated per frame), percentiles on
 * demand, the display's refresh rate detected from steady frames, and named
 * sections for the benchmark.
 */

const RING = 600;

export interface FrameSummary {
  frames: number;
  fps: number;
  /** Frame interval percentiles and the longest frame (ms). */
  p50: number;
  p95: number;
  p99: number;
  worst: number;
  /** Frames that took longer than 1.5 refresh periods (a visible hitch). */
  dropped: number;
  /** Median work time inside the game loop (ms). */
  work50: number;
  work99: number;
}

/** Common display rates; the detected rate snaps to the nearest one. */
const RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240];

export class PerfMonitor {
  private readonly gap = new Float32Array(RING);
  private readonly work = new Float32Array(RING);
  private readonly scratch = new Float32Array(Math.max(RING, 8192));
  private n = 0;
  private head = 0;
  /** Benchmark sections: name → recorded intervals and work times. */
  private sections = new Map<string, { gap: Float32Array; work: Float32Array; n: number }>();
  private current: { gap: Float32Array; work: Float32Array; n: number } | null = null;
  /** Detected display refresh rate (Hz), from the fastest steady frames seen. */
  refreshHz = 60;
  /** Touch latency samples: pointer event → the frame that draws the response (ms). */
  private readonly touches = new Float32Array(64);
  private touchN = 0;

  touch(ms: number): void {
    if (!(ms >= 0) || ms > 500) return;
    this.touches[this.touchN % 64] = ms;
    this.touchN++;
  }

  /** Median and worst touch latency over the last 64 touches (ms). */
  touchLatency(): { n: number; p50: number; worst: number } {
    const n = Math.min(64, this.touchN);
    if (!n) return { n: 0, p50: 0, worst: 0 };
    const a = Float32Array.from(this.touches.subarray(0, n)).sort();
    return { n, p50: +a[Math.floor(n / 2)].toFixed(1), worst: +a[n - 1].toFixed(1) };
  }

  /** One frame: [gapMs] since the last frame, [workMs] spent in the game loop. */
  push(gapMs: number, workMs: number): void {
    if (!(gapMs > 0) || gapMs > 1000) return; // first frame, or the tab was away
    this.gap[this.head] = gapMs;
    this.work[this.head] = workMs;
    this.head = (this.head + 1) % RING;
    if (this.n < RING) this.n++;
    const s = this.current;
    if (s && s.n < s.gap.length) {
      s.gap[s.n] = gapMs;
      s.work[s.n] = workMs;
      s.n++;
    }
  }

  /** Starts recording frames into a named section (ends the previous one). */
  begin(name: string): void {
    const s = { gap: new Float32Array(8192), work: new Float32Array(8192), n: 0 };
    this.sections.set(name, s);
    this.current = s;
  }

  end(): void {
    this.current = null;
  }

  clearSections(): void {
    this.sections.clear();
    this.current = null;
  }

  /** Summary of the last [count] frames (all of the ring by default). */
  recent(count = RING): FrameSummary {
    const k = Math.min(count, this.n);
    for (let i = 0; i < k; i++) {
      const idx = (this.head - 1 - i + RING) % RING;
      this.scratch[i] = this.gap[idx];
    }
    const work = new Float32Array(k);
    for (let i = 0; i < k; i++) work[i] = this.work[(this.head - 1 - i + RING) % RING];
    return this.summarize(this.scratch.subarray(0, k), work);
  }

  /** Every recorded section, summarized. */
  report(): Record<string, FrameSummary> {
    const out: Record<string, FrameSummary> = {};
    for (const [name, s] of this.sections) out[name] = this.summarize(s.gap.subarray(0, s.n), s.work.subarray(0, s.n));
    return out;
  }

  /** Detects the refresh rate from the fastest quarter of recent frames (idle frames are steady). */
  detectRefresh(): number {
    const k = this.n;
    if (k < 30) return this.refreshHz;
    for (let i = 0; i < k; i++) this.scratch[i] = this.gap[i];
    const sorted = this.scratch.subarray(0, k).sort();
    const fast = sorted[Math.floor(k * 0.25)];
    const hz = 1000 / fast;
    let best = RATES[0];
    for (const r of RATES) if (Math.abs(r - hz) < Math.abs(best - hz)) best = r;
    this.refreshHz = best;
    return best;
  }

  private summarize(gaps: Float32Array, works: Float32Array): FrameSummary {
    const n = gaps.length;
    if (!n) return { frames: 0, fps: 0, p50: 0, p95: 0, p99: 0, worst: 0, dropped: 0, work50: 0, work99: 0 };
    let total = 0;
    let dropped = 0;
    const period = 1000 / this.refreshHz;
    for (let i = 0; i < n; i++) {
      total += gaps[i];
      if (gaps[i] > period * 1.5) dropped++;
    }
    const g = Float32Array.from(gaps).sort();
    const w = Float32Array.from(works).sort();
    const at = (a: Float32Array, p: number) => +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2);
    return {
      frames: n,
      fps: +((n * 1000) / total).toFixed(1),
      p50: at(g, 0.5),
      p95: at(g, 0.95),
      p99: at(g, 0.99),
      worst: +g[n - 1].toFixed(2),
      dropped,
      work50: at(w, 0.5),
      work99: at(w, 0.99),
    };
  }
}

export const perf = new PerfMonitor();
