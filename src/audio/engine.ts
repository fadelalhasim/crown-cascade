import { settings } from '../feel/settings';
import { VoiceLimiter, type VoiceRule } from '../voices';

/**
 * The audio engine: context, buses, mix and the synthesis building blocks
 * that every sound is made from. No audio files: everything is generated.
 *
 *   ui ──────┐
 *   board ───┤                                   ┌─ highpass 70 Hz ─ shelf −5 dB @ 7 kHz ─┐
 *   special ─┼─ sfx bus ──────────────────────────┘                                        ├─ master ─ limiter ─ out
 *   reward ──┘                                                                              │
 *   music bus ─ lowpass (dips on impacts) ──────────────────────────────────────────────────┤
 *   reverb send (generated room) ───────────────────────────────────────────────────────────┘
 */

export type Category = 'ui' | 'board' | 'special' | 'reward' | 'music';

/** Category gains (gain staging: frequent board sounds sit lowest). */
const CATEGORY_GAIN: Record<Category, number> = { ui: 0.55, board: 0.6, special: 0.8, reward: 0.75, music: 1 };

/** Small random variation so repeats never sound identical. */
export const vary = (amount = 0.04): number => 1 + (Math.random() * 2 - 1) * amount;

export interface Env {
  /** Attack, decay and release seconds; sustain level 0-1; hold seconds at sustain. */
  a?: number;
  d?: number;
  s?: number;
  hold?: number;
  r?: number;
  /** Curve of the decays (time constant fraction; lower = snappier). */
  curve?: number;
}

export interface VoiceOpts extends Env {
  /** Send to this node instead of the category bus (music layers). */
  dest?: AudioNode;
  type?: OscillatorType;
  vol?: number;
  delay?: number;
  pan?: number;
  verb?: number;
  cat?: Category;
  /** Pitch envelope: start at freq × from, glide to freq over [glide] seconds. */
  from?: number;
  glide?: number;
  /** Glide to this multiple of freq over the whole sound instead. */
  to?: number;
  /** Lowpass cutoff (Hz) to tame bright sounds. */
  lp?: number;
  /** Vibrato: depth (fraction of freq) and rate (Hz). */
  vib?: number;
  vibRate?: number;
}

export interface FmOpts extends VoiceOpts {
  /** Modulator frequency = carrier × ratio. */
  ratio?: number;
  /** Modulation index at the start, decaying to [index2] (bell → softer). */
  index?: number;
  index2?: number;
}

export interface NoiseOpts extends Env {
  dest?: AudioNode;
  vol?: number;
  delay?: number;
  pan?: number;
  verb?: number;
  cat?: Category;
  filter?: BiquadFilterType;
  freq?: number;
  to?: number;
  q?: number;
}

export class Engine {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  sfxBus: GainNode | null = null;
  musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  verbIn: GainNode | null = null;
  private cats = new Map<Category, GainNode>();
  private noiseBuf: AudioBuffer | null = null;
  private plucks = new Map<number, AudioBuffer>();
  private _muted = false;
  readonly voices: VoiceLimiter;

