import type { Special } from './board';
import { PIECE_ART, artImage, drawArt } from './artImages';

/**
 * Tiles, specials, the egg and the one-hit crate are bitmaps from artImages.ts,
 * and each of those functions keeps its own drawing for when the bitmap is not
 * available. Everything else is drawn with Canvas paths.
 * Cached into sprites by feel/sprites.ts.
 */

export type Ctx = CanvasRenderingContext2D;

interface Swatch {
  main: string;
  dark: string;
  light: string;
}

export const PALETTE: Swatch[] = [
  { main: '#ff4d5e', dark: '#9e1028', light: '#ffc2c8' },
  { main: '#3aa0ff', dark: '#0b4fa8', light: '#c8e8ff' },
  { main: '#4cd964', dark: '#16752c', light: '#d2f9da' },
  { main: '#ffd23f', dark: '#b57500', light: '#fff6c4' },
  { main: '#b06bff', dark: '#5a1cad', light: '#ead8ff' },
  { main: '#ff9a3c', dark: '#b04c00', light: '#ffe0c0' },
];

// ------------------------------------------------------------------ shapes

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const SHAPES: ((ctx: Ctx, r: number) => void)[] = [
  // heart
  (ctx, r) => {
    ctx.moveTo(0, r * 0.85);
    ctx.bezierCurveTo(-r * 1.25, r * 0.05, -r * 0.95, -r * 1.0, 0, -r * 0.42);
    ctx.bezierCurveTo(r * 0.95, -r * 1.0, r * 1.25, r * 0.05, 0, r * 0.85);
  },
  // drop
  (ctx, r) => {
    ctx.moveTo(0, -r);
    ctx.bezierCurveTo(r * 0.2, -r * 0.6, r * 0.82, -r * 0.05, r * 0.82, r * 0.28);
    ctx.arc(0, r * 0.28, r * 0.82, 0, Math.PI);
    ctx.bezierCurveTo(-r * 0.82, -r * 0.05, -r * 0.2, -r * 0.6, 0, -r);
  },
  // leaf
  (ctx, r) => {
    ctx.moveTo(-r * 0.85, r * 0.78);
    ctx.bezierCurveTo(-r * 1.05, -r * 0.6, r * 0.2, -r * 1.05, r * 0.88, -r * 0.82);
    ctx.bezierCurveTo(r * 1.05, r * 0.4, -r * 0.2, r * 0.98, -r * 0.85, r * 0.78);
  },
  // star
  (ctx, r) => {
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const rad = k % 2 === 0 ? r : r * 0.5;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad + r * 0.08;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  },
  // gem: a kite-cut crystal (pointed at both ends, so in grayscale it never reads like the heart)
  (ctx, r) => {
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.8, -r * 0.25);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.8, -r * 0.25);
    ctx.closePath();
  },
  // flower
  (ctx, r) => {
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const x = Math.cos(a) * r * 0.5;
      const y = Math.sin(a) * r * 0.5;
      ctx.moveTo(x + r * 0.46, y);
      ctx.arc(x, y, r * 0.46, 0, Math.PI * 2);
    }
  },
];

export function drawPiece(ctx: Ctx, color: number, r: number): void {
  const art = artImage(PIECE_ART[((color % 6) + 6) % 6]);
  if (art) return drawArt(ctx, art, r * 2.3);
  const sw = PALETTE[color % PALETTE.length];
  const shape = SHAPES[color % SHAPES.length];
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.25);
  g.addColorStop(0, sw.light);
  g.addColorStop(0.45, sw.main);
  g.addColorStop(1, sw.dark);
  ctx.beginPath();
  shape(ctx, r);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = sw.dark;
  ctx.lineWidth = r * 0.26;
  ctx.stroke();
  ctx.fillStyle = g;
  ctx.fill();

  ctx.lineCap = 'round';
  if (color % SHAPES.length === 2) {
    ctx.strokeStyle = 'rgba(14, 90, 34, 0.55)';
    ctx.lineWidth = r * 0.09;
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, r * 0.55);
    ctx.quadraticCurveTo(0, r * 0.05, r * 0.62, -r * 0.6);
    ctx.stroke();
  } else if (color % SHAPES.length === 4) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -r * 0.25);
    ctx.lineTo(r * 0.8, -r * 0.25);
    ctx.moveTo(0, -r);
    ctx.lineTo(-r * 0.3, -r * 0.25);
    ctx.lineTo(0, r);
    ctx.lineTo(r * 0.3, -r * 0.25);
    ctx.lineTo(0, -r);
    ctx.stroke();
  } else if (color % SHAPES.length === 5) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#fff1b8';
    ctx.fill();
    ctx.strokeStyle = sw.dark;
    ctx.lineWidth = r * 0.08;
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.4, r * 0.26, r * 0.13, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Colorblind mode: a clear inner symbol per tile type (circle, triangle,
 * square, plus, cross, bar), white with a dark outline so it reads on any
 * body color. Baked into the sprite cache, so it costs nothing per frame.
 */
