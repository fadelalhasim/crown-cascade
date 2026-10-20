import { describe, expect, it } from 'vitest';
import { installFakeDom } from './helpers/fakeDom';
import { Renderer } from '../src/render';
import { Rng } from '../src/rng';
import { idleBoard } from '../src/debug';
import { settings } from '../src/feel/settings';
import { importTuning } from '../src/feel/tuning';
import { FEEL } from '../src/feel/feelConfig';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
};

const SHINY = /shine|sheen|glint|twinkle|sparkle|gleam|shimmer|spark/i;

/** A renderer showing the idle board (every tile type, special, egg and obstacle). */
function idleView(): Renderer {
  const view = new Renderer(installFakeDom());
  view.setBoard(idleBoard(new Rng(42)), false);
  return view;
}

describe('a calm board: nothing shines at rest', () => {
  for (const tier of ['high', 'low'] as const) {
    it(`10 s of idle (${tier}): no particles, no tweens, no glow`, () => {
      settings.quality = tier;
      const view = idleView();
      const sprites = view.sprites as unknown as { glow: (...a: unknown[]) => unknown; particle: (shape: string, color: string) => unknown };
      let glows = 0;
      const requested: string[] = [];
      const glow = sprites.glow.bind(view.sprites);
      const particle = sprites.particle.bind(view.sprites);
      sprites.glow = (...a) => (glows++, glow(...a));
      sprites.particle = (shape, color) => (requested.push(shape), particle(shape, color));
      let spawned = 0;
      const emit = view.particles.emit.bind(view.particles);
      view.particles.emit = (e) => (spawned++, emit(e));
      for (let k = 0; k < 600; k++) {
        view.frame(1 / 60);
        expect(view.tweens.count).toBe(0);
      }
      expect(spawned).toBe(0);
      expect(view.particles.count).toBe(0);
      expect(glows).toBe(0);
      expect(requested).toEqual([]);
      settings.quality = 'auto';
    });
  }

  it('tile views have no shine channel and the sprite cache has no shine variants', () => {
    settings.quality = 'high';
    const view = idleView();
    for (let k = 0; k < 120; k++) view.frame(1 / 60);
    const keys = view.sprites.keys();
    expect(keys.length).toBeGreaterThan(5);
    for (const k of keys) expect(k).not.toMatch(SHINY);
    const tiles = (view as unknown as { tiles: Map<number, object> }).tiles;
    for (const v of tiles.values()) expect('shine' in v).toBe(false);
    settings.quality = 'auto';
  });

  it('no idle shine values are left in FEEL (match sparkles are feedback and stay)', () => {
    const walk = (o: unknown, path: string): string[] =>
      o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => [`${path}.${k}`, ...walk(v, `${path}.${k}`)]) : [];
    for (const p of [...walk(FEEL.idle, 'idle'), ...walk(FEEL.hint, 'hint')]) expect(p).not.toMatch(SHINY);
    for (const name of FEEL.tiles.idle) expect(name).not.toMatch(SHINY);
  });

  it('old tuning exports with removed shine keys still load', () => {
    const before = FEEL.swap.time;
    const n = importTuning(JSON.stringify({ 'idle.shineEvery': 1.4, 'idle.shineTime': 0.55, 'swap.time': 0.2 }));
    expect(n).toBe(1);
    expect(FEEL.swap.time).toBe(0.2);
    expect((FEEL.idle as Record<string, unknown>).shineEvery).toBeUndefined();
    FEEL.swap.time = before;
  });

  it('old settings with removed shine keys still load', () => {
    store.set('crown-cascade-settings-v1', JSON.stringify({ quality: 'medium', shine: true, idleShine: 0.5, feature: { shine: true } }));
    expect(() => settings.load()).not.toThrow();
    expect(settings.quality).toBe('medium');
    expect('shine' in settings.feature).toBe(false);
    settings.quality = 'auto';
  });

  /** Runs [seconds] of idle and returns the most tiles in an idle detail at once, and starts per frame. */
  const watchIdle = (seconds: number) => {
    const view = idleView();
    const raw = view as unknown as { idleNow: number; idleStarted: number };
    let most = 0;
    let mostStarts = 0;
    let total = 0;
    for (let k = 0; k < seconds * 60; k++) {
      view.frame(1 / 60);
      most = Math.max(most, raw.idleNow);
      mostStarts = Math.max(mostStarts, raw.idleStarted);
      total += raw.idleNow;
    }
    return { most, mostStarts, total };
  };

  it('idle motion stays inside the attention budget (and is calmer than Phase B)', () => {
    settings.quality = 'high';
    const calm = watchIdle(60);
    const tiles = 8 * 9 - 5; // the idle board's plain tiles (not specials)
    expect(calm.total).toBeGreaterThan(0); // still alive on a close look
    expect(calm.most).toBeLessThanOrEqual(Math.max(1, Math.round(FEEL.idle.maxActive * tiles)) + 1);
    expect(calm.mostStarts).toBeLessThanOrEqual(1);
    settings.idleMotion = 'B';
    const lively = watchIdle(60);
    settings.idleMotion = 'C';
    expect(lively.most).toBeGreaterThan(calm.most);
    expect(lively.total).toBeGreaterThan(calm.total * 2);
    settings.quality = 'auto';
  });

  it('reduced motion: no idle motion at all', () => {
    settings.quality = 'high';
    settings.reduceMotion = true;
    expect(watchIdle(30).total).toBe(0);
    settings.reduceMotion = false;
    settings.quality = 'auto';
  });
});

describe('readability: colorblind symbols', () => {
  it('the colorblind setting persists under the settings key', () => {
    store.clear();
    settings.colorblind = true;
    settings.save();
    settings.colorblind = false;
    settings.load();
    expect(settings.colorblind).toBe(true);
    // Old settings without the key keep the default (off).
    store.set('crown-cascade-settings-v1', JSON.stringify({ quality: 'auto' }));
    settings.colorblind = false;
    settings.load();
    expect(settings.colorblind).toBe(false);
  });

  it('symbol variants are built into the sprite cache only when the mode is on', () => {
    settings.colorblind = false;
    const off = idleView();
    for (let k = 0; k < 5; k++) off.frame(1 / 60);
    expect(off.sprites.keys().some((k) => k.includes('symbol'))).toBe(false);
    settings.colorblind = true;
    const on = idleView();
    for (let k = 0; k < 5; k++) on.frame(1 / 60);
    const symbols = on.sprites.keys().filter((k) => k.includes('symbol'));
    // One variant per plain tile type (with and/or without the baked shadow); never for specials or the egg.
    expect(new Set(symbols.map((k) => k.replace(/s?-symbol$/, ''))).size).toBe(6);
    for (const k of symbols) expect(k).toMatch(/^p\d/);
    settings.colorblind = false;
  });
});
