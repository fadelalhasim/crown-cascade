import { settings } from '../feel/settings';
import type { Engine } from './engine';
import { note } from './scale';
import { LegacyVoice } from './soundsA';

/** Phase A background music (one 4-bar loop per screen), kept for A/B. */

interface Track {
  bpm: number;
  vol: number;
  chords: number[][];
  melody: (number | null)[];
  drums: string;
}

export const TRACKS_A: Record<'home' | 'map' | 'play', Track> = {
  home: {
    bpm: 88,
    vol: 0.5,
    chords: [
      [0, 4, 7],
      [-3, 0, 4],
      [-7, -3, 0],
      [-5, -1, 2],
    ],
    melody: [7, null, 9, 7, 4, null, 2, null, 4, null, 7, null, 9, 12, 9, null, 7, null, 4, 2, 0, null, 2, null, 4, null, 2, null, -1, null, null, null],
    drums: 'k...h...k...h...k...h...k...h.h.',
  },
  map: {
    bpm: 100,
    vol: 0.45,
    chords: [
      [-5, -1, 2],
      [0, 4, 7],
      [-3, 0, 4],
      [-7, -3, 0],
    ],
    melody: [2, 4, 7, null, 9, 7, 4, null, 7, 9, 12, null, 9, null, 7, null, 4, 2, 0, null, 2, 4, 2, null, -1, 0, 2, null, 4, null, null, null],
    drums: 'k.h.s.h.k.h.s.h.k.h.s.h.k.hhs.h.',
  },
  play: {
    bpm: 112,
    vol: 0.38,
    chords: [
      [0, 4, 7],
      [-5, -1, 2],
      [-3, 0, 4],
      [-7, -3, 0],
    ],
    melody: [12, null, 9, 7, 9, null, 7, 4, 7, null, 4, 2, 4, null, null, null, 2, 4, 7, null, 9, 7, 4, 2, 0, null, 2, 4, 2, null, null, null],
    drums: 'k.h.s.h.k.hkh.s.hk.h.s.h.k.hks.h',
  },
};

export type SongName = keyof typeof TRACKS_A;

export class MusicA {
  private v: LegacyVoice;
  private song: SongName | null = null;
  private timer: number | null = null;
  private at = 0;
  private stepN = 0;

  constructor(private readonly e: Engine) {
    this.v = new LegacyVoice(e);
  }

  get bpm(): number {
    return this.song ? TRACKS_A[this.song].bpm : 112;
  }

  play(song: SongName | null): void {
    if (song === this.song) return;
    this.song = song;
    this.stepN = 0;
    this.at = 0;
    if (this.timer === null && song) this.timer = window.setInterval(() => this.schedule(), 90);
    if (this.timer !== null && !song) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    const ctx = this.e.ctx;
    if (!ctx || !this.song || this.e.muted || ctx.state !== 'running' || settings.music <= 0) {
      this.at = 0;
      return;
    }
    const tr = TRACKS_A[this.song];
    const stepT = 30 / tr.bpm;
    if (this.at < ctx.currentTime) this.at = ctx.currentTime + 0.05;
    while (this.at < ctx.currentTime + 0.4) {
      const i = this.stepN % tr.melody.length;
      const delay = this.at - ctx.currentTime;
      const chord = tr.chords[Math.floor(i / 8) % tr.chords.length];
      const vol = tr.vol;
      const m = tr.melody[i];
      if (m !== null) this.v.tone(note(m), stepT * 1.6, { type: 'triangle', vol: 0.11 * vol, delay, verb: 0.25, cat: 'music' });
      if (i % 8 === 0) for (const n of chord) this.v.tone(note(n - 12), stepT * 7.6, { type: 'sine', vol: 0.05 * vol, attack: 0.15, delay, verb: 0.4, cat: 'music' });
      if (i % 4 === 0) this.v.tone(note(chord[0] - 24), stepT * 3.6, { type: 'triangle', vol: 0.12 * vol, delay, cat: 'music' });
      const drum = tr.drums[i % tr.drums.length];
      if (drum === 'k') this.v.tone(110, 0.14, { vol: 0.16 * vol, to: 45, delay, cat: 'music' });
      else if (drum === 'h') this.v.noise(0.04, { vol: 0.035 * vol, freq: 7000, filter: 'highpass', delay, cat: 'music' });
      else if (drum === 's') this.v.noise(0.1, { vol: 0.05 * vol, freq: 1800, filter: 'bandpass', q: 0.8, delay, cat: 'music' });
      this.at += stepT;
      this.stepN++;
    }
  }
}
