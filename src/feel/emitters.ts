import { FEEL } from './feelConfig';
import type { Emit, Particles, Shape } from './particles';
import { settings } from './settings';

/**
 * Named particle effects. Positions are cell coordinates (a cell's center is
 * c + 0.5). One Emit object is reused for every particle, so emitting
 * allocates nothing. Counts scale with the quality tier and an intensity.
 */
export class Emitters {
  private e: Emit = { x: 0, y: 0, life: 1, size: 0.1, color: '#fff' };
  /** Extra intensity (cascades push it above 1). */
  intensity = 1;

  constructor(private readonly p: Particles) {}

  /** Tier- and intensity-scaled count; fractions round randomly so small counts still vary. */
  private n(base: number): number {
    const v = base * settings.particleScale() * this.intensity;
    const whole = Math.floor(v);
    return whole + (Math.random() < v - whole ? 1 : 0);
  }

  private reset(x: number, y: number, color: string, shape: Shape): Emit {
    const e = this.e;
    e.x = x;
    e.y = y;
    e.vx = 0;
    e.vy = 0;
    e.color = color;
    e.color2 = undefined;
    e.shape = shape;
    e.gravity = FEEL.particles.gravity;
    e.drag = 0;
    e.rot = Math.random() * Math.PI * 2;
    e.spin = 0;
    e.alpha = 1;
    e.add = false;
    e.delay = 0;
    e.stretch = 0;
    e.endSize = 0.2;
    return e;
  }

  private radial(e: Emit, speedMin: number, speedMax: number, up = 0): void {
    const a = Math.random() * Math.PI * 2;
    const sp = speedMin + Math.random() * (speedMax - speedMin);
    e.vx = Math.cos(a) * sp;
    e.vy = Math.sin(a) * sp - up;
  }

  /** Color shards flying out of a popped tile. */
  shards(x: number, y: number, color: string, dark: string, count = FEEL.match.shards, power = 1): void {
    for (let k = this.n(count); k > 0; k--) {
      const e = this.reset(x, y, k % 3 ? color : dark, 'shard');
      this.radial(e, 3 * power, 7 * power, 2.5);
      e.life = 0.45 + Math.random() * 0.3;
      e.size = 0.16 + Math.random() * 0.12;
      e.endSize = 0.35;
      e.gravity = 20;
      e.spin = (Math.random() - 0.5) * 18;
      this.p.emit(e);
    }
  }

  /** Twinkling additive stars. */
  sparkles(x: number, y: number, color: string, count = FEEL.match.sparkles, spread = 2.5): void {
    for (let k = this.n(count); k > 0; k--) {
      const e = this.reset(x + (Math.random() - 0.5) * 0.4, y + (Math.random() - 0.5) * 0.4, color, 'star');
      this.radial(e, 0.6, spread, 1);
      e.life = 0.35 + Math.random() * 0.3;
      e.size = 0.12 + Math.random() * 0.12;
      e.endSize = 0;
      e.gravity = 2;
      e.drag = 2.5;
      e.spin = (Math.random() - 0.5) * 8;
      e.add = true;
      this.p.emit(e);
    }
  }

  /** A soft expanding glow (always shown, even on low quality). */
  flash(x: number, y: number, size = 0.9, color = '#ffffff', life = FEEL.match.flashTime, alpha = 0.85): void {
    const e = this.reset(x, y, color, 'spark');
    e.life = life;
    e.size = size;
    e.endSize = 2.2;
    e.gravity = 0;
    e.alpha = alpha;
    e.add = true;
    this.p.emit(e);
  }

  /** An expanding ring; [radius] in cells at the end of its life. */
  ring(x: number, y: number, radius = FEEL.match.ringRadius, color = '#ffffff', life = FEEL.match.ringTime, alpha = 0.8): void {
    const e = this.reset(x, y, color, 'ring');
    e.life = life;
    e.size = 0.3;
    e.endSize = (radius * 2) / 0.3;
    e.gravity = 0;
    e.alpha = alpha;
    e.add = true;
    this.p.emit(e);
  }

  /** Fast streaks (rocket trails, explosions). */
  sparks(x: number, y: number, color: string, count: number, speed = 8, dirX = 0, dirY = 0, cone = Math.PI * 2): void {
    const base = Math.atan2(dirY, dirX);
    for (let k = this.n(count); k > 0; k--) {
      const e = this.reset(x, y, color, 'spark');
      const a = dirX || dirY ? base + (Math.random() - 0.5) * cone : Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      e.vx = Math.cos(a) * sp;
      e.vy = Math.sin(a) * sp;
      e.life = 0.2 + Math.random() * 0.25;
      e.size = 0.12 + Math.random() * 0.1;
      e.endSize = 0.1;
      e.gravity = 6;
      e.drag = 3;
      e.stretch = 0.6;
      e.add = true;
      this.p.emit(e);
    }
  }

