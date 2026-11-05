import {
  PALETTE,
  SHAPES as PIECE_SHAPES,
  drawBomb,
  drawBox,
  drawBubble,
  drawJar,
  drawCarpet,
  drawChest,
  drawEgg,
  drawExit,
  drawGrass,
  drawIce,
  drawLight,
  drawPiece,
  drawPropeller,
  drawRocket,
  drawSymbol,
  drawHammer,
  drawArrow,
  drawCannonball,
  roundRect,
  type Ctx,
} from '../art';
import type { Special } from '../board';
import type { Shape } from './particles';
import { settings } from './settings';

/**
 * Offscreen sprite cache. Every tile, obstacle state and particle shape is
 * drawn once (at the current cell size and devicePixelRatio) and then reused
 * with drawImage, instead of rebuilding paths and gradients every frame.
 */

export type Sprite = HTMLCanvasElement;

/** The hammer tool's size (cells): its handle end is the swing pivot. */
export const HAMMER_R = 0.62;

const SPECIAL_INDEX: Record<Special, number> = { none: 1, rocketH: 7, rocketV: 8, bomb: 9, propeller: 10, light: 11 };
const OBSTACLE_INDEX = { box: 0, chest: 1, ice: 2, grass: 3, carpet: 4, exit: 5, bubble: 6, jar: 7 };

/** Tile sprites are this many cells wide, leaving room for glows. */
export const TILE_BOX = 1.7;
/** Plain tiles and eggs need much less room (no glow): a tighter box halves their pixels. */
export const PLAIN_BOX = 1.2;