  constructor(rules: Record<string, VoiceRule>) {
    this.voices = new VoiceLimiter(rules, 30);
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(m: boolean) {
    this._muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  get running(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !this._muted;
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
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed' && document.visibilityState === 'visible') {
      void this.ctx.resume().then(() => (this.needsResume = false)).catch(() => {});
    }
    this.voices.maxVoices = settings.tier === 'low' ? 16 : settings.tier === 'medium' ? 24 : 30;
  }

  /** Set when the system took the audio away; the next user touch brings it back. */
  needsResume = false;

  /** Output latency the device reports (s): base + output, when known. */
  get latency(): number {
    const c = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    return c ? (c.baseLatency ?? 0) + (c.outputLatency ?? 0) : 0;
  }

  private setup(): void {
    // "interactive" asks the device for its shortest output buffer (taps feel instant).
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    // Phones can suspend or "interrupt" audio (a call, headphones, Bluetooth switching):
    // when that happens while the game is visible, the next touch resumes it.
    ctx.addEventListener('statechange', () => {
      if (ctx.state !== 'running' && document.visibilityState === 'visible') this.needsResume = true;
    });
    // Limiter: catches peaks; with the gain staging below it rarely works hard.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 8;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.18;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this._muted ? 0 : 1;
    this.master.connect(limiter);
    // SFX: cut the mud below 70 Hz and soften the very top.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 70;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 7000;
    shelf.gain.value = -5;
    hp.connect(shelf).connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.6 * settings.sfx;
    this.sfxBus.connect(hp);
    for (const cat of ['ui', 'board', 'special', 'reward'] as Category[]) {
      const g = ctx.createGain();
      g.gain.value = CATEGORY_GAIN[cat];
      g.connect(this.sfxBus);
      this.cats.set(cat, g);
    }
    // Music: softened above 6 kHz; this filter also dips on big impacts.
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 6000;
    this.musicFilter.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32 * settings.music;
    this.musicBus.connect(this.musicFilter);
    this.cats.set('music', this.musicBus);
    const verb = ctx.createConvolver();
    verb.buffer = this.impulse(1.6, 2.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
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

  applyVolumes(): void {
    if (!this.ctx || !this.sfxBus || !this.musicBus) return;
    this.sfxBus.gain.setTargetAtTime(0.6 * settings.sfx, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(0.32 * settings.music, this.ctx.currentTime, 0.05);
  }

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

  /** A quick low-pass dip on the music (felt on hit-stop impacts). */
  dip(seconds: number, cutoff = 700): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicFilter) return;
    const f = this.musicFilter.frequency;
    const t = ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setTargetAtTime(cutoff, t, 0.015);
    f.setTargetAtTime(6000, t + seconds, 0.12);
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

  /** Whether a named sound may start (voice limiting). */
  allow(name: string, duration: number, delay = 0): boolean {
    const ctx = this.ctx;
    if (!ctx || this._muted || ctx.state !== 'running') return false;
    return this.voices.request(name, ctx.currentTime + delay, duration);
  }

  out(cat: Category = 'board'): GainNode {
    return this.cats.get(cat) ?? this.sfxBus!;
  }

  /** Routes a voice's output: optional pan, its category bus, and a reverb send. */
  private route(node: AudioNode, o: { pan?: number; verb?: number; cat?: Category; dest?: AudioNode }): void {
    const ctx = this.ctx!;
    let n = node;
    if (o.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      n = n.connect(p);
    }
    n.connect(o.dest ?? this.out(o.cat));
    // The low tier skips the reverb sends (the convolver is the costliest node on a phone).
    if (o.verb && this.verbIn && settings.tier !== 'low') {
      const send = ctx.createGain();
      send.gain.value = o.verb;
      n.connect(send).connect(this.verbIn);
    }
  }

  /** ADSR on a gain param; returns when the sound has fully faded. */
  private env(g: AudioParam, t0: number, peak: number, e: Env): number {
    const a = e.a ?? 0.005;
    const d = e.d ?? 0.08;
    const s = e.s ?? 0;
    const hold = e.hold ?? 0;
    const r = e.r ?? 0.08;
    const c = e.curve ?? 0.3;
    g.setValueAtTime(0.0001, t0);
    g.linearRampToValueAtTime(peak, t0 + a);
    const sustain = Math.max(0.0001, peak * s);
    g.setTargetAtTime(sustain, t0 + a, d * c);
    const end = t0 + a + d + hold;
    g.setTargetAtTime(0.0001, end, r * c);
    return end + r * 1.4;
  }

  /** A pitched voice: oscillator + ADSR + optional pitch envelope, vibrato, lowpass. */
  voice(freq: number, o: VoiceOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    const f = osc.frequency;
    if (o.from) {
      f.setValueAtTime(freq * o.from, t0);
      f.exponentialRampToValueAtTime(freq, t0 + (o.glide ?? 0.05));
    } else f.setValueAtTime(freq, t0);
    const g = ctx.createGain();
    const end = this.env(g.gain, t0, o.vol ?? 0.1, o);
    if (o.to) f.exponentialRampToValueAtTime(Math.max(20, freq * o.to), end);
    let node: AudioNode = osc.connect(g);
    if (o.lp) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = o.lp;
      node = node.connect(lp);
    }
    if (o.vib) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = o.vibRate ?? 6;
      const depth = ctx.createGain();
      depth.gain.value = freq * o.vib;
      lfo.connect(depth).connect(f);
      lfo.start(t0);
      lfo.stop(end + 0.05);
    }
    this.route(node, o);
    osc.start(t0);
    osc.stop(end + 0.05);
  }

  /** Two-operator FM: bells, glass and magic tones. */
  fm(freq: number, o: FmOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    car.frequency.setValueAtTime(freq * (o.from ?? 1), t0);
    if (o.from) car.frequency.exponentialRampToValueAtTime(freq, t0 + (o.glide ?? 0.05));
    mod.frequency.setValueAtTime(freq * (o.ratio ?? 2), t0);
    const i0 = (o.index ?? 2) * freq;
    const i1 = (o.index2 ?? 0.2) * freq;
    modGain.gain.setValueAtTime(i0, t0);
    modGain.gain.setTargetAtTime(Math.max(1, i1), t0 + 0.005, (o.d ?? 0.15) * 0.5);
    mod.connect(modGain).connect(car.frequency);
    const g = ctx.createGain();
    const end = this.env(g.gain, t0, o.vol ?? 0.08, o);
    let node: AudioNode = car.connect(g);
    if (o.lp) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = o.lp;
      node = node.connect(lp);
    }
    this.route(node, o);
    car.start(t0);
    mod.start(t0);
    car.stop(end + 0.05);
    mod.stop(end + 0.05);
  }

