import type { Category, Engine } from './engine';
import { note } from './scale';

/**
 * Phase A sound effects, kept exactly as they were so the debug menu can
 * A/B them against Phase B. (Same raw oscillator + exponential-decay voice.)
 */

const vary = (amount = 0.04) => 1 + (Math.random() * 2 - 1) * amount;

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  to?: number;
  delay?: number;
  attack?: number;
  verb?: number;
  pan?: number;
  cat?: Category;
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
  cat?: Category;
}

export type Tier = 'small' | 'medium' | 'big' | 'huge';

/** The Phase A voice: raw oscillator, exponential attack and decay. */
export class LegacyVoice {
  private noiseBuf: AudioBuffer | null = null;
  constructor(private readonly e: Engine) {}

  tone(freq: number, dur: number, o: ToneOpts = {}): void {
    const ctx = this.e.ctx;
    if (!ctx) return;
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
    node.connect(this.e.out(o.cat ?? 'board'));
    if (o.verb && this.e.verbIn) {
      const send = ctx.createGain();
      send.gain.value = o.verb;
      node.connect(send).connect(this.e.verbIn);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  noise(dur: number, o: NoiseOpts = {}): void {
    const ctx = this.e.ctx;
    if (!ctx) return;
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
    node.connect(this.e.out(o.cat ?? 'board'));
    if (o.verb && this.e.verbIn) {
      const send = ctx.createGain();
      send.gain.value = o.verb;
      node.connect(send).connect(this.e.verbIn);
    }
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.03);
  }
}

export class SoundsA {
  private v: LegacyVoice;
  constructor(private readonly e: Engine) {
    this.v = new LegacyVoice(e);
  }