  /** Smoke/dust puffs (normal blending, low alpha). */
  dust(x: number, y: number, color: string, count: number, size = 0.4): void {
    for (let k = this.n(count); k > 0; k--) {
      const e = this.reset(x + (Math.random() - 0.5) * 0.5, y + (Math.random() - 0.5) * 0.5, color, 'circle');
      this.radial(e, 0.3, 1.4, 0.6);
      e.life = 0.45 + Math.random() * 0.35;
      e.size = size * (0.7 + Math.random() * 0.6);
      e.endSize = 2;
      e.gravity = -1;
      e.drag = 2;
      e.alpha = 0.45;
      this.p.emit(e);
    }
  }

  // ----------------------------------------------------------- tile personalities

  /** Heart: a soft puff of round, slow, floaty bits. */
  puff(x: number, y: number, color: string, light: string): void {
    for (let k = this.n(9); k > 0; k--) {
      const e = this.reset(x, y, k % 2 ? color : light, 'circle');
      this.radial(e, 0.8, 2.6, 0.8);
      e.life = 0.38 + Math.random() * 0.2;
      e.size = 0.2 + Math.random() * 0.14;
      e.endSize = 1.6;
      e.gravity = -2;
      e.drag = 3.5;
      e.alpha = 0.75;
      this.p.emit(e);
    }
  }

  /** Drop: droplets fly up and fall, plus a flat ripple. */
  splash(x: number, y: number, color: string, light: string): void {
    for (let k = this.n(9); k > 0; k--) {
      const e = this.reset(x + (Math.random() - 0.5) * 0.3, y, k % 3 ? color : light, 'circle');
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = 3 + Math.random() * 4;
      e.vx = Math.cos(a) * sp;
      e.vy = Math.sin(a) * sp;
      e.life = 0.45 + Math.random() * 0.2;
      e.size = 0.1 + Math.random() * 0.1;
      e.endSize = 0.5;
      e.gravity = 26;
      e.stretch = 0.25;
      this.p.emit(e);
    }
    this.ring(x, y + 0.2, 0.6, light, 0.25, 0.6);
  }

  /** Leaf: a spinning burst of leaves. */
  spinBurst(x: number, y: number, color: string, dark: string): void {
    for (let k = this.n(7); k > 0; k--) {
      const e = this.reset(x, y, k % 2 ? color : dark, 'leaf');
      const a = (k / 7) * Math.PI * 2;
      e.vx = Math.cos(a) * 4 + Math.sin(a) * 2;
      e.vy = Math.sin(a) * 4 - Math.cos(a) * 2 - 1.5;
      e.life = 0.5 + Math.random() * 0.2;
      e.size = 0.18;
      e.endSize = 0.6;
      e.gravity = 8;
      e.drag = 2;
      e.spin = 14 * (k % 2 ? 1 : -1);
      this.p.emit(e);
    }
  }

  /** Star: dissolves into twinkling sparkles that drift up. */
  dissolve(x: number, y: number, color: string, light: string): void {
    for (let k = this.n(12); k > 0; k--) {
      const e = this.reset(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.6, k % 3 ? light : color, 'star');
      e.vx = (Math.random() - 0.5) * 1.6;
      e.vy = -0.8 - Math.random() * 1.8;
      e.life = 0.45 + Math.random() * 0.3;
      e.size = 0.1 + Math.random() * 0.12;
      e.endSize = 0;
      e.gravity = -1;
      e.drag = 1.5;
      e.spin = (Math.random() - 0.5) * 10;
      e.add = true;
      e.delay = Math.random() * 0.08;
      this.p.emit(e);
    }
  }

  /** Gem: crisp, fast shards. */
  shatter(x: number, y: number, color: string, dark: string): void {
    this.shards(x, y, color, dark, 9, 1.45);
    this.sparks(x, y, '#ffffff', 3, 6);
  }

  /** Flower: petals scatter (the tile itself splits in two halves in the renderer). */
  petals(x: number, y: number, color: string, light: string): void {
    for (let k = this.n(8); k > 0; k--) {
      const e = this.reset(x, y, k % 2 ? color : light, 'leaf');
      this.radial(e, 1.5, 3.5, 1.2);
      e.life = 0.55 + Math.random() * 0.25;
      e.size = 0.15 + Math.random() * 0.05;
      e.endSize = 0.7;
      e.gravity = 5;
      e.drag = 2.4;
      e.spin = (Math.random() - 0.5) * 12;
      this.p.emit(e);
    }
  }

