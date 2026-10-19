import { FEEL } from './feelConfig';

/**
 * Game time: real frame time clamped (so a tab switch never causes a jump),
 * then scaled for slow motion and frozen briefly for hit-stop.
 */
export class Clock {
  /** Debug/slow-motion multiplier (1 = normal). */
  scale = 1;
  /** Seconds of real time left in the current freeze. */
  private stop = 0;
  /** Total scaled game time. */
  time = 0;
  /** Last real and scaled step, for consumers that need both. */
  realDt = 0;
  dt = 0;

  /** Freezes game time for [seconds] (the longest request wins). */
  hitStop(seconds: number): void {
    this.stop = Math.max(this.stop, seconds);
  }

  get frozen(): boolean {
    return this.stop > 0;
  }

  /** Advances by a real delta (ms or s handled by the caller); returns the game delta. */
  tick(realSeconds: number): number {
    const real = Math.min(Math.max(realSeconds, 0), FEEL.time.maxDt);
    this.realDt = real;
    if (this.stop > 0) {
      this.stop -= real;
      this.dt = 0;
      return 0;
    }
    this.dt = real * this.scale;
    this.time += this.dt;
    return this.dt;
  }
}