export function drawSymbol(ctx: Ctx, color: number, r: number): void {
  const k = ((color % 6) + 6) % 6;
  const s = r * 0.26;
  const y = k === 0 ? -r * 0.05 : k === 1 ? r * 0.25 : k === 3 ? r * 0.1 : k === 4 ? -r * 0.2 : 0;
  ctx.save();
  ctx.translate(0, y);
  ctx.beginPath();
  switch (k) {
    case 0:
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      break;
    case 1:
      ctx.moveTo(0, -s * 1.1);
      ctx.lineTo(s * 1.05, s * 0.75);
      ctx.lineTo(-s * 1.05, s * 0.75);
      ctx.closePath();
      break;
    case 2:
      ctx.rect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7);
      break;
    case 3:
      ctx.rect(-s * 0.32, -s, s * 0.64, s * 2);
      ctx.rect(-s, -s * 0.32, s * 2, s * 0.64);
      break;
    case 4:
      ctx.rotate(Math.PI / 4);
      ctx.rect(-s * 0.3, -s * 1.05, s * 0.6, s * 2.1);
      ctx.rect(-s * 1.05, -s * 0.3, s * 2.1, s * 0.6);
      break;
    case 5:
      ctx.rect(-s * 1.05, -s * 0.36, s * 2.1, s * 0.72);
      break;
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = r * 0.12;
  ctx.strokeStyle = 'rgba(20, 16, 40, 0.9)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fill('nonzero');
  ctx.restore();
}

