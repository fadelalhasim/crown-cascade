import type { LevelDef, Special } from './board';
import { settings } from './feel/settings';
import type { Game } from './game';
import type { Renderer } from './render';
import type { Sfx } from './audio';
import { Rng } from './rng';

/**
 * Debug menu (open with ?debug in the URL, always available in dev):
 * effects sandbox, live stats overlay, time-scale, stress test and feel
 * feature toggles.
 */

export interface DebugDeps {
  renderer: Renderer;
  sfx: Sfx;
  /** Starts a level from a definition (no lives, no save). */
  startSandbox(def: LevelDef, rng: Rng): Game;
  game(): Game | null;
}

/** 8×9 board with every obstacle on row 6 and a golden egg above an exit. */
export const SANDBOX: LevelDef = {
  id: 0,
  moves: 999,
  colors: 5,
  layout: ['........', '........', '........', '........', '........', '........', 'bBtiIgc.', '...*....', '........'],
  goals: [],
};

const SINGLES: [string, Special][] = [
  ['🚀 ↔', 'rocketH'],
  ['🚀 ↕', 'rocketV'],
  ['💣', 'bomb'],
  ['🌀', 'propeller'],
  ['🌈', 'light'],
];

const COMBOS: [string, Special, Special][] = [
  ['🚀+🚀', 'rocketH', 'rocketV'],
  ['🚀+💣', 'rocketH', 'bomb'],
  ['💣+💣', 'bomb', 'bomb'],
  ['🌀+🚀', 'propeller', 'rocketH'],
  ['🌀+💣', 'propeller', 'bomb'],
  ['🌀+🌀', 'propeller', 'propeller'],
  ['🌈+🚀', 'light', 'rocketH'],
  ['🌈+💣', 'light', 'bomb'],
  ['🌈+🌀', 'light', 'propeller'],
  ['🌈+🌈', 'light', 'light'],
];

/** Frame-time recorder for the FPS readout and the stress test. */
class FrameStats {
  private times: number[] = [];
  recording: number[] | null = null;

  push(real: number): void {
    if (real <= 0) return;
    this.times.push(real);
    if (this.times.length > 120) this.times.shift();
    this.recording?.push(real);
  }

  /** Average and worst FPS over the last ~2 seconds. */
  get fps(): { avg: number; min: number } {
    if (!this.times.length) return { avg: 0, min: 0 };
    const avg = this.times.reduce((a, b) => a + b, 0) / this.times.length;
    return { avg: 1 / avg, min: 1 / Math.max(...this.times) };
  }
}

export const frameStats = new FrameStats();

