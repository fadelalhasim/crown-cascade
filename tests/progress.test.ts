import { describe, expect, it } from 'vitest';
import { encodeProgress, exportProgress, importProgress } from '../src/progressCode';
import { defaults, SAVE_VERSION } from '../src/save';

describe('progress codes (export / import)', () => {
  it('round-trips a save exactly (except the in-level marker)', () => {
    const d = defaults();
    d.level = 17;
    d.levelStars = { 1: 3, 2: 2, 16: 1 };
    d.coins = 4321;
    d.tasks = ['ground'];
    d.tutorials = ['level:1', 'obs:b'];
    d.activeLevel = 17;
    const code = exportProgress(d);
    expect(code.startsWith('CC1.')).toBe(true);
    expect(code).not.toMatch(/\s/);
    const r = importProgress(code);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toEqual({ ...d, activeLevel: null });
    expect(r.summary).toEqual({ level: 17, stars: 6, coins: 4321 });
  });

  it('tolerates spaces and line breaks added by copy and paste', () => {
    const code = exportProgress(defaults());
    const messy = `  ${code.slice(0, 20)}\n${code.slice(20, 50)} ${code.slice(50)}\n`;
    expect(importProgress(messy).ok).toBe(true);
  });

  it('codes from v1, v2 and v3 saves import through the migrations', () => {
    const v1 = importProgress(encodeProgress({ level: 6, stars: 2, coins: 777, tasks: ['ground'] }));
    expect(v1.ok && v1.data.version).toBe(SAVE_VERSION);
    expect(v1.ok && v1.data.level).toBe(6);
    expect(v1.ok && v1.data.coins).toBe(777);
    const v2 = importProgress(encodeProgress({ version: 2, level: 10, coins: 50, seenObstacles: ['i'], levelStars: { 1: 3 } }));
    expect(v2.ok && v2.data.tutorials).toContain('obs:i');
    expect(v2.ok && v2.data.tutorials).toContain('level:1');
    const v3 = importProgress(encodeProgress({ ...defaults(), level: 4, tutorials: ['combo'] }));
    expect(v3.ok && v3.data.tutorials).toEqual(['combo']);
  });

  it('rejects broken codes with a reason, never returning data', () => {
    const good = exportProgress(defaults());
    const [p, body, sum] = good.split('.');
    expect(importProgress('')).toEqual({ ok: false, error: 'format' });
    expect(importProgress('hello')).toEqual({ ok: false, error: 'format' });
    expect(importProgress(`XX1.${body}.${sum}`)).toEqual({ ok: false, error: 'format' });
    expect(importProgress(`${p}.${body}`)).toEqual({ ok: false, error: 'format' });
    expect(importProgress(`${p}.%%%.${sum}`)).toEqual({ ok: false, error: 'format' });
    // A truncated body or a changed character fails the checksum.
    expect(importProgress(`${p}.${body.slice(0, -6)}.${sum}`).ok).toBe(false);
    const flipped = body.slice(0, 10) + (body[10] === 'A' ? 'B' : 'A') + body.slice(11);
    expect(importProgress(`${p}.${flipped}.${sum}`)).toEqual({ ok: false, error: 'checksum' });
    expect(importProgress(`${p}.${body}.00000000`)).toEqual({ ok: false, error: 'checksum' });
  });

  it('rejects a code from a newer game version, and data that is not a save', () => {
    expect(importProgress(encodeProgress({ ...defaults(), version: SAVE_VERSION + 1 }))).toEqual({ ok: false, error: 'future' });
    expect(importProgress(encodeProgress([1, 2, 3]))).toEqual({ ok: false, error: 'data' });
    expect(importProgress(encodeProgress({ coins: 5 }))).toEqual({ ok: false, error: 'data' });
  });
});
