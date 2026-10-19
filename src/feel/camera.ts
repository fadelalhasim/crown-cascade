import { FEEL } from './feelConfig';
import { settings } from './settings';

/** Smooth 1D value noise in [-1, 1], so shake wobbles instead of jittering. */
function noise(seed: number, t: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const h = (n: number) => {
    const x = Math.sin((n + seed * 101.3) * 127.1) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/**
 * Board camera: trauma-based shake (shake = trauma², decaying smoothly), a
 * punch zoom that eases back, and a directional recoil.
 */
export class Camera {
  trauma = 0;
  /** Extra zoom (0 = none), eased back to 0. */
  zoom = 0;
  /** Recoil offset in cells, eased back to 0. */
  kickX = 0;
  kickY = 0;
  /** Resulting transform for this frame (cells and scale). */
  x = 0;
  y = 0;
  angle = 0;
  scale = 1;
  private t = 0;

  /** Adds shake trauma (0-1); reduced motion disables it. */
  shake(amount: number): void {
    if (settings.reducedMotion || !settings.feature.shake) return;
    this.trauma = Math.min(1, this.trauma + amount * FEEL.scale.shake);
  }

  /** A quick zoom-in (e.g. 0.03 = 3%) that eases back. */
  punch(amount: number): void {
    if (settings.reducedMotion) return;
    this.zoom = Math.max(this.zoom, amount * FEEL.scale.punch);
  }

  /** Pushes the camera a little in a direction (cells) that springs back. */
  recoil(dx: number, dy: number): void {
    if (settings.reducedMotion || !settings.feature.shake) return;
    this.kickX += dx;
    this.kickY += dy;
  }

  reset(): void {
    this.trauma = this.zoom = this.kickX = this.kickY = 0;
    this.x = this.y = this.angle = 0;
    this.scale = 1;
  }

  update(dt: number): void {
    const c = FEEL.camera;
    this.t += dt * c.shakeFrequency;
    this.trauma = Math.max(0, this.trauma - c.traumaDecay * dt);
    const s = this.trauma * this.trauma;
    this.x = c.maxShakeOffset * s * noise(1, this.t) + this.kickX;
    this.y = c.maxShakeOffset * s * noise(2, this.t) + this.kickY;
    this.angle = c.maxShakeAngle * s * noise(3, this.t);
    // Exponential return feels like a spring without overshoot.
    const k = 1 - Math.exp(-c.returnSpeed * dt);
    this.zoom -= this.zoom * k;
    this.kickX -= this.kickX * k;
    this.kickY -= this.kickY * k;
    this.scale = 1 + this.zoom;
  }
}
