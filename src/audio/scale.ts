/**
 * The game's single musical palette: C major pentatonic. Every pitched
 * sound (pops, cascade notes, coins, stars, music) uses these notes, so
 * anything that plays at the same time sounds consonant.
 */

/** Frequency of a note [semitones] above C5 (523.25 Hz). */
export const note = (semitones: number): number => 523.25 * Math.pow(2, semitones / 12);

/** Pitch classes of C major pentatonic: C D E G A. */
export const PENTA_CLASSES = [0, 2, 4, 7, 9];

/** The scale over three octaves (semitones from C5, can start below). */
export const PENTA = [-12, -10, -8, -5, -3, 0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
/** Index of C5 (0 semitones) in PENTA. */
export const ROOT = PENTA.indexOf(0);

/** True when [semitones] belongs to the scale (any octave). */
export function inScale(semitones: number): boolean {
  return PENTA_CLASSES.includes(((Math.round(semitones) % 12) + 12) % 12);
}

/** The note [steps] scale steps above C5 (negative goes down), clamped to the range. */
export function step(steps: number): number {
  return PENTA[Math.max(0, Math.min(PENTA.length - 1, ROOT + steps))];
}

/**
 * The cascade melody: each chain step plays the next note of a rising phrase
 * with little turns (not a plain ladder). From the 8th step on, the chain
 * has "arrived": it holds the top and plays a resolving chord.
 */
export const CASCADE_STEPS = [0, 2, 1, 3, 4, 3, 5, 7];

/** The melody note (semitones) for chain step [i] (0 = the first match). */
export function cascadeNote(i: number): number {
  return step(CASCADE_STEPS[Math.min(i, CASCADE_STEPS.length - 1)]);
}

/** Whether chain step [i] resolves (plays the chord). */
export const cascadeResolves = (i: number): boolean => i >= CASCADE_STEPS.length - 1;

/** The resolving chord: C major (all in the scale), voiced above the melody. */
export const RESOLVE_CHORD = [0, 4, 7, 12, 16];

/** Each tile type's chord tone: scale steps above the current melody note. */
export const TILE_CHORD = [0, 2, 4, 1, 3, 5];