function canvas(w: number, h: number): Sprite {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

export class Sprites {
  cell = 40;
  dpr = 1;
  private cache = new Map<string, Sprite>();
  /** Hot-path caches by index (no string keys built per frame). */
  private pieces: (Sprite | undefined)[] = [];
  private obstacles: (Sprite | undefined)[] = [];
  private whiteGlow: Sprite | null = null;
  private bgKey = '';
  private bg: Sprite | null = null;

  /** Call when the cell size or pixel ratio changes; drops every cached sprite. */
  setScale(cell: number, dpr: number): void {
    if (cell === this.cell && dpr === this.dpr) return;
    this.cell = cell;
    this.dpr = dpr;
    this.cache.clear();
    this.pieces = [];
    this.obstacles = [];
    this.whiteGlow = null;
    this.bg = null;
    this.bgKey = '';
  }

  get size(): number {
    return this.cache.size;
  }

  /** Names of every cached sprite (for tests and the debug menu). */
  keys(): string[] {
    return [...this.cache.keys()];
  }

  private get(key: string, w: number, h: number, paint: (ctx: Ctx) => void): Sprite {
    let s = this.cache.get(key);
    if (!s) {
      s = canvas(w * this.dpr, h * this.dpr);
      const ctx = s.getContext('2d')!;
      ctx.scale(this.dpr, this.dpr);
      paint(ctx);
      this.cache.set(key, s);
    }
    return s;
  }

  /**
   * A tile body (no animated bits) centered in a TILE_BOX-cell square. With
   * [shadow] its drop shadow is baked in, so a board tile is one drawImage.
   */
  piece(color: number, special: Special, item = false, shadow = false): Sprite {
    // Colorblind symbols are separate variants of the plain tiles, built only when the mode is on.
    const symbol = settings.colorblind && !item && special === 'none';
    const idx = (item ? 0 : special === 'none' ? 1 + (((color % 6) + 6) % 6) : SPECIAL_INDEX[special]) + (shadow ? 12 : 0) + (symbol ? 24 : 0);
    const hit = this.pieces[idx];
    if (hit) return hit;
    const box = this.cell * (item || special === 'none' ? PLAIN_BOX : TILE_BOX);
    const key = (item ? 'egg' : special === 'none' ? `p${color}` : special) + (shadow ? 's' : '') + (symbol ? '-symbol' : '');
    return (this.pieces[idx] = this.get(key, box, box, (ctx) => {
      if (shadow) {
        const s = this.cell;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        ctx.beginPath();
        ctx.ellipse(box / 2, box / 2 + s * 0.45, s * 0.29, s * 0.065, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.translate(box / 2, box / 2);
      const r = this.cell * 0.4;
      if (item) return drawEgg(ctx, r);
      switch (special) {
        case 'none':
          drawPiece(ctx, color, r);
          if (symbol) drawSymbol(ctx, color, r);
          return;
        case 'rocketH':
          return drawRocket(ctx, r);
        case 'rocketV':
          ctx.rotate(Math.PI / 2);
          return drawRocket(ctx, r);
        case 'bomb':
          return drawBomb(ctx, r);
        case 'propeller':
          return drawPropeller(ctx, r, 0);
        case 'light':
          return drawLight(ctx, r, 0);
      }
    }));
  }

  /** Same art at a larger size, for the special that flies (propeller) or charges. */
  shadow(): Sprite {
    const w = this.cell;
    return this.get('shadow', w, w * 0.3, (ctx) => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.beginPath();
      ctx.ellipse(w / 2, w * 0.15, w * 0.29, w * 0.065, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  /** A soft additive glow (press feedback, blast afterglow). */
  glow(color = '#ffffff'): Sprite {
    if (color === '#ffffff' && this.whiteGlow) return this.whiteGlow;
    const w = this.cell * 1.6;
    const s = this.get(`glow${color}`, w, w, (ctx) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, color);
      g.addColorStop(0.35, color + 'aa');
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    if (color === '#ffffff') this.whiteGlow = s;
    return s;
  }

  /** [n]: hits left for crates and ice; for a jar, its colour (0-5). */
  obstacle(kind: 'box' | 'chest' | 'ice' | 'grass' | 'carpet' | 'exit' | 'bubble' | 'jar', n = 1): Sprite {
    const idx = OBSTACLE_INDEX[kind] * 8 + n;
    const hit = this.obstacles[idx];
    if (hit) return hit;
    const s = this.cell;
    return (this.obstacles[idx] = this.get(`${kind}${n}`, s, s, (ctx) => {
      switch (kind) {
        case 'box':
          return drawBox(ctx, 0, 0, s, n);
        case 'chest':
          return drawChest(ctx, 0, 0, s, n);
        case 'ice':
          return drawIce(ctx, 0, 0, s, n);
        case 'grass':
          return drawGrass(ctx, 0, 0, s);
        case 'carpet':
          return drawCarpet(ctx, 0, 0, s);
        case 'exit':
          return drawExit(ctx, 0, 0, s);
        case 'bubble':
          return drawBubble(ctx, 0, 0, s);
        case 'jar':
          return drawJar(ctx, 0, 0, s, n);
      }
    }));
  }

  /** An in-level booster's tool (hammer, arrow, cannonball), centered in a 1.6-cell square. */
  tool(kind: 'hammer' | 'arrow' | 'cannon'): Sprite {
    const box = this.cell * 1.6;
    return this.get(`tool-${kind}`, box, box, (ctx) => {
      ctx.translate(box / 2, box / 2);
      const r = this.cell * (kind === 'hammer' ? HAMMER_R : 0.45);
      if (kind === 'hammer') drawHammer(ctx, r);
      else if (kind === 'arrow') drawArrow(ctx, r);
      else drawCannonball(ctx, r);
    });
  }

  /** Particle sprite: a shape in one color, drawn at a fixed base size. */
  particle(shape: Shape, color: string): Sprite {
    const w = Math.max(12, Math.round(this.cell * 0.5));
    return this.get(`pt${shape}${color}`, w, w, (ctx) => {
      const h = w / 2;
      ctx.translate(h, h);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      switch (shape) {
        case 'circle': {
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h);
          g.addColorStop(0, color);
          g.addColorStop(0.6, color);
          g.addColorStop(1, color + '00');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, h, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'square':
          ctx.fillRect(-h * 0.7, -h * 0.7, h * 1.4, h * 1.4);
          break;
        case 'star':
          ctx.beginPath();
          PIECE_SHAPES[3](ctx, h * 0.95);
          ctx.fill();
          break;
        case 'shard':
          ctx.beginPath();
          ctx.moveTo(0, -h);
          ctx.lineTo(h * 0.55, h * 0.6);
          ctx.lineTo(-h * 0.45, h * 0.85);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.beginPath();
          ctx.moveTo(0, -h);
          ctx.lineTo(h * 0.15, h * 0.2);
          ctx.lineTo(-h * 0.45, h * 0.85);
          ctx.closePath();
          ctx.fill();
          break;
        case 'spark': {
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.25, color);
          g.addColorStop(1, color + '00');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, h, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'ring':
          ctx.lineWidth = h * 0.22;
          ctx.beginPath();
          ctx.arc(0, 0, h * 0.85, 0, Math.PI * 2);
          ctx.stroke();
          break;
        case 'leaf':
          ctx.beginPath();
          ctx.ellipse(0, 0, h * 0.45, h * 0.95, 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(0, 60, 0, 0.45)';
          ctx.lineWidth = h * 0.1;
          ctx.beginPath();
          ctx.moveTo(-h * 0.3, h * 0.7);
          ctx.lineTo(h * 0.3, -h * 0.7);
          ctx.stroke();
          break;
        case 'coin': {
          const g = ctx.createRadialGradient(-h * 0.3, -h * 0.3, 0, 0, 0, h);
          g.addColorStop(0, '#fff6c8');
          g.addColorStop(0.5, '#ffcf3a');
          g.addColorStop(1, '#b07000');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, h * 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#8a5200';
          ctx.lineWidth = h * 0.14;
          ctx.stroke();
          ctx.fillStyle = 'rgba(138, 82, 0, 0.6)';
          ctx.font = `bold ${h * 1.1}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', 0, h * 0.05);
          break;
        }
      }
    });
  }

  /**
   * The static board layer: the cell checkerboard with a soft frame and drop
   * shadow (replacing the CSS filter, which re-rasterised every frame).
   */
  background(holes: boolean[][]): Sprite {
    const rows = holes.length;
    const cols = holes[0]?.length ?? 0;
    const key = `${this.cell}|${this.dpr}|${holes.map((r) => r.map((h) => (h ? 1 : 0)).join('')).join('/')}`;
    if (this.bg && this.bgKey === key) return this.bg;
    const s = this.cell;
    const pad = s * 0.35;
    const c = canvas((cols * s + pad * 2) * this.dpr, (rows * s + pad * 2) * this.dpr);
    const ctx = c.getContext('2d')!;
    ctx.scale(this.dpr, this.dpr);
    ctx.translate(pad, pad);
    // A thick gold frame around the playable cells (dark gold edge, bright gold face), with a drop shadow.
    const frame = (grow: number, color: string, shadow: boolean) => {
      ctx.save();
      if (shadow) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
        ctx.shadowBlur = s * 0.35;
        ctx.shadowOffsetY = s * 0.15;
      }
      ctx.fillStyle = color;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          if (holes[r][col]) continue;
          roundRect(ctx, col * s - grow, r * s - grow, s + 2 * grow, s + 2 * grow, s * 0.22);
          ctx.fill();
        }
      }
      ctx.restore();
    };
    frame(s * 0.13, '#a9640c', true);
    frame(s * 0.09, '#f5b32f', false);
    frame(s * 0.04, '#d8902a', false);
    // Soft periwinkle cells, a checkerboard of two close tones (tiles stand out with their dark outlines).
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (holes[r][col]) continue;
        ctx.fillStyle = (r + col) % 2 ? '#8f9be2' : '#a1acea';
        roundRect(ctx, col * s + 1, r * s + 1, s - 2, s - 2, s * 0.12);
        ctx.fill();
      }
    }
    this.bg = c;
    this.bgKey = key;
    return c;
  }

  /** Padding (in px) around the background sprite. */
  get bgPad(): number {
    return this.cell * 0.35;
  }

  /** Palette color for a tile color index (for shards and floating text). */
  static color(color: number): { main: string; dark: string; light: string } {
    return PALETTE[((color % PALETTE.length) + PALETTE.length) % PALETTE.length];
  }
}
