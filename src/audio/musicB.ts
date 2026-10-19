import { settings } from '../feel/settings';
import type { Engine } from './engine';
import { note } from './scale';

/**
 * Phase B background music. Each track has three 4-bar sections played in
 * a form (e.g. A B A C), so it doesn't feel repetitive after a few minutes.
 * Instruments: soft FM lead, warm pad, plucked bass, light percussion.
 *
 * Adaptive layers on the level track:
 * - cascade: an arpeggio and shaker that fade in with cascade energy;
 * - tension: a soft pulse when moves are running out.
 * Tracks crossfade when the screen changes. Melodies use the pentatonic
 * palette; chords are plain C major diatonic, so SFX always fit.
 */

type Bar = (number | null)[];
interface Section {
  /** One chord per bar (semitones from C5). */
  chords: number[][];
  /** 32 eighth notes (4 bars); null = rest. */
  melody: Bar;
}
interface Track {
  bpm: number;
  /** Overall level of this track. */
  vol: number;
  /** Lead loudness (the level track keeps it low so SFX lead). */
  lead: number;
  sections: Record<'A' | 'B' | 'C', Section>;
  form: ('A' | 'B' | 'C')[];
  /** 32-step drum pattern: k kick, s soft snare, h hat, . rest. */
  drums: string;
}

const C = [0, 4, 7];
const Am = [-3, 0, 4];
const F = [-7, -3, 0];
const G = [-5, -1, 2];
const Em = [-8, -5, -1];
const Dm = [-10, -7, -3];
const _ = null;

export const TRACKS_B: Record<'home' | 'map' | 'play', Track> = {
  home: {
    bpm: 84,
    vol: 0.55,
    lead: 1,
    sections: {
      A: { chords: [C, Am, F, G], melody: [4, _, 7, _, 9, 7, 4, _, 2, _, 4, _, 7, _, _, _, 0, _, 4, _, 7, 9, 7, _, 2, _, _, _, _, _, _, _] },
      B: { chords: [F, G, Em, Am], melody: [9, _, 12, _, 9, 7, _, _, 7, _, 9, _, 7, 4, _, _, 4, _, 7, _, 4, 2, _, _, 2, 4, 2, 0, _, _, _, _] },
      C: { chords: [F, C, Dm, G], melody: [12, _, _, 9, _, 7, _, _, 9, _, _, 7, _, 4, _, _, 7, _, 4, _, 2, _, 4, _, 7, _, _, _, _, _, _, _] },
    },
    form: ['A', 'B', 'A', 'C'],
    drums: 'k.......h.......k.......h...h...',
  },
  map: {
    bpm: 100,
    vol: 0.5,
    lead: 1,
    sections: {
      A: { chords: [C, G, Am, F], melody: [7, 9, 12, _, 9, 7, _, 4, 7, _, 4, 2, 4, _, _, _, 2, 4, 7, _, 9, _, 7, 4, 2, _, 0, _, _, _, _, _] },
      B: { chords: [F, G, C, Am], melody: [9, _, 9, 7, 9, _, 12, _, 14, _, 12, _, 9, _, _, _, 7, _, 7, 4, 7, _, 9, _, 7, 4, 2, _, _, _, _, _] },
      C: { chords: [Dm, G, C, C], melody: [4, _, 2, _, 4, 7, _, _, 9, _, 7, _, 4, _, 2, _, 0, _, 2, 4, 7, _, _, _, 12, _, _, _, _, _, _, _] },
    },
    form: ['A', 'A', 'B', 'C'],
    drums: 'k...s...k.k.s...k...s...k...s.h.',
  },
  play: {
    bpm: 112,
    vol: 0.42,
    lead: 0.65,
    sections: {
      A: { chords: [C, Am, F, G], melody: [12, _, _, _, 9, _, 7, _, _, _, 4, _, 7, _, _, _, 9, _, _, _, 7, _, 4, _, _, _, 2, _, 4, _, _, _] },
      B: { chords: [F, G, C, Am], melody: [9, _, _, _, 12, _, _, _, 7, _, _, _, 9, _, 7, _, 4, _, _, _, 7, _, _, _, 2, _, 4, _, _, _, _, _] },
      // A breathing section: no lead, just the groove.
      C: { chords: [Am, F, C, G], melody: Array<number | null>(32).fill(null) },
    },
    form: ['A', 'B', 'A', 'C'],
    drums: 'k...s...k.k.s...k...s...k...s.k.',
  },
};

export type SongB = keyof typeof TRACKS_B;

interface Playing {
  song: SongB;
  out: GainNode;
  cascade: GainNode;
  tension: GainNode;
  at: number;
  step: number;
}

export class MusicB {
  private cur: Playing | null = null;
  private timer: number | null = null;
  private energy = 0;
  private tensionLevel = 0;

  constructor(private readonly e: Engine) {}

  get song(): SongB | null {
    return this.cur?.song ?? null;
  }

  get bpm(): number {
    return this.cur ? TRACKS_B[this.cur.song].bpm : 112;
  }

  /** Seconds until the next grid line ([div] per beat, e.g. 4 = 16th notes). */
  toGrid(div = 4): number {
    const ctx = this.e.ctx;
    if (!ctx || !this.cur) return 0;
    const unit = 60 / this.bpm / div;
    const phase = (ctx.currentTime - this.cur.at + 1000 * unit) % unit;
    return phase < 1e-3 ? 0 : unit - phase;
  }

