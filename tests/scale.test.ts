import { describe, expect, it } from 'vitest';
import { CASCADE_STEPS, PENTA, RESOLVE_CHORD, TILE_CHORD, cascadeNote, cascadeResolves, inScale, note, step } from '../src/audio/scale';

describe('musical palette', () => {
  it('the scale is C major pentatonic', () => {
    for (const s of PENTA) expect(inScale(s), String(s)).toBe(true);
    expect(inScale(1)).toBe(false); // C#
    expect(inScale(5)).toBe(false); // F
    expect(inScale(11)).toBe(false); // B
    expect(note(0)).toBeCloseTo(523.25, 2);
    expect(note(12)).toBeCloseTo(1046.5, 1);
  });

  it('cascade melody notes always stay in the scale, for any chain length', () => {
    for (let i = 0; i < 40; i++) expect(inScale(cascadeNote(i)), `step ${i}`).toBe(true);
  });

  it('the melody rises overall (with turns), and long chains hold the top and resolve', () => {
    const notes = CASCADE_STEPS.map((_, i) => cascadeNote(i));
    expect(notes[notes.length - 1]).toBeGreaterThan(notes[0]);
    // Not a plain ladder: at least one step goes down (a turn).
    expect(notes.some((n, i) => i > 0 && n < notes[i - 1])).toBe(true);
    expect(cascadeResolves(6)).toBe(false);
    expect(cascadeResolves(7)).toBe(true);
    expect(cascadeNote(20)).toBe(cascadeNote(7));
  });

  it('the resolving chord and every tile chord tone are in the scale', () => {
    for (const s of RESOLVE_CHORD) expect(inScale(s)).toBe(true);
    for (let i = 0; i < 8; i++) for (const t of TILE_CHORD) expect(inScale(step(CASCADE_STEPS[Math.min(i, 7)] + t))).toBe(true);
  });
});
