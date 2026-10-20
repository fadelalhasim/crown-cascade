import type { Special } from '../board';
import { vary, type Engine } from './engine';
import { RESOLVE_CHORD, TILE_CHORD, cascadeNote, cascadeResolves, note, step } from './scale';
import type { Tier } from './soundsA';

/**
 * Phase B sound palette: "toy-like and magical", all on C major pentatonic.
 * Every important sound is transient + body + tail; the frequent ones
 * (touch, swap, pops, landings) are quiet, short and varied (round-robin
 * variants plus ±3-5 % pitch/filter variation) so an hour of play never
 * tires the ear. Bright layers are low-passed; mud is cut by the bus filter.
 */
export class SoundsB {
  /** Round-robin counter: consecutive repeats use different variants. */
  private rr = 0;

  constructor(private readonly e: Engine) {}

  private next(): number {
    this.rr = (this.rr + 1) % 3;
    return this.rr;
  }

  // ------------------------------------------------------------ touch & moves

  /** A soft "tik" under the finger. */
  touch(): void {
    if (!this.e.allow('touch', 0.05)) return;
    const k = this.next();
    this.e.voice(note(step(10 + k)) * vary(0.02), { vol: 0.035, a: 0.002, d: 0.035, r: 0.02, lp: 4000, cat: 'board' });
  }

  /** Two quick rising notes over a soft air whoosh. */
  swap(): void {
    if (!this.e.allow('swap', 0.15)) return;
    const k = this.next();
    this.e.noise({ vol: 0.035, freq: 700 * vary(), to: 2000, q: 1.2, a: 0.02, d: 0.08, r: 0.05, cat: 'board' });
    this.e.voice(note(step(5 + k)), { type: 'triangle', vol: 0.045, a: 0.004, d: 0.05, r: 0.03, lp: 3000, cat: 'board' });
    this.e.voice(note(step(7 + k)), { type: 'triangle', vol: 0.04, a: 0.004, d: 0.06, r: 0.04, lp: 3000, delay: 0.05, cat: 'board' });
  }

  /** A playful "uh-uh": two descending boings and a soft bump. */
  invalid(): void {
    if (!this.e.allow('invalid', 0.3)) return;
    this.e.body(170, { vol: 0.06, cat: 'board' });
    this.e.fm(note(step(2)), { ratio: 1, index: 1.2, index2: 0.2, vol: 0.05, a: 0.004, d: 0.08, r: 0.04, from: 1.12, glide: 0.06, lp: 2500, cat: 'board' });
    this.e.fm(note(step(0)), { ratio: 1, index: 1.2, index2: 0.2, vol: 0.05, a: 0.004, d: 0.1, r: 0.06, from: 1.12, glide: 0.06, lp: 2500, delay: 0.11, cat: 'board' });
  }

  /**
   * A match: the cascade melody note for this chain step, voiced by each tile
   * type in the match on its chord tone (mixed matches form a chord). From
   * the 8th chain step the phrase resolves with a full chord.
   */
  match(cascade: number, size = 3, colors: number[] = [], pan = 0): void {
    if (!this.e.allow('match', 0.4)) return;
    const base = cascadeNote(cascade);
    const n = Math.max(1, Math.min(3, colors.length));
    // Transient: a tiny soft click.
    this.e.noise({ vol: 0.025, freq: 3500, q: 0.8, a: 0.001, d: 0.02, r: 0.01, pan, cat: 'board' });
    const list = colors.length ? colors.slice(0, 3) : [0];
    for (const color of list) {
      const type = ((color % 6) + 6) % 6;
      const tone = base + 0; // melody note for this step
      const f = note(stepAbove(tone, TILE_CHORD[type])) * vary(0.012);
      this.tileVoice(type, f, 0.085 / Math.sqrt(n), pan);
    }
    if (size >= 4) this.e.fm(note(base + 12), { ratio: 3, index: 1.5, vol: 0.03, d: 0.15, r: 0.15, delay: 0.06, verb: 0.35, lp: 5000, pan, cat: 'board' });
    if (cascadeResolves(cascade)) this.resolve(pan);
  }

