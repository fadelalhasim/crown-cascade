import { describe, expect, it } from 'vitest';
import { VoiceLimiter } from '../src/voices';

describe('audio voice limiting', () => {
  it('enforces a per-sound cooldown', () => {
    const v = new VoiceLimiter({ land: { cooldown: 0.05, max: 10 } });
    expect(v.request('land', 0, 0.1)).toBe(true);
    expect(v.request('land', 0.02, 0.1)).toBe(false);
    expect(v.request('land', 0.06, 0.1)).toBe(true);
  });

  it('caps how many voices of one sound play at once, freeing them as they end', () => {
    const v = new VoiceLimiter({ beam: { cooldown: 0, max: 3 } });
    for (let i = 0; i < 3; i++) expect(v.request('beam', 0, 0.5)).toBe(true);
    expect(v.request('beam', 0.1, 0.5)).toBe(false);
    expect(v.request('beam', 0.6, 0.5)).toBe(true); // the first three ended at 0.5
  });

  it('a giant cascade never exceeds the global voice cap', () => {
    const v = new VoiceLimiter({}, 12);
    let started = 0;
    for (let i = 0; i < 500; i++) if (v.request('s' + (i % 50), i * 0.001, 1)) started++;
    expect(started).toBe(12);
    expect(v.active(0.4)).toBe(12);
    expect(v.active(2)).toBe(0);
  });

  it('different sounds do not block each other below the caps', () => {
    const v = new VoiceLimiter({ a: { cooldown: 1, max: 1 }, b: { cooldown: 1, max: 1 } });
    expect(v.request('a', 0, 0.2)).toBe(true);
    expect(v.request('b', 0, 0.2)).toBe(true);
    expect(v.request('a', 0.1, 0.2)).toBe(false);
  });
});

describe('Phase C sounds', () => {
  it('every new sound is on the debug sound board and is safe before audio starts', async () => {
    const { Sfx } = await import('../src/audio');
    const sfx = new Sfx();
    const names = sfx.catalog().map(([n]) => n);
    for (const n of ['booster hammer', 'booster arrow', 'booster cannon', 'booster shuffle', 'aim on', 'aim off', 'booster gift', 'out of moves (almost)', 'extra moves', 'map road draws', 'map level unlock', 'tutorial done']) {
      expect(names).toContain(n);
    }
    for (const [, play] of sfx.catalog()) expect(() => play()).not.toThrow();
  });
});
