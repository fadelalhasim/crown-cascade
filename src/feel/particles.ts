import { FEEL } from './feelConfig';

/**
 * Pooled particles stored as parallel typed arrays (struct of arrays): adding,
 * updating and removing a particle never allocates. The pool is sized for the
 * highest tier; [cap] limits how many may live at once for the current tier.
 */

export type Shape = 'circle' | 'square' | 'star' | 'shard' | 'spark' | 'ring' | 'leaf' | 'coin';
export const SHAPES: Shape[] = ['circle', 'square', 'star', 'shard', 'spark', 'ring', 'leaf', 'coin'];

export interface Emit {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  life: number;
  size: number;
  /** Size at the end of life, as a fraction of [size] (default 0.2). */
  endSize?: number;
  shape?: Shape;
  color: string;
  /** Switches to this color for the second half of its life. */
  color2?: string;
  gravity?: number;
  /** Fraction of speed lost per second (0 = none). */
  drag?: number;
  rot?: number;
  spin?: number;
  alpha?: number;
  /** Additive ("lighter") blending for glows and sparks. */
  add?: boolean;
  /** Seconds before it appears. */
  delay?: number;
  /** Stretch along velocity (sparks). */
  stretch?: number;
}

const MAX = FEEL.particles.cap.high;

export class Particles {
  readonly max = MAX;
  /** Current live limit (set from the quality tier). */
  cap = MAX;
  count = 0;
  x = new Float32Array(MAX);
  y = new Float32Array(MAX);
  vx = new Float32Array(MAX);
  vy = new Float32Array(MAX);
  life = new Float32Array(MAX);
  age = new Float32Array(MAX);
  size = new Float32Array(MAX);
  endSize = new Float32Array(MAX);
  grav = new Float32Array(MAX);
  drag = new Float32Array(MAX);
  rot = new Float32Array(MAX);
  spin = new Float32Array(MAX);
  alpha = new Float32Array(MAX);
  stretch = new Float32Array(MAX);
  /** Index into [styles]. */
  style = new Uint16Array(MAX);
  style2 = new Uint16Array(MAX);
  add = new Uint8Array(MAX);
  /** Shape + color combinations, so the renderer can cache one sprite each. */
  readonly styles: { shape: Shape; color: string }[] = [];
  private styleIndex = new Map<string, number>();
  /** Particles refused because the cap was reached (for the debug overlay). */
  dropped = 0;

  styleId(shape: Shape, color: string): number {
    const key = shape + '|' + color;
    let i = this.styleIndex.get(key);
    if (i === undefined) {
      i = this.styles.length;
      this.styles.push({ shape, color });
      this.styleIndex.set(key, i);
    }
    return i;
  }

  /** Adds one particle; returns false (and adds nothing) at the cap. */
  emit(e: Emit): boolean {
    if (this.count >= this.cap) {
      this.dropped++;
      return false;
    }
    const i = this.count++;
    this.x[i] = e.x;
    this.y[i] = e.y;
    this.vx[i] = e.vx ?? 0;
    this.vy[i] = e.vy ?? 0;
    this.life[i] = e.life;
    this.age[i] = -(e.delay ?? 0);
    this.size[i] = e.size;
    this.endSize[i] = e.endSize ?? 0.2;
    this.grav[i] = e.gravity ?? FEEL.particles.gravity;
    this.drag[i] = e.drag ?? 0;
    this.rot[i] = e.rot ?? 0;
    this.spin[i] = e.spin ?? 0;
    this.alpha[i] = e.alpha ?? 1;
    this.stretch[i] = e.stretch ?? 0;
    const shape = e.shape ?? 'circle';
    this.style[i] = this.styleId(shape, e.color);
    this.style2[i] = this.styleId(shape, e.color2 ?? e.color);
    this.add[i] = e.add ? 1 : 0;
    return true;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.kill(i);
        continue; // the last particle moved into slot i
      }
      if (this.age[i] > 0) {
        // Only the part of the frame after its delay ended.
        const step = this.age[i] < dt ? this.age[i] : dt;
        // Exact motion under linear drag d and gravity g (closed form), so a
        // particle follows the same path at 60, 120 or 144 Hz.
        const d = this.drag[i];
        const g = this.grav[i];
        if (d > 0) {
          const k = Math.exp(-d * step);
          const f = (1 - k) / d; // ∫ e^(-d t) dt over the step
          const term = g / d;
          this.x[i] += this.vx[i] * f;
          this.y[i] += (this.vy[i] - term) * f + term * step;
          this.vx[i] *= k;
          this.vy[i] = this.vy[i] * k + term * (1 - k);
        } else {
          this.x[i] += this.vx[i] * step;
          this.y[i] += this.vy[i] * step + 0.5 * g * step * step;
          this.vy[i] += g * step;
        }
        this.rot[i] += this.spin[i] * step;
      }
      i++;
    }
  }

  clear(): void {
    this.count = 0;
  }

  /** Swap-removes particle i (order doesn't matter). */
  private kill(i: number): void {
    const j = --this.count;
    if (i === j) return;
    this.x[i] = this.x[j];
    this.y[i] = this.y[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.life[i] = this.life[j];
    this.age[i] = this.age[j];
    this.size[i] = this.size[j];
    this.endSize[i] = this.endSize[j];
    this.grav[i] = this.grav[j];
    this.drag[i] = this.drag[j];
    this.rot[i] = this.rot[j];
    this.spin[i] = this.spin[j];
    this.alpha[i] = this.alpha[j];
    this.stretch[i] = this.stretch[j];
    this.style[i] = this.style[j];
    this.style2[i] = this.style2[j];
    this.add[i] = this.add[j];
  }
}