export function drawRocket(ctx: Ctx, r: number): void {
  const art = artImage('rocket');
  if (art) return drawArt(ctx, art, r * 3.1);
  const L = r * 1.05;
  const h = r * 0.4;
  ctx.fillStyle = '#ffc531';
  ctx.strokeStyle = '#8a4b0a';
  ctx.lineWidth = r * 0.08;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, s * h);
    ctx.lineTo(0, s * (h + r * 0.35));
    ctx.lineTo(r * 0.3, s * h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-L, 0);
  ctx.quadraticCurveTo(-L * 0.75, -h * 1.1, -L * 0.45, -h);
  ctx.lineTo(L * 0.45, -h);
  ctx.quadraticCurveTo(L * 0.75, -h * 1.1, L, 0);
  ctx.quadraticCurveTo(L * 0.75, h * 1.1, L * 0.45, h);
  ctx.lineTo(-L * 0.45, h);
  ctx.quadraticCurveTo(-L * 0.75, h * 1.1, -L, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -h, 0, h);
  g.addColorStop(0, '#ffd0d4');
  g.addColorStop(0.45, '#ff3048');
  g.addColorStop(1, '#9c0d22');
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#6e0a18';
  ctx.lineWidth = r * 0.18;
  ctx.stroke();
  ctx.fillStyle = g;
  ctx.fill();
  const band = ctx.createLinearGradient(0, -h, 0, h);
  band.addColorStop(0, '#fff1b0');
  band.addColorStop(1, '#d08a10');
  ctx.fillStyle = band;
  ctx.fillRect(-r * 0.18, -h, r * 0.36, h * 2);
  ctx.fillStyle = '#fff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * L * 0.88, 0);
    ctx.lineTo(s * L * 0.55, -h * 0.45);
    ctx.lineTo(s * L * 0.55, h * 0.45);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawBomb(ctx: Ctx, r: number): void {
  const art = artImage('bomb');
  if (art) return drawArt(ctx, art, r * 2.5);
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.25, -r * 0.5);
  ctx.quadraticCurveTo(r * 0.55, -r * 1.0, r * 0.78, -r * 0.8);
  ctx.stroke();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.2, r * 0.05, 0, r * 0.1, r * 0.9);
  g.addColorStop(0, '#8fa4d6');
  g.addColorStop(0.4, '#2c3763');
  g.addColorStop(1, '#0b1022');
  ctx.beginPath();
  ctx.arc(0, r * 0.12, r * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = '#05070f';
  ctx.lineWidth = r * 0.16;
  ctx.stroke();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = '#4b5578';
  ctx.fillRect(r * 0.08, -r * 0.72, r * 0.34, r * 0.24);
  // A still ember on the fuse tip (no flicker: the board stays calm).
  ctx.fillStyle = '#ff9a2e';
  ctx.beginPath();
  ctx.arc(r * 0.8, -r * 0.82, r * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe08a';
  ctx.beginPath();
  ctx.arc(r * 0.8, -r * 0.82, r * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.18, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

export function drawPropeller(ctx: Ctx, r: number, time: number): void {
  const art = artImage('pinwheel');
  if (art) {
    ctx.save();
    ctx.rotate(time * 3);
    drawArt(ctx, art, r * 2.5);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.rotate(time * 3);
  for (let k = 0; k < 3; k++) {
    ctx.save();
    ctx.rotate((k * Math.PI * 2) / 3);
    const g = ctx.createLinearGradient(0, -r, 0, 0);
    g.addColorStop(0, '#9af6ff');
    g.addColorStop(1, '#1597c9');
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.5, r * 0.28, r * 0.52, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#0b4a66';
    ctx.lineWidth = r * 0.14;
    ctx.stroke();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  const hub = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.02, 0, 0, r * 0.3);
  hub.addColorStop(0, '#fff1b0');
  hub.addColorStop(1, '#e09a10');
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
  ctx.strokeStyle = '#8a4b0a';
  ctx.lineWidth = r * 0.1;
  ctx.stroke();
  ctx.fillStyle = hub;
  ctx.fill();
}

export function drawLight(ctx: Ctx, r: number, time: number): void {
  const art = artImage('light');
  if (art) {
    ctx.save();
    ctx.rotate(time * 2);
    drawArt(ctx, art, r * 2.7);
    ctx.restore();
    return;
  }
  const glow = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 1.25);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
  ctx.fill();
  let body: CanvasGradient;
  if (typeof ctx.createConicGradient === 'function') {
    body = ctx.createConicGradient(time * 2, 0, 0);
    ['#ff4d6d', '#ffb13b', '#ffe94a', '#52e07a', '#3ab6ff', '#b06bff', '#ff4d6d'].forEach((col, i) => body.addColorStop(i / 6, col));
  } else {
    body = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.8);
    body.addColorStop(0, '#ffe94a');
    body.addColorStop(0.5, '#ff4d6d');
    body.addColorStop(1, '#3ab6ff');
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = r * 0.1;
  ctx.stroke();
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.55);
  core.addColorStop(0, 'rgba(255, 255, 255, 1)');
  core.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

// ------------------------------------------------------------------ booster tools

/** The hammer booster: a wooden handle and a steel head, head up (pivot at the handle's end). */
export function drawHammer(ctx: Ctx, r: number): void {
  ctx.lineJoin = 'round';
  roundRect(ctx, -r * 0.12, -r * 0.55, r * 0.24, r * 1.45, r * 0.1);
  const wood = ctx.createLinearGradient(-r * 0.12, 0, r * 0.12, 0);
  wood.addColorStop(0, '#d79a52');
  wood.addColorStop(1, '#8a5222');
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.strokeStyle = '#4e2a0c';
  ctx.lineWidth = r * 0.08;
  ctx.stroke();
  roundRect(ctx, -r * 0.62, -r * 0.95, r * 1.24, r * 0.5, r * 0.12);
  const steel = ctx.createLinearGradient(0, -r * 0.95, 0, -r * 0.45);
  steel.addColorStop(0, '#eef2fa');
  steel.addColorStop(0.5, '#a9b4c8');
  steel.addColorStop(1, '#5d6880');
  ctx.fillStyle = steel;
  ctx.fill();
  ctx.strokeStyle = '#2d3446';
  ctx.lineWidth = r * 0.1;
  ctx.stroke();
}

/** The arrow booster: a golden arrow pointing along +x. */
export function drawArrow(ctx: Ctx, r: number): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#7a4a08';
  ctx.lineWidth = r * 0.22;
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, 0);
  ctx.lineTo(r * 0.45, 0);
  ctx.stroke();
  ctx.strokeStyle = '#ffd25a';
  ctx.lineWidth = r * 0.1;
  ctx.stroke();
  // Head.
  ctx.beginPath();
  ctx.moveTo(r * 0.95, 0);
  ctx.lineTo(r * 0.35, -r * 0.36);
  ctx.lineTo(r * 0.45, 0);
  ctx.lineTo(r * 0.35, r * 0.36);
  ctx.closePath();
  ctx.fillStyle = '#ffe38a';
  ctx.fill();
  ctx.strokeStyle = '#7a4a08';
  ctx.lineWidth = r * 0.08;
  ctx.stroke();
  // Feathers.
  ctx.fillStyle = '#ff6b7a';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, 0);
    ctx.lineTo(-r * 0.9, s * r * 0.32);
    ctx.lineTo(-r * 1.0, s * r * 0.28);
    ctx.lineTo(-r * 0.78, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/** The cannon booster's ball: dark iron with a fixed highlight. */
export function drawCannonball(ctx: Ctx, r: number): void {
  const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.05, 0, 0, r * 0.6);
  g.addColorStop(0, '#8d95ad');
  g.addColorStop(0.5, '#3a4157');
  g.addColorStop(1, '#141824');
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#05070c';
  ctx.lineWidth = r * 0.08;
  ctx.stroke();
}

/** A golden egg with a fixed highlight. */
export function drawEgg(ctx: Ctx, r: number): void {
  const art = artImage('egg');
  if (art) return drawArt(ctx, art, r * 2.3);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.45, r * 0.08, 0, 0, r * 1.1);
  g.addColorStop(0, '#fff6c8');
  g.addColorStop(0.45, '#ffc93c');
  g.addColorStop(1, '#b06a00');
  ctx.beginPath();
  ctx.ellipse(0, r * 0.06, r * 0.66, r * 0.86, 0, 0, Math.PI * 2);
  ctx.lineWidth = r * 0.16;
  ctx.strokeStyle = '#7a4300';
  ctx.stroke();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.22, -r * 0.36, r * 0.14, r * 0.26, -0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** Ice over a locked tile: frosty glass with streaks; double ice is thicker and bluer. */
export function drawIce(ctx: Ctx, x: number, y: number, s: number, layers = 1): void {
  const p = s * 0.04;
  roundRect(ctx, x + p, y + p, s - 2 * p, s - 2 * p, s * 0.16);
  const g = ctx.createLinearGradient(x, y, x + s, y + s);
  g.addColorStop(0, layers > 1 ? 'rgba(200, 236, 255, 0.86)' : 'rgba(225, 248, 255, 0.72)');
  g.addColorStop(1, layers > 1 ? 'rgba(96, 170, 240, 0.72)' : 'rgba(150, 215, 255, 0.5)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = s * 0.05;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.035;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.22, y + s * 0.45);
  ctx.lineTo(x + s * 0.45, y + s * 0.22);
  ctx.moveTo(x + s * 0.55, y + s * 0.82);
  ctx.lineTo(x + s * 0.82, y + s * 0.55);
  ctx.stroke();
  if (layers > 1) {
    // A second frame inside the first: the outer layer breaks first.
    ctx.lineWidth = s * 0.04;
    ctx.strokeStyle = 'rgba(235, 250, 255, 0.9)';
    roundRect(ctx, x + s * 0.16, y + s * 0.16, s * 0.68, s * 0.68, s * 0.12);
    ctx.stroke();
  }
}

/** A soap bubble around a trapped tile: clear in the middle, a pastel rim and one soft highlight. */
export function drawBubble(ctx: Ctx, x: number, y: number, s: number): void {
  const cx = x + s / 2;
  const cy = y + s / 2;
  const r = s * 0.47;
  const g = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.2, cx, cy, r);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
  g.addColorStop(0.6, 'rgba(210, 240, 255, 0.28)');
  g.addColorStop(0.88, 'rgba(170, 150, 255, 0.65)');
  g.addColorStop(1, 'rgba(255, 170, 225, 0.9)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = s * 0.05;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.stroke();
  // The highlight: a curved streak at the top left and a small dot.
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.06;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, Math.PI * 1.08, Math.PI * 1.42);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.arc(cx + r * 0.42, cy + r * 0.45, s * 0.035, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A clay jar glazed in one tile colour (or plain clay for -1), with that colour's tile symbol
 * on its belly so it reads without colour too.
 */
export function drawJar(ctx: Ctx, x: number, y: number, s: number, color: number): void {
  const sw = color >= 0 ? PALETTE[color % PALETTE.length] : { main: '#d9a066', dark: '#8a5326', light: '#f4d3a8' };
  const cx = x + s / 2;
  const top = y + s * 0.12;
  const bot = y + s * 0.92;
  // Body: wide belly, narrow neck.
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.17, top + s * 0.08);
  ctx.bezierCurveTo(cx - s * 0.5, top + s * 0.25, cx - s * 0.46, bot, cx - s * 0.2, bot);
  ctx.lineTo(cx + s * 0.2, bot);
  ctx.bezierCurveTo(cx + s * 0.46, bot, cx + s * 0.5, top + s * 0.25, cx + s * 0.17, top + s * 0.08);
  ctx.closePath();
  const g = ctx.createLinearGradient(x, 0, x + s, 0);
  g.addColorStop(0, sw.light);
  g.addColorStop(0.45, sw.main);
  g.addColorStop(1, sw.dark);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = s * 0.04;
  ctx.strokeStyle = sw.dark;
  ctx.stroke();
  // Rim.
  roundRect(ctx, cx - s * 0.22, top, s * 0.44, s * 0.11, s * 0.05);
  ctx.fillStyle = sw.light;
  ctx.fill();
  ctx.stroke();
  // A pale band with the colour's symbol.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(cx, y + s * 0.6, s * 0.18, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  if (color >= 0) {
    ctx.save();
    ctx.translate(cx, y + s * 0.6);
    ctx.fillStyle = sw.dark;
    ctx.strokeStyle = sw.dark;
    drawSymbol(ctx, color, s * 0.42);
    ctx.restore();
  }
}

/** Royal carpet under a cell: red velvet with a gold trim. */
export function drawCarpet(ctx: Ctx, x: number, y: number, s: number): void {
  const p = s * 0.03;
  const g = ctx.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, '#d8344f');
  g.addColorStop(1, '#8e1830');
  roundRect(ctx, x + p, y + p, s - 2 * p, s - 2 * p, s * 0.12);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#f6c552';
  ctx.lineWidth = s * 0.04;
  roundRect(ctx, x + s * 0.11, y + s * 0.11, s * 0.78, s * 0.78, s * 0.08);
  ctx.stroke();
  ctx.fillStyle = 'rgba(246, 197, 82, 0.55)';
  ctx.beginPath();
  const cx = x + s / 2;
  const cy = y + s / 2;
  const d = s * 0.13;
  ctx.moveTo(cx, cy - d);
  ctx.lineTo(cx + d, cy);
  ctx.lineTo(cx, cy + d);
  ctx.lineTo(cx - d, cy);
  ctx.closePath();
  ctx.fill();
}