  /** One tile type's pop timbre. */
  private tileVoice(type: number, f: number, vol: number, pan: number): void {
    const e = this.e;
    switch (type) {
      case 0: // heart: soft round puff
        e.voice(f, { vol, a: 0.012, d: 0.16, r: 0.12, from: 0.94, glide: 0.04, verb: 0.25, pan, cat: 'board' });
        e.voice(f * 2, { vol: vol * 0.2, a: 0.012, d: 0.08, r: 0.06, pan, cat: 'board' });
        break;
      case 1: // drop: "plip" (pitch falls from above)
        e.voice(f, { vol, a: 0.002, d: 0.1, r: 0.06, from: 1.7, glide: 0.06, verb: 0.3, pan, cat: 'board' });
        break;
      case 2: // leaf: wooden pluck
        e.pluck(f, { vol: vol * 1.4, d: 0.22, r: 0.1, bright: 0.9, verb: 0.15, pan, cat: 'board' });
        break;
      case 3: // star: bell
        e.fm(f, { ratio: 3.5, index: 2.2, index2: 0.3, vol, a: 0.002, d: 0.3, r: 0.25, verb: 0.4, lp: 6000, pan, cat: 'board' });
        break;
      case 4: // gem: glass
        e.fm(f * 2, { ratio: 2.76, index: 1.4, index2: 0.1, vol: vol * 0.75, a: 0.001, d: 0.14, r: 0.12, verb: 0.45, lp: 7000, pan, cat: 'board' });
        break;
      default: // flower: chime
        e.fm(f, { ratio: 2, index: 1.2, index2: 0.2, vol, a: 0.003, d: 0.22, r: 0.18, verb: 0.35, lp: 5000, pan, cat: 'board' });
        e.voice(f * 2, { type: 'triangle', vol: vol * 0.25, a: 0.01, d: 0.1, r: 0.08, delay: 0.02, lp: 4000, pan, cat: 'board' });
    }
  }

  /** The resolving chord that crowns a long chain. */
  private resolve(pan: number): void {
    if (!this.e.allow('resolve', 0.8)) return;
    RESOLVE_CHORD.forEach((s, i) =>
      this.e.fm(note(s + 12), { ratio: 2, index: 1, index2: 0.15, vol: 0.045, a: 0.01, d: 0.3, s: 0.3, hold: 0.15, r: 0.5, delay: 0.05 + i * 0.025, verb: 0.5, lp: 5000, pan: pan * 0.5, cat: 'reward' }),
    );
  }

  /** A tile landing: a very soft, short thud (rate-limited). */
  land(strength: number, pan = 0): void {
    if (!this.e.allow('land', 0.06)) return;
    this.e.voice((150 + strength * 40) * vary(0.06), { vol: 0.012 + strength * 0.022, a: 0.002, d: 0.04, r: 0.03, from: 1.4, glide: 0.03, pan, cat: 'board' });
  }

  /** A special is born: a rising sparkle, coloured by its kind. */
  create(special: Special = 'none'): void {
    if (!this.e.allow('create', 0.4)) return;
    const e = this.e;
    e.noise({ vol: 0.035, freq: 900, to: 5000, q: 2, a: 0.06, d: 0.14, r: 0.08, cat: 'special' });
    const up = [0, 2, 4, 5].map((k) => note(step(5 + k)));
    up.forEach((f, i) => e.fm(f, { ratio: 2, index: 1.4, index2: 0.2, vol: 0.04, a: 0.003, d: 0.1, r: 0.1, delay: i * 0.035, verb: 0.35, lp: 6000, cat: 'special' }));
    switch (special) {
      case 'rocketH':
      case 'rocketV':
        e.voice(note(step(8)), { type: 'triangle', vol: 0.04, from: 0.5, glide: 0.12, d: 0.12, r: 0.08, lp: 3500, cat: 'special' });
        break;
      case 'bomb':
        e.body(120, { vol: 0.08, delay: 0.02, cat: 'special' });
        break;
      case 'propeller':
        e.voice(note(step(7)), { type: 'triangle', vol: 0.03, vib: 0.06, vibRate: 22, d: 0.2, r: 0.1, lp: 3000, cat: 'special' });
        break;
      case 'light':
        e.fm(note(step(10)), { ratio: 3.5, index: 2.5, index2: 0.2, vol: 0.04, d: 0.4, r: 0.4, delay: 0.14, verb: 0.6, lp: 7000, cat: 'special' });
        break;
    }
  }

  // ------------------------------------------------------------ specials

