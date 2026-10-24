import { Board, type LevelDef, type Special } from './board';
import { settings, type MotionPreset } from './feel/settings';
import { TUNABLES, VOLUMES, applyPreset, exportTuning, getPath, importTuning, resetDefaults, setPath } from './feel/tuning';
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
  /** The save's progress code, and applying one (validated; returns a summary or an error). */
  exportProgress(): string;
  importProgress(code: string): unknown;
  /** Starts a real level with every tutorial it has, as if never seen. */
  playLevel(id: number): void;
}

/** 8×9 board with every obstacle on row 6 and a golden egg above an exit. */
export const SANDBOX: LevelDef = {
  id: 0,
  moves: 999,
  colors: 5,
  layout: ['........', '........', '........', '........', '........', '........', 'bBtiIgc.', '...*....', '........'],
  goals: [],
};

/**
 * A board to check that nothing shines or twinkles at rest: all six tile
 * types, every special, a golden egg and every obstacle.
 */
export const IDLE_BOARD: LevelDef = {
  id: 0,
  moves: 999,
  colors: 6,
  layout: ['........', '........', '........', '........', '.*......', '........', 'bBtiIgc.', '........', '........'],
  goals: [],
};
export const IDLE_SPECIALS: [number, number, Special][] = [
  [1, 1, 'rocketH'],
  [1, 3, 'rocketV'],
  [1, 5, 'bomb'],
  [2, 2, 'propeller'],
  [2, 6, 'light'],
];