/** Treasure chest: dark wood with gold bands; each lost hit adds a crack. */
export function drawChest(ctx: Ctx, x: number, y: number, s: number, hp: number): void {
  const p = s * 0.06;
  const w = s - 2 * p;
  const g = ctx.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, '#9a5a2c');
  g.addColorStop(1, '#5a2e12');
  roundRect(ctx, x + p, y + p, w, w, s * 0.14);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#3a1c08';
  ctx.lineWidth = s * 0.05;
  ctx.stroke();
  // Lid line and gold bands.
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(x + p, y + p + w * 0.36, w, w * 0.08);
  for (const f of [0.16, 0.76]) ctx.fillRect(x + p + w * f, y + p, w * 0.08, w);
  // Lock.
  roundRect(ctx, x + s * 0.4, y + s * 0.38, s * 0.2, s * 0.22, s * 0.04);
  ctx.fillStyle = '#ffd96b';
  ctx.fill();
  ctx.strokeStyle = '#8a5a12';
  ctx.lineWidth = s * 0.025;
  ctx.stroke();
  ctx.fillStyle = '#5a3a08';
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s * 0.47, s * 0.03, 0, Math.PI * 2);
  ctx.fill();
  // Cracks after hits (3 hits open it).
  ctx.strokeStyle = 'rgba(30, 12, 2, 0.8)';
  ctx.lineWidth = s * 0.03;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (hp <= 2) {
    ctx.moveTo(x + s * 0.3, y + s * 0.62);
    ctx.lineTo(x + s * 0.36, y + s * 0.74);
    ctx.lineTo(x + s * 0.3, y + s * 0.86);
  }
  if (hp <= 1) {
    ctx.moveTo(x + s * 0.7, y + s * 0.14);
    ctx.lineTo(x + s * 0.64, y + s * 0.24);
    ctx.lineTo(x + s * 0.72, y + s * 0.32);
  }
  ctx.stroke();
}

