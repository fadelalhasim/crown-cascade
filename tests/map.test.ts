import { describe, expect, it } from 'vitest';
import { roadPath, type Pt } from '../src/mapRoad';

describe('map road', () => {
  const pts: Pt[] = [
    [100, 900],
    [140, 800],
    [80, 700],
    [120, 600],
  ];

  it('passes through every node, one curve per stretch', () => {
    const d = roadPath(pts);
    expect(d.startsWith('M100 900')).toBe(true);
    const ends = d.split('C').slice(1).map((seg) => seg.trim().split(' ').slice(-2).map(Number));
    expect(ends).toEqual(pts.slice(1));
  });

  it('a partial road sits exactly on the full one', () => {
    const full = roadPath(pts).split('C');
    const part = roadPath(pts, 1, 2).split('C');
    expect(part[0]).toBe('M140 800');
    expect(part[1]).toBe(full[2]);
  });

  it('empty or reversed ranges give no path', () => {
    expect(roadPath(pts, 2, 2)).toBe('');
    expect(roadPath(pts, 3, 1)).toBe('');
    expect(roadPath([[0, 0]])).toBe('');
  });
});