  /** Rocket launch: sharp click, rising whoosh, a bright zing tail. */
  rocket(delay = 0): void {
    if (!this.e.allow('rocket', 0.4, delay)) return;
    const e = this.e;
    e.noise({ vol: 0.06, freq: 4000, q: 0.7, a: 0.001, d: 0.02, r: 0.01, delay, cat: 'special' });
    e.noise({ vol: 0.09, freq: 900 * vary(), to: 4200, q: 1.4, a: 0.01, d: 0.22, r: 0.1, delay, cat: 'special' });
    e.fm(note(step(7)), { ratio: 1.5, index: 2, index2: 0.3, vol: 0.035, from: 0.6, glide: 0.18, d: 0.2, r: 0.12, delay, verb: 0.25, lp: 4500, cat: 'special' });
  }

  /** Bomb: heavy and round - a deep body, a soft rumble, a crackle tail. */
  bomb(delay = 0): void {
    if (!this.e.allow('bomb', 0.7, delay)) return;
    const e = this.e;
    e.noise({ vol: 0.07, freq: 2000, q: 0.6, a: 0.001, d: 0.03, r: 0.02, delay, cat: 'special' });
    e.voice(95 * vary(0.03), { vol: 0.26, a: 0.003, d: 0.28, r: 0.2, from: 1.8, glide: 0.08, delay, cat: 'special' });
    e.noise({ filter: 'lowpass', vol: 0.18, freq: 900, to: 120, a: 0.005, d: 0.35, r: 0.2, delay, verb: 0.3, cat: 'special' });
    for (let i = 0; i < 4; i++) e.noise({ vol: 0.025, freq: 2500 + i * 400, q: 4, a: 0.001, d: 0.02, r: 0.02, delay: delay + 0.12 + i * 0.06 * vary(0.3), cat: 'special' });
  }

  /** Propeller: a light, playful whirr with a trill. */
  propeller(delay = 0): void {
    if (!this.e.allow('propeller', 0.4, delay)) return;
    const e = this.e;
    e.voice(note(step(4)), { type: 'triangle', vol: 0.035, vib: 0.05, vibRate: 26, from: 0.8, glide: 0.1, d: 0.3, s: 0.3, r: 0.12, delay, lp: 2500, cat: 'special' });
    e.noise({ vol: 0.035, freq: 1600, q: 3, a: 0.03, d: 0.3, r: 0.1, delay, cat: 'special' });
  }

  /** Light ball: a magical, building shimmer. */
  light(delay = 0): void {
    if (!this.e.allow('light', 0.5, delay)) return;
    [0, 2, 4, 5, 7].forEach((k, i) =>
      this.e.fm(note(step(k + 3)), { ratio: 3.5, index: 1.8, index2: 0.2, vol: 0.035, a: 0.004, d: 0.18, r: 0.15, delay: delay + i * 0.04, verb: 0.5, lp: 6500, cat: 'special' }),
    );
  }

  /** One light-ball beam: a bell climbing the scale. */
  beam(i: number, total: number): void {
    if (!this.e.allow('beam', 0.1)) return;
    const span = Math.max(6, Math.min(total, 14));
    const k = Math.round((Math.min(i, total) / span) * 7);
    this.e.fm(note(step(5 + Math.min(k, 9))), { ratio: 3.5, index: 1.5, index2: 0.1, vol: 0.03, a: 0.002, d: 0.08, r: 0.06, verb: 0.35, lp: 6500, cat: 'special' });
  }

  /** A rocket head zipping through a tile. */
  zip(i: number, pan = 0): void {
    if (!this.e.allow('zip', 0.05)) return;
    this.e.pluck(note(step(9 + (i % 4))), { vol: 0.03, d: 0.05, r: 0.03, bright: 1.3, pan, cat: 'special' });
  }

  /** The light ball's last beam: a satisfying chord. */
  chord(pan = 0): void {
    if (!this.e.allow('chord', 0.6)) return;
    [0, 4, 7, 12].forEach((s, i) =>
      this.e.fm(note(s), { ratio: 2, index: 1.2, index2: 0.15, vol: 0.05, a: 0.004, d: 0.3, s: 0.25, hold: 0.1, r: 0.45, delay: i * 0.02, verb: 0.5, lp: 5000, pan, cat: 'special' }),
    );
  }

