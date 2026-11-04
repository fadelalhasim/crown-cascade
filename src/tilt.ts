/**
 * The room on the home screen turns a little with the phone (or a finger drag), so the
 * stacked sides drawn by areaSvg shift like real depth. It writes four CSS variables on the
 * container and only runs while something is moving: no frame loop when the room is still.
 */
export interface TiltOptions {
  /** True while the room is on screen. */
  visible: () => boolean;
  /** True when motion should stay still (reduced-motion setting). */
  still: () => boolean;
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** The CSS values for a turn of (x, y), each in -1..1. Exported for tests. */
export function tiltVars(x: number, y: number): Record<string, string> {
  return {
    '--dx': `${(1.1 - x * 1.5).toFixed(3)}px`,
    '--dy': `${(-0.8 - y * 1.1).toFixed(3)}px`,
    '--px': `${(x * 5).toFixed(2)}px`,
    '--py': `${(y * 3).toFixed(2)}px`,
  };
}

export function attachTilt(el: HTMLElement, opts: TiltOptions): { nudge(nx: number, ny: number): void } {
  let x = 0;
  let y = 0;
  let tx = 0;
  let ty = 0;
  let raf = 0;
  let base: [number, number] | null = null;
  let drag: [number, number] | null = null;
  let dragging = false;

  const paint = () => {
    const v = tiltVars(x, y);
    for (const k in v) el.style.setProperty(k, v[k]);
  };
  const step = () => {
    raf = 0;
    x += (tx - x) * 0.18;
    y += (ty - y) * 0.18;
    if (Math.abs(tx - x) < 0.002 && Math.abs(ty - y) < 0.002) {
      x = tx;
      y = ty;
    } else raf = requestAnimationFrame(step);
    paint();
  };
  const aim = (nx: number, ny: number) => {
    if (opts.still() || !opts.visible()) {
      nx = 0;
      ny = 0;
    }
    tx = clamp(nx);
    ty = clamp(ny);
    if (!raf) raf = requestAnimationFrame(step);
  };

  el.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY];
    dragging = true;
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging || !drag) return;
    aim((e.clientX - drag[0]) / 120, (e.clientY - drag[1]) / 160);
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    drag = null;
    aim(0, 0);
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', release);

  window.addEventListener('deviceorientation', (e) => {
    if (dragging || e.gamma == null || e.beta == null) return;
    if (!base) base = [e.gamma, e.beta];
    // Let the neutral pose follow slowly, so holding the phone at any angle settles back to centre.
    base[0] += (e.gamma - base[0]) * 0.01;
    base[1] += (e.beta - base[1]) * 0.01;
    aim((e.gamma - base[0]) / 18, (e.beta - base[1]) / 24);
  });
  paint();
  return {
    /** A tap: the room leans toward the touched spot for a moment, then settles back. */
    nudge(nx: number, ny: number) {
      if (dragging) return;
      aim(nx * 0.7, ny * 0.5);
      window.setTimeout(() => !dragging && aim(0, 0), 260);
    },
  };
}
