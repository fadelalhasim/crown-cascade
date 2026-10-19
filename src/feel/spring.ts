/**
 * Damped springs (mass 1): a = −k·(x − target) − c·v. Used for settling,
 * wobble, jiggles, drag smoothing, ripples and UI bounces. Integrated with
 * semi-implicit Euler in fixed sub-steps so it stays stable at any frame
 * rate. Lower damping → more wobble; critical damping is c = 2·√k.
 */

export interface SpringParams {
  stiffness: number;
  damping: number;
}

/** Largest integration step (seconds); smaller sub-steps keep stiff springs stable. */
const MAX_STEP = 1 / 240;
/** Below these the spring counts as settled. */
const REST_X = 1e-3;
const REST_V = 1e-2;

/** Result slot so stepping a spring allocates nothing. */
export const out = { x: 0, v: 0 };

/**
 * Advances one spring value by [dt] seconds; writes the new position and
 * velocity to `out` and returns true while it is still moving.
 */
export function stepSpring(x: number, v: number, target: number, p: SpringParams, dt: number): boolean {
  const k = p.stiffness;
  const c = p.damping;
  let t = dt;
  while (t > 1e-9) {
    const h = t < MAX_STEP ? t : MAX_STEP;
    v += (-k * (x - target) - c * v) * h;
    x += v * h;
    t -= h;
  }
  if (!Number.isFinite(x) || !Number.isFinite(v)) {
    x = target;
    v = 0;
  }
  const moving = Math.abs(x - target) > REST_X || Math.abs(v) > REST_V;
  out.x = moving ? x : target;
  out.v = moving ? v : 0;
  return moving;
}

/** A standalone spring value (for UI and anything outside the tile hot path). */
export class Spring {
  v = 0;
  constructor(
    public x: number,
    public target: number,
    public params: SpringParams,
  ) {}

  /** Kicks the value with a velocity (a bounce). */
  impulse(dv: number): void {
    this.v += dv;
  }

  update(dt: number): boolean {
    const moving = stepSpring(this.x, this.v, this.target, this.params, dt);
    this.x = out.x;
    this.v = out.v;
    return moving;
  }
}