/** The idle board with its specials placed. */
export function idleBoard(rng: Rng): Board {
  const b = new Board(IDLE_BOARD, rng);
  for (const [r, c, s] of IDLE_SPECIALS) {
    const t = b.cells[r][c].tile!;
    t.special = s;
    t.color = -1;
  }
  return b;
}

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
  button(sb, 'Idle board (nothing may shine)', () => {
    const g = d.startSandbox(IDLE_BOARD, new Rng(seed++));
    for (const [r, c, s] of IDLE_SPECIALS) place(g, r, c, s);
    d.renderer.setBoard(g.board, false);
  });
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

  const tut = section('Tutorials (replay a level lesson)');
  for (const [id, label] of [
    [1, 'L1 swap + goals'],
    [2, 'L2 rocket'],
    [3, 'L3 crates'],
    [4, 'L4 grass'],
    [5, 'L5 bomb'],
    [6, 'L6 ice'],
    [7, 'L7 propeller'],
    [8, 'L8 light'],
    [9, 'L9 eggs'],
    [21, 'L21 double ice'],
    [23, 'L23 carpet'],
    [26, 'L26 chest'],
  ] as [number, string][]) {
    button(tut, label, () => d.playLevel(id));
  }

  // ---------------------------------------------------------------- time scale
  const ts = section('Time scale');
  for (const k of [0.1, 0.25, 0.5, 1]) button(ts, `${k}×`, () => (d.renderer.clock.scale = k));

  // ---------------------------------------------------------------- toggles
  const tg = section('Feel features');
  const toggles: (keyof typeof settings.feature)[] = ['shake', 'hitStop', 'particles'];
  for (const key of toggles) {
    const b = button(tg, '', () => {
      settings.feature[key] = !settings.feature[key];
      paint();
    });
    const paint = () => (b.textContent = `${key}: ${settings.feature[key] ? 'on' : 'off'}`);
    paint();
  }
  // ---------------------------------------------------------------- vision check
  // Simulated color vision (common approximation matrices) over the whole app.
  const VISION: Record<string, string> = {
    protanopia: '0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0',
    deuteranopia: '0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0',
    tritanopia: '0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = Object.entries(VISION)
    .map(([id, m]) => `<filter id="cv-${id}"><feColorMatrix type="matrix" values="${m}"/></filter>`)
    .join('');
  document.body.append(svg);
  const vision = section('Vision check (whole app)');
  const app = document.getElementById('app')!;
  button(vision, 'normal', () => (app.style.filter = ''));
  button(vision, 'grayscale', () => (app.style.filter = 'grayscale(1)'));
  for (const id of Object.keys(VISION)) button(vision, id, () => (app.style.filter = `url(#cv-${id})`));
  button(vision, 'symbols on/off', () => {
    settings.colorblind = !settings.colorblind;
    settings.save();
  });

  const q = section('Quality');
  for (const tier of ['auto', 'high', 'medium', 'low'] as const) {
    button(q, tier, () => {
      settings.quality = tier;
      settings.save();
      d.renderer.resize();
    });
  }

  // ---------------------------------------------------------------- live tuning
  const tune = section('Live tuning');
  tune.classList.add('debug-sliders');
  const refreshers: (() => void)[] = [];
  const slider = (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void) => {
    const row = document.createElement('label');
    row.className = 'debug-slider';
    const name = document.createElement('span');
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    const val = document.createElement('b');
    const show = () => {
      input.value = String(get());
      val.textContent = (+get().toFixed(3)).toString();
    };
    input.oninput = () => {
      set(Number(input.value));
      val.textContent = (+Number(input.value).toFixed(3)).toString();
    };
    show();
    refreshers.push(show);
    row.append(name, input, val);
    tune.append(row);
  };
  for (const t of TUNABLES) slider(t.label, t.min, t.max, t.step, () => getPath(t.path), (v) => setPath(t.path, v));
  for (const v of VOLUMES) {
    slider(v.label, 0, 1, 0.05, () => settings[v.key], (x) => {
      settings[v.key] = x;
      settings.save();
    });
  }
  const refreshAll = () => refreshers.forEach((f) => f());

  const presets = section('Motion presets');
  const presetButtons: HTMLButtonElement[] = [];
  const paintPresets = () => presetButtons.forEach((b) => b.classList.toggle('on', b.dataset.p === settings.preset));
  for (const p of ['snappy', 'balanced', 'bouncy'] as MotionPreset[]) {
    const b = button(presets, p[0].toUpperCase() + p.slice(1), () => {
      applyPreset(p);
      refreshAll();
      paintPresets();
    });
    b.dataset.p = p;
    presetButtons.push(b);
  }
  paintPresets();

  const io = section('Export / import');
  const box = document.createElement('textarea');
  box.className = 'debug-json';
  box.rows = 4;
  box.placeholder = 'JSON';
  button(io, 'Copy current', () => {
    box.value = exportTuning();
    void navigator.clipboard?.writeText(box.value).catch(() => {});
  });
  button(io, 'Load pasted', () => {
    try {
      const n = importTuning(box.value);
      box.value = `loaded ${n} values`;
      refreshAll();
    } catch (e) {
      box.value = 'invalid JSON: ' + (e as Error).message;
    }
  });
  button(io, 'Reset to defaults', () => {
    resetDefaults();
    settings.preset = 'balanced';
    settings.save();
    refreshAll();
    paintPresets();
  });
  io.append(box);

  // ---------------------------------------------------------------- save
  const sv = section('Save (progress code)');
  const codeBox = document.createElement('textarea');
  codeBox.className = 'debug-code';
  codeBox.rows = 3;
  button(sv, 'Export', () => (codeBox.value = d.exportProgress()));
  button(sv, 'Import (replaces!)', () => {
    if (!codeBox.value.trim() || !confirm('Replace the current save with this code?')) return;
    codeBox.value = JSON.stringify(d.importProgress(codeBox.value));
  });
  sv.append(codeBox);

  // ---------------------------------------------------------------- A/B
  const ab = section('A/B compare (Phase A vs Phase B)');
  const abButton = (key: 'motion' | 'audio') => {
    const b = button(ab, '', () => {
      settings[key] = settings[key] === 'A' ? 'B' : 'A';
      settings.save();
      paint();
    });
    const paint = () => (b.textContent = `${key}: Phase ${settings[key]}`);
    paint();
  };
  abButton('motion');
  abButton('audio');
  const idleAb = button(ab, '', () => {
    settings.idleMotion = settings.idleMotion === 'C' ? 'B' : 'C';
    paintIdle();
  });
  const paintIdle = () => (idleAb.textContent = `idle motion: ${settings.idleMotion === 'C' ? 'Phase C (calm)' : 'Phase B'}`);
  paintIdle();

  // ---------------------------------------------------------------- sound board
  const sounds = section('Sound board');
  for (const [name, play] of d.sfx.catalog()) button(sounds, name, () => (d.sfx.unlock(), play()));
  const casc = section('Cascade escalation');
  for (let n = 1; n <= 8; n++) button(casc, `×${n}`, () => (d.sfx.unlock(), d.sfx.cascadeDemo(n)));
  const music = section('Music');
  for (const t of ['home', 'map', 'play'] as const) button(music, t, () => (d.sfx.unlock(), d.sfx.music(t)));
  button(music, 'stop', () => d.sfx.music(null));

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
