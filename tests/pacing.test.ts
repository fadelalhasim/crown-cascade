import { describe, expect, it } from 'vitest';
import { FramePacer } from '../src/feel/pacing';
import { FEEL } from '../src/feel/feelConfig';

/** Runs [frames] display frames at [hz] and returns how many were drawn. */
function drawn(p: FramePacer, hz: number, choice: 'auto' | 60 | 30, frames: number): number {
  p.displayHz = hz;
  let n = 0;
  let since = 0;
  for (let k = 0; k < frames; k++) {
    since += 1000 / hz;
    if (p.shouldDraw(since, choice)) {
      n++;
      since = 0;
    }
  }
  return n;
}

describe('frame pacing', () => {
  it('auto draws every display frame; 60 and 30 skip evenly on a 120 / 144 Hz screen', () => {
    expect(drawn(new FramePacer(), 120, 'auto', 1200)).toBe(1200);
    expect(drawn(new FramePacer(), 120, 60, 1200)).toBe(600);
    expect(drawn(new FramePacer(), 120, 30, 1200)).toBe(300);
    const at144 = drawn(new FramePacer(), 144, 60, 1440);
    expect(at144).toBeGreaterThan(700);
    expect(at144).toBeLessThanOrEqual(720);
    // A 60 Hz screen is never slowed by the 60 choice.
    expect(drawn(new FramePacer(), 60, 60, 600)).toBe(600);
  });

  it('auto falls back to an even 60 when the device keeps missing 120, then retries later', () => {
    const p = new FramePacer();
    p.displayHz = 120;
    // Every other frame takes two periods: a stutter.
    let changed = false;
    for (let t = 0; t < FEEL.pacing.missBudget * 3 && !changed; t += 0.0125) changed = p.report(t * 1000 % 2 < 1 ? 16.7 : 8.3, 'auto');
    expect(changed).toBe(true);
    expect(p.autoCapped).toBe(true);
    expect(p.target('auto')).toBe(60);
    for (let t = 0; t < FEEL.pacing.retryAfter + 1 && p.autoCapped; t += 1 / 60) p.report(16.7, 'auto');
    expect(p.autoCapped).toBe(false);
    expect(p.target('auto')).toBe(120);
  });

  it('a smooth 120 Hz run never falls back, and explicit choices ignore the fallback', () => {
    const p = new FramePacer();
    p.displayHz = 120;
    for (let k = 0; k < 120 * 20; k++) p.report(8.33, 'auto');
    expect(p.autoCapped).toBe(false);
    expect(p.report(40, 60)).toBe(false);
    expect(p.target(30)).toBe(30);
  });
});

describe('settings: frame rate', () => {
  it('persists, and old settings without it default to auto', async () => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: () => {},
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    };
    const { settings } = await import('../src/feel/settings');
    settings.fps = 30;
    settings.save();
    settings.fps = 'auto';
    settings.load();
    expect(settings.fps).toBe(30);
    store.set('crown-cascade-settings-v1', JSON.stringify({ quality: 'high', fps: 999 }));
    settings.fps = 'auto';
    settings.load();
    expect(settings.fps).toBe('auto');
  });
});