  /** Crossfades to [song] (null fades out). */
  play(song: SongB | null): void {
    if ((this.cur?.song ?? null) === song) return;
    const ctx = this.e.ctx;
    const fade = 0.8;
    if (this.cur && ctx) {
      const old = this.cur.out;
      old.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.setTargetAtTime(0.0001, ctx.currentTime, fade / 3);
      setTimeout(() => old.disconnect(), (fade + 0.6) * 1000);
    }
    this.cur = null;
    if (song) this.pending = song;
    if (!song) this.pending = null;
    this.start();
    if (this.timer === null) this.timer = window.setInterval(() => this.schedule(), 90);
  }

  private pending: SongB | null = null;

  /** Creates the new track's gain nodes once the audio context exists. */
  private start(): void {
    const ctx = this.e.ctx;
    const bus = this.e.musicBus;
    if (!ctx || !bus || !this.pending) return;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, ctx.currentTime);
    out.gain.setTargetAtTime(TRACKS_B[this.pending].vol, ctx.currentTime, 0.25);
    out.connect(bus);
    const cascade = ctx.createGain();
    cascade.gain.value = 0;
    cascade.connect(out);
    const tension = ctx.createGain();
    tension.gain.value = 0;
    tension.connect(out);
    this.cur = { song: this.pending, out, cascade, tension, at: ctx.currentTime + 0.1, step: 0 };
    this.pending = null;
    this.applyLayers(true);
  }

  /** Adaptive layers: cascade energy (0-1) and last-moves tension (0-1). */
  setLayers(energy: number, tension: number): void {
    if (Math.abs(energy - this.energy) < 0.03 && Math.abs(tension - this.tensionLevel) < 0.03) return;
    this.energy = energy;
    this.tensionLevel = tension;
    this.applyLayers(false);
  }

  private applyLayers(now: boolean): void {
    const ctx = this.e.ctx;
    if (!ctx || !this.cur) return;
    const t = ctx.currentTime;
    const level = this.cur.song === 'play';
    this.cur.cascade.gain.setTargetAtTime(level ? Math.min(1, this.energy * 1.3) : 0, t, now ? 0.01 : 0.25);
    this.cur.tension.gain.setTargetAtTime(level ? this.tensionLevel : 0, t, now ? 0.01 : 0.6);
  }

  private schedule(): void {
    const ctx = this.e.ctx;
    if (!ctx) return;
    if (this.pending) this.start();
    const p = this.cur;
    if (!p || this.e.muted || ctx.state !== 'running' || settings.music <= 0) {
      if (p && ctx) p.at = Math.max(p.at, ctx.currentTime + 0.05);
      return;
    }
    const tr = TRACKS_B[p.song];
    const stepT = 30 / tr.bpm; // eighth note
    if (p.at < ctx.currentTime) p.at = ctx.currentTime + 0.05;
    while (p.at < ctx.currentTime + 0.4) {
      this.playStep(p, tr, p.step, p.at - ctx.currentTime, stepT);
      p.at += stepT;
      p.step++;
    }
  }

  private playStep(p: Playing, tr: Track, i: number, delay: number, stepT: number): void {
    const e = this.e;
    const sec = tr.sections[tr.form[Math.floor(i / 32) % tr.form.length]];
    const s = i % 32;
    const chord = sec.chords[Math.floor(s / 8)];
    const out = p.out;
    // Lead: a soft FM voice.
    const m = sec.melody[s];
    if (m !== null) e.fm(note(m), { ratio: 1, index: 0.9, index2: 0.25, vol: 0.075 * tr.lead, a: 0.01, d: stepT * 1.2, s: 0.3, hold: stepT * 0.4, r: stepT * 1.2, delay, verb: 0.3, lp: 3200, dest: out });
    // Pad: the bar's chord, warm and long.
    if (s % 8 === 0) {
      for (const n of chord) e.voice(note(n - 12), { type: 'triangle', vol: 0.028, a: 0.25, d: stepT * 3, s: 0.6, hold: stepT * 3, r: stepT * 2, delay, verb: 0.45, lp: 1800, dest: out });
    }
    // Bass: plucked root on beats 1 and 3.
    if (s % 4 === 0) e.pluck(note(chord[0] - 24), { vol: 0.12, d: stepT * 2.5, r: 0.1, bright: 0.45, delay, dest: out });
    // Percussion.
    const drum = tr.drums[s];
    if (drum === 'k') e.voice(58, { vol: 0.16, a: 0.002, d: 0.1, r: 0.05, from: 2.4, glide: 0.04, delay, dest: out });
    else if (drum === 's') e.noise({ vol: 0.035, freq: 1900, q: 0.8, a: 0.002, d: 0.06, r: 0.05, delay, dest: out });
    else if (drum === 'h') e.noise({ vol: 0.018, freq: 8000, q: 0.7, a: 0.001, d: 0.025, r: 0.02, delay, dest: out });
    // Adaptive cascade layer: arpeggio + shaker (silent unless faded in).
    if (this.energy > 0.02) {
      const arp = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 12];
      e.fm(note(arp[s % 4]), { ratio: 3, index: 1, index2: 0.15, vol: 0.035, a: 0.003, d: stepT * 0.6, r: stepT * 0.5, delay, lp: 5000, dest: p.cascade });
      e.noise({ vol: 0.02, freq: 6000, q: 1, a: 0.002, d: 0.03, r: 0.02, delay, dest: p.cascade });
    }
    // Adaptive tension layer: a soft pulse on every beat.
    if (this.tensionLevel > 0.02 && s % 2 === 0) {
      e.voice(note(chord[0] - 24), { vol: 0.07, a: 0.01, d: stepT * 0.8, r: stepT * 0.4, delay, lp: 600, dest: p.tension });
      if (s % 8 === 6) e.fm(note(chord[2] + 12), { ratio: 2, index: 0.6, vol: 0.02, a: 0.002, d: 0.05, r: 0.05, delay, lp: 4000, dest: p.tension });
    }
  }
}
