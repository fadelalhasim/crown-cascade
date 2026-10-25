import { FEEL, type Quality } from './feelConfig';
import type { FpsChoice } from './pacing';
import { platform } from '../platform';

/**
 * Feel/presentation settings. Stored under their own key so the game save
 * format never changes.
 */

export type QualityChoice = Quality | 'auto';
export type MotionPreset = 'snappy' | 'balanced' | 'bouncy';
/** 'A' = Phase A behavior, 'B' = Phase B (for side-by-side comparison in the debug menu). */
export type Phase = 'A' | 'B';

interface Stored {
  quality: QualityChoice;
  reduceMotion: boolean;
  vibration: boolean;
  music: number;
  sfx: number;
  preset: MotionPreset;
  motion: Phase;
  audio: Phase;
  colorblind: boolean;
  fps: FpsChoice;
}

const KEY = 'crown-cascade-settings-v1';

/**
 * The OS "reduce motion" preference. The media query is created once and
 * kept current by a listener: this is read per tile per frame, and calling
 * matchMedia() each time is slow and allocates.
 */
let osReduced = false;
try {
  if (typeof matchMedia === 'function') {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    osReduced = mq.matches;
    mq.addEventListener?.('change', (e) => (osReduced = e.matches));
  }
} catch {
  osReduced = false;
}
const prefersReduced = (): boolean => osReduced;

/** A first guess before any frame has been measured. */
function guessQuality(): Quality {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
  const cores = nav?.hardwareConcurrency ?? 4;
  const mem = nav?.deviceMemory ?? 4;
  if (cores <= 2 || mem <= 2) return 'low';
  if (cores <= 4 || mem <= 4) return 'medium';
  return 'high';
}

class Settings {
  quality: QualityChoice = 'auto';
  /** The user's own toggle; reducedMotion also follows the OS setting. */
  reduceMotion = false;
  vibration = true;
  music = 0.7;
  sfx = 1;
  /** Motion preset (applied by feel/tuning.ts). */
  preset: MotionPreset = 'balanced';
  /** A/B comparison switches. */
  motion: Phase = 'B';
  audio: Phase = 'B';
  /** Frame rate: the display's own (auto), 60, or 30 to save battery. */
  fps: FpsChoice = 'auto';
  /** The period frames are drawn at now (s); auto quality judges "slow" against it. */
  framePeriod = 1 / 60;
  /** Colorblind mode: a clear inner symbol on each tile type. */
  colorblind = false;
  /** Debug A/B for idle motion only: 'C' = calm (Phase C), 'B' = Phase B's livelier idle. Not saved. */
  idleMotion: 'B' | 'C' = 'C';
  /** Debug toggles to compare with and without each feel feature. */
  feature = { shake: true, hitStop: true, particles: true };
  /** Tier picked by auto-detection. */
  private autoTier: Quality = guessQuality();
  private listeners: (() => void)[] = [];

  /** The tier every effect system should read. */
  get tier(): Quality {
    return this.quality === 'auto' ? this.autoTier : this.quality;
  }

  get reducedMotion(): boolean {
    return this.reduceMotion || prefersReduced();
  }

  /** Particle budget for the current tier (fewer with reduced motion). */
  get particleCap(): number {
    const cap = FEEL.particles.cap[this.tier];
    return this.reducedMotion ? Math.round(cap * 0.4) : cap;
  }

  /** Scales particle counts for the tier; 0 when particles are switched off. */
  particleScale(): number {
    if (!this.feature.particles) return 0;
    const s = FEEL.particles.countScale[this.tier] * FEEL.scale.particles;
    return this.reducedMotion ? s * 0.5 : s;
  }

  load(): void {
    try {
      const raw = platform.getItem(KEY);
      if (!raw) return;
      const s = JSON.parse(raw) as Partial<Stored>;
      if (s.quality && ['auto', 'high', 'medium', 'low'].includes(s.quality)) this.quality = s.quality;
      if (typeof s.reduceMotion === 'boolean') this.reduceMotion = s.reduceMotion;
      if (typeof s.vibration === 'boolean') this.vibration = s.vibration;
      if (typeof s.music === 'number' && s.music >= 0 && s.music <= 1) this.music = s.music;
      if (typeof s.sfx === 'number' && s.sfx >= 0 && s.sfx <= 1) this.sfx = s.sfx;
      if (s.preset === 'snappy' || s.preset === 'balanced' || s.preset === 'bouncy') this.preset = s.preset;
      if (s.motion === 'A' || s.motion === 'B') this.motion = s.motion;
      if (s.audio === 'A' || s.audio === 'B') this.audio = s.audio;
      if (typeof s.colorblind === 'boolean') this.colorblind = s.colorblind;
      if (s.fps === 'auto' || s.fps === 60 || s.fps === 30) this.fps = s.fps;
    } catch {
      /* unreadable settings: keep the defaults */
    }
  }

  save(): void {
    const s: Stored = {
      quality: this.quality,
      reduceMotion: this.reduceMotion,
      vibration: this.vibration,
      music: this.music,
      sfx: this.sfx,
      preset: this.preset,
      motion: this.motion,
      audio: this.audio,
      colorblind: this.colorblind,
      fps: this.fps,
    };
    try {
      platform.setItem(KEY, JSON.stringify(s));
    } catch {
      /* storage full or blocked */
    }
    this.listeners.forEach((l) => l());
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  /**
   * Auto quality: fed real frame times; steps the tier down when frames stay
   * slow, and back up a tier when they stay fast for a long while.
   */
  private slow = 0;
  private fast = 0;
  reportFrame(realDt: number): void {
    if (this.quality !== 'auto' || realDt <= 0 || realDt > 0.25) return;
    const order: Quality[] = ['low', 'medium', 'high'];
    const i = order.indexOf(this.autoTier);
    // Slow means slower than both the floor and the rate being drawn (a 30 fps cap isn't "slow").
    if (realDt > Math.max(FEEL.quality.slowFrame, this.framePeriod * 1.4)) {
      this.slow += realDt;
      this.fast = 0;
    } else {
      this.fast += realDt;
      this.slow = Math.max(0, this.slow - realDt * 0.5);
    }
    if (this.slow > FEEL.quality.downAfter && i > 0) {
      this.autoTier = order[i - 1];
      this.slow = 0;
      this.listeners.forEach((l) => l());
    } else if (this.fast > FEEL.quality.upAfter && i < order.length - 1) {
      this.autoTier = order[i + 1];
      this.fast = 0;
      this.listeners.forEach((l) => l());
    }
  }

  /** When the last vibration (plus a short gap) finishes, so patterns never pile up on the motor. */
  private buzzUntil = 0;

  /** Short haptic pattern, if allowed (rate-limited: a new one waits until the last has played). */
  vibrate(pattern: number | number[]): void {
    if (!this.vibration) return;
    const now = typeof performance === 'undefined' ? Date.now() : performance.now();
    if (now < this.buzzUntil) return;
    const length = typeof pattern === 'number' ? pattern : pattern.reduce((a, b) => a + b, 0);
    this.buzzUntil = now + length + FEEL.haptics.minGap;
    // Browsers refuse (and log an error) before the first tap.
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (ua && !ua.hasBeenActive) return;
    try {
      platform.vibrate(pattern);
    } catch {
      /* not supported */
    }
  }
}

export const settings = new Settings();
