import sunberry from './assets/art/match_sunberry.png';
import spiralLeaf from './assets/art/match_spiral_leaf.png';
import bellflower from './assets/art/match_bellflower.png';
import thornKnot from './assets/art/obstacle_thorn_knot.png';
import pinwheel from './assets/art/booster_pollen_pinwheel.png';

/**
 * The few bitmap icons the game ships with (transparent 256x256 PNGs). Every
 * other piece of art is still drawn in code; the drawing functions in art.ts
 * ask for a bitmap here first and fall back to their own drawing when it is
 * not available (not loaded yet, failed to load, or no `Image` at all, as in
 * the Node tests).
 */
export type ArtId = 'sunberry' | 'spiralLeaf' | 'bellflower' | 'thornKnot' | 'pinwheel';

const FILES: Record<ArtId, string> = { sunberry, spiralLeaf, bellflower, thornKnot, pinwheel };

/** Which tile color index (0 red, 1 blue, 2 green, 3 yellow, 4 purple, 5 orange) each match icon replaces. */
export const PIECE_ART: Partial<Record<number, ArtId>> = { 0: 'sunberry', 2: 'spiralLeaf', 4: 'bellflower' };

const images = new Map<ArtId, HTMLImageElement>();

/** Starts loading every icon; resolves when all are settled (a failed one is simply left out). */
export function loadArt(): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  return Promise.all(
    (Object.keys(FILES) as ArtId[]).map(
      (id) =>
        new Promise<void>((done) => {
          const img = new Image();
          img.onload = () => {
            images.set(id, img);
            done();
          };
          img.onerror = () => done();
          img.src = FILES[id];
        }),
    ),
  ).then(() => undefined);
}

/** The loaded icon, or null when the caller should draw its own version. */
export function artImage(id: ArtId | undefined): HTMLImageElement | null {
  return (id && images.get(id)) || null;
}

/**
 * Draws an icon centered on the origin in a [size] x [size] square. The icons
 * are square with their own margin, so the aspect ratio is kept as is.
 */
export function drawArt(ctx: CanvasRenderingContext2D, img: HTMLImageElement, size: number): void {
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
}