  /** A combo: weight (low body) + sparkle + a chord that grows with the tier. */
  combo(tier: Tier, delay = 0): void {
    if (!this.e.allow('combo', 0.9, delay)) return;
    const e = this.e;
    const k = { small: 0, medium: 1, big: 2, huge: 3 }[tier];
    e.noise({ vol: 0.08, freq: 2500, q: 0.6, a: 0.001, d: 0.03, r: 0.02, delay, cat: 'special' });
    e.voice(80 - k * 8, { vol: 0.22 + k * 0.04, from: 2, glide: 0.1, a: 0.003, d: 0.3 + k * 0.08, r: 0.25, delay, cat: 'special' });
    e.noise({ filter: 'lowpass', vol: 0.12 + k * 0.03, freq: 1200, to: 100, a: 0.004, d: 0.3 + k * 0.1, r: 0.25, delay, verb: 0.35, cat: 'special' });
    RESOLVE_CHORD.slice(0, k + 2).forEach((s, i) =>
      e.fm(note(s), { ratio: 2, index: 1.3, index2: 0.2, vol: 0.04, a: 0.005, d: 0.25, s: 0.2, hold: 0.05 * k, r: 0.35, delay: delay + 0.04 + i * 0.03, verb: 0.45, lp: 5500, cat: 'special' }),
    );
    e.duck(0.3 + k * 0.08, 0.5 + k * 0.25);
  }

  // ------------------------------------------------------------ boosters (Phase C)

  /**
   * An in-level booster's activation, each with its own character:
   * hammer = a whoosh then a wooden-steel clank (on [strike]), arrow = a bow
   * twang and a high whoosh, cannon = a round boom with a puff, shuffle = a
   * swirl that climbs the scale.
   */
  tool(kind: 'hammer' | 'arrow' | 'cannon' | 'shuffle', pan = 0, strike = 0.2): void {
    if (!this.e.allow('tool', 0.3)) return;
    const e = this.e;
    switch (kind) {
      case 'hammer':
        e.noise({ vol: 0.05, freq: 500, to: 1800, q: 1.4, a: 0.05, d: strike * 0.8, r: 0.03, pan, cat: 'special' });
        e.body(140, { vol: 0.16, delay: strike, cat: 'special' });
        e.fm(note(step(3)), { ratio: 3.7, index: 2.4, index2: 0.4, vol: 0.05, a: 0.001, d: 0.12, r: 0.12, delay: strike, verb: 0.3, lp: 5000, pan, cat: 'special' });
        e.noise({ vol: 0.05, freq: 3000, q: 0.8, a: 0.001, d: 0.03, r: 0.02, delay: strike, pan, cat: 'special' });
        break;
      case 'arrow':
        e.pluck(note(step(2)), { vol: 0.09, d: 0.25, r: 0.1, bright: 1.4, verb: 0.2, pan, cat: 'special' });
        e.voice(note(step(2)) * 0.5, { type: 'triangle', vol: 0.04, a: 0.002, d: 0.12, r: 0.06, from: 1.06, glide: 0.08, pan, cat: 'special' });
        e.noise({ vol: 0.06, freq: 2500, to: 6000, q: 1.6, a: 0.01, d: 0.16, r: 0.06, delay: 0.08, pan, cat: 'special' });
        break;
      case 'cannon':
        e.noise({ vol: 0.07, freq: 1800, q: 0.6, a: 0.001, d: 0.03, r: 0.02, pan, cat: 'special' });
        e.voice(70 * vary(0.03), { vol: 0.24, a: 0.002, d: 0.26, r: 0.18, from: 2.2, glide: 0.07, pan, cat: 'special' });
        e.noise({ filter: 'lowpass', vol: 0.12, freq: 700, to: 80, a: 0.004, d: 0.3, r: 0.18, verb: 0.25, pan, cat: 'special' });
        break;
      case 'shuffle':
        e.noise({ vol: 0.04, freq: 600, to: 3200, q: 2, a: 0.1, d: 0.25, r: 0.1, cat: 'special' });
        [0, 1, 2, 3, 4, 5, 6].forEach((k, i) =>
          e.fm(note(step(3 + k)), { ratio: 2, index: 1.1, index2: 0.2, vol: 0.03, a: 0.003, d: 0.08, r: 0.08, delay: i * 0.03, verb: 0.4, lp: 6000, cat: 'special' }),
        );
        break;
    }
  }

