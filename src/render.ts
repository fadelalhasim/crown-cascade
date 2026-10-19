import { PROP_FLIGHT, type Act, type Board, type ClearEvents, type Pos, type Spawn, type Special } from './board';

type Ctx = CanvasRenderingContext2D;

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

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const SHAPES: ((ctx: Ctx, r: number) => void)[] = [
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
  // gem
  (ctx, r) => {
    ctx.moveTo(-r * 0.55, -r * 0.8);
    ctx.lineTo(r * 0.55, -r * 0.8);
    ctx.lineTo(r * 0.95, -r * 0.15);
    ctx.lineTo(0, r * 0.95);
    ctx.lineTo(-r * 0.95, -r * 0.15);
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

function drawPiece(ctx: Ctx, color: number, r: number): void {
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
    ctx.moveTo(-r * 0.95, -r * 0.15);
    ctx.lineTo(r * 0.95, -r * 0.15);
    ctx.moveTo(-r * 0.3, -r * 0.8);
    ctx.lineTo(-r * 0.4, -r * 0.15);
    ctx.lineTo(0, r * 0.95);
    ctx.lineTo(r * 0.4, -r * 0.15);
    ctx.lineTo(r * 0.3, -r * 0.8);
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

function drawRocket(ctx: Ctx, r: number): void {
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

function drawBomb(ctx: Ctx, r: number, time: number): void {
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
  const spark = r * (0.28 + 0.08 * Math.sin(time * 25));
  ctx.save();
  ctx.translate(r * 0.8, -r * 0.82);
  ctx.rotate(time * 6);
  ctx.fillStyle = '#ffe14a';
  ctx.shadowColor = '#ff9a00';
  ctx.shadowBlur = r * 0.5;
  ctx.beginPath();
  SHAPES[3](ctx, spark);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.18, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawPropeller(ctx: Ctx, r: number, time: number): void {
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

function drawLight(ctx: Ctx, r: number, time: number): void {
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
  ctx.fillStyle = '#fff';
  for (let k = 0; k < 4; k++) {
    const a = time * 1.5 + (k * Math.PI) / 2;
    ctx.save();
    ctx.translate(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
    ctx.beginPath();
    SHAPES[3](ctx, r * (0.14 + 0.05 * Math.sin(time * 6 + k)));
    ctx.fill();
    ctx.restore();
  }
}

/** A golden egg with a shine and a twinkle. */
function drawEgg(ctx: Ctx, r: number, time: number): void {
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
  const tw = r * (0.12 + 0.05 * Math.sin(time * 6));
  ctx.fillStyle = '#ffffff';
  ctx.save();
  ctx.translate(r * 0.42, -r * 0.62);
  ctx.beginPath();
  SHAPES[3](ctx, tw);
  ctx.fill();
  ctx.restore();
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
function drawExit(ctx: Ctx, x: number, y: number, s: number): void {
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
): void {
  const r = size * 0.4;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 0.72, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  if (item) {
    drawEgg(ctx, r, time);
    ctx.restore();
    return;
  }
  switch (special) {
    case 'none':
      drawPiece(ctx, color, r);
      break;
    case 'rocketV':
      ctx.rotate(Math.PI / 2);
      drawRocket(ctx, r);
      break;
    case 'rocketH':
      drawRocket(ctx, r);
      break;
    case 'bomb':
      drawBomb(ctx, r, time);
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

// ------------------------------------------------------------------ renderer

interface Vis {
  x: number;
  y: number;
  vy: number;
  s: number;
  delay: number;
  squash: number;
}
interface Dying {
  color: number;
  special: Special;
  item?: boolean;
  x: number;
  y: number;
  t: number;
  burst: boolean;
}
interface Fx {
  t: number;
  dur: number;
  start?: () => void;
  draw: (ctx: Ctx, p: number) => void;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}
interface CellFx {
  r: number;
  c: number;
  kind: 'box' | 'grass' | 'ice' | 'carpet' | 'chest';
  hp: number;
  t: number;
}

const DIE = 0.24;
const SWAP_SPEED = 10;
const GRAVITY = 70;
const MAX_FALL = 22;

/**
 * Canvas view of a Board. Tiles are tracked by id and glide toward their cell,
 * so the board logic can move tiles instantly and the view catches up.
 */
export class Renderer {
  board: Board | null = null;
  cell = 40;
  selected: Pos | null = null;
  hint: [Pos, Pos] | null = null;
  private readonly ctx: Ctx;
  private dpr = 1;
  private time = 0;
  private shake = 0;
  private vis = new Map<number, Vis>();
  private dying: Dying[] = [];
  private fx: Fx[] = [];
  private particles: Particle[] = [];
  private cellFx: CellFx[] = [];
  private spawnRows = new Map<number, number>();
  private waiters: (() => void)[] = [];

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  setBoard(board: Board): void {
    this.board = board;
    this.vis.clear();
    this.dying = [];
    this.fx = [];
    this.particles = [];
    this.cellFx = [];
    this.spawnRows.clear();
    this.waiters = [];
    this.selected = null;
    this.hint = null;
    for (let r = 0; r < board.rows; r++) {
      for (let c = 0; c < board.cols; c++) {
        const t = board.cells[r][c].tile;
        if (t) this.vis.set(t.id, { x: c, y: r - board.rows - 1 - c * 0.35, vy: 0, s: 1, delay: 0, squash: 0 });
      }
    }
    this.resize();
  }

  resize(): void {
    const b = this.board;
    const parent = this.canvas.parentElement;
    if (!b || !parent) return;
    this.cell = Math.max(16, Math.floor(Math.min(parent.clientWidth / b.cols, parent.clientHeight / b.rows)));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = this.cell * b.cols;
    const h = this.cell * b.rows;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  cellAt(clientX: number, clientY: number): Pos | null {
    const b = this.board;
    if (!b) return null;
    const rect = this.canvas.getBoundingClientRect();
    const c = Math.floor((clientX - rect.left) / this.cell);
    const r = Math.floor((clientY - rect.top) / this.cell);
    return b.inside(r, c) ? [r, c] : null;
  }

  waitSettled(): Promise<void> {
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  addSpawns(spawns: Spawn[]): void {
    for (const s of spawns) this.spawnRows.set(s.id, s.startRow);
  }

  playClear(ev: ClearEvents): void {
    for (const cl of ev.cleared) {
      const v = this.vis.get(cl.id);
      this.vis.delete(cl.id);
      this.dying.push({ color: cl.color, special: cl.special, x: v?.x ?? cl.c, y: v?.y ?? cl.r, t: -cl.delay, burst: false });
    }
    for (const b of ev.boxes) this.cellFx.push({ r: b.r, c: b.c, kind: 'box', hp: b.hp + 1, t: -b.delay });
    for (const g of ev.grass) this.cellFx.push({ r: g.r, c: g.c, kind: 'grass', hp: 1, t: -g.delay });
    for (const i of ev.ice) this.cellFx.push({ r: i.r, c: i.c, kind: 'ice', hp: i.left + 1, t: -i.delay });
    for (const k of ev.carpet) this.cellFx.push({ r: k.r, c: k.c, kind: 'carpet', hp: 1, t: -k.delay });
    for (const k of ev.chests) this.cellFx.push({ r: k.r, c: k.c, kind: 'chest', hp: 1, t: -k.delay });
    for (const cr of ev.created) this.vis.set(cr.tile.id, { x: cr.c, y: cr.r, vy: 0, s: 0, delay: 0.12, squash: 0 });
    for (const a of ev.acts) this.actFx(a);
  }

  /** Golden eggs leaving through an exit: they pop with a gold burst. */
  playCollect(items: { id: number; r: number; c: number }[]): void {
    for (const it of items) {
      const v = this.vis.get(it.id);
      this.vis.delete(it.id);
      this.dying.push({ color: 0, special: 'none', item: true, x: v?.x ?? it.c, y: v?.y ?? it.r, t: 0, burst: false });
      this.ringFx(it.r, it.c, 1.2, 0, 0.2);
    }
  }

  frame(dt: number): void {
    this.time += dt;
    if (!this.board) return;
    this.update(dt);
    this.draw();
    if (this.waiters.length && this.isSettled()) {
      const waiters = this.waiters;
      this.waiters = [];
      waiters.forEach((w) => w());
    }
  }

  // -------------------------------------------------------------- update

  private update(dt: number): void {
    const b = this.board!;
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const t = b.cells[r][c].tile;
        if (!t) continue;
        let v = this.vis.get(t.id);
        if (!v) {
          const start = this.spawnRows.get(t.id);
          this.spawnRows.delete(t.id);
          v = { x: c, y: start ?? r, vy: 0, s: start === undefined ? 0 : 1, delay: 0, squash: 0 };
          this.vis.set(t.id, v);
        }
        if (v.delay > 0) {
          v.delay -= dt;
          continue;
        }
        const dx = c - v.x;
        v.x += Math.sign(dx) * Math.min(Math.abs(dx), SWAP_SPEED * dt);
        if (v.y < r) {
          v.vy = Math.min(v.vy + GRAVITY * dt, MAX_FALL);
          v.y += v.vy * dt;
          if (v.y >= r) {
            v.y = r;
            if (v.vy > 4) v.squash = 1;
            v.vy = 0;
          }
        } else if (v.y > r) {
          v.y = Math.max(r, v.y - SWAP_SPEED * dt);
        }
        v.s += (1 - v.s) * Math.min(1, dt * 14);
        if (1 - v.s < 0.02) v.s = 1;
        v.squash = Math.max(0, v.squash - dt * 6);
      }
    }

    for (const d of this.dying) {
      d.t += dt;
      if (!d.burst && d.t >= 0) {
        d.burst = true;
        const color = d.special === 'none' && !d.item ? PALETTE[d.color % PALETTE.length].main : '#ffe27a';
        this.burst(d.x, d.y, color, d.special === 'none' && !d.item ? 7 : 14);
      }
    }
    this.dying = this.dying.filter((d) => d.t < DIE);

    for (const f of this.fx) {
      const before = f.t;
      f.t += dt;
      if (before < 0 && f.t >= 0) f.start?.();
    }
    this.fx = this.fx.filter((f) => f.t < f.dur);

    for (const p of this.particles) {
      p.life += dt;
      p.vy += 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);

    for (const f of this.cellFx) {
      f.t += dt;
      if (f.t >= 0) {
        const color = { box: '#c27a3a', ice: '#e6f8ff', grass: '#8be35f', carpet: '#e04a63', chest: '#ffd23f' }[f.kind];
        this.burst(f.c, f.r, color, f.kind === 'grass' || f.kind === 'carpet' ? 6 : f.kind === 'chest' ? 22 : 10);
      }
    }
    this.cellFx = this.cellFx.filter((f) => f.t < 0);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  private isSettled(): boolean {
    if (this.dying.length || this.cellFx.length) return false;
    const b = this.board!;
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const t = b.cells[r][c].tile;
        if (!t) continue;
        const v = this.vis.get(t.id);
        if (!v || v.delay > 0 || v.x !== c || v.y !== r || v.s < 1) return false;
      }
    }
    return true;
  }

  private burst(cx: number, cy: number, color: string, n: number): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      this.particles.push({
        x: cx + 0.5,
        y: cy + 0.5,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2,
        life: 0,
        max: 0.4 + Math.random() * 0.3,
        color,
        size: 0.05 + Math.random() * 0.07,
      });
    }
  }

  // -------------------------------------------------------------- effects

  private actFx(a: Act): void {
    const d = a.delay ?? 0;
    switch (a.kind) {
      case 'rocketH':
        this.rocketFx(a.r, a.c, 'h', d);
        break;
      case 'rocketV':
        this.rocketFx(a.r, a.c, 'v', d);
        break;
      case 'cross':
        this.rocketFx(a.r, a.c, 'h', d);
        this.rocketFx(a.r, a.c, 'v', d);
        break;
      case 'bigCross':
        for (let k = -1; k <= 1; k++) {
          this.rocketFx(a.r + k, a.c, 'h', d);
          this.rocketFx(a.r, a.c + k, 'v', d);
        }
        break;
      case 'bomb':
        this.ringFx(a.r, a.c, 2.6, d, 0.5);
        break;
      case 'bigBomb':
        this.ringFx(a.r, a.c, 3.8, d, 0.9);
        break;
      case 'clearAll':
        this.ringFx(a.r, a.c, 9, d, 1);
        this.flashFx(d);
        break;
      case 'propeller':
      case 'tripleProp':
        for (const t of a.targets ?? []) this.propFx([a.r, a.c], t, d);
        break;
      case 'light':
      case 'lightConvert':
        this.beamFx([a.r, a.c], a.targets ?? [], d);
        break;
      case 'hit':
        this.ringFx(a.r, a.c, 0.9, d, 0.25);
        break;
    }
  }

  private center(v: number): number {
    return (v + 0.5) * this.cell;
  }

  private rocketFx(r: number, c: number, dir: 'h' | 'v', delay: number): void {
    const b = this.board!;
    const len = Math.max(b.cols, b.rows) + 1;
    this.fx.push({
      t: -delay,
      dur: len * 0.035 + 0.15,
      draw: (ctx, p) => {
        const dist = Math.min(1, p * 1.2) * len;
        for (const sgn of [-1, 1]) {
          const x0 = this.center(c);
          const y0 = this.center(r);
          const x1 = this.center(dir === 'h' ? c + sgn * dist : c);
          const y1 = this.center(dir === 'h' ? r : r + sgn * dist);
          const g = ctx.createLinearGradient(x0, y0, x1, y1);
          g.addColorStop(0, 'rgba(255, 210, 120, 0)');
          g.addColorStop(1, `rgba(255, 245, 190, ${1 - p * 0.6})`);
          ctx.strokeStyle = g;
          ctx.lineWidth = this.cell * 0.3 * (1 - p * 0.5);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.save();
          ctx.translate(x1, y1);
          if (dir === 'v') ctx.rotate(Math.PI / 2);
          if (sgn < 0) ctx.rotate(Math.PI);
          ctx.scale(0.55, 0.55);
          drawRocket(ctx, this.cell * 0.4);
          ctx.restore();
        }
      },
    });
  }

  private ringFx(r: number, c: number, radius: number, delay: number, shake: number): void {
    this.fx.push({
      t: -delay,
      dur: 0.4,
      start: () => (this.shake = Math.max(this.shake, shake)),
      draw: (ctx, p) => {
        const x = this.center(c);
        const y = this.center(r);
        const rad = (0.3 + p * radius) * this.cell;
        if (p < 0.4) {
          ctx.fillStyle = `rgba(255, 250, 220, ${0.5 - p})`;
          ctx.beginPath();
          ctx.arc(x, y, rad * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = `rgba(255, 220, 140, ${1 - p})`;
        ctx.lineWidth = this.cell * 0.25 * (1 - p);
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.stroke();
      },
    });
  }

  private propFx(from: Pos, to: Pos, delay: number): void {
    this.fx.push({
      t: -delay,
      dur: PROP_FLIGHT,
      draw: (ctx, p) => {
        const x = from[1] + (to[1] - from[1]) * p;
        const y = from[0] + (to[0] - from[0]) * p - Math.sin(p * Math.PI) * 1.4;
        drawTile(ctx, 0, 'propeller', this.center(x), this.center(y), this.cell * (1 + 0.3 * Math.sin(p * Math.PI)), this.time * 3);
      },
    });
  }

  private beamFx(from: Pos, targets: Pos[], delay: number): void {
    this.fx.push({
      t: -delay,
      dur: 0.6,
      draw: (ctx, p) => {
        const alpha = p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7;
        ctx.lineWidth = this.cell * 0.08;
        ctx.lineCap = 'round';
        targets.forEach(([r, c], i) => {
          ctx.strokeStyle = `hsla(${(i * 47 + this.time * 240) % 360}, 100%, 72%, ${alpha})`;
          const mx = (this.center(from[1]) + this.center(c)) / 2 + Math.sin(i * 3.1 + this.time * 30) * this.cell * 0.2;
          const my = (this.center(from[0]) + this.center(r)) / 2 + Math.cos(i * 2.3 + this.time * 30) * this.cell * 0.2;
          ctx.beginPath();
          ctx.moveTo(this.center(from[1]), this.center(from[0]));
          ctx.lineTo(mx, my);
          ctx.lineTo(this.center(c), this.center(r));
          ctx.stroke();
        });
      },
    });
  }

  private flashFx(delay: number): void {
    const b = this.board!;
    this.fx.push({
      t: -delay,
      dur: 0.5,
      draw: (ctx, p) => {
        ctx.fillStyle = `rgba(255, 255, 255, ${(1 - p) * 0.8})`;
        ctx.fillRect(0, 0, b.cols * this.cell, b.rows * this.cell);
      },
    });
  }

  // -------------------------------------------------------------- draw

  private draw(): void {
    const ctx = this.ctx;
    const b = this.board!;
    const s = this.cell;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, b.cols * s, b.rows * s);
    if (this.shake > 0) ctx.translate((Math.random() - 0.5) * this.shake * s * 0.3, (Math.random() - 0.5) * this.shake * s * 0.3);

    const pending = (kind: CellFx['kind']) => {
      const map = new Map<number, number>();
      for (const f of this.cellFx) if (f.kind === kind) map.set(f.r * b.cols + f.c, Math.max(map.get(f.r * b.cols + f.c) ?? 0, f.hp));
      return map;
    };
    const pendingGrass = pending('grass');
    const pendingBox = pending('box');
    const pendingIce = pending('ice');
    const pendingCarpet = pending('carpet');
    const pendingChest = pending('chest');
    const showExits = b.pendingItems > 0 || b.goals.some((g) => g.type === 'items');

    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        if (b.cells[r][c].hole) continue;
        ctx.fillStyle = (r + c) % 2 ? 'rgba(38, 50, 138, 0.86)' : 'rgba(54, 70, 172, 0.86)';
        roundRect(ctx, c * s + 1, r * s + 1, s - 2, s - 2, s * 0.14);
        ctx.fill();
      }
    }
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const i = r * b.cols + c;
        if (b.cells[r][c].carpet && !pendingCarpet.has(i)) drawCarpet(ctx, c * s, r * s, s);
        if (b.cells[r][c].grass || pendingGrass.has(i)) drawGrass(ctx, c * s, r * s, s);
        if (showExits && b.cells[r][c].exit) drawExit(ctx, c * s, r * s, s);
      }
    }

    const hinted = (r: number, c: number) => !!this.hint && this.hint.some(([hr, hc]) => hr === r && hc === c);
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const t = b.cells[r][c].tile;
        if (!t) continue;
        const v = this.vis.get(t.id);
        if (!v || v.delay > 0 || v.y < -1.5) continue;
        let sc = v.s;
        if (hinted(r, c)) sc *= 1 + 0.08 * Math.sin(this.time * 9);
        ctx.save();
        ctx.translate((v.x + 0.5) * s, (v.y + 0.95) * s);
        ctx.scale(sc * (1 + 0.14 * v.squash), sc * (1 - 0.14 * v.squash));
        drawTile(ctx, t.color, t.special, 0, -0.45 * s, s, this.time, t.item);
        ctx.restore();
      }
    }

    for (const d of this.dying) {
      const p = Math.max(0, d.t / DIE);
      const sc = (1 + 0.35 * Math.sin(p * Math.PI)) * (1 - p * p);
      if (sc <= 0) continue;
      ctx.save();
      ctx.globalAlpha = 1 - p * 0.4;
      ctx.translate((d.x + 0.5) * s, (d.y + 0.5) * s);
      ctx.scale(sc, sc);
      drawTile(ctx, d.color, d.special, 0, 0, s, this.time, d.item);
      ctx.restore();
    }

    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const hp = Math.max(b.cells[r][c].box, pendingBox.get(r * b.cols + c) ?? 0);
        const i = r * b.cols + c;
        if (hp > 0 && (b.cells[r][c].chest || pendingChest.has(i))) drawChest(ctx, c * s, r * s, s, hp);
        else if (hp > 0) drawBox(ctx, c * s, r * s, s, hp);
        const ice = Math.max(b.cells[r][c].ice, pendingIce.get(i) ?? 0);
        if (ice > 0) drawIce(ctx, c * s, r * s, s, ice);
      }
    }

    if (this.selected) {
      const [r, c] = this.selected;
      ctx.save();
      ctx.shadowColor = '#fff';
      ctx.shadowBlur = s * 0.3;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = s * 0.07;
      roundRect(ctx, c * s + s * 0.06, r * s + s * 0.06, s * 0.88, s * 0.88, s * 0.18);
      ctx.stroke();
      ctx.restore();
    }

    for (const f of this.fx) if (f.t >= 0) f.draw(ctx, Math.min(1, f.t / f.dur));

    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * s, p.y * s, p.size * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
