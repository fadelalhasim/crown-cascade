import { drawPiece, roundRect, type Ctx } from './art';

/** The game's icon background color (also the splash and WebView background). */
export const ICON_BG = '#2d3fa6';

/**
 * The app icon, drawn from the game's own art: a star tile under a crown.
 * Used to render the web app icons and the Android launcher icons and splash
 * (never shipped as a hand-made image).
 *
 *  - 'rounded'    rounded-square tile with background (web app icon)
 *  - 'square'     full-bleed background, art inside the maskable safe zone
 *  - 'round'      circle with background (legacy Android round icon)
 *  - 'foreground' transparent, art inside Android's adaptive-icon safe zone
 */
export function drawAppIcon(ctx: Ctx, S: number, kind: 'rounded' | 'square' | 'round' | 'foreground'): void {
  ctx.save();
  if (kind !== 'foreground') {
    ctx.fillStyle = ICON_BG;
    if (kind === 'rounded') {
      roundRect(ctx, 0, 0, S, S, S * 0.22);
      ctx.fill();
    } else if (kind === 'round') {
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
      ctx.fill();
    } else ctx.fillRect(0, 0, S, S);
  }
  // Adaptive foregrounds keep their art inside the central 66/108 circle; maskable icons inside 80%.
  const k = kind === 'foreground' ? 0.56 : kind === 'square' ? 0.78 : kind === 'round' ? 0.86 : 1;
  ctx.translate(S / 2, S * (0.5 + 0.06 * k));
  ctx.scale(k, k);
  drawPiece(ctx, 3, S * 0.3);
  ctx.translate(0, -S * 0.36);
  const w = S * 0.3;
  const h = S * 0.17;
  ctx.beginPath();
  ctx.moveTo(-w, h / 2);
  ctx.lineTo(-w, -h / 2);
  ctx.lineTo(-w / 2, 0);
  ctx.lineTo(0, -h * 0.75);
  ctx.lineTo(w / 2, 0);
  ctx.lineTo(w, -h / 2);
  ctx.lineTo(w, h / 2);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = S * 0.025;
  ctx.strokeStyle = '#7a4300';
  ctx.stroke();
  ctx.fillStyle = '#ffc93c';
  ctx.fill();
  ctx.restore();
}
