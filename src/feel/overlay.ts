import { ease } from './ease';
import { FEEL } from './feelConfig';
import { Particles } from './particles';
import { settings } from './settings';

/**
 * A full-screen canvas above the UI (pointer-events: none) for things that
 * leave the board: goal items flying to the HUD, coins flying to the coin
 * counter and win fireworks. It only draws while something is moving.
 */

interface Flight {
  /** Where the target is now (re-read every frame so layout shifts never matter). */
  target?: () => [number, number];
  img: CanvasImageSource;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Bezier control point. */
  cx: number;
  cy: number;
  size0: number;
  size1: number;
  t: number;
  dur: number;
  spin: number;
  onArrive?: () => void;
}

export class Overlay {
  private readonly ctx: CanvasRenderingContext2D;
  private flights: Flight[] = [];
  /** Screen-space particles (fireworks, arrival sparkles); positions in px. */
  readonly particles = new Particles();
  private dpr = 1;
  private dirty = false;
  private sparkle: HTMLCanvasElement | null = null;
  private dot = new Map<string, HTMLCanvasElement>();

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, FEEL.quality.overlayDprCap[settings.tier]);
    this.canvas.width = Math.round(innerWidth * this.dpr);
    this.canvas.height = Math.round(innerHeight * this.dpr);
  }

  get busy(): boolean {
    return this.flights.length > 0 || this.particles.count > 0;
  }

  /** Flies an image from one screen point to another along an arc. */
  fly(
    img: CanvasImageSource,
    from: [number, number],
    to: [number, number] | (() => [number, number]),
    size0: number,
    size1: number,
    delay: number,
    onArrive?: () => void,
  ): void {
    const target = typeof to === 'function' ? to : undefined;
    const [x0, y0] = from;
    const [x1, y1] = target ? target() : (to as [number, number]);
    const arc = FEEL.goals.arc;
    // Bend the path sideways and up, so many items don't overlap on one line.
    const side = Math.random() < 0.5 ? -1 : 1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    this.flights.push({
      img,
      x0,
      y0,
      x1,
      y1,
      cx: (x0 + x1) / 2 + (-dy / len) * len * arc * side,
      cy: (y0 + y1) / 2 + (dx / len) * len * arc * side - len * 0.1,
      size0,
      size1,
      t: -delay,
      dur: FEEL.goals.flyTime * (0.9 + Math.random() * 0.2),
      spin: (Math.random() - 0.5) * 6,
      onArrive,
      target,
    });
  }

  /** A burst of screen-space sparkles (arrivals, fireworks). */
  burst(x: number, y: number, colors: string[], count: number, speed = 220, life = 0.7, gravity = 260): void {
    const n = Math.round(count * Math.max(0.3, settings.particleScale()));
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.particles.emit({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: life * (0.7 + Math.random() * 0.6),
        size: 6 + Math.random() * 6,
        endSize: 0.2,
        color: colors[k % colors.length],
        gravity,
        drag: 1.5,
        add: true,
      });
    }
  }

  update(dt: number): void {
    if (!this.busy) {
      if (this.dirty) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.dirty = false;
      }
      return;
    }
    this.dirty = true;
    this.particles.update(dt);
    let n = 0;
    for (const f of this.flights) {
      f.t += dt;
      if (f.target) {
        // Follow the slot if it moved; the curve's control point moves with it.
        const [x, y] = f.target();
        f.cx += (x - f.x1) * 0.5;
        f.cy += (y - f.y1) * 0.5;
        f.x1 = x;
        f.y1 = y;
      }
      if (f.t >= f.dur) {
        f.onArrive?.();
        continue;
      }
      this.flights[n++] = f;
    }
    this.flights.length = n;
    this.draw();
  }

  private spark(): HTMLCanvasElement {
    if (!this.sparkle) {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.3, '#ffffffaa');
      grad.addColorStop(1, '#ffffff00');
      g.fillStyle = grad;
      g.fillRect(0, 0, 32, 32);
      this.sparkle = c;
    }
    return this.sparkle;
  }

  private dotOf(color: string): HTMLCanvasElement {
    let c = this.dot.get(color);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.25, color);
      grad.addColorStop(1, color + '00');
      g.fillStyle = grad;
      g.fillRect(0, 0, 32, 32);
      this.dot.set(color, c);
    }
    return c;
  }

  private draw(): void {
    const ctx = this.ctx;
    const d = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const f of this.flights) {
      if (f.t < 0) continue;
      const p = ease.sineInOut(f.t / f.dur);
      const q = 1 - p;
      const x = q * q * f.x0 + 2 * q * p * f.cx + p * p * f.x1;
      const y = q * q * f.y0 + 2 * q * p * f.cy + p * p * f.y1;
      // Pops up a little at launch, then shrinks into the slot.
      const pop = Math.sin(Math.min(1, f.t / f.dur / 0.3) * Math.PI) * 0.25;
      const size = (f.size0 + (f.size1 - f.size0) * p) * (1 + pop);
      ctx.setTransform(d, 0, 0, d, x * d, y * d);
      ctx.rotate(f.spin * p * 0.3);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35;
      ctx.drawImage(this.spark(), -size * 0.8, -size * 0.8, size * 1.6, size * 1.6);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(f.img, -size / 2, -size / 2, size, size);
    }
    const P = this.particles;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < P.count; i++) {
      if (P.age[i] < 0) continue;
      const t = P.age[i] / P.life[i];
      const s = P.size[i] * (1 + (P.endSize[i] - 1) * t);
      ctx.setTransform(d, 0, 0, d, P.x[i] * d, P.y[i] * d);
      ctx.globalAlpha = 1 - t;
      const style = P.styles[P.style[i]];
      ctx.drawImage(this.dotOf(style.color), -s, -s, s * 2, s * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}
