import { describe, expect, it } from 'vitest';
import { AREAS, DEPTH_STEPS, areaSvg } from '../src/castle';
import { tiltVars } from '../src/tilt';

describe('rooms in 2.5D', () => {
  it('a built part gets a stack of depth copies; a ghost part stays flat', () => {
    const castle = AREAS[0];
    const svg = areaSvg(castle, new Set(['walls']));
    const walls = svg.match(/<use href="#pt-castle-walls"/g) ?? [];
    expect(walls.length).toBe(DEPTH_STEPS);
    expect(svg).not.toContain('#pt-castle-keep');
    expect(svg).toContain('part ghost');
  });

  it('ids are unique across every area', () => {
    for (const a of AREAS) {
      const svg = areaSvg(a, new Set(a.tasks.map((t) => t.id)));
      const ids = [...svg.matchAll(/ id="(pt-[^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBe(a.parts.length);
    }
  });

  it('turning the room moves the sides the other way, and rest is the default look', () => {
    expect(tiltVars(0, 0)['--dx']).toBe('1.100px');
    expect(parseFloat(tiltVars(1, 0)['--dx'])).toBeLessThan(0);
    expect(parseFloat(tiltVars(-1, 0)['--px'])).toBeLessThan(0);
  });
});