  private tone(f: number, d: number, o?: ToneOpts) {
    this.v.tone(f, d, o);
  }
  private noise(d: number, o?: NoiseOpts) {
    this.v.noise(d, o);
  }
  private allow(name: string, dur: number, delay = 0) {
    return this.e.allow(name, dur, delay);
  }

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
  invalid(): void {
    if (!this.allow('invalid', 0.3)) return;
    this.tone(230, 0.09, { type: 'square', vol: 0.035, to: 180 });
    this.tone(200, 0.12, { type: 'square', vol: 0.035, to: 150, delay: 0.1 });
    this.noise(0.08, { vol: 0.08, freq: 300, filter: 'lowpass', delay: 0.02 });
  }
  match(cascade: number, size = 3, _colors: number[] = [], pan = 0): void {
    if (!this.allow('match', 0.4)) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = note(scale[Math.min(cascade, scale.length - 1)]) * vary(0.02);
    this.noise(0.03, { vol: 0.08, freq: 5000, filter: 'highpass', pan });
    this.tone(f, 0.2, { type: 'triangle', vol: 0.15, verb: 0.2, pan });
    this.tone(f * 1.5, 0.26, { vol: 0.07, delay: 0.04, verb: 0.35, pan });
    if (size >= 4) this.tone(f * 2, 0.22, { vol: 0.05, delay: 0.07, verb: 0.4, pan });
  }
  land(strength: number): void {
    if (!this.allow('land', 0.06)) return;
    this.tone((150 + strength * 50) * vary(0.06), 0.06, { vol: 0.02 + strength * 0.04, to: 95 });
  }
  create(): void {
    if (!this.allow('create', 0.4)) return;
    this.noise(0.25, { vol: 0.06, freq: 600, to: 4000, filter: 'bandpass', q: 3 });
    [0, 7, 12, 19].forEach((s, i) => this.tone(note(s + 7) * vary(0.01), 0.18, { type: 'triangle', vol: 0.08, delay: i * 0.035, verb: 0.3 }));
  }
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
  beam(i: number, total: number): void {
    if (!this.allow('beam', 0.1)) return;
    const span = Math.max(8, Math.min(total, 24));
    this.tone(note(Math.min(i, 24) * (12 / span)), 0.09, { type: 'triangle', vol: 0.06, verb: 0.25 });
  }
  zip(): void {
    /* Phase A had no per-tile zip */
  }
  chord(): void {
    /* Phase A had no closing chord */
  }
  combo(tier: Tier): void {
    if (!this.allow('combo', 0.9)) return;
    const k = { small: 0, medium: 1, big: 2, huge: 3 }[tier];
    this.noise(0.06, { vol: 0.25, freq: 3000, filter: 'highpass' });
    this.noise(0.4 + k * 0.15, { vol: 0.25 + k * 0.07, freq: 900, to: 80, verb: 0.35 });
    this.tone(110 - k * 15, 0.5 + k * 0.1, { vol: 0.3, to: 40 });
    [0, 4, 7, 12].slice(0, k + 1).forEach((s, i) => this.tone(note(s + 7), 0.35, { type: 'triangle', vol: 0.08, delay: 0.05 + i * 0.05, verb: 0.4 }));
    this.e.duck(0.35 + k * 0.1, 0.6 + k * 0.3);
  }
  convert(): void {
    if (!this.allow('convert', 0.1)) return;
    this.tone(note(19) * vary(0.03), 0.08, { type: 'triangle', vol: 0.05, verb: 0.3 });
  }
  crack(delay = 0): void {
    if (!this.allow('crack', 0.15, delay)) return;
    this.noise(0.08, { vol: 0.25, freq: 2500, filter: 'highpass', delay });
    this.tone(300 * vary(), 0.05, { type: 'triangle', vol: 0.08, to: 190, delay });
  }
  chestOpen(): void {
    for (let i = 0; i < 4; i++) this.coin(i * 0.07);
  }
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
  coin(delay = 0): void {
    if (!this.allow('coin', 0.15, delay)) return;
    const v = vary(0.05);
    this.tone(1320 * v, 0.08, { vol: 0.06, delay });
    this.tone(1760 * v, 0.14, { vol: 0.06, delay: delay + 0.06, verb: 0.3 });
  }
  collect(): void {
    [7, 12, 16, 19].forEach((s, i) => this.tone(note(s), 0.2, { type: 'triangle', vol: 0.1, delay: i * 0.06, verb: 0.35 }));
  }
  goalTick(): void {
    if (!this.allow('goalTick', 0.06)) return;
    this.tone(note(24) * vary(0.02), 0.06, { vol: 0.06 });
  }
  goalDone(): void {
    [12, 16, 19, 24].forEach((s, i) => this.tone(note(s), 0.2, { type: 'triangle', vol: 0.1, delay: i * 0.06, verb: 0.35 }));
  }
  star(i: number): void {
    this.noise(0.05, { vol: 0.15, freq: 3000, filter: 'highpass' });
    this.tone(note(7 + i * 5), 0.3, { type: 'triangle', vol: 0.18, verb: 0.3 });
    this.tone(note(19 + i * 5), 0.25, { vol: 0.06, delay: 0.04, verb: 0.4 });
  }
  win(): void {
    this.e.duck(0.2, 2.5);
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(note(s), 0.35, { type: 'triangle', vol: 0.14, delay: i * 0.09, verb: 0.3 }));
    [0, 4, 7].forEach((s) => this.tone(note(s + 12), 1.1, { vol: 0.05, delay: 0.65, verb: 0.5 }));
  }
  lose(): void {
    this.e.duck(0.4, 2);
    [7, 4, 0, -5].forEach((s, i) => this.tone(note(s - 12), 0.4, { type: 'sine', vol: 0.1, delay: i * 0.22, verb: 0.4 }));
  }
  firework(): void {
    if (!this.allow('firework', 0.4)) return;
    this.noise(0.05, { vol: 0.08, freq: 2500, filter: 'highpass' });
    this.noise(0.35, { vol: 0.06, freq: 4000, to: 900, filter: 'bandpass', q: 1, delay: 0.04, verb: 0.5 });
  }
  click(): void {
    if (!this.allow('click', 0.05)) return;
    this.tone(820 * vary(0.03), 0.05, { type: 'triangle', vol: 0.06, cat: 'ui' });
  }
  popup(open: boolean): void {
    this.noise(0.12, { vol: 0.04, freq: open ? 500 : 2000, to: open ? 2200 : 500, filter: 'bandpass', q: 2, cat: 'ui' });
  }
  build(): void {
    this.noise(0.3, { vol: 0.2, freq: 500 });
    [0, 7, 12].forEach((s, i) => this.tone(note(s), 0.3, { type: 'triangle', vol: 0.12, delay: 0.1 + i * 0.1, verb: 0.3 }));
  }
}