export function initDebug(d: DebugDeps): void {
  const btn = document.createElement('button');
  btn.id = 'debug-btn';
  btn.textContent = '🛠';
  btn.title = 'Debug';
  document.body.append(btn);

  const stats = document.createElement('div');
  stats.id = 'debug-stats';
  stats.hidden = true;
  document.body.append(stats);

  const panel = document.createElement('div');
  panel.id = 'debug-panel';
  panel.hidden = true;
  document.body.append(panel);

  const section = (title: string) => {
    const h = document.createElement('h4');
    h.textContent = title;
    panel.append(h);
    const row = document.createElement('div');
    row.className = 'debug-row';
    panel.append(row);
    return row;
  };
  const button = (row: HTMLElement, label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = (e) => {
      e.stopPropagation();
      fn();
    };
    row.append(b);
    return b;
  };

  // ---------------------------------------------------------------- sandbox
  let seed = 1;
  const fresh = (): Game => {
    const g = d.startSandbox(SANDBOX, new Rng(seed++));
    return g;
  };
  const place = (g: Game, r: number, c: number, special: Special) => {
    const t = g.board.cells[r][c].tile!;
    t.special = special;
    t.color = -1;
  };
  /** A sandbox board with specials placed and shown without the drop-in. */
  const setup = (specials: [number, number, Special][]): Game => {
    const g = fresh();
    for (const [r, c, s] of specials) place(g, r, c, s);
    d.renderer.setBoard(g.board, false);
    return g;
  };

  const sb = section('Effects sandbox');
  button(sb, 'Reset board', () => setup([]));
  const singles = section('Specials (tap)');
  for (const [label, s] of SINGLES) {
    button(singles, label, () => {
      const g = setup([[3, 3, s]]);
      g.onTap([3, 3]);
    });
  }
  const combos = section('Combos (swap)');
  for (const [label, a, b] of COMBOS) {
    button(combos, label, () => {
      const g = setup([
        [3, 3, a],
        [3, 4, b],
      ]);
      g.onSwipe([3, 3], [3, 4]);
    });
  }
  const obs = section('Obstacles');
  button(obs, 'Row 6 (rocket from carpet)', () => {
    const g = d.game() ?? setup([]);
    g.debugAct({ kind: 'rocketH', r: 6, c: 6 });
  });
  button(obs, 'Golden egg', () => {
    const g = d.game() ?? setup([]);
    g.debugAct({ kind: 'hit', r: 8, c: 3 });
  });
  button(obs, 'Hammer (center)', () => {
    const g = d.game() ?? setup([]);
    g.debugAct({ kind: 'hit', r: 3, c: 3 });
  });

  // ---------------------------------------------------------------- time scale
  const ts = section('Time scale');
  for (const k of [0.1, 0.25, 0.5, 1]) button(ts, `${k}×`, () => (d.renderer.clock.scale = k));

  // ---------------------------------------------------------------- toggles
  const tg = section('Feel features');
  const toggles: (keyof typeof settings.feature)[] = ['shake', 'hitStop', 'particles', 'praise'];
  for (const key of toggles) {
    const b = button(tg, '', () => {
      settings.feature[key] = !settings.feature[key];
      paint();
    });
    const paint = () => (b.textContent = `${key}: ${settings.feature[key] ? 'on' : 'off'}`);
    paint();
  }
  const q = section('Quality');
  for (const tier of ['auto', 'high', 'medium', 'low'] as const) {
    button(q, tier, () => {
      settings.quality = tier;
      settings.save();
      d.renderer.resize();
    });
  }

  // ---------------------------------------------------------------- stress test
  const st = section('Stress test');
  const result = document.createElement('div');
  result.className = 'debug-result';
  button(st, 'Light + Light ×5', () => void stress());
  st.append(result);

  const stress = async () => {
    result.textContent = 'running…';
    const times: number[] = [];
    frameStats.recording = times;
    let peakParticles = 0;
    for (let k = 0; k < 5; k++) {
      const g = setup([
        [3, 3, 'light'],
        [3, 4, 'light'],
      ]);
      g.onSwipe([3, 3], [3, 4]);
      const t0 = performance.now();
      while ((g.busy || d.renderer.playing) && performance.now() - t0 < 15000) {
        peakParticles = Math.max(peakParticles, d.renderer.particles.count);
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    frameStats.recording = null;
    if (!times.length) {
      result.textContent = 'no frames recorded (is the tab visible?)';
      return;
    }
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const sorted = [...times].sort((a, b) => b - a);
    const p1 = sorted[Math.floor(sorted.length * 0.01)];
    result.textContent =
      `${times.length} frames · avg ${(1 / avg).toFixed(1)} fps · min ${(1 / sorted[0]).toFixed(1)} fps · ` +
      `1% low ${(1 / p1).toFixed(1)} fps · peak particles ${peakParticles} · tier ${settings.tier}`;
    console.info('[stress]', result.textContent);
  };

  // ---------------------------------------------------------------- overlay
  btn.onclick = () => {
    panel.hidden = !panel.hidden;
    stats.hidden = panel.hidden && stats.hidden;
    if (!panel.hidden) stats.hidden = false;
  };
  setInterval(() => {
    if (stats.hidden) return;
    const f = frameStats.fps;
    const r = d.renderer;
    stats.textContent =
      `FPS ${f.avg.toFixed(0)} (min ${f.min.toFixed(0)})  ` +
      `particles ${r.particles.count}/${r.particles.cap}  tweens ${r.tweens.count}  ` +
      `voices ${d.sfx.activeVoices}  ×${r.clock.scale}  ${r.playing ? '▶ ' + r.current : 'idle'}  ${settings.tier}`;
  }, 250);
}