/** A small arrow under an exit cell, where golden eggs leave the board. */
export function drawExit(ctx: Ctx, x: number, y: number, s: number): void {
  const cx = x + s / 2;
  const by = y + s - s * 0.06;
  const w = s * 0.14;
  ctx.strokeStyle = '#ffe27a';
  ctx.lineWidth = s * 0.05;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - w, by - w * 0.6);
  ctx.lineTo(cx, by);
  ctx.lineTo(cx + w, by - w * 0.6);
  ctx.stroke();
}

/** Draws a tile centered on (cx, cy) inside a cell of the given size. */
export function drawTile(
  ctx: Ctx,
  color: number,
  special: Special,
  cx: number,
  cy: number,
  size: number,
  time: number,
  item = false,
  symbols = false,
): void {
  const r = size * 0.4;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 0.72, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  if (item) {
    drawEgg(ctx, r);
    ctx.restore();
    return;
  }
  switch (special) {
    case 'none':
      drawPiece(ctx, color, r);
      if (symbols) drawSymbol(ctx, color, r);
      break;
    case 'rocketV':
      ctx.rotate(Math.PI / 2);
      drawRocket(ctx, r);
      break;
    case 'rocketH':
      drawRocket(ctx, r);
      break;
    case 'bomb':
      drawBomb(ctx, r);
      break;
    case 'propeller':
      drawPropeller(ctx, r, time);
      break;
    case 'light':
      drawLight(ctx, r, time);
      break;
  }
  ctx.restore();
}

