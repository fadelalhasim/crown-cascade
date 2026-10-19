import { settings } from './feel/settings';
import { VoiceLimiter } from './voices';

/**
 * Procedural audio engine (Web Audio only, no files).
 *
 *   sources → sfx bus ─┐
 *                      ├─→ master → compressor/limiter → speakers
 *   music → music bus ─┘        ↑
 *   (both) → reverb send ───────┘
 *
 * Every important sound is 2-3 layers (attack transient + body + tail) with a
 * small random pitch/volume variation. A voice limiter (cooldown + caps) keeps
 * big cascades from turning into noise. Music is scheduled ahead with a
 * lookahead timer, ducks under big combos and pauses when the tab is hidden.
 */

const note = (semitones: number) => 523.25 * Math.pow(2, semitones / 12);
/** The game's one scale: C major pentatonic (semitones from C5, two octaves). */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
/** Each tile type's chord tone (scale steps above the current note). */
const TILE_CHORD = [0, 2, 4, 1, 3, 5];
/** Small random variation so repeats don't sound robotic. */
const vary = (amount = 0.04) => 1 + (Math.random() * 2 - 1) * amount;

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  /** Glide to this frequency over the tone. */
  to?: number;
  delay?: number;
  attack?: number;
  /** Fraction of the signal sent to the reverb. */
  verb?: number;
  pan?: number;
  bus?: 'sfx' | 'music';
}

interface NoiseOpts {
  pan?: number;
  vol?: number;
  freq?: number;
  to?: number;
  q?: number;
  filter?: BiquadFilterType;
  delay?: number;
  verb?: number;
  bus?: 'sfx' | 'music';
}

/** Background tracks: chords per bar, pentatonic melody, bass, light drums. */
interface Track {
  bpm: number;
  vol: number;
  /** One chord (semitones from C5) per bar. */
  chords: number[][];
  /** Eighth notes, semitones from C5 (null = rest). */
  melody: (number | null)[];
  /** Drum pattern per eighth: k = kick, h = hat, s = soft snare, . = rest. */
  drums: string;
}