  /** Filtered noise with an envelope: whooshes, sparkle, wood, ice, rustle. */
  noise(o: NoiseOpts = {}): void {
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
    src.loop = true;
    src.playbackRate.value = vary(0.08);
    const filter = ctx.createBiquadFilter();
    filter.type = o.filter ?? 'bandpass';
    filter.Q.value = o.q ?? 1;
    const g = ctx.createGain();
    const end = this.env(g.gain, t0, o.vol ?? 0.1, o);
    filter.frequency.setValueAtTime(o.freq ?? 1500, t0);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, end);
    this.route(src.connect(filter).connect(g), o);
    src.start(t0, Math.random() * 0.8);
    src.stop(end + 0.05);
  }

  /**
   * Karplus-Strong pluck (wood, strings): a noise burst circulating in a
   * short averaged delay line. Buffers are cached per pitch.
   */
  pluck(freq: number, o: VoiceOpts & { bright?: number } = {}): void {
    if (!Number.isFinite(freq) || freq < 20) return;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const key = Math.round(freq);
    let buf = this.plucks.get(key);
    if (!buf) {
      const sr = ctx.sampleRate;
      const len = Math.floor(sr * 0.7);
      buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      const n = Math.max(2, Math.round(sr / freq));
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const keep = 0.996;
      for (let i = n; i < len; i++) d[i] = keep * 0.5 * (d[i - n] + d[i - n + 1 < i ? i - n + 1 : i - n]);
      this.plucks.set(key, buf);
    }
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (freq / key) * vary(0.01);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = o.lp ?? 2600 * (o.bright ?? 1);
    const g = ctx.createGain();
    const end = this.env(g.gain, t0, o.vol ?? 0.15, { a: 0.002, d: o.d ?? 0.25, s: 0, r: o.r ?? 0.1, curve: o.curve ?? 0.35 });
    this.route(src.connect(lp).connect(g), o);
    src.start(t0);
    src.stop(Math.min(end, t0 + 0.69));
  }

  /** A short resonant body ("thud"): a pitched sine drop plus a band-passed knock. */
  body(freq: number, o: VoiceOpts = {}): void {
    this.voice(freq, { ...o, from: o.from ?? 1.6, glide: o.glide ?? 0.04, a: 0.002, d: o.d ?? 0.09, s: 0, r: o.r ?? 0.05, type: 'sine' });
    this.noise({ vol: (o.vol ?? 0.1) * 0.6, freq: freq * 3, q: 6, filter: 'bandpass', a: 0.001, d: 0.03, r: 0.02, delay: o.delay, pan: o.pan, cat: o.cat });
  }
}
