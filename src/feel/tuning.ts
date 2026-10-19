import { FEEL } from './feelConfig';
import { settings, type MotionPreset } from './settings';

/**
 * Live tuning: the most important feel values, addressed by path into FEEL
 * (which is read every frame, so changes apply instantly), plus presets and
 * JSON export/import. Sliders in the debug menu are built from TUNABLES.
 */

export interface Tunable {
  /** Path into FEEL, e.g. 'swap.time'. */
  path: string;
  label: string;
  min: number;
  max: number;
  step: number;
}

export const TUNABLES: Tunable[] = [
  { path: 'swap.time', label: 'Swap duration (s)', min: 0.08, max: 0.35, step: 0.01 },
  { path: 'swap.anticipation', label: 'Swap anticipation (s)', min: 0, max: 0.1, step: 0.005 },
  { path: 'spring.settle.stiffness', label: 'Settle spring stiffness', min: 120, max: 1400, step: 10 },
  { path: 'spring.settle.damping', label: 'Settle spring damping', min: 6, max: 60, step: 1 },
  { path: 'fall.gravity', label: 'Fall gravity (cells/s²)', min: 25, max: 120, step: 1 },
  { path: 'fall.columnStagger', label: 'Column stagger (s)', min: 0, max: 0.06, step: 0.002 },
  { path: 'fall.rowStagger', label: 'Row stagger (s)', min: 0, max: 0.06, step: 0.002 },
  { path: 'land.squash', label: 'Landing squash', min: 0, max: 0.35, step: 0.01 },
  { path: 'match.swell', label: 'Pop scale', min: 1, max: 1.5, step: 0.01 },
  { path: 'scale.particles', label: 'Particle density', min: 0, max: 2, step: 0.05 },
  { path: 'scale.shake', label: 'Shake strength', min: 0, max: 2, step: 0.05 },
  { path: 'scale.hitStop', label: 'Hit-stop length', min: 0, max: 2, step: 0.05 },
  { path: 'scale.punch', label: 'Zoom punch', min: 0, max: 2, step: 0.05 },
];

/** Volumes live in settings (persisted), not in FEEL. */
export const VOLUMES = [
  { key: 'sfx' as const, label: 'SFX volume' },
  { key: 'music' as const, label: 'Music volume' },
];

type Bag = Record<string, unknown>;

export function getPath(path: string): number {
  let o: unknown = FEEL;
  for (const k of path.split('.')) o = (o as Bag)?.[k];
  return typeof o === 'number' ? o : NaN;
}

export function setPath(path: string, value: number): void {
  const keys = path.split('.');
  let o = FEEL as unknown as Bag;
  for (const k of keys.slice(0, -1)) o = o[k] as Bag;
  if (typeof o?.[keys[keys.length - 1]] === 'number' && Number.isFinite(value)) o[keys[keys.length - 1]] = value;
}

/** The values each tunable had at startup (Balanced). */
const DEFAULTS: Record<string, number> = Object.fromEntries(TUNABLES.map((t) => [t.path, getPath(t.path)]));

/** Three motion personalities to compare quickly. Anything not listed uses Balanced. */
export const PRESETS: Record<MotionPreset, Record<string, number>> = {
  balanced: {},
  snappy: {
    'swap.time': 0.13,
    'swap.anticipation': 0.02,
    'spring.settle.stiffness': 900,
    'spring.settle.damping': 42,
    'fall.gravity': 82,
    'fall.columnStagger': 0.012,
    'fall.rowStagger': 0.014,
    'land.squash': 0.08,
    'match.swell': 1.12,
  },
  bouncy: {
    'swap.time': 0.2,
    'swap.anticipation': 0.055,
    'spring.settle.stiffness': 420,
    'spring.settle.damping': 13,
    'fall.gravity': 52,
    'fall.columnStagger': 0.028,
    'fall.rowStagger': 0.03,
    'land.squash': 0.24,
    'match.swell': 1.28,
  },
};

export function resetDefaults(): void {
  for (const t of TUNABLES) setPath(t.path, DEFAULTS[t.path]);
}

/** Applies a preset over the defaults and remembers it in settings. */
export function applyPreset(p: MotionPreset, persist = true): void {
  resetDefaults();
  for (const [path, v] of Object.entries(PRESETS[p])) setPath(path, v);
  if (persist) {
    settings.preset = p;
    settings.save();
  }
}

/** Current tunable values (and volumes) as pretty JSON. */
export function exportTuning(): string {
  const out: Record<string, number> = {};
  for (const t of TUNABLES) out[t.path] = +getPath(t.path).toFixed(4);
  out['volume.sfx'] = settings.sfx;
  out['volume.music'] = settings.music;
  return JSON.stringify(out, null, 2);
}

/** Loads values from JSON; unknown keys are ignored, values are clamped to each slider's range. */
export function importTuning(json: string): number {
  const data = JSON.parse(json) as Record<string, unknown>;
  let n = 0;
  for (const t of TUNABLES) {
    const v = data[t.path];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    setPath(t.path, Math.min(t.max, Math.max(t.min, v)));
    n++;
  }
  for (const vol of VOLUMES) {
    const v = data['volume.' + vol.key];
    if (typeof v === 'number' && v >= 0 && v <= 1) {
      settings[vol.key] = v;
      n++;
    }
  }
  settings.save();
  return n;
}