  // ----------------------------------------------------------- obstacles

  /** Wood crate: splinters and a dust puff. */
  splinters(x: number, y: number, broke: boolean): void {
    for (let k = this.n(broke ? FEEL.obstacles.splinters : 4); k > 0; k--) {
      const e = this.reset(x, y, k % 2 ? '#c98a4b' : '#8a5426', 'shard');
      this.radial(e, 2.5, 6.5, 3);
      e.life = 0.5 + Math.random() * 0.3;
      e.size = 0.12 + Math.random() * 0.1;
      e.endSize = 0.6;
      e.gravity = 22;
      e.spin = (Math.random() - 0.5) * 22;
      this.p.emit(e);
    }
    this.dust(x, y, '#e8d0a8', broke ? 4 : 2);
  }

  /** Grass: leaves that flutter down. */
  leaves(x: number, y: number): void {
    for (let k = this.n(FEEL.obstacles.leaves); k > 0; k--) {
      const e = this.reset(x, y, k % 2 ? '#6fd44a' : '#3f9a2c', 'leaf');
      this.radial(e, 1, 3.5, 3.2);
      e.life = 0.7 + Math.random() * 0.4;
      e.size = 0.16 + Math.random() * 0.08;
      e.endSize = 0.7;
      e.gravity = 7;
      e.drag = 1.8;
      e.spin = (Math.random() - 0.5) * 10;
      this.p.emit(e);
    }
  }

  /** Ice: a crack burst on the outer layer, a full shatter on the last one. */
  ice(x: number, y: number, final: boolean): void {
    const n = final ? FEEL.obstacles.iceShards : 4;
    for (let k = this.n(n); k > 0; k--) {
      const e = this.reset(x, y, k % 2 ? '#e6f8ff' : '#8fd0ff', 'shard');
      this.radial(e, 2.5, final ? 7 : 4, 2);
      e.life = 0.4 + Math.random() * 0.3;
      e.size = 0.14 + Math.random() * 0.12;
      e.endSize = 0.4;
      e.gravity = 18;
      e.spin = (Math.random() - 0.5) * 20;
      e.alpha = 0.9;
      this.p.emit(e);
    }
    this.sparkles(x, y, '#ffffff', final ? 4 : 2, 2);
    this.flash(x, y, final ? 0.9 : 0.6, '#d8f4ff', 0.16, final ? 0.8 : 0.5);
  }

  /** Golden egg collected: it cracks open in gold. */
  gold(x: number, y: number): void {
    this.sparkles(x, y, '#ffe27a', FEEL.obstacles.eggSparkles, 4);
    this.ring(x, y, 1.3, '#ffd23f', 0.4, 0.9);
    this.flash(x, y, 1.1, '#fff2b0', 0.25);
    for (let k = this.n(6); k > 0; k--) {
      const e = this.reset(x, y, '#ffc93c', 'shard');
      this.radial(e, 3, 6, 3);
      e.life = 0.5;
      e.size = 0.2;
      e.endSize = 0.4;
      e.gravity = 20;
      e.spin = (Math.random() - 0.5) * 14;
      this.p.emit(e);
    }
  }

  /** Carpet spreading: a few cloth flecks and a gold glint. */
  carpet(x: number, y: number): void {
    for (let k = this.n(4); k > 0; k--) {
      const e = this.reset(x, y, k % 2 ? '#e04a63' : '#f6c552', 'square');
      this.radial(e, 0.8, 2.4, 1.5);
      e.life = 0.4 + Math.random() * 0.2;
      e.size = 0.1;
      e.endSize = 0.3;
      e.gravity = 6;
      e.spin = (Math.random() - 0.5) * 12;
      this.p.emit(e);
    }
  }

  /** Treasure chest bursting open: coins fly up, gold sparkles. */
  coins(x: number, y: number, count = FEEL.obstacles.chestCoins): void {
    for (let k = Math.max(3, this.n(count)); k > 0; k--) {
      const e = this.reset(x, y, '#ffcf3a', 'coin');
      e.vx = (Math.random() - 0.5) * 5;
      e.vy = -6 - Math.random() * 4;
      e.life = 0.8 + Math.random() * 0.3;
      e.size = 0.32;
      e.endSize = 0.8;
      e.gravity = 16;
      e.spin = (Math.random() - 0.5) * 10;
      e.rot = 0;
      this.p.emit(e);
    }
    this.sparkles(x, y, '#ffe27a', 8, 4);
    this.flash(x, y, 1.2, '#fff2b0', 0.25);
  }
}
