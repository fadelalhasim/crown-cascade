import { settings } from './feel/settings';
/** Synthesized sound effects (Web Audio), so the game ships without audio files. */

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  to?: number;
  delay?: number;
}

interface NoiseOpts {
  vol?: number;
  freq?: number;
  to?: number;
  filter?: BiquadFilterType;
  delay?: number;
}

const note = (semitones: number) => 523.25 * Math.pow(2, semitones / 12);

/**
 * Background tunes: pentatonic eighth notes (semitones from C5, null = rest)
 * over one bass note per bar. Kept very quiet under the effects.
 */
const SONGS = {
  home: {
    bpm: 92,
    vol: 0.03,
    melody: [0, 4, 7, 4, 9, 7, 4, 2, 0, 2, 4, 7, 4, 2, 0, null, -3, 0, 4, 0, 7, 4, 2, 0, 2, 4, 7, 9, 7, 4, 2, null],
    bass: [0, -3, -7, -5, 0, -3, -5, -5],
  },
  play: {
    bpm: 116,
    vol: 0.022,
    melody: [7, 9, 12, 9, 7, 4, 7, null, 4, 7, 9, 7, 4, 2, 0, null, 0, 2, 4, 7, 9, 7, 4, 2, 4, 2, 0, 2, 4, null, 0, null],
    bass: [0, -7, -3, -5, 0, -7, -5, 0],
  },
} as const;
export type Song = keyof typeof SONGS;

export class Sfx {
  muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private song: Song | null = null;
  private songTimer: number | null = null;
  private songAt = 0;
  private songStep = 0;

  /** Browsers only allow audio after a user gesture; call this from one. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private tone(freq: number, dur: number, o: ToneOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(o.vol ?? 0.2, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, o: NoiseOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    if (!this.noiseBuf) {
      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = o.filter ?? 'lowpass';
    filter.frequency.setValueAtTime(o.freq ?? 1000, t0);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(o.vol ?? 0.3, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  /** Finger down on a tile. */
  touch(): void {
    this.tone(1500, 0.035, { type: 'sine', vol: 0.05, to: 1900 });
  }

  /** A tile landing; [strength] 0-1 grows with the fall. */
  land(strength: number): void {
    this.tone(180 + strength * 60, 0.06, { type: 'sine', vol: 0.03 + strength * 0.05, to: 110 });
  }

  /** One light-ball beam; pitch climbs with each beam. */
  beam(i: number, total: number): void {
    if (i > 24 && i % 2) return;
    const step = Math.min(i, 24);
    this.tone(note(step * (12 / Math.max(8, Math.min(total, 24)))), 0.09, { type: 'triangle', vol: 0.07 });
  }

  /** A combo landing; bigger tiers are lower and longer. */
  combo(tier: 'small' | 'medium' | 'big' | 'huge'): void {
    const k = { small: 0, medium: 1, big: 2, huge: 3 }[tier];
    this.noise(0.4 + k * 0.15, { vol: 0.25 + k * 0.08, freq: 900, to: 80 });
    this.tone(110 - k * 15, 0.5 + k * 0.1, { type: 'sine', vol: 0.3, to: 40 });
    [0, 4, 7, 12].slice(0, k + 1).forEach((s, i) => this.tone(note(s + 7), 0.3, { type: 'triangle', vol: 0.08, delay: 0.05 + i * 0.05 }));
  }

  /** A tile turning into a special (light-ball combos, bonus). */
  convert(): void {
    this.tone(note(19), 0.08, { type: 'triangle', vol: 0.05 });
  }

  /** Praise text; higher tiers get brighter chords. */
  praise(tier: number): void {
    [0, 4, 7, 12, 16].slice(0, tier + 2).forEach((s, i) => this.tone(note(s + 12), 0.25, { type: 'triangle', vol: 0.06, delay: i * 0.05 }));
  }

  /** A goal item reaching its slot. */
  goalTick(): void {
    this.tone(note(24), 0.06, { type: 'sine', vol: 0.06 });
  }

  /** A goal completed. */
  goalDone(): void {
    [12, 16, 19, 24].forEach((s, i) => this.tone(note(s), 0.2, { type: 'triangle', vol: 0.1, delay: i * 0.06 }));
  }

