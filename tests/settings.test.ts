import { beforeEach, describe, expect, it } from 'vitest';
import { settings } from '../src/feel/settings';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
};
const KEY = 'crown-cascade-settings-v1';

describe('settings', () => {
  beforeEach(() => store.clear());

  it('old saved settings with removed keys (like the praise toggle) still load', () => {
    store.set(
      KEY,
      JSON.stringify({ quality: 'low', reduceMotion: true, vibration: false, music: 0.4, sfx: 0.8, praise: false, feature: { praise: false }, junk: [1, 2] }),
    );
    expect(() => settings.load()).not.toThrow();
    expect(settings.quality).toBe('low');
    expect(settings.reduceMotion).toBe(true);
    expect(settings.vibration).toBe(false);
    expect(settings.music).toBe(0.4);
    expect(settings.sfx).toBe(0.8);
    expect('praise' in settings.feature).toBe(false);
  });

  it('music and sound volumes (and the motion preset) persist under the settings key', () => {
    settings.music = 0.3;
    settings.sfx = 0.55;
    settings.preset = 'bouncy';
    settings.save();
    settings.music = 1;
    settings.sfx = 1;
    settings.preset = 'balanced';
    settings.load();
    expect(settings.music).toBe(0.3);
    expect(settings.sfx).toBe(0.55);
    expect(settings.preset).toBe('bouncy');
    // The game save is a different key and is never touched.
    expect([...store.keys()]).toEqual([KEY]);
  });

  it('broken or out-of-range values fall back safely', () => {
    store.set(KEY, '{not json');
    expect(() => settings.load()).not.toThrow();
    store.set(KEY, JSON.stringify({ quality: 'ultra', music: 7, sfx: -1 }));
    settings.music = 0.7;
    settings.sfx = 1;
    settings.quality = 'auto';
    settings.load();
    expect(settings.quality).toBe('auto');
    expect(settings.music).toBe(0.7);
    expect(settings.sfx).toBe(1);
  });
});
