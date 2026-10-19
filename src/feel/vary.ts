/**
 * Deterministic presentation variation. Small differences in timing and
 * size make cascades feel organic, but they come from a hash of stable
 * inputs (tile id, row, column, a channel number), never Math.random, so a
 * replay of the same events looks exactly the same.
 */

/** A well-mixed 32-bit integer hash of up to four integers. */
export function hash(a: number, b = 0, c = 0, d = 0): number {
  let h = 0x9e3779b1 ^ Math.imul(a | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35) ^ Math.imul(b | 0, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 13), 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca77) ^ Math.imul(d | 0, 0xc2b2ae3d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

/** Deterministic value in [0, 1). */
export function hash01(a: number, b = 0, c = 0, d = 0): number {
  return hash(a, b, c, d) / 4294967296;
}

/** A multiplier in [1 − amount, 1 + amount] for this key (e.g. amount 0.08 → ±8%). */
export function vary(amount: number, a: number, b = 0, c = 0, d = 0): number {
  return 1 + (hash01(a, b, c, d) * 2 - 1) * amount;
}