  click(): void {
    this.tone(820, 0.06, { type: 'triangle', vol: 0.08 });
  }
  swap(): void {
    this.tone(440, 0.1, { type: 'triangle', vol: 0.12, to: 660 });
  }
  invalid(): void {
    this.tone(300, 0.1, { type: 'square', vol: 0.05, to: 220 });
    this.tone(300, 0.1, { type: 'square', vol: 0.05, to: 220, delay: 0.12 });
  }
  match(cascade: number): void {
    // Climbs a pentatonic scale, so long chains stay musical.
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = note(scale[Math.min(cascade, scale.length - 1)]);
    this.tone(f, 0.18, { vol: 0.18 });
    this.tone(f * 1.5, 0.22, { vol: 0.1, delay: 0.05 });
  }
  create(): void {
    this.tone(660, 0.25, { type: 'triangle', vol: 0.14, to: 1320 });
  }
  rocket(delay = 0): void {
    this.noise(0.35, { vol: 0.22, freq: 1200, to: 4000, filter: 'bandpass', delay });
    this.tone(300, 0.3, { type: 'sawtooth', vol: 0.04, to: 1200, delay });
  }
  bomb(delay = 0): void {
    this.noise(0.5, { vol: 0.5, freq: 700, to: 100, delay });
    this.tone(140, 0.4, { vol: 0.3, to: 40, delay });
  }
  propeller(delay = 0): void {
    for (let k = 0; k < 4; k++) this.tone(500 + k * 120, 0.08, { type: 'square', vol: 0.04, delay: delay + k * 0.07 });
  }
  light(delay = 0): void {
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(note(s), 0.2, { vol: 0.1, delay: delay + i * 0.05 }));
  }
  crack(delay = 0): void {
    this.noise(0.12, { vol: 0.3, freq: 2500, filter: 'highpass', delay });
  }
  win(): void {
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(note(s), 0.35, { type: 'triangle', vol: 0.16, delay: i * 0.09 }));
  }
  lose(): void {
    [7, 4, 0, -5].forEach((s, i) => this.tone(note(s), 0.32, { type: 'triangle', vol: 0.14, delay: i * 0.2 }));
  }
  /** A golden egg reaching an exit. */
  collect(): void {
    this.tone(note(7), 0.2, { type: 'triangle', vol: 0.16 });
    this.tone(note(12), 0.3, { type: 'triangle', vol: 0.16, delay: 0.12 });
  }

  /** Breaking ice. */
  ice(delay = 0): void {
    this.tone(2200, 0.15, { vol: 0.08, delay });
    this.noise(0.1, { vol: 0.2, freq: 3000, filter: 'highpass', delay });
  }

  /** One win star landing; [i] is 0-2. */
  star(i: number): void {
    this.tone(note(7 + i * 5), 0.3, { type: 'triangle', vol: 0.18 });
    this.tone(note(19 + i * 5), 0.25, { vol: 0.06, delay: 0.04 });
  }

  /** A short buzz on phones for big moments (silent when muted). */
  buzz(ms: number): void {
    settings.vibrate(ms);
  }

  /** Switches the background tune (null stops it). */
  music(song: Song | null): void {
    if (song === this.song) return;
    this.song = song;
    this.songStep = 0;
    this.songAt = 0;
    if (this.songTimer === null && song) this.songTimer = window.setInterval(() => this.scheduleSong(), 100);
    if (this.songTimer !== null && !song) {
      clearInterval(this.songTimer);
      this.songTimer = null;
    }
  }

  /** Schedules the next notes a little ahead, so timers don't make it stutter. */
  private scheduleSong(): void {
    const ctx = this.ctx;
    if (!ctx || !this.song || this.muted || ctx.state !== 'running') {
      this.songAt = 0;
      return;
    }
    const s = SONGS[this.song];
    const step = 30 / s.bpm;
    if (this.songAt < ctx.currentTime) this.songAt = ctx.currentTime + 0.05;
    while (this.songAt < ctx.currentTime + 0.35) {
      const i = this.songStep % s.melody.length;
      const delay = this.songAt - ctx.currentTime;
      const m = s.melody[i];
      if (m !== null) this.tone(note(m), step * 1.7, { type: 'triangle', vol: s.vol, delay });
      if (i % 4 === 0) this.tone(note(s.bass[(i / 4) % s.bass.length] - 24), step * 3.8, { vol: s.vol * 1.6, delay });
      this.songAt += step;
      this.songStep++;
    }
  }

  build(): void {
    this.noise(0.3, { vol: 0.2, freq: 500, delay: 0 });
    [0, 7, 12].forEach((s, i) => this.tone(note(s), 0.3, { type: 'triangle', vol: 0.14, delay: 0.1 + i * 0.1 }));
  }
}
