import { afterEach, describe, expect, it, vi } from 'vitest';
import { PIECE_ART, artImage, loadArt } from '../src/artImages';
import { drawBomb, drawBox, drawEgg, drawLight, drawPiece, drawPropeller, drawRocket } from '../src/art';

/** A context that records the drawImage calls and ignores everything else. */
function recorder() {
  const calls: unknown[][] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === 'drawImage') return (...a: unknown[]) => calls.push(a);
        if (name === 'createRadialGradient' || name === 'createLinearGradient') return () => ({ addColorStop() {} });
        return () => undefined;
      },
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('the bitmap icons', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('the twelve files are real transparent PNGs, 256x256', () => {
    // Read as text: the header bytes up to the colour type are plain ASCII (the first one decodes to one character).
    const files = import.meta.glob('../src/assets/art/*.png', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const names = Object.keys(files).map((p) => p.split('/').pop());
    expect(names.sort()).toEqual([
      'booster_pollen_pinwheel.png',
      'item_egg.png',
      'match_bellflower.png',
      'match_blue.png',
      'match_orange.png',
      'match_spiral_leaf.png',
      'match_sunberry.png',
      'match_yellow.png',
      'obstacle_thorn_knot.png',
      'special_bomb.png',
      'special_light.png',
      'special_rocket.png',
    ]);
    for (const [p, b] of Object.entries(files)) {
      expect(b.slice(1, 4), p).toBe('PNG');
      const u32 = (o: number) => (b.charCodeAt(o) << 24) | (b.charCodeAt(o + 1) << 16) | (b.charCodeAt(o + 2) << 8) | b.charCodeAt(o + 3);
      expect([u32(16), u32(20)], p).toEqual([256, 256]);
      expect(b.charCodeAt(25), p + ' has an alpha channel').toBe(6);
    }
  });

  it('without Image (Node) nothing loads and the procedural art is drawn', async () => {
    await loadArt();
    expect(artImage('sunberry')).toBeNull();
    const { ctx, calls } = recorder();
    drawPiece(ctx, 0, 16);
    drawBox(ctx, 0, 0, 40, 1);
    drawPropeller(ctx, 16, 0);
    expect(calls).toHaveLength(0);
  });

  it('with Image the bitmaps replace exactly the matching art and keep the rest', async () => {
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);
    await loadArt();
    expect(PIECE_ART).toHaveLength(6);

    for (let color = 0; color < 6; color++) {
      const { ctx, calls } = recorder();
      drawPiece(ctx, color, 16);
      expect(calls.length, `color ${color}`).toBe(1);
    }
    for (const draw of [drawRocket, drawBomb, drawEgg, (c: CanvasRenderingContext2D, r: number) => drawLight(c, r, 0)]) {
      const { ctx, calls } = recorder();
      draw(ctx, 16);
      expect(calls).toHaveLength(1);
    }
    const one = recorder();
    drawBox(one.ctx, 0, 0, 40, 1);
    expect(one.calls).toHaveLength(1);
    const banded = recorder();
    drawBox(banded.ctx, 0, 0, 40, 2);
    expect(banded.calls).toHaveLength(0);
    const fan = recorder();
    drawPropeller(fan.ctx, 16, 0);
    expect(fan.calls).toHaveLength(1);
    // Square, centered, aspect ratio kept.
    const [, x, y, w, h] = one.calls[0] as number[];
    expect(w).toBe(h);
    expect([x, y]).toEqual([-w / 2, -h / 2]);
  });

  it('a failed load leaves that icon out instead of blocking', async () => {
    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BrokenImage);
    await expect(loadArt()).resolves.toBeUndefined();
  });
});