const TRACKS: Record<'home' | 'map' | 'play', Track> = {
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

export type Song = keyof typeof TRACKS;

/** Per-sound limits (cooldown seconds, voices at once). */
const RULES = {
  touch: { cooldown: 0.03, max: 2 },
  land: { cooldown: 0.035, max: 3 },
  match: { cooldown: 0.05, max: 3 },
  beam: { cooldown: 0.022, max: 6 },
  convert: { cooldown: 0.03, max: 4 },
  crack: { cooldown: 0.03, max: 4 },
  ice: { cooldown: 0.03, max: 4 },
  grass: { cooldown: 0.04, max: 3 },
  carpet: { cooldown: 0.05, max: 2 },
  rocket: { cooldown: 0.04, max: 4 },
  bomb: { cooldown: 0.06, max: 3 },
  propeller: { cooldown: 0.05, max: 3 },
  goalTick: { cooldown: 0.045, max: 3 },
  coin: { cooldown: 0.03, max: 4 },
  zip: { cooldown: 0.025, max: 4 },
  click: { cooldown: 0.03, max: 2 },
};

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private verbIn: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private _muted = false;
  readonly voices = new VoiceLimiter(RULES);
  private song: Song | null = null;
  /** Tempo of the current track (effects sync to it). */
  get bpm(): number {
    return this.song ? TRACKS[this.song].bpm : 112;
  }
  private songTimer: number | null = null;
  private songAt = 0;
  private songStep = 0;

  get muted(): boolean {
    return this._muted;
  }

  set muted(m: boolean) {
    this._muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  /** Voices currently sounding (debug overlay). */
  get activeVoices(): number {
    return this.ctx ? this.voices.active(this.ctx.currentTime) : 0;
  }

  /** Browsers only allow audio after a user gesture; call this from one. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.setup();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && document.visibilityState === 'visible') void this.ctx.resume();
  }

  private setup(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this._muted ? 0 : 1;
    this.master.connect(limiter);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.6 * settings.sfx;
    this.sfxBus.connect(this.master);
    // Music is softened above 6 kHz so nothing gets harsh.
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 6000;
    soften.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32 * settings.music;
    this.musicBus.connect(soften);
    // A small generated room reverb.
    const verb = ctx.createConvolver();
    verb.buffer = this.impulse(1.6, 2.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.25;
    verb.connect(wet).connect(this.master);
    this.verbIn = ctx.createGain();
    this.verbIn.connect(verb);
    settings.onChange(() => this.applyVolumes());
    // Pause everything while the tab/app is hidden; resume on return.
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.visibilityState === 'hidden') void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.sfxBus || !this.musicBus) return;
    this.sfxBus.gain.setTargetAtTime(0.6 * settings.sfx, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(0.32 * settings.music, this.ctx.currentTime, 0.05);
  }

  private impulse(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  /** Whether a named sound may play now (voice limiting). */
  private allow(name: string, duration: number, delay = 0): boolean {
    const ctx = this.ctx;
    if (!ctx || this._muted || ctx.state !== 'running') return false;
    return this.voices.request(name, ctx.currentTime + delay, duration);
  }

  private out(bus: 'sfx' | 'music' = 'sfx'): GainNode {
    return bus === 'music' ? this.musicBus! : this.sfxBus!;
  }

  private tone(freq: number, dur: number, o: ToneOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
    const vol = o.vol ?? 0.2;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + (o.attack ?? 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node: AudioNode = osc.connect(gain);
    if (o.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      node = node.connect(p);
    }
    node.connect(this.out(o.bus));
    if (o.verb && this.verbIn) {
      const send = ctx.createGain();
      send.gain.value = o.verb;
      node.connect(send).connect(this.verbIn);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, o: NoiseOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (!this.noiseBuf) {
      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = vary(0.1);
    const filter = ctx.createBiquadFilter();
    filter.type = o.filter ?? 'lowpass';
    filter.Q.value = o.q ?? 1;
    filter.frequency.setValueAtTime(o.freq ?? 1000, t0);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node: AudioNode = src.connect(filter).connect(gain);
    if (o.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      node = node.connect(p);
    }
    node.connect(this.out(o.bus));
    if (o.verb && this.verbIn) {
      const send = ctx.createGain();
      send.gain.value = o.verb;
      node.connect(send).connect(this.verbIn);
    }
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.03);
  }

  // ------------------------------------------------------------ touch & moves

  touch(): void {
    if (!this.allow('touch', 0.05)) return;
    const v = vary();
    this.noise(0.02, { vol: 0.05, freq: 4000, filter: 'highpass' });
    this.tone(1500 * v, 0.04, { vol: 0.05, to: 1900 * v });
  }

  swap(): void {
    if (!this.allow('swap', 0.15)) return;
    const v = vary();
    this.noise(0.12, { vol: 0.06, freq: 900, to: 2600, filter: 'bandpass', q: 2 });
    this.tone(420 * v, 0.11, { type: 'triangle', vol: 0.1, to: 650 * v });
  }

  /** The dull "nope" of an invalid swap. */
  invalid(): void {
    if (!this.allow('invalid', 0.3)) return;
    this.tone(230, 0.09, { type: 'square', vol: 0.035, to: 180 });
    this.tone(200, 0.12, { type: 'square', vol: 0.035, to: 150, delay: 0.1 });
    this.noise(0.08, { vol: 0.08, freq: 300, filter: 'lowpass', delay: 0.02 });
  }

  /** A match; pitch climbs a pentatonic scale with the cascade. */
  match(cascade: number, size = 3, colors: number[] = [], pan = 0): void {
    if (!this.allow('match', 0.4)) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = note(scale[Math.min(cascade, scale.length - 1)]) * vary(0.02);
    this.noise(0.03, { vol: 0.08, freq: 5000, filter: 'highpass', pan }); // attack
    if (settings.audio === 'A' || !colors.length) {
      this.tone(f, 0.2, { type: 'triangle', vol: 0.15, verb: 0.2, pan }); // body
      this.tone(f * 1.5, 0.26, { vol: 0.07, delay: 0.04, verb: 0.35, pan }); // tail
    } else {
      // Every tile type has its own timbre on its own chord tone: mixed matches make a chord.
      const base = scale.indexOf(scale[Math.min(cascade, scale.length - 1)]);
      for (const color of colors.slice(0, 3)) {
        const step = TILE_CHORD[((color % 6) + 6) % 6];
        const fr = note(PENTA[Math.min(PENTA.length - 1, base + step)]) * vary(0.01);
        this.tileVoice(((color % 6) + 6) % 6, fr, 0.11 / Math.sqrt(colors.length), pan);
      }
    }
    if (size >= 4) this.tone(f * 2, 0.22, { vol: 0.05, delay: 0.07, verb: 0.4, pan });
  }

  /** One tile type's pop timbre at frequency [f]. */
  private tileVoice(type: number, f: number, vol: number, pan: number): void {
    switch (type) {
      case 0: // heart: soft, round
        this.tone(f, 0.24, { type: 'sine', vol, attack: 0.02, verb: 0.3, pan });
        this.tone(f * 2, 0.12, { type: 'sine', vol: vol * 0.25, attack: 0.02, pan });
        break;
      case 1: // drop: a "plip" (pitch falls fast)
        this.tone(f * 1.6, 0.12, { type: 'sine', vol, to: f * 0.9, verb: 0.35, pan });
        break;
      case 2: // leaf: pluck
        this.tone(f, 0.16, { type: 'triangle', vol, verb: 0.2, pan });
        this.noise(0.03, { vol: vol * 0.5, freq: 3000, filter: 'bandpass', q: 3, pan });
        break;
      case 3: // star: bell (inharmonic partial)
        this.tone(f, 0.35, { type: 'sine', vol, verb: 0.45, pan });
        this.tone(f * 2.76, 0.18, { type: 'sine', vol: vol * 0.35, verb: 0.45, pan });
        break;
      case 4: // gem: glassy
        this.tone(f * 2, 0.2, { type: 'sine', vol: vol * 0.8, verb: 0.5, pan });
        this.tone(f * 4.2, 0.1, { type: 'sine', vol: vol * 0.25, pan });
        break;
      default: // flower: chime
        this.tone(f, 0.26, { type: 'triangle', vol: vol * 0.8, verb: 0.35, pan });
        this.tone(f * 2, 0.2, { type: 'sine', vol: vol * 0.4, delay: 0.015, verb: 0.35, pan });
    }
  }

  /** A tile landing; [strength] 0-1 grows with the fall. */
  land(strength: number): void {
    if (!this.allow('land', 0.06)) return;
    this.tone((150 + strength * 50) * vary(0.06), 0.06, { vol: 0.02 + strength * 0.04, to: 95 });
  }

  /** A special is born (power-up). */
  create(): void {
    if (!this.allow('create', 0.4)) return;
    this.noise(0.25, { vol: 0.06, freq: 600, to: 4000, filter: 'bandpass', q: 3 });
    [0, 7, 12, 19].forEach((s, i) => this.tone(note(s + 7) * vary(0.01), 0.18, { type: 'triangle', vol: 0.08, delay: i * 0.035, verb: 0.3 }));
  }

  // ------------------------------------------------------------ specials

  rocket(delay = 0): void {
    if (!this.allow('rocket', 0.4, delay)) return;
    this.noise(0.04, { vol: 0.12, freq: 3000, filter: 'highpass', delay });
    this.noise(0.38, { vol: 0.2, freq: 1000 * vary(), to: 5000, filter: 'bandpass', q: 1.5, delay });
    this.tone(260 * vary(), 0.32, { type: 'sawtooth', vol: 0.035, to: 1300, delay, verb: 0.2 });
  }

  bomb(delay = 0): void {
    if (!this.allow('bomb', 0.7, delay)) return;
    this.noise(0.05, { vol: 0.3, freq: 2500, filter: 'highpass', delay });
    this.noise(0.55, { vol: 0.42, freq: 800, to: 90, delay, verb: 0.3 });
    this.tone(130 * vary(), 0.45, { vol: 0.32, to: 38, delay });
  }

  propeller(delay = 0): void {
    if (!this.allow('propeller', 0.4, delay)) return;
    for (let k = 0; k < 5; k++) this.tone((480 + k * 110) * vary(0.03), 0.06, { type: 'square', vol: 0.025, delay: delay + k * 0.06 });
    this.noise(0.4, { vol: 0.06, freq: 1500, filter: 'bandpass', q: 4, delay });
  }

  light(delay = 0): void {
    if (!this.allow('light', 0.5, delay)) return;
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(note(s), 0.22, { vol: 0.08, delay: delay + i * 0.045, verb: 0.4 }));
  }

  /** One light-ball beam; pitch climbs with each beam. */
  beam(i: number, total: number): void {
    if (!this.allow('beam', 0.1)) return;
    const span = Math.max(8, Math.min(total, 24));
    this.tone(note(Math.min(i, 24) * (12 / span)), 0.09, { type: 'triangle', vol: 0.06, verb: 0.25 });
  }

  /** A combo landing; bigger tiers are lower, longer and duck the music. */
  combo(tier: 'small' | 'medium' | 'big' | 'huge'): void {
    if (!this.allow('combo', 0.9)) return;
    const k = { small: 0, medium: 1, big: 2, huge: 3 }[tier];
    this.noise(0.06, { vol: 0.25, freq: 3000, filter: 'highpass' });
    this.noise(0.4 + k * 0.15, { vol: 0.25 + k * 0.07, freq: 900, to: 80, verb: 0.35 });
    this.tone(110 - k * 15, 0.5 + k * 0.1, { vol: 0.3, to: 40 });
    [0, 4, 7, 12].slice(0, k + 1).forEach((s, i) => this.tone(note(s + 7), 0.35, { type: 'triangle', vol: 0.08, delay: 0.05 + i * 0.05, verb: 0.4 }));
    this.duck(0.35 + k * 0.1, 0.6 + k * 0.3);
  }

  /** A tile turning into a special (light-ball combos, bonus). */
  convert(): void {
    if (!this.allow('convert', 0.1)) return;
    this.tone(note(19) * vary(0.03), 0.08, { type: 'triangle', vol: 0.05, verb: 0.3 });
  }

  // ------------------------------------------------------------ obstacles

  /** Wood crate hit. */
  crack(delay = 0): void {
    if (!this.allow('crack', 0.15, delay)) return;
    this.noise(0.08, { vol: 0.25, freq: 2500, filter: 'highpass', delay });
    this.tone(300 * vary(), 0.05, { type: 'triangle', vol: 0.08, to: 190, delay });
  }

  /** Ice: a glassy crack. */
  ice(delay = 0): void {
    if (!this.allow('ice', 0.2, delay)) return;
    this.tone(2200 * vary(), 0.12, { vol: 0.06, delay, verb: 0.3 });
    this.tone(3100 * vary(), 0.09, { vol: 0.04, delay: delay + 0.02 });
    this.noise(0.1, { vol: 0.18, freq: 3500, filter: 'highpass', delay });
  }

  grass(delay = 0): void {
    if (!this.allow('grass', 0.12, delay)) return;
    this.noise(0.12, { vol: 0.08, freq: 2200, filter: 'bandpass', q: 2, delay });
  }

  carpet(delay = 0): void {
    if (!this.allow('carpet', 0.2, delay)) return;
    this.noise(0.2, { vol: 0.07, freq: 500, to: 1200, filter: 'lowpass', delay });
  }

  /** Coins (chest, coin counter). */
  coin(delay = 0): void {
    if (!this.allow('coin', 0.15, delay)) return;
    const v = vary(0.05);
    this.tone(1320 * v, 0.08, { vol: 0.06, delay });
    this.tone(1760 * v, 0.14, { vol: 0.06, delay: delay + 0.06, verb: 0.3 });
  }

  /** A golden egg reaching an exit. */
  collect(): void {
    [7, 12, 16, 19].forEach((s, i) => this.tone(note(s), 0.2, { type: 'triangle', vol: 0.1, delay: i * 0.06, verb: 0.35 }));
  }

  // ------------------------------------------------------------ feedback

  /** A goal item reaching its slot. */
  goalTick(): void {
    if (!this.allow('goalTick', 0.06)) return;
    this.tone(note(24) * vary(0.02), 0.06, { vol: 0.06 });
  }

  /** A goal completed. */
  goalDone(): void {
    [12, 16, 19, 24].forEach((s, i) => this.tone(note(s), 0.2, { type: 'triangle', vol: 0.1, delay: i * 0.06, verb: 0.35 }));
  }

  /** One win star landing; [i] is 0-2 (rising). */
  star(i: number): void {
    this.noise(0.05, { vol: 0.15, freq: 3000, filter: 'highpass' });
    this.tone(note(7 + i * 5), 0.3, { type: 'triangle', vol: 0.18, verb: 0.3 });
    this.tone(note(19 + i * 5), 0.25, { vol: 0.06, delay: 0.04, verb: 0.4 });
  }

  win(): void {
    this.duck(0.2, 2.5);
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(note(s), 0.35, { type: 'triangle', vol: 0.14, delay: i * 0.09, verb: 0.3 }));
    [0, 4, 7].forEach((s) => this.tone(note(s + 12), 1.1, { vol: 0.05, delay: 0.65, verb: 0.5 }));
  }

  /** Calm and soft (no harsh sounds on a loss). */
  lose(): void {
    this.duck(0.4, 2);
    [7, 4, 0, -5].forEach((s, i) => this.tone(note(s - 12), 0.4, { type: 'sine', vol: 0.1, delay: i * 0.22, verb: 0.4 }));
  }

  /** A soft firework pop (win screen). */
  firework(): void {
    if (!this.allow('firework', 0.4)) return;
    this.noise(0.05, { vol: 0.08, freq: 2500, filter: 'highpass' });
    this.noise(0.35, { vol: 0.06, freq: 4000, to: 900, filter: 'bandpass', q: 1, delay: 0.04, verb: 0.5 });
  }

  /** A rocket head zipping through a tile ([i] = tiles passed, rising a little). */
  zip(i: number, pan = 0): void {
    if (!this.allow('zip', 0.05)) return;
    this.tone(note(PENTA[Math.min(PENTA.length - 1, 5 + (i % 6))]) * 2, 0.04, { type: 'triangle', vol: 0.025, pan });
    this.noise(0.03, { vol: 0.03, freq: 5000, filter: 'bandpass', q: 2, pan });
  }

  /** A resolving chord (the light ball's last beam). */
  chord(pan = 0): void {
    if (!this.allow('chord', 0.6)) return;
    [0, 4, 7, 12].forEach((s, i) => this.tone(note(s), 0.6, { type: 'triangle', vol: 0.07, delay: i * 0.02, verb: 0.5, pan }));
  }

  click(): void {
    if (!this.allow('click', 0.05)) return;
    this.tone(820 * vary(0.03), 0.05, { type: 'triangle', vol: 0.06 });
  }

  /** Popup open (rising) or close (falling). */
  popup(open: boolean): void {
    this.noise(0.12, { vol: 0.04, freq: open ? 500 : 2000, to: open ? 2200 : 500, filter: 'bandpass', q: 2 });
  }

  build(): void {
    this.noise(0.3, { vol: 0.2, freq: 500 });
    [0, 7, 12].forEach((s, i) => this.tone(note(s), 0.3, { type: 'triangle', vol: 0.12, delay: 0.1 + i * 0.1, verb: 0.3 }));
  }

  /** A short buzz on phones for big moments (respects the vibration setting). */
  buzz(ms: number): void {
    settings.vibrate(ms);
  }

  /** Every sound effect by name, for the debug sound board. */
  catalog(): [string, () => void][] {
    return [
      ['touch', () => this.touch()],
      ['swap', () => this.swap()],
      ['invalid', () => this.invalid()],
      ['match ×1', () => this.match(0, 3)],
      ['match (4+)', () => this.match(1, 4)],
      ['land', () => this.land(0.7)],
      ['create special', () => this.create()],
      ['rocket', () => this.rocket()],
      ['bomb', () => this.bomb()],
      ['propeller', () => this.propeller()],
      ['light ball', () => this.light()],
      ['beam', () => this.beam(4, 12)],
      ['rocket zip', () => this.zip(3)],
      ['light ball chord', () => this.chord()],
      ['combo small', () => this.combo('small')],
      ['combo medium', () => this.combo('medium')],
      ['combo big', () => this.combo('big')],
      ['combo huge', () => this.combo('huge')],
      ['convert', () => this.convert()],
      ['crate', () => this.crack()],
      ['ice', () => this.ice()],
      ['grass', () => this.grass()],
      ['carpet', () => this.carpet()],
      ['coin', () => this.coin()],
      ['egg collect', () => this.collect()],
      ['goal tick', () => this.goalTick()],
      ['goal done', () => this.goalDone()],
      ['star 1', () => this.star(0)],
      ['star 2', () => this.star(1)],
      ['star 3', () => this.star(2)],
      ['firework', () => this.firework()],
      ['win', () => this.win()],
      ['lose', () => this.lose()],
      ['click', () => this.click()],
      ['popup open', () => this.popup(true)],
      ['popup close', () => this.popup(false)],
      ['build', () => this.build()],
    ];
  }

  /** Plays a cascade of [n] chain steps, the way a long chain sounds in play. */
  cascadeDemo(n: number): void {
    for (let i = 0; i < n; i++) setTimeout(() => this.match(i, 3), i * 380);
  }

  // ------------------------------------------------------------ music

  /** Lowers the music for a moment (big combos, win). */
  duck(depth: number, seconds: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const g = this.musicBus.gain;
    const base = 0.32 * settings.music;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(base * (1 - depth), t, 0.03);
    g.setTargetAtTime(base, t + seconds, 0.4);
  }

  /** Switches the background track (null stops it). */
  music(song: Song | null): void {
    if (song === this.song) return;
    this.song = song;
    this.songStep = 0;
    this.songAt = 0;
    if (this.songTimer === null && song) this.songTimer = window.setInterval(() => this.scheduleSong(), 90);
    if (this.songTimer !== null && !song) {
      clearInterval(this.songTimer);
      this.songTimer = null;
    }
  }

  /** Schedules the next notes a little ahead, so timer jitter never makes it stutter. */
  private scheduleSong(): void {
    const ctx = this.ctx;
    if (!ctx || !this.song || this._muted || ctx.state !== 'running' || settings.music <= 0) {
      this.songAt = 0;
      return;
    }
    const tr = TRACKS[this.song];
    const step = 30 / tr.bpm; // eighth note
    if (this.songAt < ctx.currentTime) this.songAt = ctx.currentTime + 0.05;
    while (this.songAt < ctx.currentTime + 0.4) {
      const i = this.songStep % tr.melody.length;
      const delay = this.songAt - ctx.currentTime;
      const bar = Math.floor(i / 8) % tr.chords.length;
      const chord = tr.chords[bar];
      const v = tr.vol;
      const m = tr.melody[i];
      if (m !== null) this.tone(note(m), step * 1.6, { type: 'triangle', vol: 0.11 * v, delay, verb: 0.25, bus: 'music' });
      if (i % 8 === 0) {
        // Pad: the bar's chord, soft and long.
        for (const n of chord) this.tone(note(n - 12), step * 7.6, { type: 'sine', vol: 0.05 * v, attack: 0.15, delay, verb: 0.4, bus: 'music' });
      }
      if (i % 4 === 0) this.tone(note(chord[0] - 24), step * 3.6, { type: 'triangle', vol: 0.12 * v, delay, bus: 'music' });
      const drum = tr.drums[i % tr.drums.length];
      if (drum === 'k') this.tone(110, 0.14, { vol: 0.16 * v, to: 45, delay, bus: 'music' });
      else if (drum === 'h') this.noise(0.04, { vol: 0.035 * v, freq: 7000, filter: 'highpass', delay, bus: 'music' });
      else if (drum === 's') this.noise(0.1, { vol: 0.05 * v, freq: 1800, filter: 'bandpass', q: 0.8, delay, bus: 'music' });
      this.songAt += step;
      this.songStep++;
    }
  }
}