  /** Aiming a booster starts (two rising notes) or is cancelled (falling). */
  aim(on: boolean): void {
    if (!this.e.allow('aim', 0.1)) return;
    const [a, b] = on ? [step(5), step(7)] : [step(7), step(5)];
    this.e.voice(note(a), { type: 'triangle', vol: 0.04, a: 0.004, d: 0.06, r: 0.04, lp: 3500, cat: 'ui' });
    this.e.voice(note(b), { type: 'triangle', vol: 0.04, a: 0.004, d: 0.07, r: 0.05, delay: 0.06, lp: 3500, cat: 'ui' });
  }

  /** A booster appears on the board (pre-level pick or a gift): a small sparkling fanfare. */
  gift(): void {
    if (!this.e.allow('gift', 0.5)) return;
    [0, 2, 4].forEach((k, i) =>
      this.e.fm(note(step(7 + k)), { ratio: 2, index: 1.2, index2: 0.2, vol: 0.045, a: 0.004, d: 0.14, r: 0.16, delay: i * 0.07, verb: 0.45, lp: 6000, cat: 'reward' }),
    );
    this.e.noise({ vol: 0.025, freq: 4000, to: 7000, q: 2, a: 0.04, d: 0.2, r: 0.1, delay: 0.1, cat: 'reward' });
  }

  /** Out of moves with goals left: a gentle, hopeful "so close" (two soft rising notes). */
  almost(): void {
    if (!this.e.allow('almost', 1)) return;
    this.e.duck(0.25, 1.2);
    [4, 5].forEach((k, i) =>
      this.e.fm(note(step(k)), { ratio: 2, index: 0.8, index2: 0.1, vol: 0.05, a: 0.03, d: 0.3, s: 0.3, hold: 0.1, r: 0.4, delay: i * 0.18, verb: 0.5, lp: 3500, cat: 'reward' }),
    );
  }

  /** Extra moves bought: a bright rising run that lands on the moves counter. */
  extraMoves(): void {
    if (!this.e.allow('extraMoves', 0.5)) return;
    [0, 1, 2, 3, 4].forEach((k, i) =>
      this.e.fm(note(step(5 + k)), { ratio: 2, index: 1.2, index2: 0.2, vol: 0.045, a: 0.003, d: 0.1, r: 0.12, delay: i * 0.05, verb: 0.4, lp: 6000, cat: 'reward' }),
    );
    this.e.body(220, { vol: 0.06, delay: 0.26, cat: 'reward' });
  }

  /** A tutorial completed: a short, warm two-note "well done" (no words). */
  lessonDone(): void {
    if (!this.e.allow('lessonDone', 0.6)) return;
    [4, 7].forEach((k, i) =>
      this.e.fm(note(step(k + 2)), { ratio: 2, index: 1, index2: 0.15, vol: 0.045, a: 0.004, d: 0.14, s: 0.2, hold: 0.04, r: 0.25, delay: i * 0.09, verb: 0.45, lp: 5500, cat: 'ui' }),
    );
  }

  /** The map road drawing on to the next level: soft plucks climbing. */
  pathDraw(): void {
    if (!this.e.allow('pathDraw', 0.5)) return;
    [0, 1, 2, 3, 4].forEach((k, i) => this.e.pluck(note(step(4 + k)), { vol: 0.035, d: 0.12, r: 0.06, bright: 1, delay: i * 0.12, verb: 0.3, cat: 'ui' }));
  }

  /** A level unlocks on the map: a latch click and a bright rising chime. */
  levelUnlock(): void {
    if (!this.e.allow('unlock', 0.5)) return;
    this.e.noise({ vol: 0.05, freq: 3200, q: 1.5, a: 0.001, d: 0.02, r: 0.02, cat: 'reward' });
    [0, 2, 4, 7].forEach((k, i) =>
      this.e.fm(note(step(7 + k)), { ratio: 2, index: 1.3, index2: 0.2, vol: 0.05, a: 0.003, d: 0.16, s: 0.2, hold: 0.05, r: 0.3, delay: 0.04 + i * 0.06, verb: 0.5, lp: 6000, cat: 'reward' }),
    );
  }

  /** A tile turning into a special. */
  convert(): void {
    if (!this.e.allow('convert', 0.1)) return;
    this.e.fm(note(step(12)) * vary(0.02), { ratio: 3.5, index: 1, vol: 0.025, a: 0.002, d: 0.06, r: 0.05, lp: 7000, cat: 'special' });
  }

  // ------------------------------------------------------------ obstacles

