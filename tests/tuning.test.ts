import { describe, expect, it } from 'vitest';
import { FEEL } from '../src/feel/feelConfig';
import { settings } from '../src/feel/settings';
import { PRESETS, TUNABLES, applyPreset, exportTuning, getPath, importTuning, resetDefaults } from '../src/feel/tuning';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Partial<Storage> }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};

describe('live tuning', () => {
  it('every tunable points at a real number in FEEL, inside its slider range', () => {
    for (const t of TUNABLES) {
      const v = getPath(t.path);
      expect(Number.isFinite(v), t.path).toBe(true);
      expect(v, t.path).toBeGreaterThanOrEqual(t.min);
      expect(v, t.path).toBeLessThanOrEqual(t.max);
    }
  });

  it('presets change values, are remembered in settings, and reset restores Balanced', () => {
    const base = FEEL.swap.time;
    applyPreset('snappy');
    expect(FEEL.swap.time).toBe(PRESETS.snappy['swap.time']);
    expect(settings.preset).toBe('snappy');
    expect(JSON.parse(store.get('crown-cascade-settings-v1')!).preset).toBe('snappy');
    applyPreset('bouncy');
    expect(FEEL.land.squash).toBe(PRESETS.bouncy['land.squash']);
    resetDefaults();
    expect(FEEL.swap.time).toBe(base);
  });

  it('export → import round-trips, clamps out-of-range values and ignores unknown keys', () => {
    resetDefaults();
    const json = exportTuning();
    FEEL.swap.time = 0.3;
    expect(importTuning(json)).toBeGreaterThanOrEqual(TUNABLES.length);
    expect(FEEL.swap.time).toBe(getPath('swap.time'));
    importTuning(JSON.stringify({ 'swap.time': 99, 'nope.key': 5, 'scale.shake': 'x' }));
    expect(FEEL.swap.time).toBe(TUNABLES.find((t) => t.path === 'swap.time')!.max);
    resetDefaults();
  });
});