export function drawBox(ctx: Ctx, x: number, y: number, s: number, hp: number): void {
  const art = hp < 2 ? artImage('thornKnot') : null;
  if (art) {
    ctx.save();
    ctx.translate(x + s / 2, y + s / 2);
    drawArt(ctx, art, s * 0.98);
    ctx.restore();
    return;
  }
  const p = s * 0.05;
  const w = s - 2 * p;
  const g = ctx.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, '#eeb366');
  g.addColorStop(1, '#a8622a');
  roundRect(ctx, x + p, y + p, w, w, s * 0.12);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#5e3110';
  ctx.lineWidth = s * 0.06;
  ctx.stroke();
  ctx.save();
  roundRect(ctx, x + p, y + p, w, w, s * 0.12);
  ctx.clip();
  ctx.strokeStyle = 'rgba(94, 49, 16, 0.55)';
  ctx.lineWidth = s * 0.035;
  ctx.beginPath();
  for (const f of [1 / 3, 2 / 3]) {
    ctx.moveTo(x + p, y + p + w * f);
    ctx.lineTo(x + p + w, y + p + w * f);
  }
  ctx.moveTo(x + p + w * 0.12, y + p + w * 0.88);
  ctx.lineTo(x + p + w * 0.88, y + p + w * 0.12);
  ctx.stroke();
  if (hp >= 2) {
    for (const f of [0.18, 0.68]) {
      ctx.fillStyle = '#a3afc2';
      ctx.fillRect(x + p + w * f, y + p, w * 0.14, w);
      ctx.strokeStyle = '#4b5568';
      ctx.lineWidth = s * 0.025;
      ctx.strokeRect(x + p + w * f, y + p, w * 0.14, w);
      ctx.fillStyle = '#4b5568';
      for (const v of [0.15, 0.85]) {
        ctx.beginPath();
        ctx.arc(x + p + w * (f + 0.07), y + p + w * v, s * 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

export function drawGrass(ctx: Ctx, x: number, y: number, s: number): void {
  const p = s * 0.04;
  const g = ctx.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, '#86e35c');
  g.addColorStop(1, '#3f9a2c');
  roundRect(ctx, x + p, y + p, s - 2 * p, s - 2 * p, s * 0.14);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#b4f58a';
  ctx.lineWidth = s * 0.035;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [fx, fy] of [
    [0.2, 0.3],
    [0.7, 0.22],
    [0.45, 0.6],
    [0.82, 0.72],
    [0.18, 0.8],
  ]) {
    const bx = x + s * fx;
    const by = y + s * fy;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - s * 0.04, by - s * 0.1);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + s * 0.04, by - s * 0.09);
  }
  ctx.stroke();
}
