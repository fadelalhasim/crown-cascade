import { FEEL } from './feelConfig';

/** The player's frame-rate choice: the display's own rate, 60, or 30 to save battery. */
export type FpsChoice = 'auto' | 60 | 30;

/**
 * Frame pacing for high-refresh displays. The game always animates on real
 * time (see tests/framerate.test.ts), so the cap only decides how often a
 * frame is drawn:
 *  - 60 / 30: skip display frames to hold that rate evenly.
 *  - auto: draw at the display's rate, but if the device keeps missing it
 *    (hitches for a few seconds in a row), fall back to an even 60 rather than
 *    stutter; try the full rate again after a while.
 */
export class FramePacer {
  /** Detected display rate (Hz); set by the caller from measured frames. */
  displayHz = 60;
  /** Auto mode gave up the display rate and holds 60 for now. */
  autoCapped = false;
  private missTime = 0;
  private okTime = 0;
  private cappedFor = 0;

  /** The rate frames are drawn at for this choice (Hz). */
  target(choice: FpsChoice): number {
    if (choice === 60 || choice === 30) return Math.min(choice, this.displayHz);
    return this.autoCapped ? Math.min(60, this.displayHz) : this.displayHz;
  }

  /**
   * Should this display frame be drawn? [sinceLast] is the time since the last
   * drawn frame (ms). A small tolerance absorbs vsync jitter.
   */
  shouldDraw(sinceLast: number, choice: FpsChoice): boolean {
    const target = this.target(choice);
    if (target >= this.displayHz - 1) return true;
    const period = 1000 / target;
    const display = 1000 / this.displayHz;
    return sinceLast >= period - display * 0.5;
  }

  /** Feeds one drawn frame (its interval, ms) to the auto fallback. Returns true when the cap changed. */
  report(gapMs: number, choice: FpsChoice): boolean {
    if (choice !== 'auto' || this.displayHz <= 75 || !(gapMs > 0) || gapMs > 250) return false;
    const P = FEEL.pacing;
    const s = gapMs / 1000;
    if (this.autoCapped) {
      this.cappedFor += s;
      if (this.cappedFor >= P.retryAfter) {
        this.autoCapped = false;
        this.missTime = this.okTime = 0;
        return true;
      }
      return false;
    }
    const period = 1000 / this.displayHz;
    if (gapMs > period * 1.5) {
      this.missTime += s;
      this.okTime = 0;
    } else {
      this.okTime += s;
      if (this.okTime > 1) this.missTime = Math.max(0, this.missTime - s);
    }
    if (this.missTime >= P.missBudget) {
      this.autoCapped = true;
      this.cappedFor = 0;
      this.missTime = 0;
      return true;
    }
    return false;
  }
}

export const pacer = new FramePacer();