  /** Wood crate: a hollow knock (pluck + body); breaking adds a crunch. */
  crack(delay = 0, broke = false): void {
    if (!this.e.allow('crack', 0.15, delay)) return;
    const e = this.e;
    e.pluck(196 * vary(0.05), { vol: 0.09, d: 0.12, r: 0.05, bright: 0.7, delay, cat: 'board' });
    e.body(150, { vol: 0.05, delay, cat: 'board' });
    if (broke) e.noise({ filter: 'lowpass', vol: 0.06, freq: 1800, to: 400, a: 0.002, d: 0.1, r: 0.06, delay, cat: 'board' });
  }

  /** Treasure chest: a creak, then a little coin cascade. */
  chestOpen(): void {
    const e = this.e;
    e.voice(140, { type: 'triangle', vol: 0.04, from: 0.8, glide: 0.2, d: 0.18, r: 0.08, lp: 1200, cat: 'reward' });
    for (let i = 0; i < 5; i++) this.coin(0.12 + i * 0.06);
  }

  /** Ice: a glassy crack; the last layer shatters into tinkles. */
  ice(delay = 0, final = true): void {
    if (!this.e.allow('ice', 0.2, delay)) return;
    const e = this.e;
    e.noise({ vol: 0.05, freq: 5000, q: 0.8, a: 0.001, d: 0.03, r: 0.02, delay, cat: 'board' });
    e.fm(note(step(11)) * vary(0.03), { ratio: 3.7, index: 2, index2: 0.1, vol: 0.035, a: 0.001, d: 0.1, r: 0.08, delay, verb: 0.4, lp: 7500, cat: 'board' });
    if (final) for (let i = 0; i < 3; i++) e.fm(note(step(12 + i)) * vary(0.03), { ratio: 4.1, index: 1.2, vol: 0.02, a: 0.001, d: 0.06, r: 0.05, delay: delay + 0.04 + i * 0.035, verb: 0.4, lp: 8000, cat: 'board' });
  }

  /** Grass: a soft rustle. */
  grass(delay = 0): void {
    if (!this.e.allow('grass', 0.12, delay)) return;
    this.e.noise({ vol: 0.035, freq: 1800 * vary(), q: 0.9, a: 0.01, d: 0.08, r: 0.06, delay, cat: 'board' });
  }

  /** Carpet: a soft cloth flap. */
  carpet(delay = 0): void {
    if (!this.e.allow('carpet', 0.2, delay)) return;
    this.e.noise({ filter: 'lowpass', vol: 0.045, freq: 500, to: 1400, a: 0.02, d: 0.12, r: 0.06, delay, cat: 'board' });
  }

  /** A coin: two bright bell partials. */
  coin(delay = 0): void {
    if (!this.e.allow('coin', 0.15, delay)) return;
    const k = this.next();
    this.e.fm(note(step(12 + k)), { ratio: 2, index: 1.6, index2: 0.2, vol: 0.035, a: 0.001, d: 0.07, r: 0.06, delay, lp: 7000, cat: 'reward' });
    this.e.fm(note(step(14 + k)), { ratio: 2, index: 1.2, index2: 0.2, vol: 0.03, a: 0.001, d: 0.12, r: 0.1, delay: delay + 0.055, verb: 0.35, lp: 7000, cat: 'reward' });
  }

  /** A golden egg collected: a warm golden arpeggio. */
  collect(): void {
    [3, 5, 7, 10].forEach((k, i) =>
      this.e.fm(note(step(k)), { ratio: 2, index: 1.5, index2: 0.2, vol: 0.05, a: 0.003, d: 0.15, r: 0.15, delay: i * 0.055, verb: 0.4, lp: 6000, cat: 'reward' }),
    );
  }

  // ------------------------------------------------------------ rewards & UI

  /** A goal item reaching its slot: a tiny pluck. */
  goalTick(): void {
    if (!this.e.allow('goalTick', 0.06)) return;
    this.e.pluck(note(step(10 + this.next())), { vol: 0.04, d: 0.06, r: 0.04, bright: 1.2, cat: 'reward' });
  }

  /** A goal completed: a bright little fanfare (distinct from ticks). */
  goalDone(): void {
    [5, 7, 9, 10].forEach((k, i) =>
      this.e.fm(note(step(k)), { ratio: 2, index: 1.4, index2: 0.2, vol: 0.055, a: 0.003, d: 0.14, r: 0.18, delay: i * 0.06, verb: 0.4, lp: 6000, cat: 'reward' }),
    );
  }

