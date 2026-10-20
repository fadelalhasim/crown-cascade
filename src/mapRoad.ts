/**
 * The map's road: a smooth curve through the level nodes (Catmull-Rom turned
 * into cubic Béziers), built once per map render as SVG paths so the static
 * layer costs nothing per frame.
 */

export type Pt = [number, number];

/** One cubic segment from pts[i] to pts[i + 1] (control points from the neighbors). */
function seg(pts: Pt[], i: number, tension = 0.5): string {
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(pts.length - 1, i + 2)];
  const k = tension / 3;
  const c1: Pt = [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k];
  const c2: Pt = [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
  return `C${r(c1[0])} ${r(c1[1])} ${r(c2[0])} ${r(c2[1])} ${r(p2[0])} ${r(p2[1])}`;
}

const r = (v: number) => Math.round(v * 10) / 10;

/**
 * SVG path data through pts[from..to] (inclusive), following the same curve
 * the whole road uses, so partial paths sit exactly on top of it.
 */
export function roadPath(pts: Pt[], from = 0, to = pts.length - 1): string {
  from = Math.max(0, from);
  to = Math.min(pts.length - 1, to);
  if (to <= from) return '';
  let d = `M${r(pts[from][0])} ${r(pts[from][1])}`;
  for (let i = from; i < to; i++) d += seg(pts, i);
  return d;
}
