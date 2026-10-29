import { describe, expect, it } from 'vitest';
import { mascot, type Mood } from '../src/mascot';

const MOODS: Mood[] = ['happy', 'cheer', 'wow', 'wink'];

describe('the queen (original character, drawn in code)', () => {
  it('every mood and view is a complete SVG with balanced tags and no image files', () => {
    for (const m of MOODS) {
      for (const v of ['bust', 'full'] as const) {
        const svg = mascot(m, v);
        expect(svg.startsWith('<svg ')).toBe(true);
        expect(svg.endsWith('</svg>')).toBe(true);
        expect(svg).not.toMatch(/<image|href=|url\(/i);
        expect(svg.match(/<svg/g)?.length).toBe(1);
        expect(svg).not.toContain('NaN');
      }
    }
  });

  it('the moods differ from each other; only cheering raises her arms', () => {
    const drawings = MOODS.map((m) => mascot(m, 'full'));
    expect(new Set(drawings).size).toBe(MOODS.length);
    expect(mascot('cheer', 'full')).toContain('stroke-width="30"');
    for (const m of ['happy', 'wow', 'wink'] as const) expect(mascot(m, 'full')).not.toContain('stroke-width="30"');
  });

  it('the bust crops to her head and crown', () => {
    expect(mascot('happy', 'bust')).toContain('viewBox="34 22 132 142"');
    expect(mascot('happy', 'full')).toContain('viewBox="0 0 200 220"');
  });
});

describe('the kingdom', () => {
  it('has six areas with unique task ids, including the library and treasury', async () => {
    const { AREAS } = await import('../src/castle');
    expect(AREAS.map((a) => a.id)).toEqual(['castle', 'garden', 'harbor', 'throne', 'library', 'treasury']);
    const ids = AREAS.flatMap((a) => a.tasks.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of AREAS) {
      // Every task has a drawn part, and every part belongs to a task.
      expect(a.parts.map(([id]) => id).sort(), a.id).toEqual(a.tasks.map((t) => t.id).sort());
    }
  });
});