  /** Win star [i] (0-2): an impact plus a chord that builds 1 → 2 → 3. */
  star(i: number): void {
    const e = this.e;
    e.body(110, { vol: 0.08, cat: 'reward' });
    const chord = [[0], [0, 4], [0, 4, 7, 12]][Math.min(i, 2)];
    chord.forEach((s, k) =>
      e.fm(note(s + 7), { ratio: 2, index: 1.3, index2: 0.2, vol: 0.06, a: 0.003, d: 0.3, s: 0.2, r: 0.4, delay: k * 0.02, verb: 0.45, lp: 5500, cat: 'reward' }),
    );
  }

  win(): void {
    const e = this.e;
    e.duck(0.25, 2.5);
    [0, 2, 4, 5, 7, 10].forEach((k, i) =>
      e.fm(note(step(k)), { ratio: 2, index: 1.3, index2: 0.2, vol: 0.06, a: 0.004, d: 0.18, r: 0.2, delay: i * 0.08, verb: 0.35, lp: 5500, cat: 'reward' }),
    );
    [0, 4, 7, 12].forEach((s) => e.voice(note(s), { type: 'triangle', vol: 0.03, a: 0.08, d: 0.4, s: 0.5, hold: 0.4, r: 0.8, delay: 0.5, verb: 0.5, lp: 3500, cat: 'reward' }));
  }

  /** Losing: warm and gentle - a soft major chord settling down (not sad or harsh). */
  lose(): void {
    const e = this.e;
    e.duck(0.4, 2.5);
    [7, 4, 0].forEach((s, i) => e.voice(note(s - 12), { vol: 0.07, a: 0.06, d: 0.4, s: 0.4, hold: 0.2, r: 0.7, delay: i * 0.22, verb: 0.5, lp: 2000, cat: 'reward' }));
    e.voice(note(-24), { type: 'triangle', vol: 0.04, a: 0.2, d: 0.6, s: 0.5, hold: 0.4, r: 1, delay: 0.5, lp: 900, cat: 'reward' });
  }

  firework(): void {
    if (!this.e.allow('firework', 0.4)) return;
    const e = this.e;
    e.noise({ vol: 0.04, freq: 1800, q: 0.7, a: 0.001, d: 0.05, r: 0.04, cat: 'reward' });
    for (let i = 0; i < 4; i++) e.fm(note(step(12 + ((i * 2) % 5))) * vary(0.03), { ratio: 3.5, index: 1, vol: 0.015, a: 0.001, d: 0.05, r: 0.05, delay: 0.06 + i * 0.05 * vary(0.3), verb: 0.5, lp: 8000, cat: 'reward' });
  }

  /** Buttons: a soft wooden tap. */
  click(): void {
    if (!this.e.allow('click', 0.05)) return;
    this.e.pluck(note(step(7 + this.next())), { vol: 0.045, d: 0.05, r: 0.03, bright: 0.9, cat: 'ui' });
  }

  /** Popups: an airy whoosh up (open) or down (close) with a tiny bell. */
  popup(open: boolean): void {
    const e = this.e;
    e.noise({ vol: 0.03, freq: open ? 600 : 2000, to: open ? 2200 : 600, q: 1.5, a: 0.03, d: 0.1, r: 0.05, cat: 'ui' });
    if (open) e.fm(note(step(9)), { ratio: 2, index: 1, vol: 0.025, a: 0.002, d: 0.08, r: 0.08, delay: 0.08, verb: 0.3, lp: 6000, cat: 'ui' });
  }

  /** Restoration task done: wood thunks and a chime. */
  build(): void {
    const e = this.e;
    for (let i = 0; i < 3; i++) e.pluck(147 * (1 + i * 0.12), { vol: 0.08, d: 0.1, r: 0.05, bright: 0.6, delay: i * 0.09, cat: 'reward' });
    [0, 4, 7].forEach((s, i) => e.fm(note(s), { ratio: 2, index: 1.2, vol: 0.05, a: 0.003, d: 0.25, r: 0.3, delay: 0.32 + i * 0.07, verb: 0.4, lp: 5500, cat: 'reward' }));
  }
}

/** A note [steps] scale steps above the semitone [base] (which must be in the scale). */
function stepAbove(base: number, steps: number): number {
  // Find base's index in the scale, then climb.
  for (let k = -10; k <= 15; k++) if (step(k) === base) return step(k + steps);
  return base;
}
